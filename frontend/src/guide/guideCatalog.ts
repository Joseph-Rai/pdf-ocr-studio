/**
 * 활용 가이드 카탈로그 — `/guide/` 허브 · 메인 하단 카드 · 글 끝 ‘다음 가이드’ ·
 * 정적 HTML 생성(`vite-plugins/localePagesPlugin.ts`)이 함께 읽는 단일 목록.
 *
 * - 화면 문구(제목 · 요약)는 `messages_*.properties` 의 `guide.card.<id>.title` · `guide.card.<id>.summary` 키에 있다.
 * - `path` 는 **끝 슬래시까지 포함한 최종 URL** 이다. Cloudflare Pages 가 `…/index.html` 폴더를
 *   `/guide/` · `/guide/<slug>/` 로 서빙(200)하므로 canonical · sitemap · 내부 링크를 모두 여기에 맞춘다
 *   (`/guide` 처럼 슬래시 없이 요청하면 308 리다이렉트가 생긴다).
 * - 이 파일은 React · 브라우저 API 를 참조하지 않는 순수 데이터 모듈이어야 한다(빌드 플러그인도 import).
 */

export type GuideId =
  | 'scannedPdf'
  | 'handwriting'
  | 'bookScan'
  | 'freeVsGoogle'
  | 'overlayEditor'
  | 'apiKey';

export type GuideAccent = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'sky';

export interface GuideEntry {
  id: GuideId;
  /** `/guide/<slug>/` 의 slug */
  slug: string;
  /** 끝 슬래시를 포함한 최종 경로 */
  path: string;
  /** ISO 날짜 (YYYY-MM-DD) */
  publishedAt: string;
  updatedAt: string;
  /** 읽는 데 걸리는 대략의 시간(분) */
  readingMinutes: number;
  accent: GuideAccent;
  /** 메인 화면 하단 ‘자주 찾는 활용 가이드’ 카드에 노출 */
  showOnMain: boolean;
  /** 글 끝 ‘다음 가이드’ 카드 */
  nextId?: GuideId;
}

export const GUIDE_HUB_PATH = '/guide/';

export const GUIDE_ENTRIES: readonly GuideEntry[] = [
  {
    id: 'scannedPdf',
    slug: 'scanned-pdf-to-searchable-pdf',
    path: '/guide/scanned-pdf-to-searchable-pdf/',
    publishedAt: '2027-01-01',
    updatedAt: '2027-01-02',
    readingMinutes: 7,
    accent: 'blue',
    showOnMain: true,
    nextId: 'freeVsGoogle',
  },
  {
    id: 'handwriting',
    slug: 'handwriting-ocr-tips',
    path: '/guide/handwriting-ocr-tips/',
    publishedAt: '2027-01-01',
    updatedAt: '2027-01-01',
    readingMinutes: 6,
    accent: 'violet',
    showOnMain: true,
    nextId: 'bookScan',
  },
  {
    id: 'bookScan',
    slug: 'book-scan-mobile-guide',
    path: '/guide/book-scan-mobile-guide/',
    publishedAt: '2027-01-01',
    updatedAt: '2027-01-01',
    readingMinutes: 6,
    accent: 'emerald',
    showOnMain: true,
    nextId: 'scannedPdf',
  },
  {
    id: 'freeVsGoogle',
    slug: 'free-vs-google-ocr',
    path: '/guide/free-vs-google-ocr/',
    publishedAt: '2027-01-01',
    updatedAt: '2027-01-02',
    readingMinutes: 7,
    accent: 'amber',
    showOnMain: true,
    nextId: 'apiKey',
  },
  {
    id: 'overlayEditor',
    slug: 'ocr-overlay-editor',
    path: '/guide/ocr-overlay-editor/',
    publishedAt: '2027-01-02',
    updatedAt: '2027-01-02',
    readingMinutes: 6,
    accent: 'rose',
    showOnMain: false,
    nextId: 'scannedPdf',
  },
  {
    id: 'apiKey',
    slug: 'api-key',
    path: '/guide/api-key/',
    publishedAt: '2027-01-01',
    updatedAt: '2027-01-01',
    readingMinutes: 8,
    accent: 'sky',
    showOnMain: false,
  },
];

/** 허브 · 메인 카드 순서 (카탈로그 순서 그대로) */
export const MAIN_GUIDE_IDS: readonly GuideId[] = GUIDE_ENTRIES.filter((entry) => entry.showOnMain).map(
  (entry) => entry.id,
);

export function findGuideById(id: string | undefined): GuideEntry | undefined {
  return GUIDE_ENTRIES.find((entry) => entry.id === id);
}

export function findGuideBySlug(slug: string | undefined): GuideEntry | undefined {
  return GUIDE_ENTRIES.find((entry) => entry.slug === slug);
}

export function guideCardTitleKey(id: GuideId): string {
  return `guide.card.${id}.title`;
}

export function guideCardSummaryKey(id: GuideId): string {
  return `guide.card.${id}.summary`;
}
