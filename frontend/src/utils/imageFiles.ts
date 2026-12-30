export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
export const PDF_ACCEPT = 'application/pdf,.pdf';

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/** object URL 로 이미지를 열어 실제 픽셀 크기를 읽는다. */
export function readImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'));
    image.src = url;
  });
}

export interface PreparedFile {
  id: string;
  /** image: 첨부한 이미지 파일 / pdf-page: 페이지가 속한 원본 PDF File (여러 페이지가 공유) */
  file: File;
  /** image: 최초 첨부 시점의 컬러 원본 파일(보정 후에도 보존) — pdf-page 에는 없다 */
  originalFile?: File;
  /** pdf-page: 공유 원본 PDF File 참조 */
  sourceFile?: File;
  kind: 'image' | 'pdf-page';
  /** 타일 미리보기 ObjectURL (이미지: 원본 이미지, PDF 페이지: 썸네일 Blob) */
  previewUrl?: string;
  width?: number;
  height?: number;
  /** pdf-page: 원본 PDF 파일명 */
  sourceFileName?: string;
  /** pdf-page: 원본 PDF 의 1-based 페이지 번호 */
  pageNumber?: number;
  /** pdf-page: 원본 PDF 전체 페이지 수 */
  sourcePageCount?: number;
  /** pdf-page: 썸네일 이미지 크기(바이트) */
  size?: number;
}

export function createFileId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `f-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * 첨부한 파일을 모드에 맞게 검증하고 타일 항목을 만든다.
 *
 * - `image-to-pdf`: 이미지 1장 = 항목 1개.
 * - `pdf-to-image`: PDF 1개의 **각 페이지**가 하나의 `pdf-page` 항목이 된다.
 *   첨부 직후에는 타일용 썸네일(ObjectURL)을 만들고, 원본 `File` 과 `pageNumber` 를 함께 보관해
 *   내보내기 때 해당 페이지를 다시 렌더링한다.
 */
export async function prepareFiles(
  incoming: File[],
  mode: 'image-to-pdf' | 'pdf-to-image',
  onProgress?: (done: number, total: number) => void,
): Promise<{ ready: PreparedFile[]; errors: string[] }> {
  const ready: PreparedFile[] = [];
  const errors: string[] = [];

  if (mode === 'image-to-pdf') {
    for (const file of incoming) {
      if (!isImageFile(file)) {
        errors.push(`${file.name}: 이미지 파일(PNG · JPG · WEBP)만 첨부할 수 있습니다.`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      try {
        const size = await readImageSize(previewUrl);
        ready.push({
          id: createFileId(),
          file,
          originalFile: file,
          kind: 'image',
          previewUrl,
          width: size.width,
          height: size.height,
        });
      } catch {
        URL.revokeObjectURL(previewUrl);
        errors.push(`${file.name}: 이미지를 열 수 없습니다.`);
      }
    }
    return { ready, errors };
  }

  // PDF → Image: 먼저 첨부한 PDF 의 페이지 수를 확인해 진행률 분모를 정한다.
  const { getPdfPageCount } = await import('./pdfjs');
  const pdfs: Array<{ file: File; pageCount: number }> = [];
  for (const file of incoming) {
    if (!isPdfFile(file)) {
      errors.push(`${file.name}: PDF 파일만 첨부할 수 있습니다.`);
      continue;
    }
    try {
      const pageCount = await getPdfPageCount(file);
      pdfs.push({ file, pageCount });
    } catch {
      errors.push(`${file.name}: PDF를 열 수 없습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다.`);
    }
  }

  const totalPages = pdfs.reduce((sum, pdf) => sum + pdf.pageCount, 0);
  if (totalPages === 0) return { ready, errors };

  onProgress?.(0, totalPages);
  let done = 0;
  const { renderPdfThumbnails } = await import('./pdfToImages');

  for (const pdf of pdfs) {
    try {
      const thumbnails = await renderPdfThumbnails(pdf.file, {
        onPage: () => {
          done += 1;
          onProgress?.(done, totalPages);
        },
      });
      for (const thumb of thumbnails) {
        ready.push({
          id: createFileId(),
          file: pdf.file,
          sourceFile: pdf.file,
          kind: 'pdf-page',
          previewUrl: thumb.previewUrl,
          width: thumb.width,
          height: thumb.height,
          sourceFileName: pdf.file.name,
          pageNumber: thumb.pageNumber,
          sourcePageCount: thumb.totalPages,
          size: thumb.size,
        });
      }
    } catch {
      done += pdf.pageCount;
      onProgress?.(done, totalPages);
      errors.push(`${pdf.file.name}: 페이지를 이미지로 불러오지 못했습니다.`);
    }
  }

  return { ready, errors };
}
