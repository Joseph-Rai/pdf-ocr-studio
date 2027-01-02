import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, FileImage, Loader2, ScanLine, ShieldAlert, X } from 'lucide-react';
import {
  detectDocumentCorners,
  type CornerDetectionResult,
  type DocCorners,
} from '../../utils/docScan';
import {
  detectCornersWithDocAligner,
  isDocAlignerSessionReady,
  loadDocAlignerSession,
  DOCALIGNER_MODEL_SIZE_BYTES,
} from '../../utils/docAligner';
import {
  CornerSmoother,
  type CornerSmootherInput,
  type SmootherSnapshot,
} from '../../utils/cornerSmoother';
import type { ModelProgress } from '../../utils/modelLoader';
import { useModalHistoryBack } from '../../hooks/useModalHistoryBack';
import {
  buildCameraConstraints,
  CAMERA_QUALITY_OPTIONS,
  FALLBACK_CAMERA_CONSTRAINTS,
  readStoredCameraQuality,
  storeCameraQuality,
  type CameraQuality,
} from '../../utils/cameraQuality';
import ModelProgressBar from './ModelProgressBar';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { cn } from '../../utils/cn';

export interface CapturedScan {
  file: File;
  /** 마지막 프레임에서 감지된 문서 모서리(정규화 0~1). 미감지면 null */
  corners: DocCorners | null;
  cornersDetected: boolean;
  confidence: number;
  /** 촬영 순간 `<video>` 프레임의 종횡비(width / height) — 촬영본은 같은 프레임을 그대로 캡처해 비율이 항상 같다 */
  previewAspect?: number;
  /** 수동 · 자동 촬영으로 추가된 페이지인지 (연속 촬영 모드에서는 수동 · 자동 모두 모달을 유지한다) */
  auto?: boolean;
}

interface ScanCameraModalProps {
  onClose: () => void;
  onCaptured: (capture: CapturedScan) => void;
  /** 카메라를 쓸 수 없을 때 파일 선택으로 넘긴다 */
  onPickFile: () => void;
}

type CameraStatus = 'starting' | 'live' | 'error';
type AiState = 'loading' | 'ready' | 'fallback';
type GuideSource = 'basic' | 'ai';
type AutoState = 'off' | 'idle' | 'armed' | 'charging' | 'cooldown' | 'rearm';

interface CameraErrorInfo {
  title: string;
  detail: string;
}

const DETECT_INTERVAL_MS = 150;
const DETECTION_MAX_SIDE = 320;
/** 화면 변화 점수용 블록 그리드 (320px 감지 프레임 기준) */
const FRAME_GRID_W = 16;
const FRAME_GRID_H = 12;
/** 블록 평균 밝기가 이 값(0~255) 이상 바뀌면 "바뀐 블록"으로 센다 */
const FRAME_CELL_DELTA = 18;
/** 자동 촬영 후 재장전에 필요한 화면 변화 점수 (CornerSmoother rearmShift 와 동일) */
const AUTO_REARM_SHIFT = 0.06;
const AUTO_COOLDOWN_MS = 1500;
/** 원형 진행 게이지 (r=46 · viewBox 100) */
const GAUGE_RADIUS = 46;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

function describeCameraError(error: unknown): CameraErrorInfo {
  const name = error instanceof DOMException ? error.name : (error as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return {
      title: i18n.t('scan.camera.errDeniedTitle'),
      detail: i18n.t('scan.camera.errDeniedBody'),
    };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return {
      title: i18n.t('scan.camera.errNotFoundTitle'),
      detail: i18n.t('scan.camera.errNotFoundBody'),
    };
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return {
      title: i18n.t('scan.camera.errUnavailableTitle'),
      detail: i18n.t('scan.camera.errUnavailableBody'),
    };
  }
  return {
    title: i18n.t('scan.camera.errStartTitle'),
    detail: i18n.t('scan.camera.errStartBody'),
  };
}

function scanTimestamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** 감지 프레임을 16×12 블록 평균 밝기 그리드로 요약 (촬영 시점과의 화면 변화 측정용) */
function computeFrameGrid(imageData: ImageData): Float32Array {
  const { width, height, data } = imageData;
  const grid = new Float32Array(FRAME_GRID_W * FRAME_GRID_H);
  for (let gy = 0; gy < FRAME_GRID_H; gy += 1) {
    const y0 = Math.floor((gy * height) / FRAME_GRID_H);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / FRAME_GRID_H));
    for (let gx = 0; gx < FRAME_GRID_W; gx += 1) {
      const x0 = Math.floor((gx * width) / FRAME_GRID_W);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / FRAME_GRID_W));
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 1) {
        let idx = (y * width + x0) * 4;
        for (let x = x0; x < x1; x += 1, idx += 4) {
          sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          n += 1;
        }
      }
      grid[gy * FRAME_GRID_W + gx] = n > 0 ? sum / n : 0;
    }
  }
  return grid;
}

/** 촬영 시점 그리드와 비교해 "바뀐 블록 비율" (0~1) 을 돌려준다 — 작은 흔들림에는 0에 가깝다 */
function compareFrameGrid(current: Float32Array, captured: Float32Array): number {
  let changed = 0;
  for (let i = 0; i < current.length; i += 1) {
    if (Math.abs(current[i] - captured[i]) >= FRAME_CELL_DELTA) changed += 1;
  }
  return changed / Math.max(1, current.length);
}

/**
 * `<video>` 의 현재 프레임을 `videoWidth × videoHeight` 원본 해상도 그대로 캡처해
 * 고품질 JPEG(`0.95`) 으로 만든다. 프리뷰와 촬영본이 같은 프레임이라 화각 · 비율이 100% 일치한다.
 */
function captureVideoFrame(video: HTMLVideoElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (video.videoWidth === 0 || video.videoHeight === 0) {
      resolve(null);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      resolve(null);
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        resolve(blob && blob.size > 0 ? blob : null);
      },
      'image/jpeg',
      0.95,
    );
  });
}

/**
 * 실시간 문서 가이드 카메라 모달.
 *
 * - **단일 고해상도 `<video>` 스트림** — `getUserMedia` 를 화질 3단계(`1080p` / `2K`(기본) / `4K`,
 *   `utils/cameraQuality.ts`)의 `ideal` 제약으로 처음부터 열고, 셔터 순간에는 `ImageCapture.takePhoto()` 없이
 *   그 `<video>` 현재 프레임을 `videoWidth × videoHeight` 그대로 캡처한다. 프리뷰와 촬영본이 **같은 프레임**이라
 *   화각 · 비율이 구조적으로 100% 일치한다(WYSIWYG · `cornerSource: 'preview'`). 실시간 가이드 검출은 기존
 *   150ms · 최대 320px 저해상도 프레임을 그대로 쓴다. `OverconstrainedError` 가 나면 `{ facingMode: 'environment' }`
 *   로 폴백해 카메라 오픈이 실패하지 않게 한다. 모달 안 화질 칩으로 스트림을 재시작할 수 있고, 실제 열린 해상도
 *   (`videoWidth × videoHeight`)를 배지로 표시한다.
 * - 카메라가 열리면 **경량 테두리 인식(DocAligner lcnet100 · CDN 지연 로딩)** 을 백그라운드로 준비하고,
 *   준비되는 동안 · 실패/오프라인일 때는 기존 0KB `detectDocumentCorners()` 로 자동 폴백한다.
 * - 150ms 주기로 저해상도 프레임을 검출해 **EMA 스무딩(`CornerSmoother`)** 된 4모서리로 투명
 *   `<canvas>` 오버레이에 부드러운 반투명 에메랄드 다각형 + 4코너 포인트를 그린다.
 *   검출이 1~2프레임 끊겨도 유지(히스테리시스)하고 크게 바뀌면 리셋한다.
 * - **자동 촬영 토글**(기본 OFF · 메모리 상태): ON 이면 4모서리가 안정(신뢰도 이상 · 이동량 2% 이하)된
 *   상태를 2초 연속 유지할 때 원형 진행 게이지가 차오르고 자동으로 촬영해 페이지를 추가한다.
 *   촬영 직후 1.5초 쿨다운 + 화면(모서리 또는 프레임)이 일정량 바뀌어야 재장전되어 같은 화면을
 *   중복 촬영하지 않는다.
 * - **연속 촬영(수동 · 자동 공통)**: 수동 셔터도 자동 촬영과 똑같이 스트림과 모달을 유지한 채 페이지를
 *   추가하고, 0.15초 촬영 플래시 · `N장 촬영됨 ✓ · 다음 페이지를 비추세요` 토스트(2.6초) ·
 *   하단 `N장 촬영됨 · 완료` 버튼으로 누적 장수를 즉시 알린다(수동 촬영도 `markCaptured()` 로 자동 촬영의
 *   중복 촬영을 막는다). 쌓인 장수는 `완료` · 닫기 · Esc 로 모달을 닫을 때 한꺼번에 일괄 보정된다.
 * - 촬영본(수동 · 자동)의 무거운 일괄 보정은 카메라가 열려 있는 동안 시작하지 않고(감지 루프와 경합 방지)
 *   이 모달을 닫는 시점(`완료` · 닫기 · Esc · 파일 선택 전환)에 한꺼번에 시작된다.
 * - 닫거나 언마운트될 때 `track.stop()` 으로 스트림을 반드시 해제한다.
 * - 모바일 뒤로가기(`popstate`)는 `useModalHistoryBack` 이 가로채 모달만 닫는다(현재 라우트 유지).
 */
export default function ScanCameraModal({
  onClose,
  onCaptured,
  onPickFile,
}: ScanCameraModalProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [errorInfo, setErrorInfo] = useState<CameraErrorInfo | null>(null);
  const [aspect, setAspect] = useState<number>(16 / 9);
  const [capturing, setCapturing] = useState(false);
  const [snapshot, setSnapshot] = useState<SmootherSnapshot | null>(null);
  const [guideSource, setGuideSource] = useState<GuideSource>('basic');
  const [aiState, setAiState] = useState<AiState>(() =>
    isDocAlignerSessionReady() ? 'ready' : 'loading',
  );
  const [aiProgress, setAiProgress] = useState<ModelProgress | null>(null);
  const [autoCapture, setAutoCapture] = useState(false);
  /** 수동 + 자동 통합 누적 촬영 장수 */
  const [capturedCount, setCapturedCount] = useState(0);
  /** 촬영 직후 토스트에 보여 줄 누적 장수 (2.6초 뒤 사라짐) */
  const [captureToast, setCaptureToast] = useState<number | null>(null);
  /** 촬영마다 증가 → 플래시 오버레이를 다시 마운트해 0.15초 애니메이션을 재생한다 */
  const [flashKey, setFlashKey] = useState(0);
  /** 마지막 촬영 경로 — 항상 video-frame: `<video>` 현재 프레임을 원본 해상도 그대로 캡처 (진단 · 검증용 속성) */
  const [captureSource, setCaptureSource] = useState<'video-frame' | null>(null);
  /** 카메라 화질 선택 — 기본 2K, localStorage 에 기기별로 유지 */
  const [quality, setQuality] = useState<CameraQuality>(() => readStoredCameraQuality());
  /** getUserMedia 로 실제 열린 `<video>` 해상도 (모달 안 배지 표시용) */
  const [resolution, setResolution] = useState<{ width: number; height: number } | null>(null);
  const capturedCountRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const smootherRef = useRef<CornerSmoother | null>(null);
  if (!smootherRef.current) {
    smootherRef.current = new CornerSmoother({
      rearmShift: AUTO_REARM_SHIFT,
      cooldownMs: AUTO_COOLDOWN_MS,
    });
  }
  const snapshotRef = useRef<SmootherSnapshot | null>(null);
  const lastGuideRef = useRef<{ corners: DocCorners; confidence: number } | null>(null);
  const sourceRef = useRef<GuideSource>('basic');
  const autoRef = useRef(false);
  const capturingRef = useRef(false);
  const frameGridRef = useRef<Float32Array | null>(null);
  const capturedGridRef = useRef<Float32Array | null>(null);
  const onCapturedRef = useRef(onCaptured);
  onCapturedRef.current = onCaptured;

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const drawOverlay = useCallback((corners: DocCorners | null) => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!corners) return;
    const points = [corners.tl, corners.tr, corners.br, corners.bl].map((point) => ({
      x: point.x * width,
      y: point.y * height,
    }));
    const lineWidth = Math.max(3, Math.round(width * 0.004));
    // 모서리가 살짝 둥근 부드러운 다각형
    const radius = Math.min(Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) * 0.035, width * 0.03);
    ctx.beginPath();
    ctx.moveTo((points[3].x + points[0].x) / 2, (points[3].y + points[0].y) / 2);
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[(i + 3) % points.length];
      const cur = points[i];
      const next = points[(i + 1) % points.length];
      const inX = cur.x + (prev.x - cur.x) * Math.min(0.5, radius / Math.max(1, Math.hypot(prev.x - cur.x, prev.y - cur.y)));
      const inY = cur.y + (prev.y - cur.y) * Math.min(0.5, radius / Math.max(1, Math.hypot(prev.x - cur.x, prev.y - cur.y)));
      const outX = cur.x + (next.x - cur.x) * Math.min(0.5, radius / Math.max(1, Math.hypot(next.x - cur.x, next.y - cur.y)));
      const outY = cur.y + (next.y - cur.y) * Math.min(0.5, radius / Math.max(1, Math.hypot(next.x - cur.x, next.y - cur.y)));
      ctx.lineTo(inX, inY);
      ctx.quadraticCurveTo(cur.x, cur.y, outX, outY);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.95)';
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // 4 모서리 포인트
    const pointRadius = Math.max(8, Math.round(width * 0.011));
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, pointRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = Math.max(2, lineWidth * 0.75);
      ctx.strokeStyle = '#059669';
      ctx.stroke();
    }
  }, []);

  /** 자동 · 수동 공용 연속 촬영. 스트림과 모달을 유지한 채 페이지만 추가한다. */
  const performCapture = useCallback((auto: boolean) => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || capturingRef.current) return;
    capturingRef.current = true;
    setCapturing(true);
    // 수동 · 자동 모두 촬영 직후 쿨다운 · 재장전 게이트를 걸어 같은 화면을 중복 자동 촬영하지 않는다.
    smootherRef.current?.markCaptured(performance.now());
    capturedGridRef.current = frameGridRef.current ? new Float32Array(frameGridRef.current) : null;
    const detected = lastGuideRef.current;
    // 촬영본은 이 `<video>` 프레임을 그대로 캡처하므로 프리뷰와 종횡비가 항상 같다 —
    // `cameraScan` 의 `resolveCaptureCorners` 가 재검출 · 역매핑 없이 가이드 모서리를 그대로 쓴다.
    const previewAspect =
      video.videoWidth > 0 && video.videoHeight > 0
        ? video.videoWidth / video.videoHeight
        : undefined;

    const finish = (blob: Blob | null) => {
      capturingRef.current = false;
      setCapturing(false);
      if (!blob) {
        setErrorInfo({
          title: i18n.t('scan.camera.errCaptureTitle'),
          detail: i18n.t('scan.camera.errCaptureBody'),
        });
        setStatus('error');
        return;
      }
      const file = new File([blob], `camera-scan-${scanTimestamp()}.jpg`, {
        type: 'image/jpeg',
      });
      // 수동 · 자동 공통: 0.15초 플래시 + 누적 장수 토스트 · 하단 완료 배지 갱신
      const nextCount = capturedCountRef.current + 1;
      capturedCountRef.current = nextCount;
      setCapturedCount(nextCount);
      setFlashKey((key) => key + 1);
      setCaptureToast(nextCount);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setCaptureToast(null);
      }, 2600);
      onCapturedRef.current({
        file,
        corners: detected?.corners ?? null,
        cornersDetected: Boolean(detected),
        confidence: detected?.confidence ?? 0,
        previewAspect,
        auto,
      });
    };

    void (async () => {
      // 검출용 저해상도 프레임이 아니라 `<video>` 원본 해상도(videoWidth × videoHeight) 그대로 캡처한다.
      // `ImageCapture.takePhoto()` 는 쓰지 않는다 — 프리뷰와 화각 · 비율이 달라지는 원인을 없앤다.
      const currentVideo = videoRef.current;
      if (!currentVideo || currentVideo.videoWidth === 0) {
        finish(null);
        return;
      }
      setCaptureSource('video-frame');
      const blob = await captureVideoFrame(currentVideo);
      finish(blob);
    })();
  }, []);

  /** 감지 1프레임 — AI(준비 시) 또는 0KB 폴백 → EMA 스무딩 → 오버레이 → 자동 촬영 판정 */
  const runDetectionFrame = useCallback(async () => {
    const video = videoRef.current;
    const overlay = overlayRef.current;
    if (!video || !overlay || video.readyState < 2 || video.videoWidth === 0) return;
    if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
    }
    const scale = Math.min(1, DETECTION_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const dw = Math.max(8, Math.round(video.videoWidth * scale));
    const dh = Math.max(8, Math.round(video.videoHeight * scale));
    let canvas = detectionCanvasRef.current;
    if (!canvas || canvas.width !== dw || canvas.height !== dh) {
      canvas = document.createElement('canvas');
      canvas.width = dw;
      canvas.height = dh;
      detectionCanvasRef.current = canvas;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, dw, dh);
    const imageData = ctx.getImageData(0, 0, dw, dh);
    frameGridRef.current = computeFrameGrid(imageData);
    const frameShift = capturedGridRef.current && frameGridRef.current
      ? compareFrameGrid(frameGridRef.current, capturedGridRef.current)
      : 0;

    let detection: CornerSmootherInput | null = null;
    let source: GuideSource = 'basic';
    if (isDocAlignerSessionReady()) {
      try {
        const ai = await detectCornersWithDocAligner(canvas);
        source = 'ai';
        if (ai) {
          detection = {
            corners: ai.corners,
            confidence: ai.confidence,
            cornerConfidences: ai.cornerConfidences,
          };
        }
      } catch {
        // 추론 오류 → 아래 0KB 방식으로 폴백한다.
        source = 'basic';
      }
    }
    if (source === 'basic' || !detection) {
      // AI 미준비 · 추론 오류 · AI 가 못 찾은 프레임 → 0KB 폴백(밝은 종이 마스크 → 범용 에지 · 사각형).
      // 안내 문구(guideSource)는 AI 세션이 준비돼 있으면 그대로 'ai' 로 둔다(정밀 인식 모드 표시 유지).
      let basic: CornerDetectionResult | null = null;
      try {
        basic = detectDocumentCorners(imageData);
      } catch {
        basic = null;
      }
      if (basic) {
        detection = { corners: basic.corners, confidence: basic.confidence };
      }
    }
    if (sourceRef.current !== source) {
      sourceRef.current = source;
      setGuideSource(source);
    }

    const smoother = smootherRef.current;
    if (!smoother) return;
    const now = performance.now();
    const snap = smoother.update(detection, now, frameShift);
    snapshotRef.current = snap;
    setSnapshot(snap);
    drawOverlay(snap.visible ? snap.corners : null);
    lastGuideRef.current =
      snap.visible && snap.corners ? { corners: snap.corners, confidence: snap.confidence } : null;

    // 자동 촬영 — 안정 유지(2초) + 게이트 통과 시에만 1회 발동
    if (autoRef.current && snap.ready && snap.armed && !capturingRef.current) {
      performCapture(true);
    }
  }, [drawOverlay, performCapture]);

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [onClose, stopStream]);

  // 모바일 뒤로가기(popstate) → 모달만 닫고 `/upload`(2단계)에 그대로 머문다.
  // handleClose 로 닫히므로 스트림 해제 + 모아 둔 pendingScanIdsRef 일괄 보정도 그대로 실행된다.
  useModalHistoryBack(handleClose);

  // 언마운트 시 토스트 타이머 정리
  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    },
    [],
  );

  const handlePickFile = () => {
    stopStream();
    onPickFile();
  };

  /** 화질 칩 변경 — 선택을 저장하고 스트림을 새 제약으로 재시작한다(이전 트랙은 effect 정리에서 stop). */
  const handleQualitySelect = (next: CameraQuality) => {
    if (next === quality || capturingRef.current) return;
    storeCameraQuality(next);
    setQuality(next);
  };

  // 카메라 시작 · 화질 변경 · 언마운트 시 스트림 해제
  useEffect(() => {
    let cancelled = false;
    // 화질이 바뀌면 새 스트림을 여는 동안 이전 프레임 기준의 가이드 · 해상도 표시를 비운다.
    setStatus('starting');
    setResolution(null);
    snapshotRef.current = null;
    lastGuideRef.current = null;
    setSnapshot(null);
    smootherRef.current?.reset();
    drawOverlay(null);
    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (cancelled) return;
        setStatus('error');
        setErrorInfo({
          title: i18n.t('scan.camera.errUnavailableTitle'),
          detail: i18n.t('scan.camera.errUnsupportedBody'),
        });
        return;
      }
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        if (cancelled) return;
        setStatus('error');
        setErrorInfo({
          title: i18n.t('scan.camera.errHttpsTitle'),
          detail: i18n.t('scan.camera.errHttpsBody'),
        });
        return;
      }
      try {
        let stream: MediaStream;
        try {
          // 선택한 화질의 `ideal` 제약 — 기기가 지원하지 않으면 브라우저가 가능한 해상도로 협상한다.
          stream = await navigator.mediaDevices.getUserMedia({
            video: buildCameraConstraints(quality),
            audio: false,
          });
        } catch (error) {
          const name = (error as { name?: string } | null)?.name;
          if (
            name === 'OverconstrainedError' ||
            name === 'ConstraintNotSatisfiedError' ||
            name === 'TypeError'
          ) {
            // 해상도 제약을 만족하지 못해도 카메라 오픈 자체는 실패하지 않게 최소 제약으로 재시도한다.
            stream = await navigator.mediaDevices.getUserMedia({
              video: FALLBACK_CAMERA_CONSTRAINTS,
              audio: false,
            });
          } else {
            throw error;
          }
        }
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // 자동 재생이 거부되면 사용자가 다시 누를 수 있게 둔다.
          }
        }
        if (!cancelled) {
          if (video && video.videoWidth > 0 && video.videoHeight > 0) {
            setResolution({ width: video.videoWidth, height: video.videoHeight });
          }
          setStatus('live');
        }
      } catch (error) {
        if (cancelled) return;
        setStatus('error');
        setErrorInfo(describeCameraError(error));
      }
    };
    void start();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [quality, stopStream, drawOverlay]);

  // 경량 테두리 인식(DocAligner) 지연 로딩 — 카메라를 열면 백그라운드로 준비한다.
  // 모달을 닫아도 다운로드는 이어서 다음에 카메라를 열 때 즉시 재사용한다(모듈 캐시 · Cache API).
  useEffect(() => {
    let active = true;
    if (isDocAlignerSessionReady()) {
      setAiState('ready');
      setAiProgress(null);
      return;
    }
    setAiState('loading');
    setAiProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: DOCALIGNER_MODEL_SIZE_BYTES,
      phase: 'downloading',
    });
    loadDocAlignerSession((progress) => {
      if (active) setAiProgress(progress);
    })
      .then(() => {
        if (!active) return;
        setAiState('ready');
        setAiProgress(null);
      })
      .catch(() => {
        if (!active) return;
        setAiState('fallback');
        setAiProgress(null);
      });
    return () => {
      active = false;
    };
  }, []);

  // 실시간 감지 루프 (감지가 끝난 뒤 150ms 간격으로 다음 프레임 — 겹침 방지)
  useEffect(() => {
    if (status !== 'live') return;
    let cancelled = false;
    let timer: number | null = null;
    const tick = async () => {
      if (cancelled) return;
      const started = performance.now();
      try {
        await runDetectionFrame();
      } catch {
        // 프레임 처리 오류가 루프를 멈추지 않게 한다.
      }
      if (cancelled) return;
      const elapsed = performance.now() - started;
      timer = window.setTimeout(() => {
        void tick();
      }, Math.max(0, DETECT_INTERVAL_MS - elapsed));
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [status, runDetectionFrame]);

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
    };
  }, [handleClose]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    const overlay = overlayRef.current;
    if (!video || !overlay) return;
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      setAspect(video.videoWidth / video.videoHeight);
      setResolution({ width: video.videoWidth, height: video.videoHeight });
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
      drawOverlay(snapshotRef.current?.visible ? snapshotRef.current.corners : null);
    }
  };

  const handleShutter = () => {
    if (status !== 'live' || capturingRef.current) return;
    performCapture(false);
  };

  const handleToggleAuto = () => {
    const next = !autoRef.current;
    autoRef.current = next;
    setAutoCapture(next);
    if (next) {
      // 막 켰을 때는 안정 타이머를 0 에서 다시 시작한다 (이전 상태의 진행률이 남지 않게).
      smootherRef.current?.resetStability();
      setSnapshot((prev) =>
        prev ? { ...prev, stableMs: 0, progress: 0, ready: false, frameStable: false } : prev,
      );
    }
  };

  const progress = snapshot?.progress ?? 0;
  const progressText = progress.toFixed(3);
  const detected = Boolean(snapshot?.visible);
  const resolutionText = resolution ? `${resolution.width}×${resolution.height}` : '—';
  let autoState: AutoState = 'idle';
  if (!autoCapture) {
    autoState = 'off';
  } else if (status === 'live' && snapshot) {
    if (snapshot.cooldownRemainingMs > 0) autoState = 'cooldown';
    else if (snapshot.awaitingRearm) autoState = 'rearm';
    else if (snapshot.progress > 0) autoState = 'charging';
    else if (detected) autoState = 'armed';
  }
  const cooldownFraction =
    snapshot && snapshot.cooldownRemainingMs > 0
      ? 1 - snapshot.cooldownRemainingMs / AUTO_COOLDOWN_MS
      : 0;
  const ringProgress = autoState === 'cooldown' ? cooldownFraction : progress;
  const ringOffset = GAUGE_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ringProgress)));
  const autoPercent = Math.round(progress * 100);

  let autoStatusText = t('scan.camera.guideAlign');
  if (autoState === 'cooldown') autoStatusText = t('scan.camera.guideAdded');
  else if (autoState === 'rearm') autoStatusText = t('scan.camera.guideNext');
  else if (autoState === 'charging') autoStatusText = t('scan.camera.guideHold', { 0: autoPercent });
  else if (autoState === 'armed') autoStatusText = t('scan.camera.guideAutoNote');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('scan.camera.aria')}
      data-testid="camera-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:p-4"
    >
      <div
        data-testid="camera-card"
        className="flex h-dvh max-h-dvh w-full max-w-3xl flex-col overflow-hidden bg-slate-950 text-white shadow-2xl sm:h-[min(calc(100dvh-2rem),860px)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 md:px-5 md:py-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold md:text-base">
              <Camera className="h-4 w-4 text-emerald-400" aria-hidden />
              {t('scan.camera.title')}
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300">
                {t('scan.camera.subtitle')}
              </span>
            </h2>
            <p className="mt-0.5 break-keep text-[11px] leading-snug text-slate-400 sm:text-[11.5px]">
              <span className="sm:hidden">{t('scan.camera.descSingle')}</span>
              <span className="hidden sm:inline">{t('scan.camera.descMulti')}</span>
            </p>
          </div>
          <button
            type="button"
            aria-label={t('scan.camera.closeAria')}
            data-testid="camera-close"
            onClick={handleClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        {status === 'error' && errorInfo ? (
          <div
            data-testid="camera-error"
            className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-5 py-10 text-center"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30">
              <ShieldAlert className="h-7 w-7" aria-hidden />
            </span>
            <h3 data-testid="camera-error-title" className="mt-4 text-base font-bold text-white">
              {errorInfo.title}
            </h3>
            <p
              data-testid="camera-error-detail"
              className="mt-2 max-w-sm break-keep text-[13px] leading-relaxed text-slate-300"
            >
              {errorInfo.detail}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                data-testid="camera-pick-file"
                onClick={handlePickFile}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-blue-500"
              >
                <FileImage className="h-4 w-4" aria-hidden />
                {t('scan.camera.pickFile')}
              </button>
              <button
                type="button"
                data-testid="camera-error-close"
                onClick={handleClose}
                className="inline-flex h-10 items-center rounded-xl border border-white/15 bg-white/5 px-4 text-[13px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                {t('action.close')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              data-testid="camera-quality-bar"
              className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80 px-4 py-1 md:px-5"
            >
              <div
                role="group"
                aria-label={t('scan.camera.qualityAria')}
                data-testid="camera-quality-group"
                data-quality={quality}
                className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/5 p-0.5 ring-1 ring-white/10"
              >
                {CAMERA_QUALITY_OPTIONS.map((option) => {
                  const active = option.value === quality;
                  const label = t(option.labelKey);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      data-testid={`camera-quality-${option.value}`}
                      data-quality={option.value}
                      aria-pressed={active}
                      aria-label={label}
                      title={label}
                      disabled={capturing}
                      onClick={() => handleQualitySelect(option.value)}
                      className={cn(
                        'rounded-full px-2.5 py-1.5 text-[11px] leading-none font-bold transition-colors disabled:opacity-50',
                        active
                          ? 'bg-emerald-500 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white',
                      )}
                    >
                      {option.shortLabel}
                    </button>
                  );
                })}
              </div>
              <span
                data-testid="camera-resolution"
                data-width={resolution?.width ?? ''}
                data-height={resolution?.height ?? ''}
                aria-label={`${t('scan.camera.resolutionAria')} ${resolutionText}`}
                className="shrink-0 text-[10.5px] font-medium whitespace-nowrap text-slate-400 tabular-nums"
              >
                {resolutionText}
              </span>
            </div>

            {aiState === 'loading' && aiProgress && (
              <div className="shrink-0 border-b border-white/10 px-3 py-2 md:px-5">
                <ModelProgressBar
                  percent={aiProgress.percent}
                  loadedBytes={aiProgress.loadedBytes}
                  totalBytes={aiProgress.totalBytes}
                  phase={aiProgress.phase}
                  label={t('scan.camera.guidePreparing')}
                  ariaLabel={t('scan.camera.guideProgressAria')}
                  testId="camera-ai-progress"
                />
              </div>
            )}
            {aiState !== 'loading' && (
              <div
                data-testid="camera-ai-status"
                data-state={aiState}
                className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80 px-4 py-1.5 text-[11px] md:px-5"
              >
                {aiState === 'ready' ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <ScanLine className="h-3.5 w-3.5" aria-hidden />
                    {t('scan.camera.preciseReady')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                    <ScanLine className="h-3.5 w-3.5" aria-hidden />
                    {t('scan.camera.basicMode')}
                  </span>
                )}
                {guideSource === 'ai' && aiState === 'ready' && (
                  <span className="hidden text-slate-500 sm:inline">{t('scan.camera.preciseDesc')}</span>
                )}
              </div>
            )}
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black p-2 [container-type:size] sm:p-3">
              <div
                data-testid="camera-guide-stage"
                data-detected={detected ? 'true' : 'false'}
                data-confidence={
                  detected && snapshot ? snapshot.confidence.toFixed(3) : '0'
                }
                data-corners={
                  snapshot?.visible && snapshot.corners
                    ? [snapshot.corners.tl, snapshot.corners.tr, snapshot.corners.br, snapshot.corners.bl]
                        .map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)
                        .join(';')
                    : ''
                }
                data-guide-source={guideSource}
                data-capture-source={captureSource ?? ''}
                data-ai-state={aiState}
                data-auto={autoCapture ? 'true' : 'false'}
                data-auto-state={autoState}
                data-auto-progress={progressText}
                data-auto-armed={snapshot?.armed ? 'true' : 'false'}
                data-auto-count={capturedCount}
                data-captured-count={capturedCount}
                data-stable={snapshot?.frameStable ? 'true' : 'false'}
                className="relative max-h-full max-w-full overflow-hidden rounded-xl bg-black"
                style={{
                  aspectRatio: String(aspect),
                  // 프리뷰 영역(content box)을 넘지 않도록 가로·세로 제약 중 작은 쪽에 맞춘다.
                  width: `min(100cqw, calc(100cqh * ${aspect.toFixed(4)}))`,
                }}
              >
                <video
                  ref={videoRef}
                  data-testid="camera-video"
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={handleLoadedMetadata}
                  className={cn(
                    'absolute inset-0 h-full w-full object-contain',
                    status !== 'live' && 'opacity-0',
                  )}
                />
                <canvas
                  ref={overlayRef}
                  data-testid="camera-overlay-canvas"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
                {flashKey > 0 && (
                  <span
                    key={flashKey}
                    data-testid="camera-capture-flash"
                    data-flash-key={flashKey}
                    aria-hidden
                    className="camera-capture-flash pointer-events-none absolute inset-0 z-10 bg-white"
                  />
                )}
                {status === 'live' && (
                  <div className="pointer-events-none absolute inset-x-0 top-2.5 flex justify-center px-3">
                    {detected ? (
                      <span
                        data-testid="camera-detect-badge"
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-3 py-1 text-[11.5px] font-bold text-white shadow-lg backdrop-blur"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden />
                        {t('scan.camera.detected')}
                      </span>
                    ) : (
                      <span
                        data-testid="camera-no-doc-badge"
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1 text-[11.5px] font-semibold text-white shadow-lg backdrop-blur"
                      >
                        <AlertCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden />
                        {t('scan.camera.guideAlign')}
                      </span>
                    )}
                  </div>
                )}
                {status === 'live' && autoCapture && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
                    <span
                      data-testid="camera-auto-status"
                      data-state={autoState}
                      className={cn(
                        'inline-flex max-w-full break-keep items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold shadow-lg backdrop-blur',
                        autoState === 'charging' && 'bg-emerald-500/90 text-white',
                        autoState === 'cooldown' && 'bg-indigo-500/90 text-white',
                        (autoState === 'rearm' || autoState === 'armed' || autoState === 'idle') &&
                          'bg-slate-900/80 text-white',
                      )}
                    >
                      {autoStatusText}
                    </span>
                  </div>
                )}
                {status === 'live' && captureToast !== null && (
                  <div className="pointer-events-none absolute inset-x-0 top-9 z-20 flex justify-center px-3">
                    <span
                      data-testid="camera-capture-toast"
                      data-count={captureToast}
                      className="inline-flex max-w-full break-keep items-center rounded-full bg-emerald-500 px-3 py-1 text-[11.5px] font-bold text-white shadow-lg"
                    >
                      {t('scan.camera.capturedToast', { 0: captureToast })}
                    </span>
                  </div>
                )}
                {status === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                    <p className="text-[12.5px] font-medium">{t('scan.camera.preparingCamera')}</p>
                  </div>
                )}
              </div>
            </div>
            <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-white/10 bg-slate-950 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:px-5">
              <div className="flex min-w-0 flex-1 items-center">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoCapture}
                  aria-label={t('scan.camera.autoCapture')}
                  data-testid="camera-auto-toggle"
                  data-state={autoCapture ? 'on' : 'off'}
                  disabled={status !== 'live'}
                  onClick={handleToggleAuto}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5 text-[12px] font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
                >
                  <span
                    className={cn(
                      'relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
                      autoCapture ? 'bg-emerald-500' : 'bg-slate-600',
                    )}
                    aria-hidden
                  >
                    <span
                      className={cn(
                        'absolute h-3 w-3 rounded-full bg-white shadow transition-transform',
                        autoCapture ? 'translate-x-3.5' : 'translate-x-0.5',
                      )}
                    />
                  </span>
                  <span className="whitespace-nowrap">{t('scan.camera.autoCapture')}</span>
                </button>
              </div>
              <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
                <svg
                  data-testid="camera-auto-gauge"
                  data-state={autoState}
                  data-progress={progressText}
                  data-armed={snapshot?.armed ? 'true' : 'false'}
                  className={cn(
                    'pointer-events-none absolute inset-0 h-full w-full -rotate-90',
                    !autoCapture && 'opacity-0',
                  )}
                  viewBox="0 0 100 100"
                  aria-hidden
                >
                  <circle
                    cx="50"
                    cy="50"
                    r={GAUGE_RADIUS}
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={GAUGE_RADIUS}
                    fill="none"
                    stroke={autoState === 'cooldown' ? '#a5b4fc' : '#34d399'}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={GAUGE_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                    className="transition-[stroke-dashoffset] duration-150 ease-linear"
                  />
                </svg>
                <button
                  type="button"
                  aria-label={t('scan.camera.capture')}
                  data-testid="camera-shutter"
                  disabled={status !== 'live' || capturing}
                  onClick={handleShutter}
                  className="relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/80 bg-white/15 transition-transform active:scale-95 disabled:opacity-40"
                >
                  <span
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-inner',
                      capturing && 'scale-90',
                    )}
                  >
                    {status === 'starting' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-slate-700" aria-hidden />
                    ) : (
                      <Camera className="h-5 w-5 text-slate-800" aria-hidden />
                    )}
                  </span>
                </button>
              </div>
              <div className="flex min-w-0 flex-1 items-center justify-end">
                {capturedCount > 0 ? (
                  <button
                    type="button"
                    data-testid="camera-done"
                    aria-label={t('scan.camera.doneCount', { 0: capturedCount })}
                    onClick={handleClose}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-emerald-400 active:scale-95"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span data-testid="camera-auto-count">{t('scan.camera.doneCount', { 0: capturedCount })}</span>
                  </button>
                ) : (
                  <p
                    data-testid="camera-auto-count"
                    className="break-keep text-right text-[11px] font-medium text-slate-400"
                  >
                    <span className="hidden sm:inline">{t('scan.camera.fullResNote')}</span>
                  </p>
                )}
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
