/**
 * PC 클립보드 붙여넣기(`Ctrl+V` · `⌘+V`)로 복사한 이미지 · PDF 파일을 꺼내는 유틸.
 *
 * - 스크린샷 · 웹 이미지 복사는 `image/png` Blob 이지만 파일 이름이 `image.png` 처럼 일반적이라
 *   `clipboard-YYYYMMDD-HHmmss.png` 로 보기 좋은 이름을 붙인다.
 * - 파일 탐색기에서 복사한 파일(이미지 · PDF)은 원래 이름을 그대로 유지한다.
 * - 서버를 거치지 않고 브라우저 안에서만 처리한다.
 */

const IMAGE_MIME_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** `clipboard-YYYYMMDD-HHmmss.png` 형식의 타임스탬프 파일 이름 */
export function clipboardImageName(date: Date, extension: string, index = 0): string {
  const stamp = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(
    date.getHours(),
  )}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `clipboard-${stamp}${index > 0 ? `-${index + 1}` : ''}.${extension}`;
}

/** 이름이 붙지 않은 붙여넣기 이미지인지 (`image.png`, `blob`, 빈 이름 등) */
function isGenericImageName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return true;
  if (normalized === 'blob' || normalized.startsWith('blob:')) return true;
  return /^image\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/.test(normalized);
}

function isSupportedFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  if (type === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name || '');
}

/**
 * `paste` 이벤트의 `DataTransfer` 에서 이미지 · PDF 파일을 꺼낸다.
 * 텍스트만 복사한 경우처럼 파일이 없으면 빈 배열을 돌려준다.
 */
export function filesFromClipboard(data: DataTransfer | null | undefined, now = new Date()): File[] {
  if (!data) return [];
  const raw: File[] = [];

  // ① 파일 탐색기에서 복사한 파일 · 브라우저 스크린샷 등은 `files` 에 바로 들어온다.
  if (data.files && data.files.length > 0) {
    for (const file of Array.from(data.files)) raw.push(file);
  }
  // ② `files` 가 비어 있으면 `items` 에서 파일 항목만 꺼낸다(웹 이미지 복사 등).
  if (raw.length === 0 && data.items && data.items.length > 0) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file) raw.push(file);
    }
  }

  const files: File[] = [];
  let imageIndex = 0;
  for (const file of raw) {
    if (!isSupportedFile(file)) continue;
    const type = (file.type || '').toLowerCase();
    const isImage = type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
    if (isImage) {
      if (isGenericImageName(file.name)) {
        const extension = IMAGE_MIME_EXTENSION[type] ?? 'png';
        files.push(
          new File([file], clipboardImageName(now, extension, imageIndex), {
            type: file.type || `image/${extension === 'jpg' ? 'jpeg' : extension}`,
            lastModified: Date.now(),
          }),
        );
      } else {
        files.push(file);
      }
      imageIndex += 1;
    } else {
      files.push(file);
    }
  }
  return files;
}
