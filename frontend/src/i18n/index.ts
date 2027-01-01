import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import messages from 'virtual:i18n-messages';

/**
 * 다국어(i18next) 설정 · 언어별 URL.
 *
 * - 문자열 원본은 Spring `MessageSource` 호환 `messages_*.properties` 이고,
 *   Vite 플러그인(`vite-plugins/springPropertiesPlugin.ts`)이 빌드 · 개발 시점에
 *   `virtual:i18n-messages` 로 파싱해 준다(커밋되는 JSON 없음).
 * - 언어: ko · en · es · ja · zh-CN · ru · vi (7개). 기본 언어는 `ko` 이며 루트 `/` 가 한국어다.
 * - URL 접두사: `/` → ko, `/en/` · `/es/` · `/ja/` · `/zh-cn/` · `/ru/` · `/vi/` → 각 언어 랜딩.
 *   경로에 접두사가 있으면 쿠키보다 URL 을 우선한다(크롤러가 받는 정적 HTML 의 언어와 화면을 일치).
 * - 접두사가 없는 경로는 쿠키(`pdf_ocr_lang`) → 없으면 `ko`. 고른 언어는 쿠키에 1년 저장한다.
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

export const DEFAULT_LANGUAGE: LanguageCode = 'ko';
/** 누락된 키의 폴백 언어 (7개 언어 키가 모두 동기화돼 있어 평소에는 쓰이지 않는다) */
export const FALLBACK_LANGUAGE: LanguageCode = 'en';
export const LANGUAGE_COOKIE = 'pdf_ocr_lang';
export const SITE_ORIGIN = 'https://pdf.oxstone.net';
const SUPPORTED_CODES = SUPPORTED_LANGUAGES.map((item) => item.code) as readonly string[];
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** 언어별 URL 접두사 세그먼트(한국어는 접두사 없음 → `/`) */
export const LOCALE_URL_SEGMENTS: Record<LanguageCode, string> = {
  ko: '',
  en: 'en',
  es: 'es',
  ja: 'ja',
  'zh-CN': 'zh-cn',
  ru: 'ru',
  vi: 'vi',
};

/** 언어별 Open Graph `og:locale` 값 */
export const LOCALE_OG_LOCALES: Record<LanguageCode, string> = {
  ko: 'ko_KR',
  en: 'en_US',
  es: 'es_ES',
  ja: 'ja_JP',
  'zh-CN': 'zh_CN',
  ru: 'ru_RU',
  vi: 'vi_VN',
};

/**
 * 언어 코드 · 세그먼트를 지원 언어 7개 중 하나로 정규화한다.
 * - `zh`, `zh-Hans`, `zh-CN`, `zh-SG`, `zh-Hant` … → `zh-CN`
 * - 그 밖의 미지원 언어(예: `fr`) → `ko` 폴백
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

/** URL 첫 세그먼트(예: `en` · `zh-cn` · `ko`)를 언어 코드로 바꾼다. 지원하지 않는 세그먼트면 null. */
export function localeCodeFromSegment(segment: string | null | undefined): LanguageCode | null {
  const raw = (segment ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'zh-cn' || raw === 'zh') return 'zh-CN';
  if (raw === 'ko') return 'ko';
  const matched = SUPPORTED_LANGUAGES.find((item) => item.code.toLowerCase() === raw);
  return matched ? matched.code : null;
}

/** 경로 첫 세그먼트가 지원 언어의 URL 접두사인지 판별한다. (`/` · `/upload` → null, `/en/` → `en`) */
export function localeFromPathname(pathname: string): LanguageCode | null {
  const first = pathname.split('/')[1] ?? '';
  if (!first) return null;
  return localeCodeFromSegment(first);
}

/** 해당 언어의 랜딩 경로 (`/` 또는 `/en/`). */
export function localeLandingPath(code: LanguageCode): string {
  const segment = LOCALE_URL_SEGMENTS[code];
  return segment ? `/${segment}/` : '/';
}

/** 랜딩 경로(`/` · `/en` · `/en/` …)인지 — 이 화면에서만 언어 전환 시 URL 을 함께 바꾼다. */
export function isLocaleLandingPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return true;
  return /^\/[^/]+$/.test(clean) && localeFromPathname(clean) !== null;
}

/**
 * 정적 폴더(`…/index.html`)로 서빙되어 URL 끝에 슬래시가 붙는 경로인지 판별한다.
 * Cloudflare Pages 는 `dist/privacy/index.html` 처럼 폴더가 있는 경로를 `/privacy/` 로 서빙하며,
 * 슬래시 없는 요청은 308 로 넘긴다. canonical · OG URL 도 최종 200 주소에 맞춘다.
 */
function hasDirectoryIndex(pathname: string): boolean {
  return (
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/guide' ||
    pathname.startsWith('/guide/')
  );
}

/** 현재 경로의 정규(canonical) URL — 언어 접두사 랜딩은 접두사를 유지하고, 내부 경로는 경로 그대로. */
export function canonicalUrlForPath(pathname: string): string {
  const clean = (pathname.split(/[?#]/, 1)[0] || '/').replace(/\/{2,}/g, '/');
  if (clean === '/' || clean === '') return `${SITE_ORIGIN}/`;
  const first = clean.split('/')[1] ?? '';
  const code = localeCodeFromSegment(first);
  if (code) {
    if (code === 'ko') return `${SITE_ORIGIN}/`;
    const prefix = LOCALE_URL_SEGMENTS[code];
    const rest = clean.slice(first.length + 1).replace(/\/+$/, '');
    return rest ? `${SITE_ORIGIN}/${prefix}${rest}` : `${SITE_ORIGIN}/${prefix}/`;
  }
  const noTrailing = clean.replace(/\/+$/, '');
  return `${SITE_ORIGIN}${noTrailing}${hasDirectoryIndex(noTrailing) ? '/' : ''}`;
}

/** 선택한 언어를 쿠키(`pdf_ocr_lang`)에 1년간 저장한다. */
export function persistLanguageCookie(code: LanguageCode): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${LANGUAGE_COOKIE}=${encodeURIComponent(code)}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

function readLanguageCookie(): LanguageCode | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LANGUAGE_COOKIE}=([^;]+)`));
  if (!match) return null;
  try {
    const value = decodeURIComponent(match[1]);
    return isLanguageCode(value) ? value : null;
  } catch {
    return null;
  }
}

const resources: Record<string, { translation: Record<string, string> }> = {};
for (const code of SUPPORTED_CODES) {
  resources[code] = { translation: (messages as Record<string, Record<string, string>>)[code] ?? {} };
}

function resolveInitialLanguage(): LanguageCode {
  if (typeof window !== 'undefined') {
    const pathLocale = localeFromPathname(window.location.pathname);
    if (pathLocale) return pathLocale;
  }
  return readLanguageCookie() ?? DEFAULT_LANGUAGE;
}

void i18n.use(initReactI18next).init({
  resources,
  lng: resolveInitialLanguage(),
  fallbackLng: FALLBACK_LANGUAGE,
  supportedLngs: [...SUPPORTED_CODES],
  nonExplicitSupportedLngs: false,
  keySeparator: false,
  nsSeparator: false,
  defaultNS: 'translation',
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

/** i18next 의 현재 언어(정규화된 7개 코드 중 하나) */
export function currentLanguage(): LanguageCode {
  const lng = i18n.resolvedLanguage || i18n.language;
  return (isLanguageCode(lng) ? lng : normalizeLanguage(lng)) as LanguageCode;
}

// 문서 메타(`<html lang>` · `document.title` · canonical · OG) 동기화 ----------------

/** 문서 제목으로 쓰는 메시지 키 — 기본은 `meta.title`, 가이드 · 약관 화면은 각자의 키 */
export type DocumentTitleKey = 'meta.title' | 'meta.guideTitle' | 'meta.privacyTitle' | 'meta.termsTitle';
let activeTitleKey: DocumentTitleKey = 'meta.title';

/**
 * 화면이 직접 정하는 문서 메타(활용 가이드 허브 · 개별 글) — 키가 아니라 실제 문구를 넣는다.
 * `null` 로 되돌리면 다시 `activeTitleKey` 의 메시지 키를 쓴다.
 */
interface DocumentMetaOverride {
  title: string;
  description: string;
}
let activeMetaOverride: DocumentMetaOverride | null = null;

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
  const title = activeMetaOverride?.title ?? i18n.t(activeTitleKey);
  document.title = title;
  const description =
    activeMetaOverride?.description ??
    i18n.t(DOCUMENT_DESCRIPTION_KEYS[activeTitleKey] ?? 'meta.description');
  setMetaContent('name', 'description', description);
  setMetaContent('property', 'og:title', title);
  setMetaContent('property', 'og:description', description);
  setMetaContent('property', 'og:locale', LOCALE_OG_LOCALES[lng]);
  setMetaContent('name', 'twitter:title', title);
  setMetaContent('name', 'twitter:description', description);

  const canonical = canonicalUrlForPath(window.location.pathname);
  let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.setAttribute('href', canonical);
  setMetaContent('property', 'og:url', canonical);
}

/** 화면이 문서 제목 키를 바꿀 때 부른다(가이드 · 약관 화면 진입 · 이탈). 언어가 바뀌어도 이 키로 다시 맞춘다. */
export function setDocumentTitleKey(key: DocumentTitleKey): void {
  activeTitleKey = key;
  applyDocumentMeta();
}

/**
 * 활용 가이드처럼 화면이 직접 제목 · 설명을 정할 때 부른다. `null` 이면 기본(`meta.title`)으로 돌아간다.
 * 언어가 바뀌거나 경로가 이동해도 이 값이 우선한다(화면이 떠날 때 반드시 `null` 로 되돌린다).
 */
export function setDocumentMetaOverride(meta: DocumentMetaOverride | null): void {
  activeMetaOverride = meta;
  applyDocumentMeta();
}

i18n.on('languageChanged', (lng) => {
  const code = isLanguageCode(lng) ? lng : normalizeLanguage(lng);
  persistLanguageCookie(code);
  applyDocumentMeta();
});

applyDocumentMeta();

export default i18n;
