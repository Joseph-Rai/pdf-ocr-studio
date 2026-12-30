import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X } from 'lucide-react';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';
import { fileLabel } from './ImageTile';

export interface ImageZoomModalProps {
  file: WorkflowFile;
  onClose: () => void;
}

/**
 * 모바일 확대 아이콘(🔍) 으로 여는 원본 크게 보기 라이트박스 모달.
 *
 * - 어두운 반투명 배경 + `object-contain` 원본 이미지, 하단에 파일명 · 해상도(`W×H`).
 * - 우상단 `×` 버튼 · 배경 탭 · `ESC` 키로 닫힌다.
 * - `document.body` 로 포털 렌더(`fixed inset-0 z-[70]`) — 상단 고정 바(z-30)·헤더(z-40) 위에 뜬다.
 * - 모바일 뒤로가기(`popstate`)는 `useModalHistoryBack` 이 가로채 확대 모달만 닫는다(2단계 유지).
 */
export default function ImageZoomModal({ file, onClose }: ImageZoomModalProps) {
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(
    file.width && file.height ? { width: file.width, height: file.height } : null,
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // 모바일 뒤로가기(popstate) → 확대 모달만 닫고 `/upload`(2단계)에 그대로 머문다.
  useModalHistoryBack(onClose);

  const label = fileLabel(file);
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="image-zoom-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`${label} 크게 보기`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="image-zoom-dialog"
        className="relative flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-white/10"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label="닫기"
          data-testid="zoom-modal-close"
          onClick={onClose}
          className="absolute right-2.5 top-2.5 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/65 text-white/90 shadow-lg backdrop-blur transition-colors hover:bg-slate-950/85 hover:text-white active:scale-95"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>

        <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-950/70 p-2 sm:p-4">
          {file.previewUrl ? (
            <img
              data-testid="zoom-modal-image"
              src={file.previewUrl}
              alt={label}
              draggable={false}
              onLoad={(event) => {
                const img = event.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNatural((prev) =>
                    prev && prev.width === img.naturalWidth && prev.height === img.naturalHeight
                      ? prev
                      : { width: img.naturalWidth, height: img.naturalHeight },
                  );
                }
              }}
              className="max-h-[72vh] w-auto max-w-full select-none object-contain"
            />
          ) : (
            <FileText className="h-16 w-16 text-red-400" aria-hidden />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-900/80 px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white/90" title={label}>
            {label}
          </p>
          <span
            data-testid="zoom-modal-resolution"
            className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white/70"
          >
            {natural ? `${natural.width}×${natural.height}` : ''}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
