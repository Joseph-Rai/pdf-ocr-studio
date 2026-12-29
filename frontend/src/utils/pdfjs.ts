import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// pdf.js 렌더링은 워커에서 실행된다. Vite 가 별도 자산으로 내보낸 워커 URL 을 지정한다.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

/**
 * ArrayBuffer 로 PDFDocumentProxy 를 연다.
 * pdf.js 는 넘긴 TypedArray 를 워커로 transfer(분리)하므로 복사본을 넘긴다.
 */
export async function loadPdfDocument(data: ArrayBuffer) {
  const copy = new Uint8Array(data.slice(0));
  return pdfjsLib.getDocument({ data: copy }).promise;
}

/** PDF 파일의 전체 페이지 수를 읽는다. */
export async function getPdfPageCount(file: File): Promise<number> {
  const doc = await loadPdfDocument(await file.arrayBuffer());
  try {
    return doc.numPages;
  } finally {
    await doc.loadingTask.destroy();
  }
}
