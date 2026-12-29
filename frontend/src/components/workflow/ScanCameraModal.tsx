import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, FileImage, Loader2, ShieldAlert, X } from 'lucide-react';
import {
  detectDocumentCorners,
  type CornerDetectionResult,
  type DocCorners,
} from '../../utils/docScan';
import { cn } from '../../utils/cn';

export interface CapturedScan {
  file: File;
  /** 마지막 프레임에서 감지된 문서 모서리(정규화 0~1). 미감지면 null */
  corners: DocCorners | null;
  cornersDetected: boolean;
  confidence: number;
}

interface ScanCameraModalProps {
  onClose: () => void;
  onCaptured: (capture: CapturedScan) => void;
  /** 카메라를 쓸 수 없을 때 파일 선택으로 넘긴다 */
  onPickFile: () => void;
}

type CameraStatus = 'starting' | 'live' | 'error';

interface CameraErrorInfo {
  title: string;
  detail: string;
}

const DETECT_INTERVAL_MS = 150;

function describeCameraError(error: unknown): CameraErrorInfo {
  const name = error instanceof DOMException ? error.name : (error as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return {
      title: '카메라 권한이 거부되었습니다',
      detail:
        '브라우저 주소창의 카메라 권한을 허용으로 바꾼 뒤 다시 시도해 주세요. 지금은 파일에서 문서 사진을 선택할 수도 있습니다.',
    };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return {
      title: '카메라를 찾을 수 없습니다',
      detail: '연결된 카메라가 없거나 사용할 수 없습니다. 파일에서 문서 사진을 선택해 주세요.',
    };
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return {
      title: '카메라를 사용할 수 없습니다',
      detail: '다른 앱에서 카메라를 사용 중이면 닫고 다시 시도해 주세요. 파일에서 선택할 수도 있습니다.',
    };
  }
  return {
    title: '카메라를 시작하지 못했습니다',
    detail: '카메라를 열지 못했습니다. 다시 시도하거나 파일에서 문서 사진을 선택해 주세요.',
  };
}

function scanTimestamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/**
 * 실시간 문서 가이드 카메라 모달.
 *
 * - `getUserMedia({ facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } })`
 * - 150ms 주기로 저해상도 프레임을 `detectDocumentCorners` 로 검출해 투명 `<canvas>` 오버레이에
 *   반투명 초록 다각형 커버 + 테두리 + 4모서리 핸들을 표시한다.
 * - 셔터 촬영 시 `<video>` 원본 해상도 그대로 캡처해 `onCaptured` 로 넘긴다.
 * - 닫거나 언마운트될 때 `track.stop()` 으로 스트림을 반드시 해제한다.
 */
export default function ScanCameraModal({
  onClose,
  onCaptured,
  onPickFile,
}: ScanCameraModalProps) {
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [errorInfo, setErrorInfo] = useState<CameraErrorInfo | null>(null);
  const [guide, setGuide] = useState<CornerDetectionResult | null>(null);
  const [aspect, setAspect] = useState<number>(16 / 9);
  const [capturing, setCapturing] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const detectionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDetectionRef = useRef<CornerDetectionResult | null>(null);

  const stopStream = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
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

  const drawOverlay = useCallback((result: CornerDetectionResult | null) => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!result) return;
    const points = [result.corners.tl, result.corners.tr, result.corners.br, result.corners.bl].map(
      (point) => ({ x: point.x * width, y: point.y * height }),
    );
    const lineWidth = Math.max(3, Math.round(width * 0.004));
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.95)';
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // 4 모서리 핸들
    const radius = Math.max(8, Math.round(width * 0.011));
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = Math.max(2, lineWidth * 0.75);
      ctx.strokeStyle = '#059669';
      ctx.stroke();
    }
  }, []);

  const runDetectionFrame = useCallback(() => {
    const video = videoRef.current;
    const overlay = overlayRef.current;
    if (!video || !overlay || video.readyState < 2 || video.videoWidth === 0) return;
    if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
    }
    const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight));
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
    let result: CornerDetectionResult | null = null;
    try {
      result = detectDocumentCorners(ctx.getImageData(0, 0, dw, dh));
    } catch {
      result = null;
    }
    lastDetectionRef.current = result;
    setGuide(result);
    drawOverlay(result);
  }, [drawOverlay]);

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [onClose, stopStream]);

  const handlePickFile = () => {
    stopStream();
    onPickFile();
  };

  // 카메라 시작 · 언마운트 시 스트림 해제
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (cancelled) return;
        setStatus('error');
        setErrorInfo({
          title: '카메라를 사용할 수 없습니다',
          detail:
            '이 브라우저 또는 기기에서는 카메라 기능을 지원하지 않습니다. 파일에서 문서 사진을 선택해 주세요.',
        });
        return;
      }
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        if (cancelled) return;
        setStatus('error');
        setErrorInfo({
          title: 'HTTPS 연결이 필요합니다',
          detail:
            '카메라는 HTTPS 보안 연결(또는 localhost)에서만 사용할 수 있습니다. 파일에서 문서 사진을 선택해 주세요.',
        });
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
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
        if (!cancelled) setStatus('live');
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
  }, [stopStream]);

  // 실시간 감지 루프 (150ms 주기)
  useEffect(() => {
    if (status !== 'live') return;
    runDetectionFrame();
    timerRef.current = window.setInterval(runDetectionFrame, DETECT_INTERVAL_MS);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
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
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
      drawOverlay(lastDetectionRef.current);
    }
  };

  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || capturing) return;
    setCapturing(true);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCapturing(false);
      return;
    }
    // 검출용 저해상도 프레임이 아니라 원본 <video> 프레임 해상도 그대로 캡처한다.
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const detected = lastDetectionRef.current;
    canvas.toBlob(
      (blob) => {
        setCapturing(false);
        if (!blob) {
          setErrorInfo({
            title: '촬영에 실패했습니다',
            detail: '화면을 캡처하지 못했습니다. 다시 시도하거나 파일에서 선택해 주세요.',
          });
          setStatus('error');
          return;
        }
        const file = new File([blob], `camera-scan-${scanTimestamp()}.jpg`, {
          type: 'image/jpeg',
        });
        stopStream();
        onCaptured({
          file,
          corners: detected?.corners ?? null,
          cornersDetected: Boolean(detected),
          confidence: detected?.confidence ?? 0,
        });
      },
      'image/jpeg',
      0.95,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="카메라 스캔"
      data-testid="camera-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:p-4"
    >
      <div className="flex h-full w-full max-w-3xl flex-col overflow-hidden bg-slate-950 text-white shadow-2xl sm:h-auto sm:max-h-[calc(100vh-2rem)] sm:rounded-3xl">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 md:px-5">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold md:text-base">
              <Camera className="h-4 w-4 text-emerald-400" aria-hidden />
              카메라 스캔
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300">
                실시간 가이드
              </span>
            </h2>
            <p className="mt-0.5 break-keep text-[11.5px] text-slate-400">
              문서 네 모서리를 자동으로 찾아 촬영 범위를 표시합니다.
            </p>
          </div>
          <button
            type="button"
            aria-label="카메라 닫기"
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
            className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center"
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
                파일에서 선택하기
              </button>
              <button
                type="button"
                data-testid="camera-error-close"
                onClick={handleClose}
                className="inline-flex h-10 items-center rounded-xl border border-white/15 bg-white/5 px-4 text-[13px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                닫기
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-1 items-center justify-center bg-black">
              <div
                data-testid="camera-guide-stage"
                data-detected={guide ? 'true' : 'false'}
                data-confidence={guide ? guide.confidence.toFixed(3) : '0'}
                className="relative mx-auto overflow-hidden rounded-xl bg-black"
                style={{
                  aspectRatio: String(aspect),
                  width: `min(100%, calc(min(calc(100vh - 230px), 720px) * ${aspect.toFixed(4)}))`,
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
                {status === 'live' && (
                  <div className="pointer-events-none absolute inset-x-0 top-2.5 flex justify-center px-3">
                    {guide ? (
                      <span
                        data-testid="camera-detect-badge"
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-3 py-1 text-[11.5px] font-bold text-white shadow-lg backdrop-blur"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden />
                        문서 감지됨 · 신뢰도 {Math.round(guide.confidence * 100)}%
                      </span>
                    ) : (
                      <span
                        data-testid="camera-no-doc-badge"
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1 text-[11.5px] font-semibold text-white shadow-lg backdrop-blur"
                      >
                        <AlertCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden />
                        문서를 프레임 안에 맞춰 주세요
                      </span>
                    )}
                  </div>
                )}
                {status === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                    <p className="text-[12.5px] font-medium">카메라를 준비하는 중…</p>
                  </div>
                )}
              </div>
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-950 px-4 py-3 md:px-5">
              <p className="hidden min-w-0 flex-1 break-keep text-[11.5px] text-slate-400 sm:block">
                문서가 감지되면 초록색 영역이 표시됩니다 · 원본 해상도로 촬영됩니다
              </p>
              <div className="flex flex-1 items-center justify-center sm:flex-none">
                <button
                  type="button"
                  aria-label="촬영"
                  data-testid="camera-shutter"
                  disabled={status !== 'live' || capturing}
                  onClick={handleShutter}
                  className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/80 bg-white/15 transition-transform active:scale-95 disabled:opacity-40"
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
              <div className="hidden flex-1 sm:block" />
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
