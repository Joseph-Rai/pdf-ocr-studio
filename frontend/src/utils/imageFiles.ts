import i18n from '../i18n';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
export const PDF_ACCEPT = 'application/pdf,.pdf';
/** Image → PDF: 일반 이미지와 스캔 PDF 를 함께 첨부할 수 있다 */
export const IMAGE_AND_PDF_ACCEPT = `${IMAGE_ACCEPT},${PDF_ACCEPT}`;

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
    image.onerror = () => reject(new Error(i18n.t('upload.error.readImage')));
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
 * - `image-to-pdf`: 이미지 1장 = 항목 1개. 첨부한 **PDF(스캔 PDF)** 는 페이지마다 JPEG 이미지로
 *   렌더링해 똑같이 `kind: 'image'` 항목으로 넣는다(파일 첨부이므로 스캔 보정 큐에는 넣지 않는다).
 * - `scan`(Doc Scanner): 이미지 1장 = 항목 1개(`kind: 'image'`). 이미지 파일만 받는다.
 * - `pdf-to-image`: PDF 1개의 **각 페이지**가 하나의 `pdf-page` 항목이 된다.
 *   첨부 직후에는 타일용 썸네일(ObjectURL)을 만들고, 원본 `File` 과 `pageNumber` 를 함께 보관해
 *   내보내기 때 해당 페이지를 다시 렌더링한다.
 */
export async function prepareFiles(
  incoming: File[],
  mode: 'image-to-pdf' | 'pdf-to-image' | 'scan',
  onProgress?: (done: number, total: number) => void,
): Promise<{ ready: PreparedFile[]; errors: string[] }> {
  const ready: PreparedFile[] = [];
  const errors: string[] = [];

  if (mode === 'scan') {
    // Doc Scanner: 이미지 파일만 받는다. (PDF · 기타 파일은 안내하고 건너뛴다)
    for (const file of incoming) {
      if (!isImageFile(file)) {
        errors.push(i18n.t('upload.error.imageOnly', { 0: file.name }));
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
        errors.push(i18n.t('upload.error.imageOpen', { 0: file.name }));
      }
    }
    return { ready, errors };
  }

  if (mode === 'image-to-pdf') {
    // ① 먼저 어떤 파일이 왔는지 가리고, PDF 는 페이지 수를 읽어 진행률 분모를 정한다.
    //    (암호 · 손상 PDF 는 여기서 걸러 오류로 알리고, 나머지 정상 파일은 그대로 첨부한다)
    const pdfPageCounts = new Map<File, number>();
    let totalPdfPages = 0;
    const { getPdfPageCount } = await import('./pdfjs');
    for (const file of incoming) {
      if (isImageFile(file)) continue;
      if (!isPdfFile(file)) {
        errors.push(i18n.t('upload.error.unsupported', { 0: file.name }));
        continue;
      }
      try {
        const pageCount = await getPdfPageCount(file);
        pdfPageCounts.set(file, pageCount);
        totalPdfPages += pageCount;
      } catch {
        errors.push(i18n.t('upload.error.pdfOpen', { 0: file.name }));
      }
    }
    if (totalPdfPages > 0) onProgress?.(0, totalPdfPages);

    // ② 들어온 순서 그대로 항목을 만든다 — 이미지와 PDF 페이지가 섞여도 순서가 유지된다.
    const { renderPdfToWorkflowImages } = await import('./pdfToImages');
    let pdfPagesDone = 0;
    for (const file of incoming) {
      if (isImageFile(file)) {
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
          errors.push(i18n.t('upload.error.imageOpen', { 0: file.name }));
        }
        continue;
      }
      const pageCount = pdfPageCounts.get(file);
      if (pageCount === undefined) continue; // 페이지 수를 못 읽어 이미 오류로 걸러진 PDF
      try {
        const pages = await renderPdfToWorkflowImages(file, {
          onPage: () => {
            pdfPagesDone += 1;
            onProgress?.(pdfPagesDone, totalPdfPages);
          },
        });
        for (const page of pages) {
          // 일반 첨부 이미지와 똑같은 항목 — 타일 · 텍스트 인식 · 병합이 그대로 동작한다.
          // (파일 첨부이므로 스캔 보정 큐에는 넣지 않는다)
          const pageFile = new File([page.blob], page.fileName, {
            type: 'image/jpeg',
            lastModified: file.lastModified,
          });
          ready.push({
            id: createFileId(),
            file: pageFile,
            originalFile: pageFile,
            kind: 'image',
            previewUrl: URL.createObjectURL(page.blob),
            width: page.width,
            height: page.height,
            size: page.blob.size,
          });
        }
      } catch {
        pdfPagesDone += pageCount;
        onProgress?.(pdfPagesDone, totalPdfPages);
        errors.push(i18n.t('upload.error.pdfPage', { 0: file.name }));
      }
    }
    return { ready, errors };
  }

  // PDF → Image: 먼저 첨부한 PDF 의 페이지 수를 확인해 진행률 분모를 정한다.
  const { getPdfPageCount } = await import('./pdfjs');
  const pdfs: Array<{ file: File; pageCount: number }> = [];
  for (const file of incoming) {
    if (!isPdfFile(file)) {
      errors.push(i18n.t('upload.error.pdfOnly', { 0: file.name }));
      continue;
    }
    try {
      const pageCount = await getPdfPageCount(file);
      pdfs.push({ file, pageCount });
    } catch {
      errors.push(i18n.t('upload.error.pdfOpen', { 0: file.name }));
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
      errors.push(i18n.t('upload.error.pdfPageLoad', { 0: pdf.file.name }));
    }
  }

  return { ready, errors };
}
