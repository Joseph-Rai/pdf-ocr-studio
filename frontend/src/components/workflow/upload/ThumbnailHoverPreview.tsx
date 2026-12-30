import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText } from 'lucide-react';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import { fileLabel, sourceName } from './ImageTile';

/** 데스크톱(마우스 호버) 원본 미리보기 카드 — 1초 이상 썸네일 위에 머무르면 뜬다. */
export const HOVER_PREVIEW_DELAY_MS = 1000;

const VIEWPORT_PAD = 12;
const ANCHOR_GAP = 10;
const CARD_BORDER = 1;
const FOOTER_HEIGHT = 36;
const MAX_CARD_WIDTH_PX = 520;
const MAX_CARD_WIDTH_VW = 0.42;
const MAX_CARD_HEIGHT_VH = 0.75;

export interface ThumbnailHoverPreviewProps {
  file: WorkflowFile;
  /** 호버 중인 타일 썸네일 영역의 뷰포트 기준 사각형 */
  anchorRect: DOMRect;
}

/**
 * 썸네일 위에 마우스를 1초 이상 올려두면 원본 이미지를 크게 띄우는 떠 있는 카드.
 *
 * - `document.body` 로 포털 렌더(`fixed z-50 pointer-events-none`) — 그리드/모달의 stacking context 영향 없음.
 * - 타일 오른쪽에 기본 배치, 뷰포트 오른쪽 공간이 부족하면 왼쪽으로 Flip,
 *   아래 공간이 부족하면 위로 Flip 한 뒤 뷰포트 패딩 안으로 clamp 한다.
 * - 최대 크기 `min(520px, 42vw)` × `75vh`, 하단에 파일명 · 해상도(`W×H`) 한 줄.
 */
export default function ThumbnailHoverPreview({ file, anchorRect }: ThumbnailHoverPreviewProps) {
  const [loadedSize, setLoadedSize] = useState<{ width: number; height: number } | null>(null);

  const dims =
    loadedSize ??
    (file.width && file.height ? { width: file.width, height: file.height } : { width: 3, height: 4 });

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  const maxCardW = Math.min(MAX_CARD_WIDTH_PX, Math.floor(vw * MAX_CARD_WIDTH_VW));
  const maxCardH = Math.floor(vh * MAX_CARD_HEIGHT_VH);
  const availW = Math.max(120, maxCardW - CARD_BORDER * 2);
  const availH = Math.max(120, maxCardH - FOOTER_HEIGHT - CARD_BORDER * 2);

  const aspect = dims.width > 0 && dims.height > 0 ? dims.width / dims.height : 3 / 4;
  let imgW = availW;
  let imgH = Math.round(imgW / aspect);
  if (imgH > availH) {
    imgH = availH;
    imgW = Math.round(imgH * aspect);
  }
  const cardW = imgW + CARD_BORDER * 2;
  const cardH = imgH + FOOTER_HEIGHT + CARD_BORDER * 2;

  // 가로: 기본은 타일 오른쪽, 오른쪽 공간이 부족하면 왼쪽으로 Flip.
  const rightSpace = vw - anchorRect.right - ANCHOR_GAP - VIEWPORT_PAD;
  const flipLeft = rightSpace < cardW;
  let left = flipLeft ? anchorRect.left - ANCHOR_GAP - cardW : anchorRect.right + ANCHOR_GAP;
  left = Math.min(Math.max(left, VIEWPORT_PAD), Math.max(VIEWPORT_PAD, vw - VIEWPORT_PAD - cardW));

  // 세로: 기본은 타일 상단 정렬, 아래 공간이 부족하면 타일 위쪽으로 Flip.
  const bottomSpace = vh - anchorRect.top - VIEWPORT_PAD;
  const flipUp = bottomSpace < cardH;
  let top = flipUp ? anchorRect.top - ANCHOR_GAP - cardH : anchorRect.top;
  top = Math.min(Math.max(top, VIEWPORT_PAD), Math.max(VIEWPORT_PAD, vh - VIEWPORT_PAD - cardH));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="thumbnail-hover-preview"
      data-file-name={sourceName(file)}
      data-placement={flipLeft ? 'left' : 'right'}
      data-vertical={flipUp ? 'up' : 'down'}
      role="tooltip"
      aria-hidden="true"
      className="pointer-events-none fixed z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/25"
      style={{ left, top, width: cardW }}
    >
      <div
        className="flex items-center justify-center overflow-hidden bg-slate-100"
        style={{ width: imgW, height: imgH }}
      >
        {file.previewUrl ? (
          <img
            data-testid="thumbnail-hover-preview-image"
            src={file.previewUrl}
            alt={fileLabel(file)}
            draggable={false}
            decoding="async"
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setLoadedSize((prev) =>
                  prev && prev.width === img.naturalWidth && prev.height === img.naturalHeight
                    ? prev
                    : { width: img.naturalWidth, height: img.naturalHeight },
                );
              }
            }}
            className="h-full w-full object-contain"
          />
        ) : (
          <FileText className="h-12 w-12 text-red-400" aria-hidden />
        )}
      </div>
      <div className="flex h-9 items-center justify-between gap-2 border-t border-slate-100 px-3">
        <p className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-slate-700">
          {fileLabel(file)}
        </p>
        <span
          data-testid="thumbnail-hover-preview-resolution"
          className="shrink-0 text-[10.5px] font-semibold tabular-nums text-slate-400"
        >
          {dims.width}×{dims.height}
        </span>
      </div>
    </div>,
    document.body,
  );
}
