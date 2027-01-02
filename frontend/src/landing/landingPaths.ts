import type { LandingId } from './types';

/**
 * 검색 유입 전용 랜딩 페이지의 경로 규칙 — React 라우터 · 언어 전환기 · canonical ·
 * 빌드 플러그인(`localePagesPlugin.ts`)이 함께 읽는 순수 모듈이다(React · 브라우저 API 없음).
 *
 * - 한국어(기본): `/pdf-ocr/` · `/doc-scanner/`
 * - 나머지 6개 언어: 언어 접두사 + 슬러그 — `/en/pdf-ocr/` · `/ja/doc-scanner/` …
 * - 모든 주소는 **끝 슬래시까지 포함한 최종 URL** 이다(Cloudflare Pages 가 `…/index.html` 폴더를
 *   `/…/` 로 서빙하며, 슬래시 없이 요청하면 308 리다이렉트가 생긴다).
 */

export const LANDING_IDS: readonly LandingId[] = ['pdfOcr', 'docScanner'];

export const LANDING_SLUGS: Record<LandingId, string> = {
  pdfOcr: 'pdf-ocr',
  docScanner: 'doc-scanner',
};

/** 언어 코드 → URL 접두사 세그먼트 (i18n `LOCALE_URL_SEGMENTS` 와 같은 값 — 이 모듈은 순수하게 유지한다) */
export const LANDING_LOCALE_SEGMENTS: Record<string, string> = {
  ko: '',
  en: 'en',
  es: 'es',
  ja: 'ja',
  'zh-CN': 'zh-cn',
  ru: 'ru',
  vi: 'vi',
};

function segmentToLocale(segment: string): string | null {
  const lower = segment.toLowerCase();
  for (const [code, seg] of Object.entries(LANDING_LOCALE_SEGMENTS)) {
    if (seg && seg === lower) return code;
  }
  return null;
}

/** 언어 코드 기준 랜딩 경로 (`ko` → `/pdf-ocr/`, `en` → `/en/pdf-ocr/`). */
export function landingPath(id: LandingId, localeCode: string): string {
  const segment = LANDING_LOCALE_SEGMENTS[localeCode] ?? '';
  return segment ? `/${segment}/${LANDING_SLUGS[id]}/` : `/${LANDING_SLUGS[id]}/`;
}

/** 폴더 세그먼트 기준 랜딩 경로 (빌드 플러그인의 `LOCALE_PAGES.segment` 용 — ko 는 `''`). */
export function landingPathForSegment(id: LandingId, segment: string): string {
  return segment ? `/${segment}/${LANDING_SLUGS[id]}/` : `/${LANDING_SLUGS[id]}/`;
}

/** 경로가 랜딩 페이지인지 판별한다. — `/pdf-ocr/` · `/en/pdf-ocr` · `/ja/doc-scanner/` … */
export function landingFromPathname(pathname: string): { id: LandingId; code: string } | null {
  const parts = pathname.split('/').filter(Boolean);
  const idFromSlug = (slug: string): LandingId | undefined =>
    LANDING_IDS.find((id) => LANDING_SLUGS[id] === slug.toLowerCase());

  if (parts.length === 1) {
    const id = idFromSlug(parts[0]);
    return id ? { id, code: 'ko' } : null;
  }
  if (parts.length === 2) {
    const code = segmentToLocale(parts[0]);
    const id = idFromSlug(parts[1]);
    if (code && id) return { id, code };
  }
  return null;
}
