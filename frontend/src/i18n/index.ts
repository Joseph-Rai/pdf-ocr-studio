import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import messages from 'virtual:i18n-messages';

/**
 * 다국어(i18next) 설정.
 *
 * - 문자열 원본은 Spring `MessageSource` 호환 `messages_*.properties` 이고,
 *   Vite 플러그인(`vite-plugins/springPropertiesPlugin.ts`)이 빌드 · 개발 시점에
 *   `virtual:i18n-messages` 로 파싱해 준다(커밋되는 JSON 없음).
 * - 언어: ko · en · es · ja · zh-CN · ru · vi (7개). 기본 · 폴백은 `en`.
 * - 탐지 순서: 쿠키(`pdf_ocr_lang`) → 브라우저 언어(`navigator`). 고른 언어는 쿠키에 1년 저장.
 * - 키는 점 표기 그대로의 평면 키(`keySeparator: false`) — `foo` · `foo.bar` 충돌 방지.
 */

export const SUPPORTED_LANGUAGES = [
  { code: 'ko', short: 'KO', nativeName: '한국어' },
  { code: 'en', short: 'EN', nativeName: 'English' },
  { code: 'es', short: 'ES', nativeName: 'Español' },
  { code: 'ja', short: 'JA', nativeName: '日本語' },
  { code: 'zh-CN', short: 'ZH', nativeName: '简体中文' },
  { code: 'ru', short: 'RU', nativeName: 'Русский' },
  { code: 'vi', short: 'VI', nativeName: 'Tiếng Việt' },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';
export const LANGUAGE_COOKIE = 'pdf_ocr_lang';
const SUPPORTED_CODES = SUPPORTED_LANGUAGES.map((item) => item.code) as readonly string[];

/**
 * 브라우저 · 쿠키의 언어 코드를 지원 언어 7개 중 하나로 정규화한다.
 * - `zh`, `zh-Hans`, `zh-CN`, `zh-SG`, `zh-Hant` … → `zh-CN`
 * - 그 밖의 미지원 언어(예: `fr`) → `en` 폴백
 */
export function normalizeLanguage(input: string | null | undefined): LanguageCode {
  const raw = (input ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (!raw) return DEFAULT_LANGUAGE;
  if (raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN';
  const base = raw.split('-')[0];
  const matched = SUPPORTED_CODES.find((code) => code.toLowerCase() === raw || code.toLowerCase() === base);
  return (matched as LanguageCode | undefined) ?? DEFAULT_LANGUAGE;
}

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return Boolean(value) && SUPPORTED_CODES.includes(value as string);
}

export function languageShort(code: string): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.short ?? code.toUpperCase();
}

export function languageNativeName(code: string): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.nativeName ?? code;
}

const resources: Record<string, { translation: Record<string, string> }> = {};
for (const code of SUPPORTED_CODES) {
  resources[code] = { translation: (messages as Record<string, Record<string, string>>)[code] ?? {} };
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_CODES],
    nonExplicitSupportedLngs: false,
    keySeparator: false,
    nsSeparator: false,
    defaultNS: 'translation',
    interpolation: { escapeValue: false },
    detection: {
      order: ['cookie', 'navigator'],
      lookupCookie: LANGUAGE_COOKIE,
      caches: ['cookie'],
      cookieMinutes: 60 * 24 * 365,
      cookieOptions: { path: '/', sameSite: 'lax' },
      convertDetectedLanguage: (lng: string) => normalizeLanguage(lng),
    },
    react: { useSuspense: false },
  });

/** i18next 의 현재 언어(정규화된 7개 코드 중 하나) */
export function currentLanguage(): LanguageCode {
  const lng = i18n.resolvedLanguage || i18n.language;
  return (isLanguageCode(lng) ? lng : normalizeLanguage(lng)) as LanguageCode;
}

// 문서 메타(`<html lang>` · `document.title`) 동기화 --------------------------------

/** 문서 제목으로 쓰는 메시지 키 — 기본은 `meta.title`, 가이드 · 약관 화면은 각자의 키 */
export type DocumentTitleKey = 'meta.title' | 'meta.guideTitle' | 'meta.privacyTitle' | 'meta.termsTitle';
let activeTitleKey: DocumentTitleKey = 'meta.title';

/** 문서 제목 키에 짝지어 메타 설명(`<meta name="description">` · OG · Twitter)에 쓰는 메시지 키 */
const DOCUMENT_DESCRIPTION_KEYS: Record<DocumentTitleKey, string> = {
  'meta.title': 'meta.description',
  'meta.guideTitle': 'meta.description',
  'meta.privacyTitle': 'meta.privacyDescription',
  'meta.termsTitle': 'meta.termsDescription',
};

function setMetaContent(attribute: 'name' | 'property', key: string, content: string): void {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export function applyDocumentMeta(): void {
  if (typeof document === 'undefined') return;
  const lng = currentLanguage();
  document.documentElement.lang = lng;
  const title = i18n.t(activeTitleKey);
  document.title = title;
  const description = i18n.t(DOCUMENT_DESCRIPTION_KEYS[activeTitleKey] ?? 'meta.description');
  setMetaContent('name', 'description', description);
  setMetaContent('property', 'og:title', title);
  setMetaContent('property', 'og:description', description);
  setMetaContent('name', 'twitter:title', title);
  setMetaContent('name', 'twitter:description', description);
}

/** 화면이 문서 제목 키를 바꿀 때 부른다(가이드 화면 진입 · 이탈). 언어가 바뀌어도 이 키로 다시 맞춘다. */
export function setDocumentTitleKey(key: DocumentTitleKey): void {
  activeTitleKey = key;
  applyDocumentMeta();
}

i18n.on('languageChanged', () => {
  applyDocumentMeta();
});

applyDocumentMeta();

export default i18n;
