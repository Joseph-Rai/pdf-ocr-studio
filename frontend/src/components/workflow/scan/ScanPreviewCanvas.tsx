import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { Brush, Eraser, Info, Loader2, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../../i18n';
import { cn } from '../../../utils/cn';
import type { DocCorners, ScanFilterMode } from '../../../utils/docScan';
import type { ActiveBrushMode, BrushMode } from './ScanControlPanel';

export const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

/** 모서리 점 드래그 중 표시하는 확대 돋보기(루페) 크기(CSS px · 원형) */
const LOUPE_SIZE = 120;
/** 돋보기 배율 — 원본 표시 이미지 기준 2.8× */
const LOUPE_ZOOM = 2.8;
/** 돋보기와 드래그 중인 점 사이 간격(CSS px) — 손가락에 가리지 않게 위/아래로 띄운다 */
const LOUPE_GAP = 16;
/** 스테이지 가장자리에서 돋보기가 잘리지 않도록 남기는 여백(CSS px) */
const LOUPE_PAD = 4;
/** 돋보기 캔버스 해상도(선명하게 그리기 위한 2× 고정) */
const LOUPE_CANVAS_SIZE = 240;

interface CornerLoupeState {
  key: keyof DocCorners;
  /** 드래그 중인 모서리 점의 정규화 좌표(0~1) */
  nx: number;
  ny: number;
  /** 측정 시점의 스테이지 크기(CSS px) */
  stageW: number;
  stageH: number;
}

/** 돋보기 캔버스에 해당 좌표 주변을 확대해 그리고 십자선 + 중심 점을 겹친다 */
function drawCornerLoupe(
  ctx: CanvasRenderingContext2D,
  preview: HTMLCanvasElement,
  loupe: CornerLoupeState,
) {
  const size = LOUPE_CANVAS_SIZE;
  const pw = preview.width;
  const ph = preview.height;
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, size, size);
  if (pw > 0 && ph > 0 && loupe.stageW > 0 && loupe.stageH > 0) {
    // 화면에 보이는 크기 대비 2.8배 확대가 되도록, 돋보기에 담을 원본 픽셀 영역을 계산한다.
    const displayScale = Math.min(loupe.stageW / pw, loupe.stageH / ph);
    const span = Math.max(8, Math.min(Math.max(pw, ph), LOUPE_SIZE / (LOUPE_ZOOM * displayScale)));
    const cx = loupe.nx * pw;
    const cy = loupe.ny * ph;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(preview, cx - span / 2, cy - span / 2, span, span, 0, 0, size, size);
  }
  // 십자선 — 밝은 종이에서도 어두운 배경에서도 보이도록 어두운 테두리 + 흰 선
  const c = size / 2;
  const arm = size * 0.42;
  const strokeCross = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(c - arm, c);
    ctx.lineTo(c + arm, c);
    ctx.moveTo(c, c - arm);
    ctx.lineTo(c, c + arm);
    ctx.stroke();
  };
  strokeCross('rgba(15, 23, 42, 0.72)', Math.max(4, size * 0.022));
  strokeCross('rgba(255, 255, 255, 0.96)', Math.max(1.5, size * 0.008));
  // 중심 점 — 모서리 좌표의 정확한 위치
  ctx.beginPath();
  ctx.arc(c, c, size * 0.045, 0, Math.PI * 2);
  ctx.fillStyle = '#2563eb';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.012);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function cornerLabel(key: keyof DocCorners): string {
  return i18n.t(`scan.preview.corner.${key}`);
}

export interface ScanPreviewCanvasProps {
  detection: { detected: boolean; confidence: number } | null;
  /** 자동 모서리 감지 출처 — 정밀 테두리 인식(`ai`) 또는 기본 0KB(`basic`) */
  detectionSource?: 'basic' | 'ai';
  adjustingCorners: boolean;
  uvdocOn: boolean;
  uvdocReady: boolean;
  uvdocRunning: boolean;
  uvdocElapsedMs: number | null;
  uvdocInferMs: number | null;
  previewSize: { width: number; height: number };
  corners: DocCorners;
  filterMode: ScanFilterMode;
  removeShadow: boolean;
  uvdocActive: boolean;
  perspectiveOn: boolean;
  brushMode: BrushMode;
  onBrushModeToggle: (mode: ActiveBrushMode) => void;
  /** 브러쉬 · 지우개 반지름(화면 px 기준) — 브러쉬/지우개가 켜졌을 때만 이미지 아래 툴바 밑 얇은 pill 로 조절한다 */
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  undoDepth: number;
  onUndo: () => void;
  /** 지울 마스크 영역이 선택되어 있는지 — true 면 이미지 아래 툴바에 `지우기` 버튼이 나타난다 */
  hasMask: boolean;
  /** 손가락 영역 복원 진행 중(모델 준비 · 추론) — 중복 클릭 방지 */
  fingerBusy: boolean;
  onAutoDetectFinger: () => void;
  onApplyInpaint: () => void;
  /** 모든 보정(기울기 · 곡면 · 그림자 · 손가락 · 필터)을 초기화하고 최초 원본으로 되돌린다 */
  onResetOriginal: () => void;
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
  overlayCanvasRef: RefObject<HTMLCanvasElement | null>;
  onOverlayPointerDown: (event: ReactPointerEvent<HTMLCanvasElement>) => void;
  onOverlayPointerMove: (event: ReactPointerEvent<HTMLCanvasElement>) => void;
  onOverlayPointerUp: (event: ReactPointerEvent<HTMLCanvasElement>) => void;
  onCornerPointerDown: (
    key: keyof DocCorners,
  ) => (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onCornerPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onCornerPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}

/**
 * 모서리 핸들 드래그 중에만 보이는 확대 돋보기(루페) 위치를 계산한다.
 * 손가락에 가려지지 않도록 점 위쪽에 띄우고, 상단 가장자리에 가까우면 아래쪽으로 뒤집는다.
 * 스테이지 밖으로 잘리지 않게 가로·세로 모두 클램프한다.
 */
function computeLoupePosition(loupe: CornerLoupeState): {
  left: number;
  top: number;
  placement: 'above' | 'below';
} {
  const r = LOUPE_SIZE / 2;
  const px = loupe.nx * loupe.stageW;
  const py = loupe.ny * loupe.stageH;
  let placement: 'above' | 'below' = 'above';
  let cy = py - r - LOUPE_GAP;
  if (cy - r < LOUPE_PAD) {
    placement = 'below';
    cy = py + r + LOUPE_GAP;
  }
  const minC = r + LOUPE_PAD;
  const maxX = Math.max(minC, loupe.stageW - minC);
  const maxY = Math.max(minC, loupe.stageH - minC);
  const cx = Math.min(Math.max(px, minC), maxX);
  cy = Math.min(Math.max(cy, minC), maxY);
  return { left: Math.round(cx), top: Math.round(cy), placement };
}

/**
 * 미리보기 캔버스(결과 · 원본) + 브러시 오버레이 + `모서리 다시 맞추기` 4점 핸들 + 미리보기 메타 줄.
 */
export default function ScanPreviewCanvas({
  detection,
  detectionSource = 'basic',
  adjustingCorners,
  uvdocOn,
  uvdocReady,
  uvdocRunning,
  uvdocElapsedMs,
  uvdocInferMs,
  previewSize,
  corners,
  filterMode,
  removeShadow,
  uvdocActive,
  perspectiveOn,
  brushMode,
  onBrushModeToggle,
  brushSize,
  onBrushSizeChange,
  undoDepth,
  onUndo,
  hasMask,
  fingerBusy,
  onAutoDetectFinger,
  onApplyInpaint,
  onResetOriginal,
  previewCanvasRef,
  overlayCanvasRef,
  onOverlayPointerDown,
  onOverlayPointerMove,
  onOverlayPointerUp,
  onCornerPointerDown,
  onCornerPointerMove,
  onCornerPointerUp,
}: ScanPreviewCanvasProps) {
  const { t } = useTranslation();
  const brushOn = brushMode !== 'none';
  const showBrushBar = !adjustingCorners;
  const stageRef = useRef<HTMLDivElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const cornerDragRef = useRef<{ key: keyof DocCorners; pointerId: number } | null>(null);
  const [loupe, setLoupe] = useState<CornerLoupeState | null>(null);

  const readStageBox = () => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { rect, width: rect.width, height: rect.height };
  };

  // `모서리 다시 맞추기` 모드를 나가면 돋보기를 즉시 숨긴다.
  useEffect(() => {
    if (!adjustingCorners) {
      cornerDragRef.current = null;
      setLoupe(null);
    }
  }, [adjustingCorners]);

  // 돋보기 상태가 바뀌면(드래그 시작 · 이동) 확대 내용을 다시 그린다.
  useEffect(() => {
    if (!loupe) return;
    const canvas = loupeCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!canvas || !preview) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawCornerLoupe(ctx, preview, loupe);
  }, [loupe, previewCanvasRef]);

  const handleLoupePointerDown =
    (key: keyof DocCorners) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      onCornerPointerDown(key)(event);
      const box = readStageBox();
      if (!box) return;
      const point = corners[key];
      cornerDragRef.current = { key, pointerId: event.pointerId };
      setLoupe({ key, nx: point.x, ny: point.y, stageW: box.width, stageH: box.height });
    };

  const handleLoupePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    onCornerPointerMove(event);
    const drag = cornerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const box = readStageBox();
    if (!box) return;
    const nx = Math.max(0, Math.min(1, (event.clientX - box.rect.left) / box.width));
    const ny = Math.max(0, Math.min(1, (event.clientY - box.rect.top) / box.height));
    setLoupe({ key: drag.key, nx, ny, stageW: box.width, stageH: box.height });
  };

  const handleLoupePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    onCornerPointerUp(event);
    const drag = cornerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    cornerDragRef.current = null;
    setLoupe(null);
  };

  const loupePosition = loupe ? computeLoupePosition(loupe) : null;
  // 미리보기 이미지의 최대 너비 — 이미지 아래 별도 행에 놓인 브러쉬 컨트롤도 같은 너비로 맞춘다.
  const stageMaxWidth =
    previewSize.width > 0 && previewSize.height > 0
      ? `min(620px, calc((100vh - 300px) * ${(previewSize.width / previewSize.height).toFixed(4)}))`
      : '620px';
  return (
    <div className="min-w-0">
      <div
        ref={stageRef}
        data-testid="enhance-stage"
        data-detected={detection?.detected ? 'true' : 'false'}
        data-confidence={detection ? detection.confidence.toFixed(3) : '0'}
        data-detection-source={detectionSource}
        data-adjusting-corners={adjustingCorners ? 'true' : 'false'}
        data-uvdoc-on={uvdocOn ? 'true' : 'false'}
        data-uvdoc-ready={uvdocReady ? 'true' : 'false'}
        data-uvdoc-running={uvdocRunning ? 'true' : 'false'}
        data-uvdoc-elapsed-ms={uvdocElapsedMs !== null ? String(uvdocElapsedMs) : ''}
        data-uvdoc-infer-ms={uvdocInferMs !== null ? String(uvdocInferMs) : ''}
        data-brush-mode={brushMode}
        data-brush-undo-depth={String(undoDepth)}
        className="relative mx-auto w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-inner"
        style={{
          aspectRatio:
            previewSize.width > 0 && previewSize.height > 0
              ? `${previewSize.width} / ${previewSize.height}`
              : '3 / 4',
          maxWidth: stageMaxWidth,
        }}
      >
        <canvas
          ref={previewCanvasRef}
          data-testid="enhance-preview"
          className="absolute inset-0 h-full w-full"
        />
        {/* 모든 보정을 초기화하는 전체 리셋 — 미리보기 이미지 우상단(사진 바로 위)에 둔다. 모서리 다시 맞추기 중엔 숨김 */}
        {!adjustingCorners && (
          <button
            type="button"
            data-testid="enhance-reset"
            title={t('scan.preview.resetTitle')}
            onClick={onResetOriginal}
            className="absolute right-2 top-2 z-20 inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-2.5 text-[11.5px] font-semibold text-slate-600 shadow-sm backdrop-blur-sm transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {t('scan.preview.reset')}
          </button>
        )}
        <canvas
          ref={overlayCanvasRef}
          data-testid="enhance-overlay"
          onPointerDown={onOverlayPointerDown}
          onPointerMove={onOverlayPointerMove}
          onPointerUp={onOverlayPointerUp}
          onPointerCancel={onOverlayPointerUp}
          className={cn(
            'absolute inset-0 h-full w-full select-none',
            adjustingCorners
              ? 'pointer-events-none touch-none'
              : brushOn
                ? 'cursor-crosshair touch-none'
                : 'touch-pan-y cursor-default',
          )}
          style={adjustingCorners ? undefined : { touchAction: brushOn ? 'none' : 'pan-y' }}
        />
        {adjustingCorners && (
          <span className="pointer-events-none absolute left-2 top-2 z-20 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
            {uvdocActive ? t('scan.preview.adjustingUvdoc') : t('scan.preview.adjustingOriginal')}
          </span>
        )}
        {uvdocRunning && !adjustingCorners && (
          <span
            data-testid="uvdoc-running-badge"
            className="pointer-events-none absolute left-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-indigo-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
          >
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            {t('scan.preview.dewarping')}
          </span>
        )}
        {adjustingCorners &&
          CORNER_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              data-testid={`corner-handle-${key}`}
              aria-label={t('scan.preview.cornerHandleAria', { 0: cornerLabel(key) })}
              onPointerDown={handleLoupePointerDown(key)}
              onPointerMove={handleLoupePointerMove}
              onPointerUp={handleLoupePointerUp}
              onPointerCancel={handleLoupePointerUp}
              className="absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full border-2 border-blue-600 bg-white shadow-md shadow-blue-600/30 active:scale-110"
              style={{
                left: `${corners[key].x * 100}%`,
                top: `${corners[key].y * 100}%`,
              }}
            >
              <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden />
            </button>
          ))}
        {/* 모서리 점을 잡고 드래그하는 동안만 보이는 확대 돋보기 — 십자선으로 정확한 위치를 보여 준다 */}
        {adjustingCorners && loupe && loupePosition && (
          <div
            data-testid="corner-loupe"
            data-corner-key={loupe.key}
            data-placement={loupePosition.placement}
            data-zoom={String(LOUPE_ZOOM)}
            aria-hidden
            className="pointer-events-none absolute z-30 overflow-hidden rounded-full border-[3px] border-white bg-slate-900 shadow-[0_10px_30px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/30"
            style={{
              left: `${loupePosition.left}px`,
              top: `${loupePosition.top}px`,
              width: `${LOUPE_SIZE}px`,
              height: `${LOUPE_SIZE}px`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <canvas
              ref={loupeCanvasRef}
              width={LOUPE_CANVAS_SIZE}
              height={LOUPE_CANVAS_SIZE}
              className="h-full w-full"
            />
          </div>
        )}
      </div>
      {/* 브러쉬 · 손가락 지우기 컨트롤은 이미지 바깥 아래 별도 행 — 사진 하단 가장자리를 가리지 않는다 */}
      {showBrushBar && (
        <div
          data-testid="canvas-brush-controls"
          className="mx-auto mt-2.5 w-full"
          style={{ maxWidth: stageMaxWidth }}
        >
          {showBrushBar && (
            <div
              data-testid="canvas-brush-toolbar"
              data-has-mask={hasMask ? 'true' : 'false'}
              data-finger-busy={fingerBusy ? 'true' : 'false'}
              role="toolbar"
              aria-label={t('scan.preview.toolAria')}
              className="mx-auto flex w-max max-w-full flex-nowrap items-center gap-0.5 whitespace-nowrap rounded-full border border-white/10 bg-slate-900/90 p-1.5 shadow-lg shadow-slate-900/25 backdrop-blur-md sm:gap-1"
            >
              {/* ✨ 자동 — 테두리 피부톤으로 손가락 마스크를 바로 잡아 준다 */}
              <button
                type="button"
                data-testid="canvas-auto-detect"
                aria-label={t('scan.preview.autoAria')}
                title={t('scan.preview.autoAria')}
                disabled={fingerBusy}
                onClick={onAutoDetectFinger}
                className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold text-slate-100 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-2.5 sm:text-[12px]"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('scan.preview.auto')}
              </button>
              <button
                type="button"
                data-testid="canvas-brush-toggle"
                aria-pressed={brushMode === 'add'}
                aria-label={t('scan.preview.brushAria')}
                title={t('scan.preview.brushAria')}
                disabled={fingerBusy}
                onClick={() => onBrushModeToggle('add')}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-2.5 sm:text-[12px]',
                  brushMode === 'add'
                    ? 'bg-rose-500 text-white shadow'
                    : 'text-slate-100 hover:bg-white/10',
                )}
              >
                <Brush className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('scan.preview.brush')}
              </button>
              <button
                type="button"
                data-testid="canvas-eraser-toggle"
                aria-pressed={brushMode === 'erase'}
                aria-label={t('scan.preview.eraserAria')}
                title={t('scan.preview.eraserAria')}
                disabled={fingerBusy}
                onClick={() => onBrushModeToggle('erase')}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-2.5 sm:text-[12px]',
                  brushMode === 'erase'
                    ? 'bg-slate-100 text-slate-900 shadow'
                    : 'text-slate-100 hover:bg-white/10',
                )}
              >
                <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('scan.preview.eraser')}
              </button>
              {/* 모바일(sm 미만)에서는 아이콘만 — 5개 버튼이 한 줄에 여유롭게 들어가도록 */}
              <button
                type="button"
                data-testid="canvas-brush-undo"
                aria-label={t('scan.preview.undoAria')}
                title={t('scan.preview.undoTitle')}
                disabled={undoDepth === 0 || fingerBusy}
                onClick={onUndo}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed sm:h-9 sm:px-2.5 sm:text-[12px]',
                  undoDepth === 0 || fingerBusy
                    ? 'text-slate-400/70'
                    : 'text-slate-100 hover:bg-white/10',
                )}
              >
                <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="hidden sm:inline">{t('scan.preview.undoAria')}</span>
              </button>
              {/* 지울 영역이 잡히면 오른쪽에 화이트 pill `지우기`가 쏙 등장 — 다크 글래스 툴바 위에서 선명하게 대비된다 */}
              {hasMask && (
                <button
                  type="button"
                  data-testid="floating-erase-button"
                  data-busy={fingerBusy ? 'true' : 'false'}
                  aria-label={t('scan.preview.eraseAria')}
                  aria-busy={fingerBusy}
                  title={t('scan.preview.eraseTitle')}
                  disabled={fingerBusy}
                  onClick={onApplyInpaint}
                  className="ml-0.5 inline-flex h-8 min-w-[68px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-white px-2.5 text-[11px] font-bold text-slate-900 shadow-sm ring-1 ring-black/5 transition-transform hover:bg-slate-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-85 sm:ml-1 sm:h-9 sm:min-w-[76px] sm:px-3 sm:text-[12px]"
                >
                  {fingerBusy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-slate-700" aria-hidden />
                  ) : (
                    <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  )}
                  <span>{t('scan.preview.erase')}</span>
                </button>
              )}
            </div>
          )}
          {brushOn && (
            <div
              data-testid="canvas-brush-size-pill"
              role="group"
              aria-label={t('scan.preview.brushSize')}
              className="mx-auto mt-2 flex w-max max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-slate-900/90 px-3 py-1.5 shadow-lg shadow-slate-900/25 backdrop-blur-md"
            >
              <span className="text-[11px] font-semibold text-slate-300">{t('scan.preview.size')}</span>
              <span
                data-testid="brush-size-value"
                className="w-5 text-right text-[11.5px] font-bold tabular-nums text-white"
              >
                {brushSize}
              </span>
              <input
                type="range"
                min={10}
                max={80}
                step={2}
                value={brushSize}
                data-testid="brush-size"
                aria-label={t('scan.preview.brushSize')}
                onChange={(event) => onBrushSizeChange(Number(event.target.value))}
                className="h-1.5 w-[132px] min-w-0 flex-1 accent-rose-500 sm:w-[168px]"
              />
            </div>
          )}
        </div>
      )}
      <div className="mx-auto mt-2 flex max-w-[620px] flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span data-testid="enhance-preview-meta">
          {adjustingCorners
            ? uvdocActive
              ? t('scan.preview.cornerModeUvdoc')
              : t('scan.preview.cornerModeOriginal')
            : [
                i18n.t(`alert.filter.${filterMode}`),
                removeShadow ? t('scan.preview.stageShadow') : null,
                uvdocActive
                  ? perspectiveOn
                    ? t('scan.preview.stageUvdocPerspective')
                    : t('scan.preview.stageUvdoc')
                  : perspectiveOn
                    ? t('scan.preview.stagePerspective')
                    : null,
              ]
                .filter(Boolean)
                .join(' · ')}
        </span>
        <span className="inline-flex items-center gap-1 break-keep text-right">
          <Info className="h-3 w-3 shrink-0" aria-hidden />
          {adjustingCorners
            ? t('scan.preview.hintCorners')
            : brushOn
              ? t('scan.preview.hintBrush')
              : t('scan.preview.hintFinger')}
        </span>
      </div>
    </div>
  );
}
