/**
 * 워크플로 단계 메타데이터(경로 · 메시지 키).
 * 라벨 문구는 `messages_*.properties` 의 `step.*` 키에서 가져온다.
 */
export type StepKey = 'mode' | 'upload' | 'ocr' | 'merge' | 'complete' | 'scanSave';

export type StepMode = 'image-to-pdf' | 'pdf-to-image' | 'scan' | null;

export interface StepMeta {
  key: StepKey;
  path: string;
  /** 화면 표시 라벨의 메시지 키 */
  labelKey: string;
}

/** Image → PDF: 텍스트 인식 단계를 포함한 5단계 */
export const STEPS: StepMeta[] = [
  { key: 'mode', path: '/', labelKey: 'step.mode' },
  { key: 'upload', path: '/upload', labelKey: 'step.upload' },
  { key: 'ocr', path: '/ocr', labelKey: 'step.ocr' },
  { key: 'merge', path: '/merge', labelKey: 'step.merge' },
  { key: 'complete', path: '/complete', labelKey: 'step.complete' },
];

/** PDF → Image: 파일 첨부 화면에서 바로 변환 · 완료 — 텍스트 인식 · 변환 설정 단계 없이 3단계 */
export const PDF_TO_IMAGE_STEPS: StepMeta[] = STEPS.filter(
  (step) => step.key !== 'ocr' && step.key !== 'merge',
);

/**
 * Doc Scanner(`scan`): 작업 선택 → ① 촬영 · 첨부 → ② 보정 · 이미지 저장.
 * ①② 는 같은 `/upload` 화면에서 파일이 붙기 전(①)과 붙은 뒤(②)로 나뉜다.
 */
export const SCAN_STEPS: StepMeta[] = [
  { key: 'mode', path: '/', labelKey: 'step.mode' },
  { key: 'upload', path: '/upload', labelKey: 'step.scanCapture' },
  { key: 'scanSave', path: '/upload', labelKey: 'step.scanSave' },
];

/** 작업 유형에 맞는 스텝 목록을 돌려준다. 작업 유형을 고르기 전에는 기본 5단계를 보여 준다. */
export function stepsForMode(mode: StepMode): StepMeta[] {
  if (mode === 'pdf-to-image') return PDF_TO_IMAGE_STEPS;
  if (mode === 'scan') return SCAN_STEPS;
  return STEPS;
}

/** 현재 URL 경로에 해당하는 스텝 키를 돌려준다. */
export function stepFromPath(pathname: string): StepKey {
  if (pathname.startsWith('/upload')) return 'upload';
  if (pathname.startsWith('/ocr')) return 'ocr';
  if (pathname.startsWith('/merge')) return 'merge';
  if (pathname.startsWith('/complete')) return 'complete';
  return 'mode';
}
