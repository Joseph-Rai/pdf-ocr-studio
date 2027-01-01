import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface PreviewPage {
  index: number;
  dataUrl: string;
}

interface PdfPreviewProps {
  blob: Blob;
  maxPages?: number;
}

/**
 * 생성된 PDF(Blob)를 pdf.js 로 다시 렌더링해 페이지 썸네일 그리드로 보여 준다.
 * iframe 내장 PDF 뷰어 대신 캔버스로 그려서 모바일 · 모든 브라우저에서 동일하게 보인다.
 */
export default function PdfPreview({ blob, maxPages = 6 }: PdfPreviewProps) {
  const { t } = useTranslation();
  const [pages, setPages] = useState<PreviewPage[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setPages([]);
    setTotal(0);
    setError(null);
    setLoading(true);

    (async () => {
      try {
        const { loadPdfDocument } = await import('../../utils/pdfjs');
        const doc = await loadPdfDocument(await blob.arrayBuffer());
        if (cancelled) {
          await doc.loadingTask.destroy();
          return;
        }
        const count = doc.numPages;
        setTotal(count);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rendered: PreviewPage[] = [];

        for (let pageNumber = 1; pageNumber <= Math.min(count, maxPages); pageNumber += 1) {
          const page = await doc.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          // 카드 폭 ~260px 기준으로 선명하게 렌더링한다.
          const scale = (Math.min(560, baseViewport.width * 1.6) * dpr) / baseViewport.width;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          await page.render({ canvas, viewport }).promise;
          if (cancelled) break;
          rendered.push({ index: pageNumber, dataUrl: canvas.toDataURL('image/png') });
          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;
        }

        await doc.loadingTask.destroy();
        if (!cancelled) setPages(rendered);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : t('preview.error'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blob, maxPages]);

  if (error) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-[13px] text-slate-500">
        {error}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4" aria-label={t('preview.loadingAria')}>
        {Array.from({ length: Math.min(Math.max(total || 1, 1), 3) }).map((_, index) => (
          <div
            key={index}
            className="aspect-[3/4] animate-pulse rounded-lg border border-slate-200 bg-white/70"
          />
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="grid items-start grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
        {pages.map((page) => (
          <figure
            key={page.index}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm shadow-slate-200/60"
          >
            <img
              src={page.dataUrl}
              alt={t('preview.pageAria', { 0: page.index })}
              className="block h-auto w-full"
            />
            <figcaption className="flex items-center justify-between border-t border-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
              <span>Page {page.index}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {total > pages.length && (
        <p className="mt-3 text-center text-[11px] text-slate-400 md:text-xs">
          {t('preview.omitted', { 0: total - pages.length })}
        </p>
      )}
    </div>
  );
}
