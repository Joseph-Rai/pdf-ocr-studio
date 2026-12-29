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
  file: File;
  kind: 'image' | 'pdf';
  previewUrl?: string;
  width?: number;
  height?: number;
  pageCount?: number;
}

export function createFileId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `f-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** 첨부한 파일을 모드에 맞게 검증하고 미리보기 · 크기 · 페이지 수를 준비한다. */
export async function prepareFiles(
  incoming: File[],
  mode: 'image-to-pdf' | 'pdf-to-image',
): Promise<{ ready: PreparedFile[]; errors: string[] }> {
  const ready: PreparedFile[] = [];
  const errors: string[] = [];

  for (const file of incoming) {
    if (mode === 'image-to-pdf') {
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
          kind: 'image',
          previewUrl,
          width: size.width,
          height: size.height,
        });
      } catch {
        URL.revokeObjectURL(previewUrl);
        errors.push(`${file.name}: 이미지를 열 수 없습니다.`);
      }
    } else {
      if (!isPdfFile(file)) {
        errors.push(`${file.name}: PDF 파일만 첨부할 수 있습니다.`);
        continue;
      }
      try {
        // pdf.js 는 PDF를 실제로 첨부할 때만 지연 로딩한다.
        const { getPdfPageCount } = await import('./pdfjs');
        const pageCount = await getPdfPageCount(file);
        ready.push({ id: createFileId(), file, kind: 'pdf', pageCount });
      } catch {
        errors.push(`${file.name}: PDF를 열 수 없습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다.`);
      }
    }
  }

  return { ready, errors };
}
