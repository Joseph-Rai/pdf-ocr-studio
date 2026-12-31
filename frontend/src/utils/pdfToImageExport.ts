import type {
  GeneratedImage,
  OutputFormat,
  WorkflowFile,
  WorkflowResult,
} from '../store/usePdfWorkflowStore';
import { baseName } from './format';

export interface ExportPdfImagesArgs {
  files: WorkflowFile[];
  format: OutputFormat;
  scale: 1 | 2;
  /** 결과 ZIP 파일명 (예: `sample_images.zip`) */
  fileName: string;
  /** 페이지 1장을 변환할 때마다 호출된다 — 시작 직후 `0 / N` 도 한 번 호출한다. */
  onProgress?: (done: number, total: number) => void;
}

/**
 * 다음 페인트까지 양보해 진행 카운터 · 진행 바가 화면에 실제로 그려지게 한다.
 *
 * - 문서가 이미 숨겨져 있으면(`document.hidden`) 즉시 양보한다 — 앱을 바꾸자마자 변환을 눌렀을 때
 *   `requestAnimationFrame` 이 오지 않아 진행률이 0% 에 멈춘 것처럼 보이는 일을 막는다.
 * - 숨겨진 뒤에도 한 번은 페인트를 기다리지 못할 수 있으므로, rAF 가 오지 않으면 안전 시간 뒤에 진행한다.
 */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document !== 'undefined' && document.hidden) {
      resolve();
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      let settled = false;
      let fallbackTimer = 0;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (fallbackTimer) window.clearTimeout(fallbackTimer);
        resolve();
      };
      requestAnimationFrame(finish);
      fallbackTimer = window.setTimeout(finish, 120);
      return;
    }
    window.setTimeout(resolve, 0);
  });
}

/**
 * PDF → Image: 현재 순서의 페이지 항목들을 고해상도로 렌더링해 `WorkflowResult`(kind: 'images')로 돌려준다.
 *
 * - 페이지 N장이 끝날 때마다 `onProgress(done, total)` 로 진행 상황을 알린다(시작 직후 `0 / N` 포함).
 * - 각 페이지 렌더링 사이에 `nextPaint()` 로 브라우저 페인트를 양보해, 많은 페이지에서도
 *   진행 카운터와 진행 바가 멈추지 않고 실제로 갱신된다.
 * - 결과 이미지 이름은 `{원본파일명}_p01.png` 형태이며, ZIP 은 완료 화면에서 다운로드할 때 만든다.
 */
export async function exportPdfPagesAsImages({
  files,
  format,
  scale,
  fileName,
  onProgress,
}: ExportPdfImagesArgs): Promise<WorkflowResult> {
  const started = performance.now();
  const totalPages = files.length;
  const pageRefs = files.map((file) => ({
    file: file.sourceFile ?? file.file,
    // 방어적으로, 페이지 번호가 없는 항목은 1페이지로 간주한다.
    pageNumber: file.pageNumber ?? 1,
  }));

  onProgress?.(0, totalPages);
  await nextPaint();

  const { renderPdfPageRefsToImages } = await import('./pdfToImages');
  const rendered = await renderPdfPageRefsToImages(
    pageRefs,
    { format, scale },
    (done, total) => {
      onProgress?.(done, total);
    },
  );

  // 현재 사용자가 정한 순서 그대로 `원본파일명_p01.png` 형태로 이름을 붙인다.
  const images: GeneratedImage[] = rendered.map((page, index) => {
    const source = files[index];
    const sourceName = source.sourceFileName ?? source.file.name;
    const sourceBase = baseName(sourceName) || 'page';
    const pageLabel = String(source.pageNumber ?? index + 1).padStart(2, '0');
    return {
      id: `${source.id}-out-${index + 1}`,
      name: `${sourceBase}_p${pageLabel}.${format}`,
      blob: page.blob,
      url: page.url,
      width: page.width,
      height: page.height,
      pageIndex: source.pageNumber ?? page.pageIndex,
      sourceName,
    };
  });

  return {
    kind: 'images',
    mode: 'pdf-to-image',
    fileName,
    blob: null,
    images,
    pageCount: images.length,
    totalBytes: images.reduce((sum, image) => sum + image.blob.size, 0),
    durationMs: performance.now() - started,
    ocrApplied: false,
    ocrPages: [],
  };
}
