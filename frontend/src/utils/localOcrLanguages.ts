/**
 * 무료(브라우저 로컬) 텍스트 인식이 지원하는 대상 언어 목록과 메타데이터.
 *
 * - UI 표시에 기술 용어(엔진 · 모델 파일 형식 등)를 노출하지 않는다.
 * - 언어 데이터는 외부 CDN 에서 한 번만 내려받아 Cache API(`pdf-ocr-lang-v1`)에 보관한다.
 *   (PWA 앱 셸 precache 에는 포함되지 않는다)
 */

export type LocalOcrLangCode = 'kor' | 'eng' | 'jpn' | 'chi_sim' | 'spa' | 'rus' | 'vie';

export const LOCAL_OCR_LANGUAGES: readonly LocalOcrLangCode[] = [
  'kor',
  'eng',
  'jpn',
  'chi_sim',
  'spa',
  'rus',
  'vie',
];

/** Cache API 저장소 이름 — 언어 데이터 전용(모델 캐시 `pdf-ocr-models-v1` 와 분리) */
export const LOCAL_OCR_LANG_CACHE = 'pdf-ocr-lang-v1';

/** 언어 데이터 압축 파일 크기(바이트) — CDN `Content-Length` 를 읽지 못할 때 진행률 기준으로 쓴다. */
export const LOCAL_OCR_LANG_BYTES: Record<LocalOcrLangCode, number> = {
  kor: 1_572_336,
  eng: 2_952_873,
  jpn: 2_030_256,
  chi_sim: 1_718_768,
  spa: 2_100_190,
  rus: 2_679_598,
  vie: 1_423_003,
};

/** 화면에 보여 줄 언어 이름 메시지 키 */
export const LOCAL_OCR_LANG_LABEL_KEYS: Record<LocalOcrLangCode, string> = {
  kor: 'ocr.local.lang.kor',
  eng: 'ocr.local.lang.eng',
  jpn: 'ocr.local.lang.jpn',
  chi_sim: 'ocr.local.lang.chi_sim',
  spa: 'ocr.local.lang.spa',
  rus: 'ocr.local.lang.rus',
  vie: 'ocr.local.lang.vie',
};

/**
 * 언어 데이터가 있는 CDN 경로(디렉터리).
 * 브라우저 로컬 인식 엔진이 `{base}/{lang}.traineddata.gz` 를 가져온다.
 * (vite.config.ts 의 런타임 캐시 규칙도 같은 경로 구조를 가리킨다)
 */
export function localOcrLangBaseUrl(code: LocalOcrLangCode): string {
  return `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${code}/4.0.0_best_int`;
}

export function localOcrLangDataUrl(code: LocalOcrLangCode): string {
  return `${localOcrLangBaseUrl(code)}/${code}.traineddata.gz`;
}

/** 언어 데이터 크기를 사람이 읽기 쉬운 MB 문자열로 (소수 첫째 자리) */
export function localOcrLangSizeMb(code: LocalOcrLangCode): string {
  return (LOCAL_OCR_LANG_BYTES[code] / (1024 * 1024)).toFixed(1);
}

/** 앱 UI 언어 코드 → 무료 인식 대상 언어 기본값 */
export function defaultLocalOcrLangFor(uiLanguage: string | null | undefined): LocalOcrLangCode {
  switch ((uiLanguage ?? '').toLowerCase()) {
    case 'en':
      return 'eng';
    case 'ja':
      return 'jpn';
    case 'zh-cn':
    case 'zh':
      return 'chi_sim';
    case 'es':
      return 'spa';
    case 'ru':
      return 'rus';
    case 'vi':
      return 'vie';
    default:
      return 'kor';
  }
}

export function isLocalOcrLangCode(value: unknown): value is LocalOcrLangCode {
  return typeof value === 'string' && (LOCAL_OCR_LANGUAGES as readonly string[]).includes(value);
}
