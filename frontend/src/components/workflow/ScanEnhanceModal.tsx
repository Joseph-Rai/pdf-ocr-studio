import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertCircle,
  BookOpen,
  Brush,
  Check,
  Crop,
  Eraser,
  Hand,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import ModelProgressBar from './ModelProgressBar';
import { cn } from '../../utils/cn';
import {
  applyScanFilter,
  cloneCanvas,
  detectDocumentCorners,
  insetCorners,
  moveCorner,
  warpPerspective,
  type CornerDetectionResult,
  type DocCorners,
  type ScanFilterMode,
} from '../../utils/docScan';
import { detectEdgeSkinMask, inpaintMask } from '../../utils/fingerMask';
import type { ModelProgress } from '../../utils/modelLoader';
import {
  dewarpWithUvdoc,
  loadUvdocSession,
  UVDOC_MODEL_SIZE_BYTES,
  type UvdocDewarpResult,
} from '../../utils/uvdoc';
import type { InferenceSession } from 'onnxruntime-web/wasm';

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
}

interface ScanEnhanceModalProps {
  source: EnhanceSource;
  onClose: () => void;
  onSave: (file: File, source: EnhanceSource) => Promise<void> | void;
}

type Phase = 'loading' | 'ready' | 'error';
type BrushMode = 'add' | 'erase';
type UvdocOutcome =
  | { ok: true; result: UvdocDewarpResult }
  | { ok: false; error: unknown };

const WORK_MAX_SIDE = 1600;

const FILTER_OPTIONS: Array<{ mode: ScanFilterMode; label: string }> = [
  { mode: 'original', label: '원본' },
  { mode: 'color', label: '컬러' },
  { mode: 'gray', label: '그레이' },
  { mode: 'bw', label: '흑백' },
];

const FILTER_LABEL: Record<ScanFilterMode, string> = {
  original: '원본',
  color: '컬러',
  gray: '그레이',
  bw: '흑백',
};

const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

const CORNER_LABEL: Record<keyof DocCorners, string> = {
  tl: '왼쪽 위',
  tr: '오른쪽 위',
  br: '오른쪽 아래',
  bl: '왼쪽 아래',
};

function Switch({
  checked,
  onChange,
  testId,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  testId: string;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      data-disabled={disabled ? 'true' : 'false'}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
        disabled && 'cursor-not-allowed opacity-50',
        checked ? 'bg-blue-600' : 'bg-slate-300',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
        )}
      />
    </button>
  );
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
 * 파이프라인 순서: ① 원본 → ② 기하 보정 (UVDoc ON이면 UVDoc만 / OFF면 4점 원근 보정)
 *   → ③ 손가락 지우기 (감지 · 브러시 · 인페인팅) → ④ 그림자 제거 · 스캔 필터
 *
 * - 원근 보정 토글 + 4모서리 드래그 핸들(자동 감지된 모서리 미세 조정)
 * - 곡면 펴기 (UVDoc · 30MB, 선택 · 기본 OFF): 켤 때만 CDN에서 지연 로딩(`ModelProgressBar` + 취소),
 *   ON이면 4점 원근 보정 · 모서리 다시 맞추기는 자동 우회(원본 → UVDoc만)
 * - 그림자 제거 토글 + 필터(원본 / 컬러 / 그레이 / 흑백)
 * - 손가락 지우기: 테두리 피부톤 자동 감지(0KB) → 붉은 마스크 미리보기 → 브러시 추가/지우개 →
 *   선택 영역 지우기(인페인팅, 컬러 기하 보정본 기준) → 원본 되돌리기
 * - 저장 시 새 페이지로 추가(카메라 촬영) 또는 기존 이미지 교체
 * - 모든 처리는 100% 브라우저 온디바이스(서버 업로드 없음)
 */
export default function ScanEnhanceModal({ source, onClose, onSave }: ScanEnhanceModalProps) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [corners, setCorners] = useState<DocCorners>(() => insetCorners(0.08));
  const [detection, setDetection] = useState<{ detected: boolean; confidence: number } | null>(
    null,
  );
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
  const [maskPixelCount, setMaskPixelCount] = useState(0);
  const [hasMask, setHasMask] = useState(false);
  const [brushMode, setBrushMode] = useState<BrushMode>('add');
  const [brushSize, setBrushSize] = useState(36);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const cornerAdjustBackupRef = useRef<{ corners: DocCorners; perspectiveOn: boolean } | null>(null);
  /** 마지막으로 파이프라인에 적용한 기하 보정 키 — 모서리 조정만 다녀온 경우 결과(손가락 지우기 포함)를 유지한다 */
  const appliedGeomKeyRef = useRef<string | null>(null);
  /** 마지막으로 적용한 그림자 · 필터 키 — 필터만 바뀌면 기하 보정본(손가락 지우기 포함)에 다시 필터만 입힌다 */
  const appliedFilterKeyRef = useRef<string | null>(null);
  /** UVDoc 세션 · 진행 중 다운로드 · 결과 캐시 */
  const uvdocSessionRef = useRef<InferenceSession | null>(null);
  const uvdocAbortRef = useRef<AbortController | null>(null);
  const uvdocResultRef = useRef<HTMLCanvasElement | null>(null);
  const uvdocPendingRef = useRef<Promise<UvdocOutcome> | null>(null);
  /** 소스 이미지가 바뀌면 증가 — 이전 소스의 비동기 UVDoc 결과가 새 소스에 반영되지 않게 한다 */
  const sourceTokenRef = useRef(0);

  // 최신 값을 rAF · 핸들러에서 읽기 위한 ref 동기화
  const cornersRef = useRef(corners);
  cornersRef.current = corners;
  const perspectiveOnRef = useRef(perspectiveOn);
  perspectiveOnRef.current = perspectiveOn;
  const adjustingCornersRef = useRef(adjustingCorners);
  adjustingCornersRef.current = adjustingCorners;
  const brushModeRef = useRef(brushMode);
  brushModeRef.current = brushMode;
  const brushSizeRef = useRef(brushSize);
  brushSizeRef.current = brushSize;
  const uvdocOnRef = useRef(uvdocOn);
  uvdocOnRef.current = uvdocOn;
  const uvdocReadyRef = useRef(uvdocReady);
  uvdocReadyRef.current = uvdocReady;
  const inpaintedRef = useRef(false);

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

  /** 모서리 조정 중에는 원본(미보정) 이미지를 미리보기에 그대로 띄운다 (핸들 좌표 1:1) */
  const renderSourceToPreview = useCallback(() => {
    const src = sourceCanvasRef.current;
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
  }, [drawOverlayNow]);

  const renderResultToPreview = useCallback(
    (canvas: HTMLCanvasElement) => {
      const preview = previewCanvasRef.current;
      if (!preview) return;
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

  // 원본 이미지 로드 + 자동 모서리 감지
  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setLoadError(null);
    setMessage(null);
    setPreviewSize({ width: 0, height: 0 });
    maskRef.current = null;
    setHasMask(false);
    setMaskPixelCount(0);
    currentCanvasRef.current = null;
    geomCanvasRef.current = null;
    inpaintedRef.current = false;
    appliedGeomKeyRef.current = null;
    appliedFilterKeyRef.current = null;
    cornerAdjustBackupRef.current = null;
    setAdjustingCorners(false);
    // 새 소스에는 곡면 펴기 기본 OFF — 세션(모델) 캐시는 유지되어 다시 켜면 즉시 적용된다.
    sourceTokenRef.current += 1;
    uvdocAbortRef.current?.abort();
    uvdocAbortRef.current = null;
    uvdocResultRef.current = null;
    uvdocPendingRef.current = null;
    setUvdocOn(false);
    setUvdocPreparing(false);
    setUvdocProgress(null);
    setUvdocRunning(false);
    setUvdocElapsedMs(null);
    setUvdocInferMs(null);
    setUvdocError(null);
    setUvdocReady(uvdocSessionRef.current !== null);

    const url = URL.createObjectURL(source.file);
    let urlReleased = false;
    const releaseUrl = () => {
      if (urlReleased) return;
      urlReleased = true;
      URL.revokeObjectURL(url);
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
        setLoadError('이미지 크기를 확인할 수 없습니다.');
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
        setLoadError('브라우저 캔버스를 사용할 수 없습니다.');
        return;
      }
      ctx.drawImage(image, 0, 0, width, height);
      sourceCanvasRef.current = canvas;

      let initial: DocCorners;
      let detectedInfo: { detected: boolean; confidence: number };
      if (source.initialCorners) {
        initial = source.initialCorners;
        detectedInfo = {
          detected: source.initialDetected ?? true,
          confidence: source.initialConfidence ?? 0,
        };
      } else {
        let result: CornerDetectionResult | null = null;
        try {
          result = detectDocumentCorners(ctx.getImageData(0, 0, width, height));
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
      }
      autoCornersRef.current = initial;
      cornersRef.current = initial;
      setCorners(initial);
      setDetection(detectedInfo);
      setPerspectiveOn(detectedInfo.detected);
      setRemoveShadow(true);
      setFilterMode('color');
      setPhase('ready');
    };
    image.onerror = () => {
      releaseUrl();
      if (cancelled) return;
      setPhase('error');
      setLoadError('이미지를 불러오지 못했습니다.');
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
  // ② 기하 보정 키: UVDoc ON 이면 UVDoc만(4점 원근 보정은 자동 우회), OFF 면 기존 4점 원근/원본
  const geomKey = uvdocActive ? 'uvdoc' : `${perspectiveOn ? 'p' : 'o'}|${cornersKey}`;
  // ④ 그림자 제거 · 스캔 필터 키
  const filterKey = `${removeShadow ? 1 : 0}|${filterMode}`;

  // 옵션이 바뀌면 60ms 디바운스로 파이프라인 재실행
  // ② 기하 보정 (UVDoc 또는 4점 원근) → ③ 손가락 지우기(적용 시) → ④ 그림자 제거 · 스캔 필터
  useEffect(() => {
    if (phase !== 'ready') return;
    // 모서리 조정 중에는 원본 + 핸들만 보여 주고 결과 파이프라인은 돌리지 않는다.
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
  }, [phase, adjustingCorners, geomKey, filterKey, renderResultToPreview]);

  async function runPipeline(isCancelled: () => boolean) {
    const src = sourceCanvasRef.current;
    if (!src) return;
    const geomChanged = appliedGeomKeyRef.current !== geomKey;
    const filterChanged = appliedFilterKeyRef.current !== filterKey;
    if (!geomChanged && !filterChanged && currentCanvasRef.current) {
      // 옵션 변경 없이 모서리 조정에서 돌아온 경우 — 기존 결과(손가락 지우기 포함)를 그대로 다시 표시
      renderResultToPreview(currentCanvasRef.current);
      return;
    }

    let base: HTMLCanvasElement;
    if (geomChanged) {
      if (geomKey === 'uvdoc') {
        // ② UVDoc 곡면 펴기 — 원본에 직접 적용 (앞에 4점 원근 보정을 넣지 않는다!)
        const session = uvdocSessionRef.current;
        if (!session) return;
        let canvas = uvdocResultRef.current;
        if (!canvas) {
          let pending = uvdocPendingRef.current;
          if (!pending) {
            setUvdocRunning(true);
            const runToken = sourceTokenRef.current;
            pending = dewarpWithUvdoc(src, session)
              .then((result) => {
                if (sourceTokenRef.current === runToken) {
                  uvdocResultRef.current = result.canvas;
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
            if (!isCancelled()) {
              setUvdocError('곡면 펴기 처리 중 문제가 발생했습니다. 다시 시도해 주세요.');
            }
            return;
          }
          canvas = outcome.result.canvas;
          if (!isCancelled()) {
            setMessage(
              `곡면 펴기 적용 완료 (UVDoc · WASM 추론 ${Math.round(outcome.result.inferenceMs)}ms · 전체 ${Math.round(outcome.result.elapsedMs)}ms). 이제 손가락 감지·제거 → 그림자 제거·스캔 필터 순서로 이어집니다.`,
            );
          }
        }
        if (isCancelled()) return;
        base = canvas;
      } else {
        base = perspectiveOn
          ? warpPerspective(src, corners, WORK_MAX_SIDE)
          : cloneCanvas(src);
      }
      if (isCancelled()) return;
      geomCanvasRef.current = base;
      appliedGeomKeyRef.current = geomKey;
      appliedFilterKeyRef.current = null;
      if (inpaintedRef.current) {
        inpaintedRef.current = false;
        setMessage('기하 보정 옵션이 바뀌어 손가락 지우기 결과가 초기화되었습니다.');
      }
      maskRef.current = null;
      setHasMask(false);
      setMaskPixelCount(0);
    } else {
      const geom = geomCanvasRef.current;
      if (!geom) return;
      base = geom;
    }

    // ④ 그림자 제거 · 스캔 필터 (손가락 지우기까지 반영된 컬러 기하 보정본에 적용)
    const filtered = applyScanFilter(base, { mode: filterMode, removeShadow });
    if (isCancelled()) return;
    appliedFilterKeyRef.current = filterKey;
    currentCanvasRef.current = filtered;
    renderResultToPreview(filtered);
  }

  const handleOpenCornerAdjust = () => {
    if (uvdocOnRef.current) return;
    if (adjustingCornersRef.current) return;
    cornerAdjustBackupRef.current = {
      corners: cornersRef.current,
      perspectiveOn: perspectiveOnRef.current,
    };
    adjustingCornersRef.current = true;
    setAdjustingCorners(true);
    setMessage(null);
    renderSourceToPreview();
  };

  const handleApplyCorners = () => {
    cornerAdjustBackupRef.current = null;
    adjustingCornersRef.current = false;
    setAdjustingCorners(false);
    // 핸들로 맞춘 모서리로 원근 보정을 적용한다 (꺼져 있었다면 켜진다)
    setPerspectiveOn(true);
  };

  const handleCancelCorners = () => {
    const backup = cornerAdjustBackupRef.current;
    cornerAdjustBackupRef.current = null;
    adjustingCornersRef.current = false;
    if (backup) {
      cornersRef.current = backup.corners;
      setCorners(backup.corners);
      setPerspectiveOn(backup.perspectiveOn);
    }
    setAdjustingCorners(false);
  };

  const handleResetCorners = () => {
    const resetCorners = autoCornersRef.current;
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
   *   UVDoc → 손가락 지우기 → 그림자 제거·스캔 필터를 다시 그린다.
   * - OFF / 다운로드 취소: 토글 자동 OFF, 기존 보정 상태(원근 · 모서리 · 그림자 · 필터)는 그대로 유지.
   */
  const handleToggleUvdoc = (next: boolean) => {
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
          ? '곡면 펴기 모델 다운로드를 취소했습니다. 기존 보정 설정은 그대로 유지됩니다.'
          : uvdocSessionRef.current
            ? '곡면 펴기(UVDoc)를 껐습니다. 4점 원근 보정으로 돌아가며 기존 설정은 그대로 유지됩니다.'
            : '곡면 펴기(UVDoc)를 껐습니다. 기존 보정 설정은 그대로 유지됩니다.',
      );
      return;
    }

    setUvdocError(null);
    uvdocOnRef.current = true;
    setUvdocOn(true);
    if (uvdocReadyRef.current && uvdocSessionRef.current) {
      setMessage('곡면 펴기(UVDoc)를 켰습니다. 4점 원근 보정은 자동으로 건너뜁니다.');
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
      phase: 'downloading',
    });
    setMessage(
      '곡면 펴기 모델을 준비하는 중… (첫 1회만 외부 CDN에서 31.7MB를 받아 브라우저에 저장합니다)',
    );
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
          setMessage('모델 준비 완료. 곡면 펴기를 자동으로 적용합니다…');
        }
      } catch (error) {
        if (controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError') {
          if (uvdocAbortRef.current === controller) {
            uvdocAbortRef.current = null;
            uvdocOnRef.current = false;
            setUvdocOn(false);
            setUvdocPreparing(false);
            setUvdocProgress(null);
            setMessage(
              '곡면 펴기 모델 다운로드를 취소했습니다. 기존 보정 설정은 그대로 유지됩니다.',
            );
          }
          return;
        }
        if (uvdocAbortRef.current !== controller) return;
        uvdocAbortRef.current = null;
        setUvdocPreparing(false);
        setUvdocProgress(null);
        setUvdocError(
          '곡면 펴기 모델을 준비하지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
        );
        setMessage('곡면 펴기 모델을 준비하지 못했습니다. 기존 보정 설정은 그대로 유지됩니다.');
      }
    })();
  };

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  // Esc 닫기 + 배경 스크롤 잠금
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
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
    setMaskPixelCount(count);
    setHasMask(count > 0);
    drawOverlayNow();
  };

  const handleOverlayPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (adjustingCornersRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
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
      event.currentTarget.setPointerCapture(event.pointerId);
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
      setMessage('이미지 픽셀을 읽지 못했습니다. 다시 시도해 주세요.');
      return;
    }
    const result = detectEdgeSkinMask(imageData, { borderRatio: 0.14 });
    if (result.pixelCount === 0) {
      maskRef.current = null;
      setHasMask(false);
      setMaskPixelCount(0);
      drawOverlayNow();
      setMessage('테두리에서 손가락을 찾지 못했습니다. 브러시 추가로 직접 칠해 주세요.');
      return;
    }
    maskRef.current = result.mask;
    setHasMask(true);
    setMaskPixelCount(result.pixelCount);
    drawOverlayNow();
    setMessage(
      `손가락 영역 ${result.pixelCount.toLocaleString()}px 을(를) 감지했습니다. 미리보기를 확인하고 브러시로 보정한 뒤 지워 주세요.`,
    );
  };

  const handleApplyInpaint = () => {
    // ③ 손가락 지우기 — 컬러 기하 보정본(④ 그림자 제거 · 스캔 필터 전)에 인페인팅한 뒤
    // ④ 그림자 제거 · 스캔 필터를 다시 입힌다.
    const geom = geomCanvasRef.current;
    const mask = maskRef.current;
    if (!geom || !mask) return;
    const cleaned = inpaintMask(geom, mask);
    geomCanvasRef.current = cleaned;
    inpaintedRef.current = true;
    maskRef.current = null;
    setHasMask(false);
    setMaskPixelCount(0);
    const filtered = applyScanFilter(cleaned, { mode: filterMode, removeShadow });
    currentCanvasRef.current = filtered;
    renderResultToPreview(filtered);
    setMessage('손가락 영역을 종이 배경으로 지웠습니다. 결과를 확인한 뒤 보정 결과 저장을 눌러 주세요.');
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
    maskRef.current = null;
    setHasMask(false);
    setMaskPixelCount(0);
    inpaintedRef.current = false;
    appliedGeomKeyRef.current = null;
    appliedFilterKeyRef.current = null;
    cornerAdjustBackupRef.current = null;
    adjustingCornersRef.current = false;
    setAdjustingCorners(false);
    const initial = autoCornersRef.current;
    cornersRef.current = initial;
    setCorners(initial);
    setPerspectiveOn(false);
    setRemoveShadow(false);
    setFilterMode('original');
    const original = cloneCanvas(src);
    geomCanvasRef.current = original;
    currentCanvasRef.current = original;
    renderResultToPreview(original);
    setMessage('원본 이미지로 되돌렸습니다.');
  };

  const handleSave = async () => {
    const current = currentCanvasRef.current;
    if (!current || saving) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        current.toBlob(resolve, 'image/jpeg', 0.92);
      });
      if (!blob) {
        setMessage('보정 결과를 저장하지 못했습니다. 다시 시도해 주세요.');
        return;
      }
      const baseName = source.file.name.replace(/\.[^.]+$/, '') || 'scan';
      const file = new File([blob], `${baseName}_보정.jpg`, { type: 'image/jpeg' });
      await onSave(file, source);
    } catch {
      setMessage('보정 결과를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="스캔 보정"
      data-testid="enhance-modal"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-sm sm:py-6"
    >
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:min-h-0 sm:max-h-[calc(100vh-3rem)] sm:rounded-3xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 md:px-6">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-slate-900 md:text-lg">
              <Sparkles className="h-4 w-4 text-blue-600" aria-hidden />
              스캔 보정 · 손가락 지우기
              <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200 sm:inline">
                온디바이스 · 0KB
              </span>
            </h2>
            <p className="mt-0.5 break-keep text-[11.5px] text-slate-500 md:text-xs">
              모든 처리는 브라우저 안에서만 이뤄지며 파일은 서버로 전송되지 않습니다.
            </p>
          </div>
          <button
            type="button"
            aria-label="보정 닫기"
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
            <p className="text-[13px]">이미지를 준비하는 중…</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden />
            <p className="text-[13px] font-medium text-slate-700">
              {loadError ?? '이미지를 준비하지 못했습니다.'}
            </p>
            <Button variant="secondary" size="sm" onClick={handleClose}>
              닫기
            </Button>
          </div>
        )}

        {phase === 'ready' && (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-6">
                {/* 미리보기 */}
                <div className="min-w-0">
                  <div
                    data-testid="enhance-stage"
                    data-detected={detection?.detected ? 'true' : 'false'}
                    data-confidence={detection ? detection.confidence.toFixed(3) : '0'}
                    data-adjusting-corners={adjustingCorners ? 'true' : 'false'}
                    data-uvdoc-on={uvdocOn ? 'true' : 'false'}
                    data-uvdoc-ready={uvdocReady ? 'true' : 'false'}
                    data-uvdoc-running={uvdocRunning ? 'true' : 'false'}
                    data-uvdoc-elapsed-ms={uvdocElapsedMs !== null ? String(uvdocElapsedMs) : ''}
                    data-uvdoc-infer-ms={uvdocInferMs !== null ? String(uvdocInferMs) : ''}
                    className="relative mx-auto w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-inner"
                    style={{
                      aspectRatio:
                        previewSize.width > 0 && previewSize.height > 0
                          ? `${previewSize.width} / ${previewSize.height}`
                          : '3 / 4',
                      maxWidth:
                        previewSize.width > 0 && previewSize.height > 0
                          ? `min(620px, calc((100vh - 300px) * ${(previewSize.width / previewSize.height).toFixed(4)}))`
                          : '620px',
                    }}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      data-testid="enhance-preview"
                      className="absolute inset-0 h-full w-full"
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      data-testid="enhance-overlay"
                      onPointerDown={handleOverlayPointerDown}
                      onPointerMove={handleOverlayPointerMove}
                      onPointerUp={handleOverlayPointerUp}
                      onPointerCancel={handleOverlayPointerUp}
                      className={cn(
                        'absolute inset-0 h-full w-full touch-none select-none',
                        adjustingCorners ? 'pointer-events-none' : 'cursor-crosshair',
                      )}
                    />
                    {adjustingCorners && (
                      <span className="pointer-events-none absolute left-2 top-2 z-20 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                        모서리 조정 중 · 원본 이미지
                      </span>
                    )}
                    {uvdocRunning && !adjustingCorners && (
                      <span
                        data-testid="uvdoc-running-badge"
                        className="pointer-events-none absolute left-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-indigo-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
                      >
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                        곡면 펴는 중… (브라우저 WASM)
                      </span>
                    )}
                    {adjustingCorners &&
                      CORNER_KEYS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          data-testid={`corner-handle-${key}`}
                          aria-label={`${CORNER_LABEL[key]} 모서리 맞추기`}
                          onPointerDown={handleCornerPointerDown(key)}
                          onPointerMove={handleCornerPointerMove}
                          onPointerUp={handleCornerPointerUp}
                          onPointerCancel={handleCornerPointerUp}
                          className="absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full border-2 border-blue-600 bg-white shadow-md shadow-blue-600/30 active:scale-110"
                          style={{
                            left: `${corners[key].x * 100}%`,
                            top: `${corners[key].y * 100}%`,
                          }}
                        >
                          <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden />
                        </button>
                      ))}
                  </div>
                  <div className="mx-auto mt-2 flex max-w-[620px] flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span data-testid="enhance-preview-meta">
                      {previewSize.width}×{previewSize.height}px ·{' '}
                      {adjustingCorners
                        ? '원본 이미지 · 모서리 조정'
                        : `${FILTER_LABEL[filterMode]}${removeShadow ? ' · 그림자 제거' : ''}${uvdocActive ? ' · 곡면 펴기 (UVDoc)' : perspectiveOn ? ' · 원근 보정' : ''}`}
                    </span>
                    <span className="inline-flex items-center gap-1 break-keep text-right">
                      <Info className="h-3 w-3 shrink-0" aria-hidden />
                      {adjustingCorners
                        ? '파란 핸들 4개를 문서 모서리에 맞춘 뒤 원근 보정 적용을 누르세요'
                        : '손가락은 붉은 마스크로 확인하고 브러시로 보정하세요'}
                    </span>
                  </div>
                </div>

                {/* 컨트롤 */}
                <div className="flex min-w-0 flex-col gap-3">
                  <section
                    data-testid="perspective-section"
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
                        <ScanLine className="h-4 w-4 text-blue-600" aria-hidden />
                        원근 보정
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          기울기 펴기
                        </span>
                      </h3>
                      <Switch
                        checked={perspectiveOn}
                        onChange={setPerspectiveOn}
                        testId="toggle-perspective"
                        label="원근 보정"
                        disabled={uvdocOn}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="break-keep text-[11.5px] text-slate-500">
                        자동 감지{' '}
                        {detection?.detected
                          ? `신뢰도 ${Math.round((detection.confidence ?? 0) * 100)}%`
                          : '실패 — 기본 영역'}
                      </p>
                      <span className="shrink-0 text-[11px] font-medium text-slate-400">
                        4점 원근 변환
                      </span>
                    </div>
                    {uvdocOn ? (
                      <p
                        data-testid="uvdoc-bypass-notice"
                        className="mt-2.5 break-keep rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-indigo-700 ring-1 ring-indigo-200"
                      >
                        UVDoc 사용 중 — 자동 크롭·원근 포함. 4점 원근 보정과 모서리 다시 맞추기는 자동으로
                        건너뜁니다.
                      </p>
                    ) : adjustingCorners ? (
                      <div className="mt-2.5 space-y-2">
                        <p className="break-keep rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-blue-700 ring-1 ring-blue-200">
                          원본 이미지 위의 파란 핸들 4개를 문서 모서리에 맞춘 뒤 적용하세요. 취소하면
                          변경한 모서리가 되돌아갑니다.
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            data-testid="corner-apply"
                            onClick={handleApplyCorners}
                            icon={<Check className="h-3.5 w-3.5" aria-hidden />}
                          >
                            원근 보정 적용
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            data-testid="corner-cancel"
                            onClick={handleCancelCorners}
                          >
                            취소
                          </Button>
                          <button
                            type="button"
                            data-testid="corner-reset"
                            onClick={handleResetCorners}
                            className="ml-auto text-[11px] font-semibold text-blue-600 hover:underline"
                          >
                            모서리 초기화
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Button
                          variant="soft"
                          size="sm"
                          data-testid="corner-adjust-open"
                          onClick={handleOpenCornerAdjust}
                          icon={<Crop className="h-3.5 w-3.5" aria-hidden />}
                        >
                          모서리 다시 맞추기
                        </Button>
                        <p className="min-w-0 flex-1 basis-40 break-keep text-[11px] leading-snug text-slate-500">
                          자동 감지가 어긋났다면 원본 위에서 모서리를 직접 조정합니다.
                        </p>
                      </div>
                    )}
                    {!uvdocOn && !adjustingCorners && detection && !detection.detected && (
                      <p
                        data-testid="detect-hint"
                        className="mt-1.5 break-keep rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-amber-700 ring-1 ring-amber-200"
                      >
                        문서 모서리를 자동으로 찾지 못했습니다. 모서리 다시 맞추기를 눌러 파란 핸들
                        4개를 문서 영역에 맞춰 주세요.
                      </p>
                    )}
                  </section>

                  <section
                    data-testid="uvdoc-section"
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-800">
                        <BookOpen className="h-4 w-4 text-indigo-600" aria-hidden />
                        곡면 펴기
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
                          UVDoc · 30MB
                        </span>
                      </h3>
                      <Switch
                        checked={uvdocOn}
                        onChange={handleToggleUvdoc}
                        testId="toggle-uvdoc"
                        label="곡면 펴기 (UVDoc)"
                      />
                    </div>
                    <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
                      책처럼 휘어진 글줄과 페이지 영역을 한 번에 폅니다. 첫 1회만 외부 CDN에서 31.7MB
                      모델을 받아 브라우저에 저장합니다.
                    </p>

                    {uvdocPreparing && uvdocProgress && (
                      <div className="mt-2.5 space-y-1.5">
                        <ModelProgressBar
                          percent={uvdocProgress.percent}
                          loadedBytes={uvdocProgress.loadedBytes}
                          totalBytes={uvdocProgress.totalBytes || UVDOC_MODEL_SIZE_BYTES}
                          phase={uvdocProgress.phase}
                          onCancel={() => handleToggleUvdoc(false)}
                        />
                        <p className="break-keep text-[11px] leading-snug text-slate-500">
                          모델 준비가 끝나면{' '}
                          <strong className="font-semibold text-slate-600">
                            UVDoc → 손가락 지우기 → 그림자 제거·스캔 필터
                          </strong>{' '}
                          순서로 자동 적용됩니다. 취소하면 기존 보정 상태가 그대로 유지됩니다.
                        </p>
                      </div>
                    )}

                    {uvdocError && (
                      <div
                        data-testid="uvdoc-error"
                        role="alert"
                        className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-red-700"
                      >
                        <p className="flex items-start gap-1.5 break-keep font-medium">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span>{uvdocError}</span>
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Button
                            variant="soft"
                            size="sm"
                            data-testid="uvdoc-retry"
                            onClick={() => handleToggleUvdoc(true)}
                            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />}
                          >
                            다시 시도
                          </Button>
                          <span className="break-keep text-[11px] text-red-600/80">
                            토글을 끄면 기존 보정 설정으로 그대로 돌아갑니다.
                          </span>
                        </div>
                      </div>
                    )}

                    {uvdocActive ? (
                      <p
                        data-testid="uvdoc-status"
                        className="mt-2.5 break-keep rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-indigo-700 ring-1 ring-indigo-200"
                      >
                        {uvdocRunning
                          ? '곡면 펴는 중… (브라우저 WASM 추론 · 자동 크롭·원근 포함)'
                          : uvdocInferMs !== null
                            ? `곡면 펴기 적용 완료 · WASM 추론 ${uvdocInferMs}ms · 전체 ${uvdocElapsedMs}ms (자동 크롭·원근 포함)`
                            : 'UVDoc 사용 중 — 자동 크롭·원근 포함'}
                      </p>
                    ) : (
                      !uvdocPreparing &&
                      !uvdocError &&
                      uvdocReady && (
                        <p data-testid="uvdoc-status" className="mt-2 text-[11px] text-slate-500">
                          모델 준비 완료 · 다시 켜면 즉시 적용됩니다.
                        </p>
                      )
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
                        <SlidersHorizontal className="h-4 w-4 text-blue-600" aria-hidden />
                        그림자 제거 · 스캔 필터
                      </h3>
                      <Switch
                        checked={removeShadow}
                        onChange={setRemoveShadow}
                        testId="toggle-shadow"
                        label="그림자 제거"
                      />
                    </div>
                    <div
                      className="mt-2.5 grid grid-cols-4 gap-1.5"
                      role="group"
                      aria-label="스캔 필터"
                    >
                      {FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.mode}
                          type="button"
                          data-testid={`filter-${option.mode}`}
                          aria-pressed={filterMode === option.mode}
                          onClick={() => setFilterMode(option.mode)}
                          className={cn(
                            'h-8 rounded-lg border text-[12px] font-semibold transition-colors',
                            filterMode === option.mode
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700',
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
                      배경 나눗셈으로 어두운 그림자와 조명 차이를 펴고, 컬러 모드에서는 도장 · 빨간
                      글씨의 색 비율을 유지합니다.
                    </p>
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                    <h3 className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-800">
                      <Hand className="h-4 w-4 text-rose-500" aria-hidden />
                      손가락 지우기
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                        0KB 자동 감지
                      </span>
                    </h3>
                    <Button
                      variant="soft"
                      size="sm"
                      block
                      className="mt-2.5"
                      data-testid="finger-auto-detect"
                      onClick={handleAutoDetectFinger}
                      icon={<Wand2 className="h-3.5 w-3.5" aria-hidden />}
                    >
                      손가락 자동 감지 (0KB)
                    </Button>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="brush-add"
                        aria-pressed={brushMode === 'add'}
                        onClick={() => setBrushMode('add')}
                        className={cn(
                          'inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border text-[12px] font-semibold transition-colors',
                          brushMode === 'add'
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200',
                        )}
                      >
                        <Brush className="h-3.5 w-3.5" aria-hidden />
                        브러시 추가
                      </button>
                      <button
                        type="button"
                        data-testid="brush-erase"
                        aria-pressed={brushMode === 'erase'}
                        onClick={() => setBrushMode('erase')}
                        className={cn(
                          'inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border text-[12px] font-semibold transition-colors',
                          brushMode === 'erase'
                            ? 'border-slate-400 bg-slate-100 text-slate-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                        )}
                      >
                        <Eraser className="h-3.5 w-3.5" aria-hidden />
                        지우개
                      </button>
                    </div>
                    <label className="mt-2.5 flex items-center gap-2 text-[11.5px] font-semibold text-slate-600">
                      <span className="w-[68px] shrink-0 whitespace-nowrap">브러시 크기</span>
                      <input
                        type="range"
                        min={10}
                        max={80}
                        step={2}
                        value={brushSize}
                        data-testid="brush-size"
                        onChange={(event) => setBrushSize(Number(event.target.value))}
                        className="h-1.5 min-w-0 flex-1 accent-rose-500"
                      />
                      <span className="w-8 shrink-0 text-right tabular-nums text-slate-500">
                        {brushSize}px
                      </span>
                    </label>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200">
                      <span
                        data-testid="finger-mask-count"
                        className="text-[11.5px] font-semibold text-slate-600"
                      >
                        {maskPixelCount > 0
                          ? `선택된 영역 ${maskPixelCount.toLocaleString()} px`
                          : '선택된 영역 없음'}
                      </span>
                      <Button
                        variant="primary"
                        size="sm"
                        data-testid="finger-apply"
                        disabled={!hasMask || maskPixelCount === 0}
                        onClick={handleApplyInpaint}
                        icon={<Eraser className="h-3.5 w-3.5" aria-hidden />}
                      >
                        선택 영역 지우기
                      </Button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        data-testid="enhance-reset"
                        onClick={handleResetOriginal}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        원본 되돌리기
                      </button>
                      <p className="break-keep text-[10.5px] leading-snug text-slate-400">
                        손가락 아래 완전히 가려진 글자는 복원되지 않습니다
                      </p>
                    </div>
                  </section>
                </div>
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 md:px-6">
              <p
                data-testid="enhance-message"
                role="status"
                className="min-w-0 flex-1 basis-full break-keep text-[12px] font-medium text-slate-600 sm:basis-0"
              >
                {message ??
                  (source.mode === 'new'
                    ? '촬영한 문서를 보정한 뒤 저장하면 파일 목록에 새 페이지로 추가됩니다.'
                    : '보정한 결과로 기존 이미지를 바꿉니다.')}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="enhance-cancel"
                  onClick={handleClose}
                >
                  취소
                </Button>
                <Button
                  size="sm"
                  data-testid="enhance-save"
                  loading={saving}
                  onClick={() => void handleSave()}
                  icon={<Check className="h-4 w-4" aria-hidden />}
                >
                  보정 결과 저장
                </Button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
