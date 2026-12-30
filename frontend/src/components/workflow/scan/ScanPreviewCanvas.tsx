import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { Brush, Eraser, Info, Loader2, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { cn } from '../../../utils/cn';
import type { DocCorners, ScanFilterMode } from '../../../utils/docScan';
import { FILTER_LABEL, type ActiveBrushMode, type BrushMode } from './ScanControlPanel';

export const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

const CORNER_LABEL: Record<keyof DocCorners, string> = {
  tl: '왼쪽 위',
  tr: '오른쪽 위',
  br: '오른쪽 아래',
  bl: '왼쪽 아래',
};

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
  undoDepth: number;
  onUndo: () => void;
  /** 지울 마스크 영역이 선택되어 있는지 — true 면 하단 미니 툴바에 `지우기` 버튼이 나타난다 */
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
  const brushOn = brushMode !== 'none';
  const showBrushBar = !adjustingCorners;
  return (
    <div className="min-w-0">
      <div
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
        {/* 모든 보정을 초기화하는 전체 리셋 — 미리보기 이미지 우상단(사진 바로 위)에 둔다. 모서리 다시 맞추기 중엔 숨김 */}
        {!adjustingCorners && (
          <button
            type="button"
            data-testid="enhance-reset"
            title="모든 보정을 지우고 첨부 원본(카메라 촬영본은 사각 스캔본)으로 되돌립니다"
            onClick={onResetOriginal}
            className="absolute right-2 top-2 z-20 inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-2.5 text-[11.5px] font-semibold text-slate-600 shadow-sm backdrop-blur-sm transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            원본 되돌리기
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
        {showBrushBar && (
          <div
            data-testid="canvas-brush-toolbar"
            data-has-mask={hasMask ? 'true' : 'false'}
            data-finger-busy={fingerBusy ? 'true' : 'false'}
            role="toolbar"
            aria-label="손가락 지우기 도구"
            className="absolute bottom-2.5 left-1/2 z-30 flex w-max max-w-[calc(100%-16px)] -translate-x-1/2 flex-nowrap items-center gap-0.5 whitespace-nowrap rounded-full border border-white/10 bg-slate-900/80 p-1 shadow-lg shadow-slate-900/20 backdrop-blur-sm sm:bottom-3 sm:gap-1"
          >
            {/* ✨ 자동 — 테두리 피부톤으로 손가락 마스크를 바로 잡아 준다 */}
            <button
              type="button"
              data-testid="canvas-auto-detect"
              aria-label="손가락 자동 감지"
              title="손가락 자동 감지"
              disabled={fingerBusy}
              onClick={onAutoDetectFinger}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold text-slate-100 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-2.5 sm:text-[12px]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
              자동
            </button>
            <button
              type="button"
              data-testid="canvas-brush-toggle"
              aria-pressed={brushMode === 'add'}
              aria-label="브러쉬로 지울 영역 칠하기"
              title="브러쉬로 지울 영역 칠하기"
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
              브러쉬
            </button>
            <button
              type="button"
              data-testid="canvas-eraser-toggle"
              aria-pressed={brushMode === 'erase'}
              aria-label="지우개로 마스크 지우기"
              title="지우개로 마스크 지우기"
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
              지우개
            </button>
            <button
              type="button"
              data-testid="canvas-brush-undo"
              aria-label="마스크 되돌리기"
              title="마스크 되돌리기"
              disabled={undoDepth === 0 || fingerBusy}
              onClick={onUndo}
              className={cn(
                'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed sm:h-9 sm:px-2.5 sm:text-[12px]',
                undoDepth === 0 || fingerBusy
                  ? 'text-slate-400/70'
                  : 'text-slate-100 hover:bg-white/10',
              )}
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              되돌리기
            </button>
            {/* 지울 영역이 잡히면 오른쪽에 파란 강조 `지우기`가 쏙 등장 */}
            {hasMask && (
              <>
                <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20" aria-hidden />
                <button
                  type="button"
                  data-testid="floating-erase-button"
                  aria-label="선택 영역 지우기"
                  title="선택한 손가락 영역을 주변 배경에 맞춰 지웁니다"
                  disabled={fingerBusy}
                  onClick={onApplyInpaint}
                  className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-blue-500 px-1.5 text-[11px] font-bold text-white shadow-md shadow-blue-900/30 transition-colors hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-70 sm:h-9 sm:px-2.5 sm:text-[12px]"
                >
                  {fingerBusy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
                  ) : (
                    <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  )}
                  지우기
                </button>
              </>
            )}
          </div>
        )}
        {adjustingCorners && (
          <span className="pointer-events-none absolute left-2 top-2 z-20 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
            {uvdocActive ? '모서리 조정 중 · 곡면을 편 이미지' : '모서리 조정 중 · 원본 이미지'}
          </span>
        )}
        {uvdocRunning && !adjustingCorners && (
          <span
            data-testid="uvdoc-running-badge"
            className="pointer-events-none absolute left-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-indigo-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
          >
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            곡면 펴는 중…
          </span>
        )}
        {adjustingCorners &&
          CORNER_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              data-testid={`corner-handle-${key}`}
              aria-label={`${CORNER_LABEL[key]} 모서리 맞추기`}
              onPointerDown={onCornerPointerDown(key)}
              onPointerMove={onCornerPointerMove}
              onPointerUp={onCornerPointerUp}
              onPointerCancel={onCornerPointerUp}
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
          {adjustingCorners
            ? uvdocActive
              ? '곡면을 편 이미지 · 모서리 조정'
              : '원본 이미지 · 모서리 조정'
            : [
                FILTER_LABEL[filterMode],
                removeShadow ? '그림자 제거' : null,
                uvdocActive
                  ? perspectiveOn
                    ? '곡면 펴기 · 기울기 보정'
                    : '곡면 펴기'
                  : perspectiveOn
                    ? '기울기 보정'
                    : null,
              ]
                .filter(Boolean)
                .join(' · ')}
        </span>
        <span className="inline-flex items-center gap-1 break-keep text-right">
          <Info className="h-3 w-3 shrink-0" aria-hidden />
          {adjustingCorners
            ? '파란 핸들 4개를 문서 모서리에 맞춘 뒤 기울기 보정 적용을 누르세요'
            : brushOn
              ? '사진을 드래그해 붉은 마스크를 칠하거나 지우세요'
              : '손가락은 붉은 마스크로 확인하세요 · 칠하려면 사진 위 브러쉬를 켜세요'}
        </span>
      </div>
    </div>
  );
}
