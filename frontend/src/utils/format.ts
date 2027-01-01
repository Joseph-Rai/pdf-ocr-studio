import i18n from '../i18n';

/** 파일 크기를 사람이 읽기 쉬운 문자열로 바꾼다. (예: 1.2 MB) */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : decimals)} ${units[index]}`;
}

/** 소요 시간을 한국어 문자열로 바꾼다. (예: 0.42초, 1분 3초) */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return i18n.t('format.seconds', { 0: seconds.toFixed(2) });
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return i18n.t('format.minutesSeconds', { 0: minutes, 1: rest });
}

/** 확장자를 제외한 파일 이름을 돌려준다. */
export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** 다운로드 파일명용 타임스탬프 (YYYYMMDD-HHmmss) */
export function fileStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes(),
  )}${pad(date.getSeconds())}`;
}

/** 파일명에 쓸 수 없는 문자(\ / : * ? " < > |)와 제어 문자를 제거한다. */
export function sanitizeFileNamePart(value: string): string {
  return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ');
}

/** 파일명 입력값을 확장자를 뺀 최종 이름으로 다듬는다. 비면 fallback을 쓴다. */
export function finalizeFileNamePart(value: string, fallback: string, extension: string): string {
  let cleaned = sanitizeFileNamePart(value).trim();
  const extPattern = new RegExp(`${extension.replace('.', '\\.')}$`, 'i');
  cleaned = cleaned.replace(extPattern, '').trim();
  cleaned = cleaned.replace(/[. ]+$/g, '');
  if (cleaned.length > 80) cleaned = cleaned.slice(0, 80).trim();
  return cleaned || fallback;
}

/** 아주 긴 파일 이름을 카드 폭에 맞게 줄인다. (확장자는 유지) */
export function middleTruncate(name: string, maxLength = 28): string {
  if (name.length <= maxLength) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot) : '';
  const head = name.slice(0, Math.max(8, maxLength - ext.length - 6));
  return `${head}…${ext}`;
}
