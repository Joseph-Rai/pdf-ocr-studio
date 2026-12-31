/**
 * 화면 문자열의 기본(한국어) 리소스.
 * 다국어 확장을 대비해 스텝 메타데이터와 자주 쓰는 공통 문구를 키로 분리해 둔다.
 */
export type StepKey = 'mode' | 'upload' | 'ocr' | 'merge' | 'complete';

export type StepMode = 'image-to-pdf' | 'pdf-to-image' | null;

export interface StepMeta {
  key: StepKey;
  path: string;
  label: string;
  shortLabel: string;
}

/** Image → PDF: 텍스트 인식 단계를 포함한 5단계 */
export const STEPS: StepMeta[] = [
  { key: 'mode', path: '/', label: '작업 선택', shortLabel: '작업' },
  { key: 'upload', path: '/upload', label: '파일 첨부', shortLabel: '첨부' },
  { key: 'ocr', path: '/ocr', label: '텍스트 인식', shortLabel: '인식' },
  { key: 'merge', path: '/merge', label: '변환 설정', shortLabel: '설정' },
  { key: 'complete', path: '/complete', label: '완료', shortLabel: '완료' },
];

/** PDF → Image: 파일 첨부 화면에서 바로 변환 · 완료 — 텍스트 인식 · 변환 설정 단계 없이 3단계 */
export const PDF_TO_IMAGE_STEPS: StepMeta[] = STEPS.filter(
  (step) => step.key !== 'ocr' && step.key !== 'merge',
);

/** 작업 유형에 맞는 스텝 목록을 돌려준다. 작업 유형을 고르기 전에는 기본 5단계를 보여 준다. */
export function stepsForMode(mode: StepMode): StepMeta[] {
  return mode === 'pdf-to-image' ? PDF_TO_IMAGE_STEPS : STEPS;
}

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
    runOcr: '텍스트 인식 실행',
    merge: 'PDF 합치기',
    convert: 'ZIP 내보내기',
  },
  mode: {
    'image-to-pdf': 'Image → PDF',
    'pdf-to-image': 'PDF → Image',
  },
  /** 텍스트 인식 언어 힌트 설정 — 기본은 자동 인식이고, 언어 선택은 참고용 힌트임을 함께 안내한다. */
  ocr: {
    language: {
      title: '인식 언어 힌트 (선택)',
      description:
        '기본은 자동 인식이에요. 특정 언어를 고르셔도 해당 언어로 고정되지 않고, 글자를 읽을 때 참고하는 힌트로만 쓰입니다.',
      auto: '자동 인식',
      autoHint: '추천 · 기본',
      hint: '힌트',
      summaryAuto: '인식 언어 자동 인식',
      summaryHintPrefix: '언어 힌트',
    },
  },
} as const;
