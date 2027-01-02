/**
 * 검색 유입 전용 정적 랜딩 페이지(`/pdf-ocr/` · `/doc-scanner/`)의 콘텐츠 타입.
 *
 * - 언어 × 페이지별 지연 청크(`src/landing/locales/<lang>/<id>.ts`)의 본문 데이터다.
 * - 빌드 플러그인(`vite-plugins/localePagesPlugin.ts`)이 같은 데이터로 정적 HTML 의
 *   `<title>` · `meta description` · `hreflang` · JSON-LD(SoftwareApplication · FAQPage · HowTo · BreadcrumbList)를 만든다.
 * - 화면에 보이는 FAQ·3단계 문구와 JSON-LD 문구가 한 글자도 다르지 않도록 이 파일이 단일 원본이다.
 * - 문구에는 `**강조**` 만 쓸 수 있다(HTML 없음). `h1` 은 `**...**` 부분을 파란색으로 강조해 그린다.
 */

export type LandingId = 'pdfOcr' | 'docScanner';

/** 랜딩 페이지를 제공하는 7개 언어 코드 (i18n `LanguageCode` 와 같은 값 — 이 모듈은 Node 빌드에서도 읽히므로 의존하지 않는다) */
export type LandingLocaleCode = 'ko' | 'en' | 'es' | 'ja' | 'zh-CN' | 'ru' | 'vi';

export interface LandingFaqItem {
  question: string;
  answer: string;
}

export interface LandingStep {
  title: string;
  text: string;
}

export interface LandingScreenshot {
  /** `public/` 기준 절대 경로 (예: `/guide/overlay/01-overlay-editor.webp`) */
  src: string;
  alt: string;
  caption: string;
}

export interface LandingFact {
  label: string;
  value: string;
}

export interface LandingContent {
  id: LandingId;
  /** `<title>` · `og:title` · `twitter:title` (브랜드 이름 포함) */
  metaTitle: string;
  /** `<meta name="description">` · `og:description` · SoftwareApplication.description */
  metaDescription: string;
  /** 히어로 상단 배지 */
  badge: string;
  /** H1 — `**...**` 부분은 파란색 강조 */
  h1: string;
  /** 첫 문단 */
  intro: string;
  /** 첫 화면 차별점 배지 3~4개 */
  chips: string[];
  /** 히어로 기본 CTA 버튼 문구 */
  ctaPrimary: string;
  /** CTA 아래 작은 안내 한 줄 */
  ctaNote: string;
  /** 3단계 How-to 제목 · 설명 (HowTo JSON-LD 와 같은 문구) */
  howToHeading: string;
  howToIntro: string;
  steps: LandingStep[];
  /** 화면 미리보기 스크린샷(없으면 빈 배열 — 섹션을 그리지 않는다) */
  screenshotsHeading: string;
  screenshots: LandingScreenshot[];
  /** 실측 수치 섹션 (추측 수치 금지 — 저장소 실측 기록만) */
  factsHeading: string;
  facts: LandingFact[];
  factsNote: string;
  /** 자주 묻는 질문 (FAQPage JSON-LD 와 같은 문구) */
  faqHeading: string;
  faq: LandingFaqItem[];
  relatedHeading: string;
  /** 글 하단 CTA */
  finalCtaHeading: string;
  finalCtaText: string;
  finalCtaButton: string;
}
