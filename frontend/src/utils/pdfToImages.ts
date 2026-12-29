import { loadPdfDocument } from './pdfjs';

/**
 * 배율 설정.
 * 1x = 1.5배(약 108 DPI), 2x = 3배(약 216 DPI) — 화면에서 읽기 좋은 기본 해상도.
 */
export const RENDER_SCALE = { 1: 1.5, 2: 3 } as const;

export type RenderScale = keyof typeof RENDER_SCALE;
export type RenderFormat = 'png' | 'jpg';

export interface RenderedPdfPage {
  pageIndex: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export interface RenderOptions {
  format: RenderFormat;
  scale: RenderScale;
}

/** PDF 한 개의 모든 페이지를 이미지로 렌더링한다. */
export async function renderPdfFileToImages(
  file: File,
  options: RenderOptions,
  onPage?: (done: number, total: number) => void,
): Promise<RenderedPdfPage[]> {
  const doc = await loadPdfDocument(await file.arrayBuffer());
  const total = doc.numPages;
  const scale = RENDER_SCALE[options.scale];
  const mime = options.format === 'jpg' ? 'image/jpeg' : 'image/png';
  const result: RenderedPdfPage[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('이미지를 그릴 캔버스를 만들 수 없습니다.');

      if (options.format === 'jpg') {
        // JPG 는 투명을 지원하지 않으므로 흰 배경을 먼저 채운다.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, viewport }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (created) => (created ? resolve(created) : reject(new Error('이미지 변환에 실패했습니다.'))),
          mime,
          0.92,
        );
      });

      result.push({
        pageIndex: pageNumber,
        blob,
        url: URL.createObjectURL(blob),
        width: canvas.width,
        height: canvas.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
      onPage?.(pageNumber, total);
    }
  } finally {
    await doc.loadingTask.destroy();
  }

  return result;
}
