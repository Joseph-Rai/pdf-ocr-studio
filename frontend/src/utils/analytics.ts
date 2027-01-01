/**
 * Google Analytics 4 (GA4) — 개인정보를 보내지 않는 최소 계측.
 *
 * - `VITE_GA_MEASUREMENT_ID` 가 비어 있으면 **아무것도 하지 않는다**(스크립트 주입 · 전송 0).
 *   → 로컬 · 미설정 빌드에서는 `googletagmanager.com` 요청 자체가 생기지 않는다.
 * - `VITE_*` 값은 Vite 가 클라이언트 번들에 인라인하므로 측정 ID 는 공개 값(비밀 아님)만 둔다.
 * - **개인정보 규칙**: 파일 이름 · 파일 내용 · 인식된 텍스트 · API 키 · 이메일 · Google 토큰은
 *   어떤 이벤트에도 보내지 않는다. 쿼리 · 해시를 뺀 익명 경로(pathname)와 동작 라벨만 보낸다.
 * - SPA 라우터(`App.tsx`)가 경로가 바뀔 때마다 페이지뷰를 직접 보내므로
 *   `config` 는 `send_page_view: false` 로 초기화해 중복 집계를 막는다.
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

type EventParam = string | number | boolean;

const GA_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID ?? '').trim();
const GTM_SCRIPT_ID = 'ga4-gtag-script';
const MAX_STRING_PARAM_LENGTH = 100;

let initialized = false;
let lastPagePath: string | null = null;

/** 측정 ID 가 설정된 빌드인지 여부. */
export function isAnalyticsEnabled(): boolean {
  return GA_ID.length > 0;
}

/** gtag.js 로더 · dataLayer · 전역 gtag 를 한 번만 초기화한다. 미설정 빌드에서는 no-op. */
export function initAnalytics(): void {
  if (!GA_ID || initialized) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  // gtag.js 공식 스니펫과 같은 스텁 — arguments 객체를 dataLayer 에 쌓는다.
  window.gtag = function gtagStub() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };

  if (!document.getElementById(GTM_SCRIPT_ID)) {
    const script = document.createElement('script');
    script.id = GTM_SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(script);
  }

  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { send_page_view: false });
}

/** 쿼리 · 해시를 떼고 익명 경로만 남긴다(토큰성 쿼리 파라미터가 새어 나가지 않게). */
function normalizePath(rawPath: string): string {
  const pathOnly = rawPath.split(/[?#]/, 1)[0] || '/';
  const withSlash = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
  return withSlash.slice(0, 200);
}

/**
 * 라우트 변경 시 페이지뷰 1건 전송.
 * 같은 경로가 연속으로 들어오면 무시한다(React StrictMode 의 effect 2회 실행 중복 방지).
 */
export function trackPageView(path: string): void {
  if (!GA_ID || !initialized) return;
  const cleanPath = normalizePath(path);
  if (cleanPath === lastPagePath) return;
  lastPagePath = cleanPath;

  window.gtag?.('event', 'page_view', {
    page_path: cleanPath,
    page_location: `${window.location.origin}${cleanPath}`,
    page_title: document.title,
  });
}

/**
 * 익명 동작 이벤트 전송.
 * 허용 타입(string · number · boolean)만 통과시키고 문자열 길이를 제한한다.
 * 호출부에서 파일 이름 · 파일 내용 · API 키 · 이메일 · 토큰을 절대 넘기지 않는다.
 */
export function trackEvent(name: string, params?: Record<string, EventParam>): void {
  if (!GA_ID || !initialized || !name) return;
  const safeParams: Record<string, EventParam> = {};
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'string') {
        safeParams[key] = value.slice(0, MAX_STRING_PARAM_LENGTH);
      } else if (typeof value === 'number') {
        if (Number.isFinite(value)) safeParams[key] = value;
      } else if (typeof value === 'boolean') {
        safeParams[key] = value;
      }
    }
  }
  window.gtag?.('event', name, safeParams);
}
