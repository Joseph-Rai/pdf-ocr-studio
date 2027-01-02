import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';
import { saveWorkflowImages } from '../../../utils/imageSave';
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
  const { t } = useTranslation();
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(
    file.width && file.height ? { width: file.width, height: file.height } : null,
  );
  const isPdfPage =
    file.kind === 'pdf-page' && Boolean(file.sourceFile) && typeof file.pageNumber === 'number';
  const [hiRes, setHiRes] = useState<{ url: string; width: number; height: number } | null>(null);
  const [hiResLoading, setHiResLoading] = useState(isPdfPage);
  const [hiResError, setHiResError] = useState(false);

  // 돋보기가 열릴 때만 원본 PDF 에서 고해상도(긴 변 최대 1800px)로 즉석 렌더링해 선명한 이미지로 교체한다.
  // (바둑판 타일은 메모리 절약을 위해 480px 썸네일 그대로 유지)
  useEffect(() => {
    if (!isPdfPage || !file.sourceFile || file.pageNumber === undefined) return;
    let cancelled = false;
    let createdUrl: string | null = null;
    setHiResLoading(true);
    setHiResError(false);
    void (async () => {
      try {
        const { renderPdfPageHighRes } = await import('../../../utils/pdfToImages');
        const rendered = await renderPdfPageHighRes(file.sourceFile as File, file.pageNumber as number);
        if (cancelled) {
          URL.revokeObjectURL(rendered.url);
          return;
        }
        createdUrl = rendered.url;
        setHiRes({ url: rendered.url, width: rendered.width, height: rendered.height });
      } catch {
        if (!cancelled) setHiResError(true);
      } finally {
        if (!cancelled) setHiResLoading(false);
      }
    })();
    // 닫을 때(언마운트) 고해상도 ObjectURL 해제
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [isPdfPage, file.id, file.sourceFile, file.pageNumber]);

  const imageSrc = hiRes?.url ?? file.previewUrl;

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
      aria-label={t('zoom.title', { 0: label })}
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
          aria-label={t('zoom.close')}
          data-testid="zoom-modal-close"
          onClick={onClose}
          className="absolute right-2.5 top-2.5 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/65 text-white/90 shadow-lg backdrop-blur transition-colors hover:bg-slate-950/85 hover:text-white active:scale-95"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>

        <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-950/70 p-2 sm:p-4">
          {imageSrc ? (
            <img
              data-testid="zoom-modal-image"
              data-hires={hiRes ? 'true' : 'false'}
              src={imageSrc}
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
          {isPdfPage && hiResLoading && (
            <span
              data-testid="zoom-modal-hires-loading"
              className="shrink-0 text-[11px] font-medium text-sky-300"
            >
              {t('zoom.loading')}
            </span>
          )}
          {isPdfPage && hiRes && (
            <span
              data-testid="zoom-modal-hires-badge"
              className="shrink-0 rounded-full bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-bold text-sky-200"
            >
              {hiResError ? t('zoom.original') : t('zoom.highRes')}
            </span>
          )}
          <span
            data-testid="zoom-modal-resolution"
            className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white/70"
          >
            {natural ? `${natural.width}×${natural.height}` : ''}
          </span>
          {/* 1장 즉시 이미지 저장 — 모달 없이 바로 다운로드한다(Image → PDF · Doc Scanner 공통) */}
          {file.kind === 'image' && (
            <button
              type="button"
              data-testid="zoom-save-button"
              aria-label={t('zoom.save')}
              title={t('zoom.save')}
              onClick={() => void saveWorkflowImages([file])}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-3 text-[12px] font-bold text-white shadow-sm shadow-emerald-950/30 transition-colors hover:bg-emerald-400 active:scale-95"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden />
              {t('zoom.save')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
