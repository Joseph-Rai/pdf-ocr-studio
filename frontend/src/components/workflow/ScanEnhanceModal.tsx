import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Loader2, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import Button from '../ui/Button';
import ScanPreviewCanvas, { CORNER_KEYS } from './scan/ScanPreviewCanvas';
import ScanControlPanel, { type ActiveBrushMode, type BrushMode } from './scan/ScanControlPanel';
import FingerProgressBanner, { type FingerBannerState } from './scan/FingerProgressBanner';
import {
  applyScanFilter,
  cloneCanvas,
  detectDocumentCorners,
  insetCorners,
  moveCorner,
  normalizeToA4,
  warpPerspective,
  warpPerspectiveDetailed,
  type CornerDetectionResult,
  type DocCorners,
  type ScanFilterMode,
} from '../../utils/docScan';
import { detectEdgeSkinMask } from '../../utils/fingerMask';
import { useModalHistoryBack } from '../../hooks/useModalHistoryBack';
import {
  dilateMaskBinary,
  fingerSafetyRadius,
  inpaintWithLama,
  isLamaSessionReady,
  LAMA_MODEL_SIZE_BYTES,
} from '../../utils/lamaInpaint';
import { projectInpaintToSource, type InpaintMapping } from '../../utils/inpaintProjection';
import { confirmResetInpaintForOriginal, isAlertOpen } from '../../utils/alerts';
import {
  detectCornersWithDocAligner,
  detectDocumentCornersSmart,
  isDocAlignerSessionReady,
} from '../../utils/docAligner';
import { isModelPreparePhase, type ModelProgress } from '../../utils/modelLoader';
import {
  dewarpWithUvdoc,
  loadUvdocSession,
  UVDOC_MODEL_SIZE_BYTES,
  type UvdocDewarpResult,
} from '../../utils/uvdoc';
import type { InferenceSession } from 'onnxruntime-web/wasm';
import type { ScanOptionsSnapshot, ScanResultMeta } from '../../store/usePdfWorkflowStore';

export interface EnhanceSource {
  /** new: 카메라 촬영 직후 새 페이지로 추가 / replace: 기존 타일 이미지 교체 */
  mode: 'new' | 'replace';
  file: File;
  /** replace 모드에서 교체할 타일 id */
  fileId?: string;
  /** 카메라 촬영 시 마지막 프레임에서 감지된 모서리(정규화 0~1) */
  initialCorners?: DocCorners | null;
  initialDetected?: boolean;
  initialConfidence?: number;
  /**
   * 이미 카메라 촬영 순간 사각 크롭된 스캔본(originalFile)인지.
   * true 면 테두리가 곰 문서 영역이므로 다시 자동 감지 · 재크롭하지 않고 전체 프레임을 문서 영역으로 둔다.
   */
  croppedSource?: boolean;
  /**
   * **1층 캐시** — 기울기 · 곡면 펴기 · 손가락 지우기가 끝난 **필터 · 그림자 전 컬러본**.
   * 있으면 모달을 열자마자 이 캔버스 + `lastScanOptions` 로 복원해 초기 화면이 타일의 `file` 과 일치하고,
   * 필터 · 그림자 제거만 바꿀 때는 이 캔버스에 필터만 다시 입힌다(재추론 0회).
   */
  baseFile?: File | null;
  /** 마지막으로 저장/일괄 적용된 보정 옵션 스냅샷 — `baseFile` 과 함께 쓴다. */
  lastScanOptions?: ScanOptionsSnapshot | null;
  /** 타일의 현재 최종 보정본(`file.file`) — base 모드 초기 미리보기(돋보기와 동일 화면)용. */
  resultFile?: File | null;
}

interface ScanEnhanceModalProps {
  source: EnhanceSource;
  onClose: () => void;
  /** `meta` 를 넘기면 1층 `baseFile` · `lastScanOptions` 를 함께 저장한다(`null` 이면 초기화). */
  onSave: (
    file: File,
    source: EnhanceSource,
    meta?: ScanResultMeta | null,
  ) => Promise<void> | void;
}

type Phase = 'loading' | 'ready' | 'error';
type UvdocOutcome =
  | { ok: true; result: UvdocDewarpResult }
  | { ok: false; error: unknown };

type DetectionSource = 'basic' | 'ai';

interface UvdocCornerDetection {
  /** 펴진 캔버스 기준 정규화 좌표(0~1) */
  corners: DocCorners;
  detected: boolean;
  confidence: number;
  source: DetectionSource;
}

/** UVDoc으로 펴진 캔버스에서 모서리를 찾지 못했을 때 — 배경을 자르지 않고 펴진 결과 전체를 A4 로 정규화한다 */
const FULL_FRAME_CORNERS: DocCorners = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
};

const WORK_MAX_SIDE = 2400;
/** 1층 baseFile 로 여는 동안 적용 키 — geomKey 대신 이 값을 써서 원본 재계산을 건너뛴다 */
const BASE_GEOM_KEY = '__base__';
/** `normalizeToA4`(전체 프레임을 A4 캔버스에 꽉 채우기)의 dest(A4) → source 아핀 매핑 */
function a4FillMapping(sw: number, sh: number, dw: number, dh: number): InpaintMapping {
  return {
    destToSource: [sw / dw, 0, 0, 0, sh / dh, 0, 0, 0, 1],
    destWidth: dw,
    destHeight: dh,
  };
}
/** 한 획 단위 되돌리기 히스토리 최대 단계 */
const MAX_UNDO_STEPS = 20;

/** 이미지 파일을 최대 변 `maxSide` 이하 캔버스로 디코딩한다. */
function decodeFileToCanvas(file: File, maxSide: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      URL.revokeObjectURL(url);
    };
    const image = new Image();
    image.onload = () => {
      try {
        const naturalW = image.naturalWidth;
        const naturalH = image.naturalHeight;
        if (!naturalW || !naturalH) throw new Error(i18n.t('scan.enhance.loadSize'));
        const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        const width = Math.max(1, Math.round(naturalW * scale));
        const height = Math.max(1, Math.round(naturalH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error(i18n.t('scan.enhance.noCanvas'));
        ctx.drawImage(image, 0, 0, width, height);
        release();
        resolve(canvas);
      } catch (error) {
        release();
        reject(error);
      }
    };
    image.onerror = () => {
      release();
      reject(new Error(i18n.t('scan.enhance.loadFailed')));
    };
    image.src = url;
  });
}

function stampMaskLine(
  mask: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  value: number,
): void {
  const distance = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.5)));
  const r2 = radius * radius;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    const bx0 = Math.max(0, Math.floor(cx - radius));
    const bx1 = Math.min(width - 1, Math.ceil(cx + radius));
    const by0 = Math.max(0, Math.floor(cy - radius));
    const by1 = Math.min(height - 1, Math.ceil(cy + radius));
    for (let yy = by0; yy <= by1; yy += 1) {
      const dy = yy - cy;
      for (let xx = bx0; xx <= bx1; xx += 1) {
        const dx = xx - cx;
        if (dx * dx + dy * dy <= r2) mask[yy * width + xx] = value;
      }
    }
  }
}

/**
 * 스캔 보정 · 손가락 지우기 모달.
 *
 * 파이프라인 순서: ① 원본 → ② 곡면 펴기(UVDoc ON) 또는 원근 보정(OFF)
 *   → ③ 4모서리 크롭(UVDoc ON이면 **펴진 결과**에서 DocAligner(준비 시 AI, 아니면 0KB)로 모서리를 찾아
 *     `warpPerspective` — 배경까지 한 번에 제거 + A4 정규화 · OFF면 원본에서 4점 원근 보정)
 *   → ④ 손가락 지우기 (감지 · 브러시 · 인페인팅) → ⑤ 그림자 제거 · 스캔 필터
 *
 * - 원근 보정 토글 + 4모서리 드래그 핸들(자동 감지된 모서리 미세 조정)
 * - 곡면 펴기 (UVDoc · 30MB, 선택 · 기본 OFF): 켤 때만 CDN에서 지연 로딩(`ModelProgressBar` + 취소).
 *   ON이어도 기울기 보정 토글 · 모서리 다시 맞추기는 그대로 활성화되고, 모서리 핸들은 **곡면을 편 이미지 위**에서
 *   조정한다. 펴진 캔버스와 검출된 모서리는 캐시해 필터 · 모서리 변경 시 UVDoc을 다시 돌리지 않는다.
 * - 그림자 제거 토글 + 필터(원본 / 컬러 / 그레이 / 흑백)
 *   · `원본` 은 **색감 · 명암 필터 없이 원본 색감을 유지**한다 — 선택한 기울기 · 곡면 · 손가락 · 그림자 보정은
 *     그대로 적용된다(`applyScanFilter({ mode: 'original', removeShadow })` — 그림자 OFF 면 픽셀 그대로, ON 이면
 *     조명 균일화만 하고 색 비율은 원본 그대로).
 *   · 기하 보정(4점 원근 · UVDoc → 4점 크롭) 결과는 표준 A4 비율로 정규화된다(`warpPerspective` · `normalizeToA4`).
 *   · 모든 보정을 초기화하고 최초 원본으로 되돌리려면 미리보기 우상단 `원본 되돌리기` 버튼을 쓴다
 *     (기울기 OFF · 곡면 OFF · 그림자 OFF · 손가락 미적용 · 필터 원본이면 저장 시 재압축 없이 원본 파일 그대로).
 * - 모달의 입력 소스는 항상 **최초 기본본**(`originalFile` — 첨부 원본 또는 카메라 사각 스캔본)이다 — 이미 자동 그레이로 보정된 타일이어도
 *   컬러 / 그레이 / 흑백을 고르면 원본에서 다시 보정해 컬러가 100% 살아난다.
 * - 손가락 지우기: 테두리 피부톤 자동 감지(0KB) → 붉은 마스크 미리보기 → 브러시 추가/지우개 →
 *   선택 영역 지우기(인페인팅, 컬러 기하 보정본 기준) — `원본` 필터에서도 그대로 활성화된다
 *   · 조작은 사진 바로 아래 별도 행의 1줄 스마트 툴바(`ScanPreviewCanvas` — 이미지를 가리지 않는다, 브러시/지우개를 켰을 때만 툴바 밑에 얇은 크기 슬라이더 pill),
 *     진행/완료/취소/실패는 상단 고정 배너(`FingerProgressBanner`)가 담당한다 — 우측 컨트롤 패널은 핵심 카드 3개만 둔다.
 *   · **역투영 유지(2026-12-31)**: 4점 기울기 보정 · 기울기 OFF(A4 정규화) 결과에서 손가락을 지우면, 지운 영역만
 *     `destToSource` 호모그래피 역변환(`invertHomography` · `projectInpaintToSource`)으로 모달 작업용 원본
 *     (`workingSourceRef`) 위에 덮어쓴다. 이후 모서리를 안쪽·바깥으로 바꾸거나 기울기 보정을 껐다 켜도
 *     재추론 없이 지운 손가락이 그대로 유지되고, `원본 되돌리기` 때만 최초 `originalFile` 로 되돌린다.
 *   · 예외: 곡면 펴기(UVDoc) 상태에서 지운 경우(비선형 곡선 — 4점 역행렬 없음) · 저장된 보정본(base)에서 연 경우만
 *     기하를 바꿀 때 `confirmResetInpaintForOriginal` 확인 후 원본에서 다시 계산하며 지운 손가락이 다시 나타난다.
 * - 저장 시 새 페이지로 추가(카메라 촬영) 또는 기존 이미지 교체
 * - 모든 처리는 100% 브라우저 온디바이스(서버 업로드 없음)
 */
export default function ScanEnhanceModal({ source, onClose, onSave }: ScanEnhanceModalProps) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [corners, setCorners] = useState<DocCorners>(() => insetCorners(0.08));
  const [detection, setDetection] = useState<{ detected: boolean; confidence: number } | null>(
    null,
  );
  /** 초기 4모서리 자동 감지 출처 — 카메라에서 정밀 테두리 인식이 이미 준비했으면 이를 재사용한다 */
  const [detectionSource, setDetectionSource] = useState<DetectionSource>('basic');
  const [perspectiveOn, setPerspectiveOn] = useState(true);
  // false(기본): 보정된 결과만 깔끔하게 표시(핸들 숨김) · true: 원본 이미지 위에서 4모서리 다시 맞추기
  const [adjustingCorners, setAdjustingCorners] = useState(false);
  // 곡면 펴기 (UVDoc · 30MB) — 기본 OFF(0KB 다운로드), 켤 때만 외부 CDN 에서 지연 로딩한다.
  const [uvdocOn, setUvdocOn] = useState(false);
  const [uvdocReady, setUvdocReady] = useState(false);
  const [uvdocPreparing, setUvdocPreparing] = useState(false);
  const [uvdocProgress, setUvdocProgress] = useState<ModelProgress | null>(null);
  const [uvdocRunning, setUvdocRunning] = useState(false);
  const [uvdocElapsedMs, setUvdocElapsedMs] = useState<number | null>(null);
  const [uvdocInferMs, setUvdocInferMs] = useState<number | null>(null);
  const [uvdocError, setUvdocError] = useState<string | null>(null);
  const [removeShadow, setRemoveShadow] = useState(true);
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('color');
  const [hasMask, setHasMask] = useState(false);
  // 기본 OFF('none') — 사진을 밀어 스크롤해도 마스크가 칠해지지 않는다. 사용자가 브러쉬/지우개를 직접 눌렀을 때만 켜진다.
  const [brushMode, setBrushMode] = useState<BrushMode>('none');
  const [undoDepth, setUndoDepth] = useState(0);
  const [brushSize, setBrushSize] = useState(36);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** `모서리 다시 맞추기` 안의 `자동 인식` 진행 중 여부 */
  const [cornerAutoBusy, setCornerAutoBusy] = useState(false);
  /** `모서리 다시 맞추기` 안의 `자동 인식` 결과 안내 */
  const [cornerAutoStatus, setCornerAutoStatus] = useState<string | null>(null);
  /** 손가락 영역 복원(고화질 지연 로딩) 진행 상태 — 처음 한 번만 준비하고, 준비되는 즉시 복원한다 */
  const [fingerBusy, setFingerBusy] = useState(false);
  const [fingerPreparing, setFingerPreparing] = useState(false);
  const [fingerProgress, setFingerProgress] = useState<ModelProgress | null>(null);
  /**
   * 방금 끝난 손가락 지우기의 완료 · 취소 · 실패 안내 — 상단 고정 배너에 잠깐 보여 주고 자동으로 숨긴다.
   * (진행 중 상태는 `fingerBusy` · `fingerPreparing` · `fingerProgress` 로 계산한다)
   */
  const [fingerOutcome, setFingerOutcome] = useState<{
    kind: 'done' | 'warn';
    message: string;
  } | null>(null);
  const fingerOutcomeTimerRef = useRef<number | null>(null);

  /** 최초 원본(첨부 원본 / 카메라 사각 스캔본) — 불변. `원본 되돌리기` 전용 */
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  /**
   * 모달 작업용 원본 — 최초 원본의 사본. 기하 보정(4점 원근 · A4 정규화 · 곡면 펴기)은 항상 이 캔버스에서 계산한다.
   * 손가락을 지우면 지운 영역을 호모그래피 역변환으로 이 캔버스에 되돌려 덮어써서, 이후 모서리 · 기울기 보정을
   * 바꿔도 지운 손가락이 되살아나지 않는다(최초 `originalFile` 은 건드리지 않는다).
   */
  const workingSourceRef = useRef<HTMLCanvasElement | null>(null);
  /** 현재 `geomCanvasRef` → 작업용 원본 매핑(4점 호모그래피 또는 A4 꽉 채우기 아핀). 곡면 펴기 · base 캐시에서는 null */
  const geomMappingRef = useRef<InpaintMapping | null>(null);
  /** 마지막 손가락 지우기가 작업용 원본에 역투영되었는지 — false 면 기하를 바꿀 때 원본 재계산 확인이 필요하다 */
  const inpaintProjectedRef = useRef(false);
  /** `모서리 다시 맞추기` 중인 캔버스(원본 또는 UVDoc 으로 펴진 캔버스) — `자동 인식` 대상 */
  const adjustCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cornerAutoBusyRef = useRef(false);
  /** 기하 보정 이미지 (UVDoc 또는 4점 원근/원본) — 손가락 지우기 결과는 이 캔버스에 반영된다 */
  const geomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoCornersRef = useRef<DocCorners>(insetCorners(0.08));
  const maskRef = useRef<Uint8Array | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRafRef = useRef<number | null>(null);
  const cornerDragRef = useRef<{ key: keyof DocCorners; pointerId: number } | null>(null);
  const brushRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);
  /** 한 획(stroke) 시작 전 마스크 스냅샷 스택 — null 은 '마스크 없음' 상태 */
  const undoStackRef = useRef<Array<Uint8Array | null>>([]);
  const cornerAdjustBackupRef = useRef<{ corners: DocCorners; perspectiveOn: boolean } | null>(null);
  /** 마지막으로 파이프라인에 적용한 기하 보정 키 — 모서리 조정만 다녀온 경우 결과(손가락 지우기 포함)를 유지한다 */
  const appliedGeomKeyRef = useRef<string | null>(null);
  /** 마지막으로 적용한 그림자 · 필터 키 — 필터만 바뀌면 기하 보정본(손가락 지우기 포함)에 다시 필터만 입힌다 */
  const appliedFilterKeyRef = useRef<string | null>(null);
  /** UVDoc 세션 · 진행 중 다운로드 · 결과 캐시(정규화 전 펴진 캔버스) */
  const uvdocSessionRef = useRef<InferenceSession | null>(null);
  const uvdocAbortRef = useRef<AbortController | null>(null);
  const uvdocResultRef = useRef<UvdocDewarpResult | null>(null);
  const uvdocPendingRef = useRef<Promise<UvdocOutcome> | null>(null);
  /** 펴진 캔버스에서 감지한 4모서리 캐시 (모서리 조정 · 필터 변경 시 UVDoc 재추론 없이 재사용) */
  const uvdocDetectRef = useRef<UvdocCornerDetection | null>(null);
  /** 펴진 캔버스 기준 자동 감지 모서리 — `모서리 초기화` 대상 */
  const uvdocAutoCornersRef = useRef<DocCorners | null>(null);
  /** UVDoc ON/OFF 전환 시 원본 기준 모서리 상태 백업 (좌표 기준이 달라 전환 때 서로 바꿔 둔다) */
  const uvdocToggleBackupRef = useRef<{
    corners: DocCorners;
    perspectiveOn: boolean;
    detection: { detected: boolean; confidence: number } | null;
    detectionSource: DetectionSource;
  } | null>(null);
  /** 현재 `corners` 상태가 어느 캔버스 기준인지 — `source`(원본) 또는 `uvdoc`(펴진 캔버스) */
  const cornerSpaceRef = useRef<'source' | 'uvdoc'>('source');
  const uvdocActiveRef = useRef(false);
  const uvdocActivePrevRef = useRef(false);
  /** 소스 이미지가 바뀌면 증가 — 이전 소스의 비동기 UVDoc 결과가 새 소스에 반영되지 않게 한다 */
  const sourceTokenRef = useRef(0);
  /** 1층 baseFile 로 연 상태인지 — true 면 geomCanvasRef 가 이미 기하 · 손가락 보정된 컬러본이다 */
  const baseModeRef = useRef(false);
  /** base 모드 시작 시점의 기하 상태 — 이 값이 바뀌면(기울기 · 곡면 · 모서리) 원본에서 다시 계산한다 */
  const baseInitRef = useRef<{
    perspectiveOn: boolean;
    uvdocActive: boolean;
    cornersKey: string;
  } | null>(null);
  /** base 캔버스(geomCanvasRef)가 열린 뒤 바뀌었는지(손가락 지우기 적용 등) — 저장 시 baseFile 재생성 판단 */
  const baseDirtyRef = useRef(false);

  // 최신 값을 rAF · 핸들러에서 읽기 위한 ref 동기화
  const cornersRef = useRef(corners);
  cornersRef.current = corners;
  const perspectiveOnRef = useRef(perspectiveOn);
  perspectiveOnRef.current = perspectiveOn;
  const adjustingCornersRef = useRef(adjustingCorners);
  adjustingCornersRef.current = adjustingCorners;
  const brushModeRef = useRef(brushMode);
  brushModeRef.current = brushMode;
  const handleUndoRef = useRef<() => void>(() => {});
  const brushSizeRef = useRef(brushSize);
  brushSizeRef.current = brushSize;
  const uvdocOnRef = useRef(uvdocOn);
  uvdocOnRef.current = uvdocOn;
  const uvdocReadyRef = useRef(uvdocReady);
  uvdocReadyRef.current = uvdocReady;
  const detectionRef = useRef(detection);
  detectionRef.current = detection;
  const detectionSourceRef = useRef(detectionSource);
  detectionSourceRef.current = detectionSource;
  const inpaintedRef = useRef(false);
  /** 손가락 지우기 준비(모델 다운로드) 취소용 */
  const fingerAbortRef = useRef<AbortController | null>(null);

  const drawOverlayNow = useCallback(() => {
    overlayRafRef.current = null;
    const overlay = overlayCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!overlay || !preview) return;
    const width = preview.width;
    const height = preview.height;
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (width === 0 || height === 0) return;

    // 기본(보정 결과) 화면에서는 파란 모서리 안내선을 그리지 않고,
    // '모서리 다시 맞추기' 중(원본 이미지 위)에만 4모서리 다각형을 표시한다.
    const isAdjusting = adjustingCornersRef.current;
    const polygon = isAdjusting
      ? CORNER_KEYS.map((key) => {
          const point = cornersRef.current[key];
          return { x: point.x * width, y: point.y * height };
        })
      : null;

    if (polygon) {
      ctx.beginPath();
      ctx.moveTo(polygon[0].x, polygon[0].y);
      for (let i = 1; i < polygon.length; i += 1) ctx.lineTo(polygon[i].x, polygon[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.10)';
      ctx.fill();
    }

    const mask = maskRef.current;
    if (!isAdjusting && mask && mask.length === width * height) {
      const overlayImage = ctx.createImageData(width, height);
      const data = overlayImage.data;
      for (let i = 0, p = 0; i < mask.length; i += 1, p += 4) {
        if (mask[i]) {
          data[p] = 239;
          data[p + 1] = 68;
          data[p + 2] = 68;
          data[p + 3] = 150;
        }
      }
      ctx.putImageData(overlayImage, 0, 0);
    }

    if (polygon) {
      ctx.beginPath();
      ctx.moveTo(polygon[0].x, polygon[0].y);
      for (let i = 1; i < polygon.length; i += 1) ctx.lineTo(polygon[i].x, polygon[i].y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.92)';
      ctx.lineWidth = Math.max(2, Math.round(width * 0.003));
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }, []);

  /** 현재 마스크 상태를 되돌리기 스택에 push (최대 20단계) */
  const pushUndoSnapshot = useCallback(() => {
    const mask = maskRef.current;
    undoStackRef.current.push(mask ? new Uint8Array(mask) : null);
    if (undoStackRef.current.length > MAX_UNDO_STEPS) undoStackRef.current.shift();
    setUndoDepth(undoStackRef.current.length);
  }, []);

  const handleUndo = useCallback(() => {
    if (brushRef.current) return;
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const snapshot = stack.pop() ?? null;
    setUndoDepth(stack.length);
    const preview = previewCanvasRef.current;
    const expected = preview ? preview.width * preview.height : 0;
    const mask = snapshot && snapshot.length === expected ? new Uint8Array(snapshot) : null;
    maskRef.current = mask;
    let count = 0;
    if (mask) {
      for (let i = 0; i < mask.length; i += 1) {
        if (mask[i]) count += 1;
      }
    }
    setHasMask(count > 0);
    drawOverlayNow();
  }, [drawOverlayNow]);
  handleUndoRef.current = handleUndo;

  /** 모서리 조정 중에는 조정 대상 캔버스(원본 또는 UVDoc 으로 펴진 캔버스)를 미리보기에 그대로 띄운다 (핸들 좌표 1:1) */
  const renderCanvasToPreview = useCallback(
    (src: HTMLCanvasElement | null) => {
      const preview = previewCanvasRef.current;
      if (!src || !preview) return;
      if (preview.width !== src.width || preview.height !== src.height) {
        preview.width = src.width;
        preview.height = src.height;
        setPreviewSize({ width: src.width, height: src.height });
      }
      const ctx = preview.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, preview.width, preview.height);
      ctx.drawImage(src, 0, 0);
      drawOverlayNow();
    },
    [drawOverlayNow],
  );

  const renderResultToPreview = useCallback(
    (canvas: HTMLCanvasElement) => {
      const preview = previewCanvasRef.current;
      if (!preview) return;
      // 결과 캔버스를 미리보기 캔버스로 갈음한 경우(같은 캔버스) — 자기 자신으로 다시 그리면 clearRect 에 지워지므로 그냥 둔다.
      if (canvas === preview) {
        drawOverlayNow();
        return;
      }
      if (preview.width !== canvas.width || preview.height !== canvas.height) {
        preview.width = canvas.width;
        preview.height = canvas.height;
        setPreviewSize({ width: canvas.width, height: canvas.height });
      }
      const ctx = preview.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, preview.width, preview.height);
      ctx.drawImage(canvas, 0, 0);
      drawOverlayNow();
    },
    [drawOverlayNow],
  );

  /**
   * 결과를 미리보기에 그리고 결과 캔버스는 미리보기 캔버스로 갈음한다 — 2400px 캔버스(약 16MB)를 이중으로
   * 들지 않아 메모리를 아낀다(미리보기와 픽셀이 같으므로 저장 · 자동 감지도 미리보기 캔버스를 그대로 쓴다).
   */
  const commitResultCanvas = useCallback(
    (canvas: HTMLCanvasElement) => {
      renderResultToPreview(canvas);
      const preview = previewCanvasRef.current;
      if (
        preview &&
        preview !== canvas &&
        geomCanvasRef.current !== canvas &&
        preview.width === canvas.width &&
        preview.height === canvas.height
      ) {
        canvas.width = 0;
        canvas.height = 0;
        currentCanvasRef.current = preview;
      } else {
        currentCanvasRef.current = canvas;
      }
    },
    [renderResultToPreview],
  );

  // 원본 이미지 로드 + 자동 모서리 감지
  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setLoadError(null);
    setMessage(null);
    setPreviewSize({ width: 0, height: 0 });
    maskRef.current = null;
    setHasMask(false);
    currentCanvasRef.current = null;
    geomCanvasRef.current = null;
    workingSourceRef.current = null;
    geomMappingRef.current = null;
    inpaintedRef.current = false;
    inpaintProjectedRef.current = false;
    appliedGeomKeyRef.current = null;
    appliedFilterKeyRef.current = null;
    cornerAdjustBackupRef.current = null;
    adjustCanvasRef.current = null;
    cornerAutoBusyRef.current = false;
    setCornerAutoBusy(false);
    setCornerAutoStatus(null);
    brushRef.current = null;
    undoStackRef.current = [];
    setUndoDepth(0);
    setBrushMode('none');
    setDetectionSource('basic');
    setAdjustingCorners(false);
    // 새 소스에는 곡면 펴기 기본 OFF — 세션(모델) 캐시는 유지되어 다시 켜면 즉시 적용된다.
    sourceTokenRef.current += 1;
    uvdocAbortRef.current?.abort();
    uvdocAbortRef.current = null;
    fingerAbortRef.current?.abort();
    fingerAbortRef.current = null;
    setFingerBusy(false);
    setFingerPreparing(false);
    setFingerProgress(null);
    if (uvdocResultRef.current) {
      uvdocResultRef.current.canvas.width = 0;
      uvdocResultRef.current.canvas.height = 0;
    }
    uvdocResultRef.current = null;
    uvdocPendingRef.current = null;
    uvdocDetectRef.current = null;
    uvdocAutoCornersRef.current = null;
    uvdocToggleBackupRef.current = null;
    cornerSpaceRef.current = 'source';
    setUvdocOn(false);
    setUvdocPreparing(false);
    setUvdocProgress(null);
    setUvdocRunning(false);
    setUvdocElapsedMs(null);
    setUvdocInferMs(null);
    setUvdocError(null);
    setUvdocReady(uvdocSessionRef.current !== null);
    baseModeRef.current = false;
    baseInitRef.current = null;
    baseDirtyRef.current = false;

    const url = URL.createObjectURL(source.file);
    let urlReleased = false;
    const releaseUrl = () => {
      if (urlReleased) return;
      urlReleased = true;
      URL.revokeObjectURL(url);
    };
    /**
     * 1층 baseFile + lastScanOptions 가 있으면: base 캔버스(기하 · 손가락 보정된 컬러본)를 geom 으로,
     * 타일의 현재 최종본(resultFile)을 미리보기로 즉시 복원한다(재추론 0회 · 돋보기와 같은 화면).
     * 없으면 기존처럼 원본에서 파이프라인을 처음부터 돌린다.
     */
    const enterReady = () => {
      const baseFile = source.baseFile;
      const snap = source.lastScanOptions;
      if (!baseFile || !snap) {
        setPhase('ready');
        return;
      }
      void (async () => {
        try {
          const [baseCanvas, resultCanvas] = await Promise.all([
            decodeFileToCanvas(baseFile, WORK_MAX_SIDE),
            decodeFileToCanvas(source.resultFile ?? source.file, WORK_MAX_SIDE),
          ]);
          if (cancelled) {
            baseCanvas.width = 0;
            baseCanvas.height = 0;
            resultCanvas.width = 0;
            resultCanvas.height = 0;
            return;
          }
          setFilterMode(snap.filter);
          setRemoveShadow(snap.removeShadow);
          setPerspectiveOn(snap.usePerspective);
          inpaintedRef.current = snap.inpainted;
          // base 캔버스는 저장된 보정본이라 작업용 원본과의 호모그래피가 없다 — 기하를 바꿀 때는 원본 재계산 확인을 받는다.
          inpaintProjectedRef.current = false;
          geomMappingRef.current = null;
          let uvdocActiveInit = false;
          if (snap.useUvdoc) {
            try {
              const session = uvdocSessionRef.current ?? (await loadUvdocSession({}));
              if (cancelled) return;
              uvdocSessionRef.current = session;
              uvdocReadyRef.current = true;
              setUvdocReady(true);
              uvdocOnRef.current = true;
              setUvdocOn(true);
              uvdocActiveInit = true;
            } catch {
              // 세션 준비 실패 — base 캔버스는 그대로 쓰고, 곡면 펴기는 사용자가 켤 때 다시 준비한다.
            }
          }
          if (cancelled) return;
          geomCanvasRef.current = baseCanvas;
          currentCanvasRef.current = resultCanvas;
          baseInitRef.current = {
            perspectiveOn: snap.usePerspective,
            uvdocActive: uvdocActiveInit,
            cornersKey: CORNER_KEYS.map(
              (key) =>
                `${cornersRef.current[key].x.toFixed(5)},${cornersRef.current[key].y.toFixed(5)}`,
            ).join('|'),
          };
          baseModeRef.current = true;
          baseDirtyRef.current = false;
          appliedGeomKeyRef.current = BASE_GEOM_KEY;
          appliedFilterKeyRef.current = `${snap.removeShadow ? 1 : 0}|${snap.filter}`;
          setMessage(t('scan.enhance.baseOpened'));
          setPhase('ready');
        } catch {
          // base 캔버스를 읽지 못하면 기존처럼 원본에서 새로 계산한다.
          if (!cancelled) setPhase('ready');
        }
      })();
    };
    const image = new Image();
    image.onload = () => {
      if (cancelled) {
        releaseUrl();
        return;
      }
      releaseUrl();
      const naturalW = image.naturalWidth;
      const naturalH = image.naturalHeight;
      if (!naturalW || !naturalH) {
        setPhase('error');
        setLoadError(t('scan.enhance.loadSize'));
        return;
      }
      const scale = Math.min(1, WORK_MAX_SIDE / Math.max(naturalW, naturalH));
      const width = Math.max(1, Math.round(naturalW * scale));
      const height = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setPhase('error');
        setLoadError(t('scan.enhance.noCanvas'));
        return;
      }
      ctx.drawImage(image, 0, 0, width, height);
      sourceCanvasRef.current = canvas;
      workingSourceRef.current = cloneCanvas(canvas);

      let initial: DocCorners;
      let detectedInfo: { detected: boolean; confidence: number };
      if (source.croppedSource) {
        // 촬영 순간 이미 사각 크롭된 스캔본 — 테두리가 문서 영역이므로 재검출·재크롭하지 않는다(전체 프레임 유지).
        initial = FULL_FRAME_CORNERS;
        detectedInfo = { detected: true, confidence: 0 };
        autoCornersRef.current = initial;
        cornersRef.current = initial;
        setCorners(initial);
        setDetection(detectedInfo);
        setDetectionSource('basic');
        setPerspectiveOn(true);
        setRemoveShadow(true);
        setFilterMode('color');
        enterReady();
        return;
      }
      if (source.initialCorners) {
        initial = source.initialCorners;
        detectedInfo = {
          detected: source.initialDetected ?? true,
          confidence: source.initialConfidence ?? 0,
        };
      } else {
        let imageData: ImageData | null = null;
        try {
          imageData = ctx.getImageData(0, 0, width, height);
        } catch {
          imageData = null;
        }
        let result: CornerDetectionResult | null = null;
        try {
          result = imageData ? detectDocumentCorners(imageData) : null;
        } catch {
          result = null;
        }
        if (result) {
          initial = result.corners;
          detectedInfo = { detected: true, confidence: result.confidence };
        } else {
          initial = insetCorners(0.08);
          detectedInfo = { detected: false, confidence: 0 };
        }
        // 카메라에서 정밀 테두리 인식을 이미 준비해 둔 경우(추가 다운로드 없음) 같은 원본을
        // 한 번 더 정밀 감지해 모서리를 보정한다. 사용자가 이미 모서리를 조정했으면 덮지 않는다.
        if (imageData && isDocAlignerSessionReady()) {
          const initialRef = initial;
          void detectCornersWithDocAligner(imageData)
            .then((ai) => {
              if (cancelled || !ai) return;
              if (adjustingCornersRef.current) return;
              if (cornersRef.current !== initialRef) return;
              autoCornersRef.current = ai.corners;
              cornersRef.current = ai.corners;
              setCorners(ai.corners);
              setDetection({ detected: true, confidence: ai.confidence });
              setDetectionSource('ai');
              if (!detectedInfo.detected) setPerspectiveOn(true);
            })
            .catch(() => undefined);
        }
      }
      autoCornersRef.current = initial;
      cornersRef.current = initial;
      setCorners(initial);
      setDetection(detectedInfo);
      setPerspectiveOn(detectedInfo.detected);
      setRemoveShadow(true);
      setFilterMode('color');
      enterReady();
    };
    image.onerror = () => {
      releaseUrl();
      if (cancelled) return;
      setPhase('error');
      setLoadError(t('scan.enhance.loadFailed'));
    };
    image.src = url;
    return () => {
      cancelled = true;
      // 로드가 아직 끝나지 않았으면 onload/onerror 에서 해제한다. (즉시 해제하면 로드 실패 콘솔 오류가 난다)
      if (image.complete) releaseUrl();
    };
  }, [source]);

  const cornersKey = CORNER_KEYS.map(
    (key) => `${corners[key].x.toFixed(5)},${corners[key].y.toFixed(5)}`,
  ).join('|');
  const uvdocActive = uvdocOn && uvdocReady;
  uvdocActiveRef.current = uvdocActive;
  // ② 기하 보정 키: UVDoc ON 이면 `곡면 펴기 → 펴진 결과에서 4모서리 크롭`(기울기 보정 ON일 때),
  // OFF 면 기존 4점 원근/원본. 모서리 좌표는 UVDoc ON이면 펴진 캔버스 기준이다.
  const geomKey = `${uvdocActive ? 'uvdoc' : 'plain'}|${perspectiveOn ? 'p' : 'o'}|${cornersKey}`;
  // ⑤ 그림자 제거 · 스캔 필터 키
  const filterKey = `${removeShadow ? 1 : 0}|${filterMode}`;

  // 곡면 펴기 ON/OFF 전환 시 모서리 좌표 기준(원본 ↔ 펴진 캔버스)을 서로 바꿔 둔다.
  useEffect(() => {
    if (uvdocActivePrevRef.current === uvdocActive) return;
    uvdocActivePrevRef.current = uvdocActive;
    if (uvdocActive) {
      uvdocToggleBackupRef.current = {
        corners: cornersRef.current,
        perspectiveOn: perspectiveOnRef.current,
        detection: detectionRef.current,
        detectionSource: detectionSourceRef.current,
      };
      const cached = uvdocDetectRef.current;
      if (cached) {
        cornerSpaceRef.current = 'uvdoc';
        cornersRef.current = cached.corners;
        setCorners(cached.corners);
        setDetection({ detected: cached.detected, confidence: cached.confidence });
        setDetectionSource(cached.source);
      }
    } else {
      const backup = uvdocToggleBackupRef.current;
      uvdocToggleBackupRef.current = null;
      cornerSpaceRef.current = 'source';
      if (backup) {
        cornersRef.current = backup.corners;
        setCorners(backup.corners);
        setPerspectiveOn(backup.perspectiveOn);
        setDetection(backup.detection);
        setDetectionSource(backup.detectionSource);
      }
    }
  }, [uvdocActive]);

  // 옵션이 바뀌면 60ms 디바운스로 파이프라인 재실행
  // ② 기하 보정 (UVDoc → 4모서리 크롭 또는 4점 원근) → ④ 손가락 지우기(적용 시) → ⑤ 그림자 제거 · 스캔 필터
  useEffect(() => {
    if (phase !== 'ready') return;
    // 모서리 조정 중에는 조정 대상 캔버스 + 핸들만 보여 주고 결과 파이프라인은 돌리지 않는다.
    if (adjustingCorners) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void runPipeline(() => cancelled);
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // runPipeline 은 geomKey · filterKey 로 옵션을 나타낸다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, adjustingCorners, geomKey, filterKey, renderResultToPreview, commitResultCanvas]);

  /**
   * UVDoc 곡면 펴기(정규화 전 캔버스) — 원본 그대로 입력한다(앞에 4점 원근 보정을 넣지 않는다!).
   * 한 번 계산한 결과는 캐시해 모서리 · 필터 변경 시 다시 추론하지 않는다.
   */
  async function ensureUvdocDewarped(src: HTMLCanvasElement): Promise<UvdocDewarpResult | null> {
    if (uvdocResultRef.current) return uvdocResultRef.current;
    const session = uvdocSessionRef.current;
    if (!session) return null;
    const runToken = sourceTokenRef.current;
    let pending = uvdocPendingRef.current;
    if (!pending) {
      setUvdocRunning(true);
      pending = dewarpWithUvdoc(src, session, { normalizeA4: false })
        .then((result) => {
          if (sourceTokenRef.current === runToken) {
            uvdocResultRef.current = result;
            setUvdocElapsedMs(Math.round(result.elapsedMs));
            setUvdocInferMs(Math.round(result.inferenceMs));
          }
          return { ok: true as const, result };
        })
        .catch((error: unknown) => ({ ok: false as const, error }))
        .finally(() => {
          uvdocPendingRef.current = null;
          setUvdocRunning(false);
        });
      uvdocPendingRef.current = pending;
    }
    const outcome = await pending;
    if (!outcome.ok) {
      if (sourceTokenRef.current === runToken) {
        setUvdocError(t('scan.enhance.uvdocError'));
      }
      return null;
    }
    return outcome.result;
  }

  /**
   * 펴진 캔버스에서 4모서리 검출 — DocAligner(준비 시 AI) 아니면 0KB, AI 가 문서를 찾지 못하면
   * (`null` 또는 오류) 0KB `detectDocumentCorners` 로 한 번 더 폴백한다.
   * 한 번 검출한 모서리는 캐시하고 corners 상태도 펴진 캔버스 기준으로 맞춘다.
   */
  async function ensureUvdocDetection(
    dewarped: HTMLCanvasElement,
    token: number,
  ): Promise<UvdocCornerDetection | null> {
    const cached = uvdocDetectRef.current;
    if (cached) return cached;
    const aiReady = isDocAlignerSessionReady();
    let result: CornerDetectionResult | null = null;
    let usedAi = false;
    try {
      if (aiReady) {
        result = await detectDocumentCornersSmart(dewarped);
        usedAi = result !== null;
      }
    } catch {
      result = null;
    }
    if (!result) {
      // DocAligner 실패(미검출 · 오류) 시 0KB 감지로 폴백
      try {
        const ctx = dewarped.getContext('2d', { willReadFrequently: true });
        const imageData = ctx?.getImageData(0, 0, dewarped.width, dewarped.height);
        result = imageData ? detectDocumentCorners(imageData) : null;
      } catch {
        result = null;
      }
    }
    if (sourceTokenRef.current !== token) return null;
    const det: UvdocCornerDetection = result
      ? {
          corners: result.corners,
          detected: true,
          confidence: result.confidence,
          source: usedAi ? 'ai' : 'basic',
        }
      : {
          corners: FULL_FRAME_CORNERS,
          detected: false,
          confidence: 0,
          source: 'basic',
        };
    uvdocDetectRef.current = det;
    uvdocAutoCornersRef.current = det.corners;
    cornerSpaceRef.current = 'uvdoc';
    cornersRef.current = det.corners;
    setCorners(det.corners);
    setDetection({ detected: det.detected, confidence: det.confidence });
    setDetectionSource(det.source);
    return det;
  }

  async function runPipeline(isCancelled: () => boolean) {
    const src = sourceCanvasRef.current;
    if (!src) return;

    // 1층 baseFile 로 연 상태: 기울기 · 곡면 · 모서리가 그대로면 geomCanvasRef(base 컬러본)를 그대로 써서
    // 필터 · 그림자 제거만 다시 입힌다(LaMa · UVDoc · DocAligner 재실행 0회). 기하 옵션을 바꾸면 base 모드를
    // 벗어나 최초 원본(originalFile)에서 다시 계산한다.
    if (baseModeRef.current) {
      const init = baseInitRef.current;
      const cornersKeyNow = CORNER_KEYS.map(
        (key) =>
          `${cornersRef.current[key].x.toFixed(5)},${cornersRef.current[key].y.toFixed(5)}`,
      ).join('|');
      const geomChangedFromBase =
        !init ||
        perspectiveOnRef.current !== init.perspectiveOn ||
        uvdocActiveRef.current !== init.uvdocActive ||
        cornersKeyNow !== init.cornersKey;
      if (geomChangedFromBase) {
        // base 모드 종료 — 아래 geomChanged 경로가 원본에서 다시 계산하고, 손가락 지우기 결과 초기화 안내도 남긴다.
        baseModeRef.current = false;
        baseDirtyRef.current = false;
        appliedGeomKeyRef.current = null;
      }
    }

    // 스캔 필터 '원본'도 다른 필터와 같은 파이프라인을 탄다 — 색감 · 명암 필터만 입히지 않고,
    // 선택한 기울기 · 곡면 · 손가락 · 그림자 보정은 그대로 적용한다.
    const effectiveGeomKey = baseModeRef.current ? BASE_GEOM_KEY : geomKey;
    const geomChanged = appliedGeomKeyRef.current !== effectiveGeomKey;
    const filterChanged = appliedFilterKeyRef.current !== filterKey;
    if (!geomChanged && !filterChanged && currentCanvasRef.current) {
      // 옵션 변경 없이 모서리 조정에서 돌아온 경우 — 기존 결과(손가락 지우기 포함)를 그대로 다시 표시
      if (currentCanvasRef.current !== previewCanvasRef.current) {
        commitResultCanvas(currentCanvasRef.current);
      } else {
        renderResultToPreview(currentCanvasRef.current);
      }
      return;
    }

    let base: HTMLCanvasElement;
    if (geomChanged) {
      // 기하 보정은 항상 **작업용 원본**에서 한다 — 손가락을 지우면 지운 픽셀이 호모그래피 역투영으로
      // 작업용 원본에 덮여 있어, 모서리를 안쪽·바깥으로 바꾸거나 기울기 보정을 껐다 켜도 지운 손가락이 되살아나지 않는다.
      const workSrc = workingSourceRef.current ?? src;
      if (uvdocActive) {
        // ② UVDoc 곡면 펴기 — 작업용 원본에 직접 적용(과교정·좌우 잘림 0)
        const token = sourceTokenRef.current;
        const hadDewarp = uvdocResultRef.current !== null;
        const dewarped = await ensureUvdocDewarped(workSrc);
        if (!dewarped || isCancelled()) return;
        // ③ 펴진 결과에서 4모서리 검출 → 기울기 보정 ON이면 4점 크롭(배경 제거 + A4 정규화), OFF면 A4 정규화만
        const det = await ensureUvdocDetection(dewarped.canvas, token);
        if (!det || isCancelled()) return;
        const effectiveCorners = cornerSpaceRef.current === 'uvdoc' ? cornersRef.current : det.corners;
        base = perspectiveOn
          ? warpPerspective(dewarped.canvas, effectiveCorners, WORK_MAX_SIDE)
          : normalizeToA4(dewarped.canvas);
        // 곡면 펴기는 비선형이라 결과 → 원본 역행렬이 없다(지운 손가락을 원본으로 되돌릴 수 없다).
        geomMappingRef.current = null;
        if (!hadDewarp && !isCancelled()) {
          setMessage(
            perspectiveOn ? t('scan.enhance.uvdocDoneCrop') : t('scan.enhance.uvdocDone'),
          );
        }
      } else if (perspectiveOn) {
        // 기울기 보정 ON — 4점 원근 크롭 + 결과 → 작업용 원본 호모그래피를 보관한다.
        const warped = warpPerspectiveDetailed(workSrc, corners, WORK_MAX_SIDE);
        base = warped.canvas;
        geomMappingRef.current = warped.destToSource
          ? {
              destToSource: warped.destToSource,
              destWidth: warped.destWidth,
              destHeight: warped.destHeight,
            }
          : null;
      } else {
        // 기울기 보정 OFF — 크롭 없이 A4 비율로만 정규화한다(일괄 보정 큐와 동일). 전체 프레임 꽉 채우기라 아핀 매핑이 그대로 통한다.
        base = normalizeToA4(workSrc);
        geomMappingRef.current = a4FillMapping(workSrc.width, workSrc.height, base.width, base.height);
      }
      if (isCancelled()) return;
      geomCanvasRef.current = base;
      appliedGeomKeyRef.current = geomKey;
      appliedFilterKeyRef.current = null;
      if (inpaintedRef.current && !inpaintProjectedRef.current) {
        // 작업용 원본에 되돌려지지 않은 손가락 지우기(곡면 펴기 중 지움 · 캐시에서 연 경우)만 여기서 초기화된다.
        inpaintedRef.current = false;
        setMessage(t('scan.enhance.inpaintReset'));
        showFingerOutcome(
          { kind: 'warn', message: t('scan.enhance.fingersBack') },
          3000,
        );
      }
      maskRef.current = null;
      setHasMask(false);
      undoStackRef.current = [];
      setUndoDepth(0);
    } else {
      const geom = geomCanvasRef.current;
      if (!geom) return;
      base = geom;
    }

    // ④ 그림자 제거 · 스캔 필터 (손가락 지우기까지 반영된 컬러 기하 보정본에 적용)
    const filtered = applyScanFilter(base, { mode: filterMode, removeShadow });
    if (isCancelled()) return;
    appliedFilterKeyRef.current = filterKey;
    commitResultCanvas(filtered);
  }

  /**
   * 손가락 지우기 결과가 아직 작업용 원본에 반영되지 않았는지 — 곡면 펴기 상태에서 지웠거나 저장된 보정본(base)으로 연 경우다.
   * 이 상태에서 기하 보정을 바꾸면 원본에서 다시 계산해야 해서 지운 손가락이 다시 나타난다 → 확인을 받는다.
   * 4점 기울기 보정 · 기울기 OFF 상태에서 지운 경우에는 호모그래피 역투영으로 작업용 원본에 덮어 두었기 때문에 확인 없이 그대로 유지된다.
   */
  const needsOriginalRecompute = () => inpaintedRef.current && !inpaintProjectedRef.current;

  /** 확인을 받은 뒤 원본 재계산 모드로 전환한다 — 다음 파이프라인이 originalFile(작업용 원본)에서 처음부터 다시 계산한다. */
  const resetInpaintForOriginal = () => {
    inpaintedRef.current = false;
    inpaintProjectedRef.current = false;
    if (baseModeRef.current) {
      baseModeRef.current = false;
      baseInitRef.current = null;
      baseDirtyRef.current = false;
    }
    appliedGeomKeyRef.current = null;
    // 원본에서 다시 계산하면 지운 손가락이 다시 나타난다 — 상단 배너로 잠깐 알린다.
    showFingerOutcome(
      { kind: 'warn', message: t('scan.enhance.fingersBack') },
      3000,
    );
  };

  const handleOpenCornerAdjust = async () => {
    if (adjustingCornersRef.current) return;
    // 작업용 원본(손가락 지운 픽셀이 역투영되어 있을 수 있다) 위에서 모서리를 조정한다 — 화면도 지운 상태와 일관된다.
    const src = workingSourceRef.current ?? sourceCanvasRef.current;
    if (!src) return;
    if (uvdocOnRef.current && !uvdocActiveRef.current) {
      setMessage(t('scan.enhance.uvdocWaitCorners'));
      return;
    }
    const token = sourceTokenRef.current;
    let adjustCanvas: HTMLCanvasElement = src;
    if (uvdocActiveRef.current) {
      // UVDoc ON 이면 원본이 아니라 **곡면을 편 캔버스** 위에서 모서리를 조정한다(배경을 직접 딱 잘라낸다).
      const dewarped = await ensureUvdocDewarped(src);
      if (!dewarped || sourceTokenRef.current !== token) return;
      const det = await ensureUvdocDetection(dewarped.canvas, token);
      if (!det || sourceTokenRef.current !== token) return;
      adjustCanvas = dewarped.canvas;
    }
    cornerAdjustBackupRef.current = {
      corners: cornersRef.current,
      perspectiveOn: perspectiveOnRef.current,
    };
    adjustCanvasRef.current = adjustCanvas;
    cornerAutoBusyRef.current = false;
    setCornerAutoBusy(false);
    setCornerAutoStatus(null);
    adjustingCornersRef.current = true;
    setAdjustingCorners(true);
    setMessage(null);
    renderCanvasToPreview(adjustCanvas);
  };

  /**
   * `모서리 다시 맞추기` 안의 `자동 인식` — 지금 조정 중인 캔버스(원본 또는 곡면을 편 캔버스) 위에서
   * 문서 모서리를 다시 찾아 4개의 파란 핸들을 문서 경계로 옮긴다.
   * 카메라와 같은 `detectDocumentCornersSmart`(정밀 테두리 인식 우선 · 0KB 폴백)를 쓰며,
   * 큰 캔버스는 최대 1024px 로 축소해 감지한다(모서리는 정규화 좌표라 그대로 적용).
   */
  const handleAutoDetectCorners = async () => {
    if (!adjustingCornersRef.current || cornerAutoBusyRef.current) return;
    const canvas = adjustCanvasRef.current ?? sourceCanvasRef.current;
    if (!canvas) return;
    const token = sourceTokenRef.current;
    cornerAutoBusyRef.current = true;
    setCornerAutoBusy(true);
    setCornerAutoStatus(null);
    let detectCanvas: HTMLCanvasElement | null = null;
    try {
      const maxSide = 1024;
      const longest = Math.max(canvas.width, canvas.height);
      const scale = Math.min(1, maxSide / longest);
      detectCanvas = document.createElement('canvas');
      detectCanvas.width = Math.max(8, Math.round(canvas.width * scale));
      detectCanvas.height = Math.max(8, Math.round(canvas.height * scale));
      const dctx = detectCanvas.getContext('2d', { willReadFrequently: true });
      if (!dctx) throw new Error('canvas unavailable');
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = 'high';
      dctx.drawImage(canvas, 0, 0, detectCanvas.width, detectCanvas.height);
      const aiReady = isDocAlignerSessionReady();
      const found = await detectDocumentCornersSmart(detectCanvas);
      if (sourceTokenRef.current !== token || !adjustingCornersRef.current) return;
      if (!found || !found.detected) {
        setCornerAutoStatus(t('scan.enhance.autoCornersFail'));
        return;
      }
      cornersRef.current = found.corners;
      setCorners(found.corners);
      if (uvdocActiveRef.current) uvdocAutoCornersRef.current = found.corners;
      else autoCornersRef.current = found.corners;
      setDetection({ detected: true, confidence: found.confidence });
      setDetectionSource(aiReady ? 'ai' : 'basic');
      drawOverlayNow();
      setCornerAutoStatus(t('scan.enhance.autoCornersDone'));
    } catch {
      if (sourceTokenRef.current === token && adjustingCornersRef.current) {
        setCornerAutoStatus(t('scan.enhance.autoCornersFail'));
      }
    } finally {
      if (detectCanvas) {
        detectCanvas.width = 0;
        detectCanvas.height = 0;
      }
      cornerAutoBusyRef.current = false;
      setCornerAutoBusy(false);
    }
  };

  const handleApplyCorners = async () => {
    if (needsOriginalRecompute()) {
      const ok = await confirmResetInpaintForOriginal('corners');
      if (!ok) return; // 모서리 조정 화면과 지운 손가락 상태를 그대로 유지한다.
      resetInpaintForOriginal();
    }
    cornerAdjustBackupRef.current = null;
    adjustCanvasRef.current = null;
    setCornerAutoStatus(null);
    adjustingCornersRef.current = false;
    setAdjustingCorners(false);
    // 모서리 조정 화면이 미리보기 캔버스를 덮어썼으므로 필터를 한 번 다시 입혀 결과 화면을 복원한다.
    appliedFilterKeyRef.current = null;
    // 핸들로 맞춘 모서리로 원근 보정을 적용한다 (꺼져 있었다면 켜진다)
    setPerspectiveOn(true);
  };

  const handleCancelCorners = () => {
    const backup = cornerAdjustBackupRef.current;
    cornerAdjustBackupRef.current = null;
    adjustCanvasRef.current = null;
    setCornerAutoStatus(null);
    adjustingCornersRef.current = false;
    if (backup) {
      cornersRef.current = backup.corners;
      setCorners(backup.corners);
      setPerspectiveOn(backup.perspectiveOn);
    }
    // 모서리 조정 화면이 미리보기 캔버스를 덮어썼으므로 필터를 한 번 다시 입혀 기존 결과 화면을 복원한다.
    appliedFilterKeyRef.current = null;
    setAdjustingCorners(false);
  };

  const handleResetCorners = () => {
    const resetCorners = uvdocActiveRef.current
      ? (uvdocAutoCornersRef.current ?? autoCornersRef.current)
      : autoCornersRef.current;
    cornersRef.current = resetCorners;
    setCorners(resetCorners);
    drawOverlayNow();
  };

  const stopUvdocDownload = () => {
    const controller = uvdocAbortRef.current;
    uvdocAbortRef.current = null;
    controller?.abort();
  };

  /**
   * 곡면 펴기 (UVDoc) 토글.
   * - ON: 모델이 없으면 외부 CDN에서 지연 로딩(`ModelProgressBar` + 취소) → 준비되면 자동으로
   *   원본 → 곡면 펴기 → 펴진 결과에서 4모서리 크롭 → 손가락 지우기 → 그림자 제거·스캔 필터를 다시 그린다.
   * - OFF / 다운로드 취소: 토글 자동 OFF, 기존 보정 상태(원근 · 모서리 · 그림자 · 필터)는 그대로 유지.
   */
  const handleToggleUvdoc = async (next: boolean) => {
    // 곡면 펴기 준비 다운로드 취소(아직 적용 전)는 기하가 바뀌지 않으므로 확인 없이 그대로 진행한다.
    const cancellingPrepareOnly = !next && uvdocOnRef.current && !uvdocActiveRef.current;
    if (!cancellingPrepareOnly && needsOriginalRecompute()) {
      const ok = await confirmResetInpaintForOriginal('uvdoc');
      if (!ok) return;
      resetInpaintForOriginal();
    }
    if (!next) {
      const wasPreparing = uvdocPreparing;
      stopUvdocDownload();
      uvdocOnRef.current = false;
      setUvdocOn(false);
      setUvdocPreparing(false);
      setUvdocProgress(null);
      setUvdocError(null);
      setUvdocRunning(false);
      setMessage(
        wasPreparing
          ? t('scan.enhance.uvdocPrepareCanceled')
          : uvdocSessionRef.current
            ? t('scan.enhance.uvdocOffBack')
            : t('scan.enhance.uvdocOff'),
      );
      return;
    }

    setUvdocError(null);
    uvdocOnRef.current = true;
    setUvdocOn(true);
    if (uvdocReadyRef.current && uvdocSessionRef.current) {
      setMessage(t('scan.enhance.uvdocOn'));
      return;
    }
    if (uvdocPreparing) return;

    const controller = new AbortController();
    uvdocAbortRef.current = controller;
    setUvdocPreparing(true);
    setUvdocProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: UVDOC_MODEL_SIZE_BYTES,
      phase: 'checking',
      model: 'uvdoc',
    });
    setMessage(t('scan.enhance.uvdocPreparing'));
    void (async () => {
      try {
        const loaded = await loadUvdocSession({
          signal: controller.signal,
          onProgress: (progress) => {
            if (uvdocAbortRef.current === controller) setUvdocProgress(progress);
          },
        });
        if (controller.signal.aborted) return;
        uvdocSessionRef.current = loaded;
        uvdocReadyRef.current = true;
        setUvdocReady(true);
        setUvdocPreparing(false);
        setUvdocProgress(null);
        if (uvdocOnRef.current) {
          setMessage(t('scan.enhance.uvdocReadyApplying'));
        }
      } catch (error) {
        if (controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError') {
          if (uvdocAbortRef.current === controller) {
            uvdocAbortRef.current = null;
            uvdocOnRef.current = false;
            setUvdocOn(false);
            setUvdocPreparing(false);
            setUvdocProgress(null);
            setMessage(t('scan.enhance.uvdocPrepareCanceled'));
          }
          return;
        }
        if (uvdocAbortRef.current !== controller) return;
        uvdocAbortRef.current = null;
        setUvdocPreparing(false);
        setUvdocProgress(null);
        setUvdocError(t('scan.enhance.uvdocPrepareError'));
        setMessage(t('scan.enhance.uvdocPrepareErrorKeep'));
      }
    })();
  };

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  // 모바일 뒤로가기(popstate) → 보정 모달만 닫고 `/upload`(2단계)에 그대로 머문다.
  useModalHistoryBack(handleClose);

  // Esc 닫기 + 배경 스크롤 잠금
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isAlertOpen()) return;
        handleClose();
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName ?? '';
        const isTextEntry =
          tag === 'TEXTAREA' ||
          (tag === 'INPUT' &&
            (target as HTMLInputElement).type !== 'range' &&
            (target as HTMLInputElement).type !== 'checkbox') ||
          target?.isContentEditable === true;
        if (isTextEntry) return;
        event.preventDefault();
        if (!event.repeat) handleUndoRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (overlayRafRef.current !== null) {
        window.cancelAnimationFrame(overlayRafRef.current);
        overlayRafRef.current = null;
      }
      uvdocAbortRef.current?.abort();
      uvdocAbortRef.current = null;
      fingerAbortRef.current?.abort();
      fingerAbortRef.current = null;
      if (fingerOutcomeTimerRef.current !== null) {
        window.clearTimeout(fingerOutcomeTimerRef.current);
        fingerOutcomeTimerRef.current = null;
      }
    };
  }, [handleClose]);

  const getPreviewPoint = (clientX: number, clientY: number) => {
    const preview = previewCanvasRef.current;
    if (!preview) return null;
    const rect = preview.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * preview.width,
      y: ((clientY - rect.top) / rect.height) * preview.height,
      scale: preview.width / rect.width,
    };
  };

  const paintAt = (
    clientX: number,
    clientY: number,
    lastClientX: number | null,
    lastClientY: number | null,
  ) => {
    const preview = previewCanvasRef.current;
    if (!preview) return;
    const width = preview.width;
    const height = preview.height;
    if (width === 0 || height === 0) return;
    let mask = maskRef.current;
    if (!mask || mask.length !== width * height) {
      mask = new Uint8Array(width * height);
      maskRef.current = mask;
    }
    const point = getPreviewPoint(clientX, clientY);
    if (!point) return;
    const radius = Math.max(1, (brushSizeRef.current / 2) * point.scale);
    const value = brushModeRef.current === 'erase' ? 0 : 255;
    let x0 = point.x;
    let y0 = point.y;
    if (lastClientX !== null && lastClientY !== null) {
      const previous = getPreviewPoint(lastClientX, lastClientY);
      if (previous) {
        x0 = previous.x;
        y0 = previous.y;
      }
    }
    stampMaskLine(mask, width, height, x0, y0, point.x, point.y, radius, value);
    let count = 0;
    for (let i = 0; i < mask.length; i += 1) {
      if (mask[i]) count += 1;
    }
    setHasMask(count > 0);
    drawOverlayNow();
  };

  const handleOverlayPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (adjustingCornersRef.current) return;
    // 브러시/지우개가 꺼져 있으면('none') 아무것도 하지 않는다 — preventDefault 도 하지 않아 스크롤이 그대로 동작한다.
    if (brushModeRef.current === 'none') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    // 한 획 시작 전 상태를 되돌리기 스택에 저장
    pushUndoSnapshot();
    brushRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    paintAt(event.clientX, event.clientY, null, null);
  };

  const handleOverlayPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const brush = brushRef.current;
    if (!brush || brush.pointerId !== event.pointerId) return;
    paintAt(event.clientX, event.clientY, brush.lastX, brush.lastY);
    brush.lastX = event.clientX;
    brush.lastY = event.clientY;
  };

  const handleOverlayPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const brush = brushRef.current;
    if (!brush || brush.pointerId !== event.pointerId) return;
    brushRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // 이미 해제된 경우 무시
    }
  };

  const handleCornerPointerDown =
    (key: keyof DocCorners) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // 포인터 캡처를 지원하지 않는 환경 — 포인터가 버튼 위에서만 움직여도 드래그된다.
      }
      cornerDragRef.current = { key, pointerId: event.pointerId };
    };

  const handleCornerPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = cornerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const preview = previewCanvasRef.current;
    if (!preview) return;
    const rect = preview.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const next = moveCorner(cornersRef.current, drag.key, { x: nx, y: ny });
    cornersRef.current = next;
    setCorners(next);
    drawOverlayNow();
  };

  const handleCornerPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (cornerDragRef.current?.pointerId !== event.pointerId) return;
    cornerDragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // 무시
    }
  };

  const handlePerspectiveChange = async (next: boolean) => {
    if (adjustingCornersRef.current) return;
    if (next === perspectiveOnRef.current) return;
    // 작업용 원본에 역투영된 손가락 지우기는 그대로 유지되지만, 곡면 펴기 중 · 캐시로 연 경우만 원본 재계산 확인을 받는다.
    if (needsOriginalRecompute()) {
      const ok = await confirmResetInpaintForOriginal('perspective');
      if (!ok) return;
      resetInpaintForOriginal();
    }
    setPerspectiveOn(next);
  };

  const handleRemoveShadowChange = (next: boolean) => {
    setRemoveShadow(next);
  };

  const handleFilterModeChange = (mode: ScanFilterMode) => {
    setFilterMode(mode);
    if (mode === 'original') {
      setMessage(t('scan.enhance.filterOriginalNote'));
    } else {
      setMessage(null);
    }
  };

  /** 사진 아래 미니 툴바 · 우측 패널 공용 — 같은 버튼을 다시 누르면 'none'(OFF)으로 해제 */
  const handleBrushModeToggle = useCallback((mode: ActiveBrushMode) => {
    if (adjustingCornersRef.current) return;
    setBrushMode((prev) => (prev === mode ? 'none' : mode));
  }, []);

  const handleAutoDetectFinger = () => {
    const current = currentCanvasRef.current;
    if (!current) return;
    // 피부톤 자동 감지는 그림자 제거 · 필터로 색이 바뀌기 전의 기하 보정 이미지에서 수행한다.
    // (같은 해상도라 마스크 좌표가 미리보기와 픽셀 단위로 일치한다)
    const geom = geomCanvasRef.current;
    const detectionSource =
      geom && geom.width === current.width && geom.height === current.height ? geom : current;
    const ctx = detectionSource.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    let imageData: ImageData;
    try {
      imageData = ctx.getImageData(0, 0, detectionSource.width, detectionSource.height);
    } catch {
      setMessage(t('scan.enhance.readFailed'));
      return;
    }
    const result = detectEdgeSkinMask(imageData, { borderRatio: 0.14 });
    if (result.pixelCount === 0) {
      pushUndoSnapshot();
      maskRef.current = null;
      setHasMask(false);
      drawOverlayNow();
      setMessage(t('scan.enhance.fingerNotFoundMsg'));
      showFingerOutcome(
        { kind: 'warn', message: t('scan.enhance.fingerNotFoundBanner') },
        3200,
      );
      return;
    }
    // 자동 감지 직전 마스크 상태도 되돌리기로 복원할 수 있게 스택에 저장 (브러시 모드는 켜지 않는다)
    pushUndoSnapshot();
    maskRef.current = result.mask;
    setHasMask(true);
    drawOverlayNow();
    setMessage(t('scan.enhance.fingerFoundMsg'));
    showFingerOutcome({ kind: 'done', message: t('scan.enhance.fingerFoundBanner') }, 1800);
  };

  const handleCancelFingerPrepare = useCallback(() => {
    fingerAbortRef.current?.abort();
  }, []);

  /** 상단 고정 배너의 완료 · 취소 · 실패 안내를 지운다(예약된 자동 숨김 타이머도 함께 정리) */
  const clearFingerOutcome = useCallback(() => {
    if (fingerOutcomeTimerRef.current !== null) {
      window.clearTimeout(fingerOutcomeTimerRef.current);
      fingerOutcomeTimerRef.current = null;
    }
    setFingerOutcome(null);
  }, []);

  /** 상단 고정 배너에 완료 · 취소 · 실패 안내를 `durationMs` 동안 보여 주고 자동으로 숨긴다 */
  const showFingerOutcome = useCallback(
    (outcome: { kind: 'done' | 'warn'; message: string }, durationMs = 1800) => {
      if (fingerOutcomeTimerRef.current !== null) {
        window.clearTimeout(fingerOutcomeTimerRef.current);
      }
      setFingerOutcome(outcome);
      fingerOutcomeTimerRef.current = window.setTimeout(() => {
        fingerOutcomeTimerRef.current = null;
        setFingerOutcome(null);
      }, durationMs);
    },
    [],
  );

  /** 곡면 펴기 캐시(펴진 캔버스 · 검출 모서리)를 버린다 — 작업용 원본이 바뀌었을 때 다음에 켜면 새로 계산한다 */
  const disposeUvdocCache = () => {
    if (uvdocResultRef.current) {
      uvdocResultRef.current.canvas.width = 0;
      uvdocResultRef.current.canvas.height = 0;
      uvdocResultRef.current = null;
    }
    uvdocDetectRef.current = null;
    uvdocAutoCornersRef.current = null;
  };

  const handleApplyInpaint = async () => {
    if (fingerBusy) return;
    // ③ 손가락 지우기 — 컬러 기하 보정본(④ 그림자 제거 · 스캔 필터 전)에 인페인팅한 뒤
    // ④ 그림자 제거 · 스캔 필터를 다시 입힌다.
    const geom = geomCanvasRef.current;
    const mask = maskRef.current;
    if (!geom || !mask) return;

    clearFingerOutcome();
    const controller = new AbortController();
    fingerAbortRef.current = controller;
    setFingerBusy(true);
    if (!isLamaSessionReady()) {
      // 세션이 없으면 상단 고정 배너가 `지우기 도구 준비 중…` 을 보여 주고, 준비가 끝나는 즉시 복원한다.
      setFingerPreparing(true);
      setFingerProgress({
        percent: 0,
        loadedBytes: 0,
        totalBytes: LAMA_MODEL_SIZE_BYTES,
        phase: 'checking',
        model: 'lama',
      });
    }

    try {
      const result = await inpaintWithLama(
        geom,
        mask,
        (progress) => {
          if (fingerAbortRef.current === controller) setFingerProgress(progress);
        },
        controller.signal,
      );
      if (controller.signal.aborted || fingerAbortRef.current !== controller) return;
      const cleaned = result.canvas;
      // 🔁 지운 영역만 호모그래피 역변환으로 **작업용 원본** 위에 되돌려 덮어쓴다(지우지 않은 픽셜 · 바깥 배경은 원본 그대로).
      // → 이후 모서리를 안쪽·바깥으로 바꾸거나 기울기 보정을 껐다 켜도 재추론 없이 지운 손가락이 유지된다.
      let projected = false;
      const mapping = geomMappingRef.current;
      const working = workingSourceRef.current;
      if (mapping && working) {
        const safetyMask = dilateMaskBinary(
          mask,
          geom.width,
          geom.height,
          fingerSafetyRadius(geom.width, geom.height),
        );
        const writeBack = projectInpaintToSource(
          working,
          cleaned,
          safetyMask,
          mapping,
          dilateMaskBinary,
          4,
        );
        projected = writeBack !== null && writeBack.pixels > 0;
      }
      if (projected) {
        // 곡면 펴기 캐시는 손가락 지우기 이전 원본으로 계산된 것이라 버린다 — 다시 켜면 지워진 원본에서 새로 편다.
        disposeUvdocCache();
      }
      geomCanvasRef.current = cleaned;
      inpaintedRef.current = true;
      inpaintProjectedRef.current = projected;
      // 1층(baseFile) 캔버스가 바뀌었으니 저장 시 baseFile 도 다시 만든다.
      baseDirtyRef.current = true;
      maskRef.current = null;
      setHasMask(false);
      // 이미지가 바뀌었으므로 이전 마스크 되돌리기 스택은 초기화한다.
      undoStackRef.current = [];
      setUndoDepth(0);
      const filtered = applyScanFilter(cleaned, { mode: filterMode, removeShadow });
      commitResultCanvas(filtered);
      setMessage(
        projected
          ? t('scan.enhance.erasedKeep')
          : uvdocActiveRef.current
            ? t('scan.enhance.erasedUvdoc')
            : t('scan.enhance.erasedBase'),
      );
      // 상단 고정 배너에 짧은 완료 표시 — 약 1.8초 뒤 자동으로 숨긴다.
      showFingerOutcome({
        kind: 'done',
        message: result.usedLama ? t('scan.enhance.erasedNatural') : t('scan.enhance.erasedArea'),
      });
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') {
        setMessage(t('scan.enhance.erasePrepareCanceled'));
        showFingerOutcome({ kind: 'warn', message: t('scan.enhance.eraseCanceled') }, 2000);
      } else {
        setMessage(t('scan.enhance.eraseFailedMsg'));
        showFingerOutcome({ kind: 'warn', message: t('scan.enhance.eraseFailedBanner') }, 2400);
      }
    } finally {
      if (fingerAbortRef.current === controller) fingerAbortRef.current = null;
      setFingerBusy(false);
      setFingerPreparing(false);
      setFingerProgress(null);
    }
  };

  const handleResetOriginal = () => {
    const src = sourceCanvasRef.current;
    if (!src) return;
    stopUvdocDownload();
    uvdocOnRef.current = false;
    setUvdocOn(false);
    setUvdocPreparing(false);
    setUvdocProgress(null);
    setUvdocError(null);
    setUvdocRunning(false);
    uvdocDetectRef.current = null;
    uvdocAutoCornersRef.current = null;
    uvdocToggleBackupRef.current = null;
    cornerSpaceRef.current = 'source';
    if (uvdocResultRef.current) {
      uvdocResultRef.current.canvas.width = 0;
      uvdocResultRef.current.canvas.height = 0;
      uvdocResultRef.current = null;
    }
    maskRef.current = null;
    setHasMask(false);
    brushRef.current = null;
    undoStackRef.current = [];
    setUndoDepth(0);
    setBrushMode('none');
    inpaintedRef.current = false;
    inpaintProjectedRef.current = false;
    appliedGeomKeyRef.current = null;
    appliedFilterKeyRef.current = null;
    baseModeRef.current = false;
    baseInitRef.current = null;
    baseDirtyRef.current = false;
    cornerAdjustBackupRef.current = null;
    adjustCanvasRef.current = null;
    clearFingerOutcome();
    setCornerAutoStatus(null);
    adjustingCornersRef.current = false;
    setAdjustingCorners(false);
    const initial = autoCornersRef.current;
    cornersRef.current = initial;
    setCorners(initial);
    setPerspectiveOn(false);
    setRemoveShadow(false);
    setFilterMode('original');
    // ★ 최초 originalFile(원하는 손가락까지 포함)로 완전히 되돌린다 — 작업용 원본도 새 사본으로 초기화한다.
    const original = cloneCanvas(src);
    workingSourceRef.current = cloneCanvas(src);
    geomMappingRef.current = {
      destToSource: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      destWidth: original.width,
      destHeight: original.height,
    };
    geomCanvasRef.current = original;
    commitResultCanvas(original);
    setMessage(t('scan.enhance.resetOriginalDone'));
  };

  const handleSave = async () => {
    const current = currentCanvasRef.current;
    if (!current || saving) return;
    setSaving(true);
    try {
      // 기울기 OFF + 곡면 OFF + 그림자 OFF + 손가락 미적용 + 필터 '원본' — 보정 내용이 없으므로
      // 재압축 없이 최초 원본 파일을 그대로 돌려준다(원본 픽셀 · 원래 크기 그대로).
      const untouchedOriginal =
        filterMode === 'original' &&
        !uvdocActive &&
        !perspectiveOn &&
        !removeShadow &&
        !inpaintedRef.current;
      if (untouchedOriginal) {
        // 보정 내용 없음 — 최초 원본 그대로 저장하고 1층 캐시(baseFile · 스냅샷)는 비운다.
        await onSave(source.file, source, null);
        return;
      }
      const blob = await new Promise<Blob | null>((resolve) => {
        current.toBlob(resolve, 'image/jpeg', 0.92);
      });
      if (!blob) {
        setMessage(t('scan.enhance.saveFailed'));
        return;
      }
      const baseName = source.file.name.replace(/\.[^.]+$/, '') || 'scan';
      const file = new File([blob], `${baseName}_${t('scan.enhance.enhancedSuffix')}.jpg`, {
        type: 'image/jpeg',
      });

      // 1층(baseFile) — 기울기 · 곡면 · 손가락 지우기까지 끝난 필터 · 그림자 전 컬러본.
      // base 모드에서 geom 캔버스를 건드리지 않았으면 받은 baseFile 을 그대로 재사용한다(재압축 0).
      let baseFile: File | null = null;
      if (baseModeRef.current && !baseDirtyRef.current && source.baseFile) {
        baseFile = source.baseFile;
      } else {
        const geom = geomCanvasRef.current;
        if (geom) {
          const baseBlob = await new Promise<Blob | null>((resolve) => {
            geom.toBlob(resolve, 'image/jpeg', 0.92);
          });
          if (baseBlob) {
            baseFile = new File([baseBlob], `${baseName}_${t('scan.enhance.baseSuffix')}.jpg`, {
              type: 'image/jpeg',
            });
          }
        }
      }
      await onSave(file, source, {
        baseFile,
        lastScanOptions: {
          usePerspective: perspectiveOn,
          useUvdoc: uvdocActive,
          removeShadow,
          filter: filterMode,
          inpainted: inpaintedRef.current,
        },
      });
    } catch {
      setMessage(t('scan.enhance.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  /**
   * 화면 상단 고정 배너 상태 — 손가락 지우기가 진행 중이면 진행(준비 · 복원)을, 아니면 방금 끝난 결과를 보여 준다.
   * 준비 중에는 숫자(% · MB) 없이 문구 + indeterminate 바만 보여 주고, 단계에 따라 문구를 구분한다.
   *  · `downloading`(첫 다운로드) → `처음 준비 중…` + `다음부턴 훨씬 빨라요`
   *  · `initializing`(이미 받아 둔 도구를 불러와 준비만) → `지우기 도구 불러오는 중…`
   * 추론 단계(`running` 이후)는 `자연스럽게 지우는 중…`으로 바꾼다.
   */
  const fingerInPrepare =
    fingerPreparing && (fingerProgress === null || isModelPreparePhase(fingerProgress.phase));
  const fingerPrepareStage =
    fingerProgress?.phase === 'initializing'
      ? ('initializing' as const)
      : fingerProgress && fingerProgress.phase !== 'checking' && isModelPreparePhase(fingerProgress.phase)
        ? ('downloading' as const)
        : ('checking' as const);
  const fingerBannerState: FingerBannerState | null = fingerBusy
    ? fingerInPrepare
      ? { kind: 'preparing', stage: fingerPrepareStage }
      : { kind: 'restoring' }
    : fingerOutcome;

  return (
    <>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('scan.enhance.aria')}
      data-testid="enhance-modal"
      className="fixed inset-0 z-50 overflow-hidden bg-slate-950/65 backdrop-blur-sm sm:py-6"
    >
      {/* 모바일: 뷰포트 높이를 꽉 채우고(h-full) 본문만 스크롤 · 데스크톱: 내용 높이(최대 calc(100vh-3rem)) · 하단 버튼은 항상 모달 하단에 고정 */}
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100vh-3rem)] sm:rounded-3xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 md:px-6">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-slate-900 md:text-lg">
              <Sparkles className="h-4 w-4 text-blue-600" aria-hidden />
              {t('scan.enhance.title')}
            </h2>
            <p className="mt-0.5 break-keep text-[11.5px] text-slate-500 md:text-xs">
              {t('scan.enhance.privacy')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('scan.enhance.closeAria')}
            data-testid="enhance-close"
            onClick={handleClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        {phase === 'loading' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-20 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            <p className="text-[13px]">{t('scan.enhance.preparing')}</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden />
            <p className="text-[13px] font-medium text-slate-700">
              {loadError ?? t('scan.enhance.prepareFailed')}
            </p>
            <Button variant="secondary" size="sm" onClick={handleClose}>
              {t('action.close')}
            </Button>
          </div>
        )}

        {phase === 'ready' && (
          <>
            <div data-testid="enhance-scroll-body" className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-6">
                {/* 미리보기 */}
                <ScanPreviewCanvas
                  detection={detection}
                  detectionSource={detectionSource}
                  adjustingCorners={adjustingCorners}
                  uvdocOn={uvdocOn}
                  uvdocReady={uvdocReady}
                  uvdocRunning={uvdocRunning}
                  uvdocElapsedMs={uvdocElapsedMs}
                  uvdocInferMs={uvdocInferMs}
                  previewSize={previewSize}
                  corners={corners}
                  filterMode={filterMode}
                  removeShadow={removeShadow}
                  uvdocActive={uvdocActive}
                  perspectiveOn={perspectiveOn}
                  brushMode={brushMode}
                  onBrushModeToggle={handleBrushModeToggle}
                  brushSize={brushSize}
                  onBrushSizeChange={setBrushSize}
                  undoDepth={undoDepth}
                  onUndo={handleUndo}
                  hasMask={hasMask}
                  fingerBusy={fingerBusy}
                  onAutoDetectFinger={handleAutoDetectFinger}
                  onApplyInpaint={() => void handleApplyInpaint()}
                  onResetOriginal={handleResetOriginal}
                  previewCanvasRef={previewCanvasRef}
                  overlayCanvasRef={overlayCanvasRef}
                  onOverlayPointerDown={handleOverlayPointerDown}
                  onOverlayPointerMove={handleOverlayPointerMove}
                  onOverlayPointerUp={handleOverlayPointerUp}
                  onCornerPointerDown={handleCornerPointerDown}
                  onCornerPointerMove={handleCornerPointerMove}
                  onCornerPointerUp={handleCornerPointerUp}
                />

                {/* 컨트롤 — 핵심 카드 3개(기울기 보정 · 곡면 펴기 · 그림자 제거·스캔 필터). 손가락 지우기 조작은 사진 아래 툴바 · 상단 배너가 담당한다 */}
                <ScanControlPanel
                  perspectiveOn={perspectiveOn}
                  onPerspectiveChange={(next) => void handlePerspectiveChange(next)}
                  detection={detection}
                  croppedSource={source.croppedSource === true}
                  uvdocOn={uvdocOn}
                  uvdocReady={uvdocReady}
                  uvdocPreparing={uvdocPreparing}
                  uvdocProgress={uvdocProgress}
                  uvdocRunning={uvdocRunning}
                  uvdocElapsedMs={uvdocElapsedMs}
                  uvdocError={uvdocError}
                  onToggleUvdoc={(next) => void handleToggleUvdoc(next)}
                  adjustingCorners={adjustingCorners}
                  onOpenCornerAdjust={() => void handleOpenCornerAdjust()}
                  onApplyCorners={() => void handleApplyCorners()}
                  onCancelCorners={handleCancelCorners}
                  onResetCorners={handleResetCorners}
                  cornerAutoBusy={cornerAutoBusy}
                  cornerAutoStatus={cornerAutoStatus}
                  onAutoDetectCorners={() => void handleAutoDetectCorners()}
                  removeShadow={removeShadow}
                  onRemoveShadowChange={handleRemoveShadowChange}
                  filterMode={filterMode}
                  onFilterModeChange={handleFilterModeChange}
                />
              </div>
            </div>

            <footer data-testid="enhance-footer" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:px-6">
              <p
                data-testid="enhance-message"
                role="status"
                className="min-w-0 flex-1 basis-full break-keep text-[12px] font-medium text-slate-600 sm:basis-0"
              >
                {message ??
                  (source.mode === 'new'
                    ? t('scan.enhance.modeNewNote')
                    : t('scan.enhance.modeReplaceNote'))}
              </p>
              {/* 모바일 하단 고정 바(MobileActionBar)와 같은 크기 — 취소 작게 · 저장은 오른쪽 끝까지 꽉 채움 */}
              <div className="flex w-full items-center gap-2.5 sm:w-auto sm:shrink-0">
                <Button
                  variant="secondary"
                  size="lg"
                  data-testid="enhance-cancel"
                  className="h-12 shrink-0 px-5"
                  onClick={handleClose}
                >
                  {t('action.cancel')}
                </Button>
                <Button
                  size="lg"
                  data-testid="enhance-save"
                  loading={saving}
                  onClick={() => void handleSave()}
                  icon={<Check className="h-4 w-4" aria-hidden />}
                  className="h-12 flex-1 text-base font-semibold sm:min-w-[220px] sm:flex-none sm:px-6"
                >
                  {t('scan.enhance.saveButton')}
                </Button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
    {/*
      모달 스크롤 위치와 무관하게 화면 최상단에 고정되는 손가락 지우기 진행 배너.
      모달 루트의 `backdrop-blur` · `overflow-y-auto` 안에서는 fixed 가 스크롤을 따라갈 수 있어
      `document.body` 로 포털 렌더한다(`z-[120]` 이라 모달 `z-50` 보다 위).
    */}
    {phase === 'ready' &&
      createPortal(
        <FingerProgressBanner
          state={fingerBannerState}
          onCancel={fingerBannerState?.kind === 'preparing' ? handleCancelFingerPrepare : undefined}
        />,
        document.body,
      )}
    </>
  );
}
