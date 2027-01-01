import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { loadPdfDocument } from './pdfjs';

/**
 * 배율 설정.
 * 1x = 1.5배(약 108 DPI), 2x = 3배(약 216 DPI) — 화면에서 읽기 좋은 기본 해상도.
 */
export const RENDER_SCALE = { 1: 1.5, 2: 3 } as const;

/** 2단계 바둑판 타일에 쓰는 썸네일의 최대 변(px) · 최대 배율 (메모리 절약용) */
export const THUMBNAIL_MAX_DIM = 480;
export const THUMBNAIL_MAX_SCALE = 0.8;
/** 돋보기(ImageZoomModal)에서 원본 PDF 페이지를 즉석 렌더링할 때의 긴 변 최대 px */
export const ZOOM_HIGH_RES_MAX_DIM = 1800;

/**
 * Image → PDF: 첨부한 스캔 PDF 를 페이지별 이미지 항목으로 바로 바꿀 때의 렌더링 기준.
 * 긴 변 최대 2000px · JPEG 품질 0.92 — 글자 인식에 충분한 선명도를 유지하면서
 * 페이지가 많은 PDF 도 모바일 메모리를 과하게 쓰지 않는다.
 */
export const WORKFLOW_PDF_IMAGE_MAX_DIM = 2000;
export const WORKFLOW_PDF_IMAGE_QUALITY = 0.92;
/** 긴 변 2000px 에 맞추는 배율의 안전 범위 — 아주 작은 페이지는 최대 3배까지 확대, 큰 페이지는 최소 1배 */
export const WORKFLOW_PDF_IMAGE_MAX_SCALE = 3;
export const WORKFLOW_PDF_IMAGE_MIN_SCALE = 1;

export type RenderScale = keyof typeof RENDER_SCALE;
export type RenderFormat = 'png' | 'jpg';

export interface RenderedPdfPage {
  /** 원본 PDF 의 1-based 페이지 번호 */
  pageIndex: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export interface RenderedPdfImage {
  blob: Blob;
  width: number;
  height: number;
}

export interface RenderOptions {
  format: RenderFormat;
  scale: RenderScale;
}

export interface PdfPageRef {
  file: File;
  /** 원본 PDF 의 1-based 페이지 번호 */
  pageNumber: number;
}

export interface WorkflowPdfImageOptions {
  /** 긴 변 최대 px (기본 2000) */
  maxDim?: number;
  /** JPEG 품질 0~1 (기본 0.92) */
  quality?: number;
  /** 페이지 1장 렌더링이 끝날 때마다 호출 */
  onPage?: (done: number, total: number) => void;
}

export interface RenderedWorkflowPdfPage {
  /** 원본 PDF 의 1-based 페이지 번호 */
  pageNumber: number;
  totalPages: number;
  /** `{pdfBaseName}_p{01}.jpg` — 페이지 수 자릿수에 맞춰 0 을 채운 파일명 */
  fileName: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface PdfPageThumbnail {
  /** 원본 PDF 의 1-based 페이지 번호 */
  pageNumber: number;
  totalPages: number;
  previewUrl: string;
  /** 원본 페이지의 1배율(px) 크기 — 페이지 비율 판단 · 정보 표시용 */
  width: number;
  height: number;
  /** 썸네일 이미지 크기(바이트) */
  size: number;
  thumbWidth: number;
  thumbHeight: number;
}

export interface ThumbnailOptions {
  onPage?: (done: number, total: number) => void;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (created) => (created ? resolve(created) : reject(new Error('이미지 변환에 실패했습니다.'))),
      mime,
      quality,
    );
  });
}

/**
 * PDF 페이지 하나를 주어진 배율로 캔버스에 렌더링해 이미지 Blob 으로 돌려준다.
 * 같은 문서를 공유하는 호출자(pdf-page 항목들)를 위해 렌더링이 끝나면 해당 페이지 리소스만 정리한다.
 */
export async function renderPdfPageToImage(
  page: PDFPageProxy,
  scale: number,
  format: RenderFormat,
  quality = 0.92,
): Promise<RenderedPdfImage> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이미지를 그릴 캔버스를 만들 수 없습니다.');

    if (format === 'jpg') {
      // JPG 는 투명을 지원하지 않으므로 흰 배경을 먼저 채운다.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    await page.render({ canvas, viewport }).promise;

    const blob = await canvasToBlob(canvas, format === 'jpg' ? 'image/jpeg' : 'image/png', quality);
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Image → PDF: 첨부한 PDF(스캔 PDF)를 페이지별 **이미지**로 바로 바꾼다.
 * 각 페이지를 흰 배경 JPEG(긴 변 최대 2000px · 품질 0.92)로 렌더링해 일반 첨부 이미지와
 * 똑같이 다룰 수 있게 한다 — PDF → Image 의 480px 썸네일 · `pdf-page` 지연 렌더링과는 별개다.
 * 중간에 실패하면 예외를 그대로 던지고(부분 결과는 버린다) 문서 리소스만 정리한다.
 */
export async function renderPdfToWorkflowImages(
  file: File,
  options: WorkflowPdfImageOptions = {},
): Promise<RenderedWorkflowPdfPage[]> {
  const maxDim = options.maxDim ?? WORKFLOW_PDF_IMAGE_MAX_DIM;
  const quality = options.quality ?? WORKFLOW_PDF_IMAGE_QUALITY;
  const doc = await loadPdfDocument(await file.arrayBuffer());
  const total = doc.numPages;
  const baseName = file.name.replace(/\.pdf$/i, '').trim() || 'document';
  const digits = Math.max(2, String(total).length);
  const pages: RenderedWorkflowPdfPage[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const longest = Math.max(base.width, base.height);
      // 긴 변이 maxDim px 이 되도록 배율을 잡고, 작은 페이지는 3배까지 · 큰 페이지는 1배까지만 맞춘다.
      const fit = maxDim / Math.max(1, longest);
      const scale = Math.min(WORKFLOW_PDF_IMAGE_MAX_SCALE, Math.max(WORKFLOW_PDF_IMAGE_MIN_SCALE, fit));
      const rendered = await renderPdfPageToImage(page, scale, 'jpg', quality);

      pages.push({
        pageNumber,
        totalPages: total,
        fileName: `${baseName}_p${String(pageNumber).padStart(digits, '0')}.jpg`,
        blob: rendered.blob,
        width: rendered.width,
        height: rendered.height,
      });

      options.onPage?.(pageNumber, total);
    }
  } finally {
    await doc.loadingTask.destroy();
  }

  return pages;
}

/**
 * 2단계(PDF → Image) 첨부 직후 바둑판 타일에 펼칠 페이지별 썸네일을 만든다.
 * 최대 변 480px · 최대 배율 0.8 로 빠르게 렌더링하고, 내보내기 때는 원본 File + 페이지 번호로
 * 1x / 2x 해상도에 맞춰 다시 렌더링한다.
 */
export async function renderPdfThumbnails(
  file: File,
  options: ThumbnailOptions = {},
): Promise<PdfPageThumbnail[]> {
  const doc = await loadPdfDocument(await file.arrayBuffer());
  const total = doc.numPages;
  const thumbs: PdfPageThumbnail[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const longest = Math.max(base.width, base.height);
      const scale = Math.min(THUMBNAIL_MAX_SCALE, THUMBNAIL_MAX_DIM / longest);
      const rendered = await renderPdfPageToImage(page, scale, 'jpg', 0.82);

      thumbs.push({
        pageNumber,
        totalPages: total,
        previewUrl: URL.createObjectURL(rendered.blob),
        width: Math.round(base.width),
        height: Math.round(base.height),
        size: rendered.blob.size,
        thumbWidth: rendered.width,
        thumbHeight: rendered.height,
      });

      options.onPage?.(pageNumber, total);
    }
  } catch (error) {
    // 중간에 실패하면 이미 만든 썸네일 ObjectURL 을 모두 해제한다.
    for (const thumb of thumbs) URL.revokeObjectURL(thumb.previewUrl);
    throw error;
  } finally {
    await doc.loadingTask.destroy();
  }

  return thumbs;
}

/**
 * 페이지 항목(원본 PDF + 원본 페이지 번호)들을 **주어진 순서 그대로** 고해상도 렌더링한다.
 * 같은 원본 PDF 에 속한 페이지들은 문서를 한 번만 열어 재사용하고, 끝나면 모두 정리한다.
 */
export async function renderPdfPageRefsToImages(
  items: PdfPageRef[],
  options: RenderOptions,
  onPage?: (done: number, total: number) => void,
): Promise<RenderedPdfPage[]> {
  const docs = new Map<File, PDFDocumentProxy>();
  const scale = RENDER_SCALE[options.scale];
  const result: RenderedPdfPage[] = [];

  try {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      let doc = docs.get(item.file);
      if (!doc) {
        doc = await loadPdfDocument(await item.file.arrayBuffer());
        docs.set(item.file, doc);
      }

      const page = await doc.getPage(item.pageNumber);
      const rendered = await renderPdfPageToImage(page, scale, options.format);
      result.push({
        pageIndex: item.pageNumber,
        blob: rendered.blob,
        url: URL.createObjectURL(rendered.blob),
        width: rendered.width,
        height: rendered.height,
      });
      onPage?.(index + 1, items.length);
    }
  } catch (error) {
    for (const page of result) URL.revokeObjectURL(page.url);
    throw error;
  } finally {
    for (const doc of docs.values()) await doc.loadingTask.destroy();
  }

  return result;
}

/**
 * 돋보기(ImageZoomModal)용 고해상도 렌더링 — 원본 PDF 의 지정 페이지를 긴 변 최대 `maxDim` px 로
 * 즉석 렌더링해 선명한 이미지 URL 을 돌려준다. (바둑판 타일의 480px 썸네일과 별개)
 * 호출자가 반환된 `url` 을 닫을 때 `URL.revokeObjectURL` 로 해제한다.
 */
export async function renderPdfPageHighRes(
  file: File,
  pageNumber: number,
  maxDim = ZOOM_HIGH_RES_MAX_DIM,
): Promise<RenderedPdfPage> {
  const doc = await loadPdfDocument(await file.arrayBuffer());
  try {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const longest = Math.max(base.width, base.height);
    const scale = Math.max(1, Math.min(4, maxDim / Math.max(1, longest)));
    const rendered = await renderPdfPageToImage(page, scale, 'png');
    return {
      pageIndex: pageNumber,
      blob: rendered.blob,
      url: URL.createObjectURL(rendered.blob),
      width: rendered.width,
      height: rendered.height,
    };
  } finally {
    await doc.loadingTask.destroy();
  }
}
