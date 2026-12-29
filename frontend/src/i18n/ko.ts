/**
 * 화면 문자열의 기본(한국어) 리소스.
 * 다국어 확장을 대비해 스텝 메타데이터와 자주 쓰는 공통 문구를 키로 분리해 둔다.
 */
export type StepKey = 'mode' | 'upload' | 'ocr' | 'merge' | 'complete';

export interface StepMeta {
  key: StepKey;
  path: string;
  label: string;
  shortLabel: string;
}

export const STEPS: StepMeta[] = [
  { key: 'mode', path: '/', label: '작업 선택', shortLabel: '작업' },
  { key: 'upload', path: '/upload', label: '파일 첨부', shortLabel: '첨부' },
  { key: 'ocr', path: '/ocr', label: 'OCR 인식', shortLabel: 'OCR' },
  { key: 'merge', path: '/merge', label: '변환 설정', shortLabel: '설정' },
  { key: 'complete', path: '/complete', label: '완료', shortLabel: '완료' },
];

/** 현재 URL 경로에 해당하는 스텝 키를 돌려준다. */
export function stepFromPath(pathname: string): StepKey {
  if (pathname.startsWith('/upload')) return 'upload';
  if (pathname.startsWith('/ocr')) return 'ocr';
  if (pathname.startsWith('/merge')) return 'merge';
  if (pathname.startsWith('/complete')) return 'complete';
  return 'mode';
}

export const ko = {
  brand: 'PDF OCR Studio',
  trustBadge: '파일은 브라우저에서만 처리',
  actions: {
    next: '다음 단계',
    prev: '이전',
    download: '다운로드',
    restart: '새 작업 시작',
    skip: '건너뛰고 다음으로',
    runOcr: 'OCR 실행 후 다음으로',
    merge: 'PDF 합치기',
    convert: '이미지 변환',
  },
  mode: {
    'image-to-pdf': 'Image → PDF',
    'pdf-to-image': 'PDF → Image',
  },
} as const;
