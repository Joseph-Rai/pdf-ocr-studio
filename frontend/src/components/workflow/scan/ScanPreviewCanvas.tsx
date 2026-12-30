import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { Info, Loader2 } from 'lucide-react';
import { cn } from '../../../utils/cn';
import type { DocCorners, ScanFilterMode } from '../../../utils/docScan';
import { FILTER_LABEL } from './ScanControlPanel';

export const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

const CORNER_LABEL: Record<keyof DocCorners, string> = {
  tl: '왼쪽 위',
  tr: '오른쪽 위',
  br: '오른쪽 아래',
  bl: '왼쪽 아래',
};

export interface ScanPreviewCanvasProps {
  detection: { detected: boolean; confidence: number } | null;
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
  previewCanvasRef,
  overlayCanvasRef,
  onOverlayPointerDown,
  onOverlayPointerMove,
  onOverlayPointerUp,
  onCornerPointerDown,
  onCornerPointerMove,
  onCornerPointerUp,
}: ScanPreviewCanvasProps) {
  return (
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
          onPointerDown={onOverlayPointerDown}
          onPointerMove={onOverlayPointerMove}
          onPointerUp={onOverlayPointerUp}
          onPointerCancel={onOverlayPointerUp}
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
            ? '원본 이미지 · 모서리 조정'
            : [
                FILTER_LABEL[filterMode],
                removeShadow ? '그림자 제거' : null,
                uvdocActive ? '곡면 펴기' : perspectiveOn ? '기울기 보정' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
        </span>
        <span className="inline-flex items-center gap-1 break-keep text-right">
          <Info className="h-3 w-3 shrink-0" aria-hidden />
          {adjustingCorners
            ? '파란 핸들 4개를 문서 모서리에 맞춘 뒤 기울기 보정 적용을 누르세요'
            : '손가락은 붉은 마스크로 확인하고 브러시로 보정하세요'}
        </span>
      </div>
    </div>
  );
}
