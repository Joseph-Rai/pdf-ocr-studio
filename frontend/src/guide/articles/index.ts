import type { LanguageCode } from '../../i18n';
import type { GuideId } from '../guideCatalog';
import type { GuideArticle } from './types';

export type { GuideArticle, GuideBlock, GuideCalloutTone, GuideFaqItem, GuideSection } from './types';

/**
 * 새 활용 가이드 4편의 본문 — `/guide/api-key/` 는 별도 화면(`ApiKeyGuidePage`)이라 여기 없다.
 *
 * 5편(스캔 PDF · 손글씨 · 책 스캔 · 무료 vs Google API · 오버레이 편집기)의 7개 언어 본문을
 * **글 × 언어별 동적 `import()` 청크**로 나눠 둔다(lazy loading).
 * - 처음 라우트(`GuideArticlePage`) 청크에는 로더 표만 들어가고, 실제 본문(수십 KB)은
 *   해당 글 · 해당 언어를 열 때만 내려받는다 → 초기 메인 번들 크기는 늘지 않는다.
 * - 한 번 내려받은 본문은 캐시해 두어 언어를 오갈 때 다시 요청하지 않는다.
 * - 아직 없는 언어(또는 청크 로드 실패)는 한국어 원고로 폴백한다.
 */
type ArticleModule = { default: GuideArticle };
type ArticleLoader = () => Promise<ArticleModule>;

const ARTICLE_LOADERS: Record<GuideId, Record<LanguageCode, ArticleLoader>> = {
  scannedPdf: {
    ko: () => import('./locales/ko/scannedPdf'),
    en: () => import('./locales/en/scannedPdf'),
    es: () => import('./locales/es/scannedPdf'),
    ja: () => import('./locales/ja/scannedPdf'),
    'zh-CN': () => import('./locales/zh-CN/scannedPdf'),
    ru: () => import('./locales/ru/scannedPdf'),
    vi: () => import('./locales/vi/scannedPdf'),
  },
  handwriting: {
    ko: () => import('./locales/ko/handwriting'),
    en: () => import('./locales/en/handwriting'),
    es: () => import('./locales/es/handwriting'),
    ja: () => import('./locales/ja/handwriting'),
    'zh-CN': () => import('./locales/zh-CN/handwriting'),
    ru: () => import('./locales/ru/handwriting'),
    vi: () => import('./locales/vi/handwriting'),
  },
  bookScan: {
    ko: () => import('./locales/ko/bookScan'),
    en: () => import('./locales/en/bookScan'),
    es: () => import('./locales/es/bookScan'),
    ja: () => import('./locales/ja/bookScan'),
    'zh-CN': () => import('./locales/zh-CN/bookScan'),
    ru: () => import('./locales/ru/bookScan'),
    vi: () => import('./locales/vi/bookScan'),
  },
  freeVsGoogle: {
    ko: () => import('./locales/ko/freeVsGoogle'),
    en: () => import('./locales/en/freeVsGoogle'),
    es: () => import('./locales/es/freeVsGoogle'),
    ja: () => import('./locales/ja/freeVsGoogle'),
    'zh-CN': () => import('./locales/zh-CN/freeVsGoogle'),
    ru: () => import('./locales/ru/freeVsGoogle'),
    vi: () => import('./locales/vi/freeVsGoogle'),
  },
  overlayEditor: {
    ko: () => import('./locales/ko/overlayEditor'),
    en: () => import('./locales/en/overlayEditor'),
    es: () => import('./locales/es/overlayEditor'),
    ja: () => import('./locales/ja/overlayEditor'),
    'zh-CN': () => import('./locales/zh-CN/overlayEditor'),
    ru: () => import('./locales/ru/overlayEditor'),
    vi: () => import('./locales/vi/overlayEditor'),
  },
  // apiKey 가이드는 자체 화면(`ApiKeyGuidePage` + messages)이 맡는다.
  apiKey: {} as Record<LanguageCode, ArticleLoader>,
};

const articleCache = new Map<string, GuideArticle>();
const pendingLoads = new Map<string, Promise<GuideArticle | undefined>>();

function cacheKey(id: GuideId, lang: LanguageCode): string {
  return `${id}:${lang}`;
}

/** 이미 내려받아 캐시에 있는 본문(없으면 undefined) — 언어 전환 시 한 프레임 깜빡임 없이 바로 그린다. */
export function getCachedGuideArticle(id: GuideId, lang: LanguageCode): GuideArticle | undefined {
  return articleCache.get(cacheKey(id, lang));
}

/** 글 × 언어 본문을 지연 로딩한다(캐시 · 중복 요청 방지 · 한국어 폴백). */
export function loadGuideArticle(id: GuideId, lang: LanguageCode): Promise<GuideArticle | undefined> {
  if (id === 'apiKey') return Promise.resolve(undefined);
  const cached = articleCache.get(cacheKey(id, lang));
  if (cached) return Promise.resolve(cached);

  const pending = pendingLoads.get(cacheKey(id, lang));
  if (pending) return pending;

  const loader = ARTICLE_LOADERS[id]?.[lang] ?? ARTICLE_LOADERS[id]?.ko;
  if (!loader) return Promise.resolve(undefined);

  const load = loader()
    .then((mod) => {
      articleCache.set(cacheKey(id, lang), mod.default);
      return mod.default;
    })
    .catch((error) => {
      console.error(`[guide] ${id}(${lang}) 본문을 불러오지 못했습니다`, error);
      if (lang === 'ko') return undefined;
      // 청크 요청 실패 등 — 한국어 원고라도 보여 준다.
      return loadGuideArticle(id, 'ko');
    })
    .finally(() => {
      pendingLoads.delete(cacheKey(id, lang));
    });
  pendingLoads.set(cacheKey(id, lang), load);
  return load;
}
