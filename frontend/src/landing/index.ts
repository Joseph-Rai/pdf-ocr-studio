import type { LanguageCode } from '../i18n';
import type { LandingContent, LandingId } from './types';

export type { LandingId, LandingContent, LandingFaqItem, LandingFact, LandingScreenshot, LandingStep } from './types';

/**
 * 검색 유입 전용 랜딩 페이지(`/pdf-ocr/` · `/doc-scanner/`)의 본문 — 페이지 × 언어별 지연 청크.
 *
 * - 처음 라우트 청크에는 로더 표만 들어가고, 실제 본문은 그 페이지 · 그 언어를 열 때만 내려받는다.
 * - 한 번 내려받은 본문은 캐시해 두어 언어를 오갈 때 다시 요청하지 않는다.
 * - 아직 없는 언어(또는 청크 로드 실패)는 한국어 원고로 폴백한다.
 */
type LandingModule = { default: LandingContent };
type LandingLoader = () => Promise<LandingModule>;

const LANDING_LOADERS: Record<LandingId, Record<LanguageCode, LandingLoader>> = {
  pdfOcr: {
    ko: () => import('./locales/ko/pdfOcr'),
    en: () => import('./locales/en/pdfOcr'),
    es: () => import('./locales/es/pdfOcr'),
    ja: () => import('./locales/ja/pdfOcr'),
    'zh-CN': () => import('./locales/zh-CN/pdfOcr'),
    ru: () => import('./locales/ru/pdfOcr'),
    vi: () => import('./locales/vi/pdfOcr'),
  },
  docScanner: {
    ko: () => import('./locales/ko/docScanner'),
    en: () => import('./locales/en/docScanner'),
    es: () => import('./locales/es/docScanner'),
    ja: () => import('./locales/ja/docScanner'),
    'zh-CN': () => import('./locales/zh-CN/docScanner'),
    ru: () => import('./locales/ru/docScanner'),
    vi: () => import('./locales/vi/docScanner'),
  },
};

const landingCache = new Map<string, LandingContent>();
const pendingLoads = new Map<string, Promise<LandingContent | undefined>>();

function cacheKey(id: LandingId, lang: LanguageCode): string {
  return `${id}:${lang}`;
}

/** 이미 내려받아 캐시에 있는 본문(없으면 undefined) — 언어 전환 시 한 프레임 깜빡임 없이 바로 그린다. */
export function getCachedLandingContent(id: LandingId, lang: LanguageCode): LandingContent | undefined {
  return landingCache.get(cacheKey(id, lang));
}

/** 페이지 × 언어 본문을 지연 로딩한다(캐시 · 중복 요청 방지 · 한국어 폴백). */
export function loadLandingContent(id: LandingId, lang: LanguageCode): Promise<LandingContent | undefined> {
  const cached = landingCache.get(cacheKey(id, lang));
  if (cached) return Promise.resolve(cached);

  const pending = pendingLoads.get(cacheKey(id, lang));
  if (pending) return pending;

  const loader = LANDING_LOADERS[id]?.[lang] ?? LANDING_LOADERS[id]?.ko;
  if (!loader) return Promise.resolve(undefined);

  const load = loader()
    .then((mod) => {
      landingCache.set(cacheKey(id, lang), mod.default);
      return mod.default;
    })
    .catch((error) => {
      console.error(`[landing] ${id}(${lang}) 본문을 불러오지 못했습니다`, error);
      if (lang === 'ko') return undefined;
      return loadLandingContent(id, 'ko');
    })
    .finally(() => {
      pendingLoads.delete(cacheKey(id, lang));
    });
  pendingLoads.set(cacheKey(id, lang), load);
  return load;
}
