import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes';
import i18n, { applyDocumentMeta, currentLanguage, localeFromPathname, persistLanguageCookie } from './i18n';
import { initPwaInstall } from './store/usePwaInstallStore';
import { initPwaUpdate } from './store/usePwaUpdateStore';
import PwaUpdateToast from './components/ui/PwaUpdateToast';
import { initAnalytics, trackPageView } from './utils/analytics';

export default function App() {
  const location = useLocation();

  // "홈 화면에 추가" 안내용 전역 리스너 — 앱이 열리는 즉시 한 번만 붙인다.
  useEffect(() => {
    initPwaInstall();
    initPwaUpdate();
  }, []);

  // GA4 — VITE_GA_MEASUREMENT_ID 가 설정된 빌드에서만 로드된다(미설정이면 no-op).
  useEffect(() => {
    initAnalytics();
  }, []);

  // 경로가 바뀔 때마다 쿼리 없는 익명 경로 1건을 페이지뷰로 보낸다.
  useEffect(() => {
    trackPageView(location.pathname);
  }, [location.pathname]);

  // 다국어 URL 접두사(`/en/` · `/ja/` …) — 경로가 언어를 정한다. 랜딩에서는 쿠키에도 저장한다.
  useEffect(() => {
    const pathLocale = localeFromPathname(location.pathname);
    if (pathLocale) {
      if (currentLanguage() !== pathLocale) void i18n.changeLanguage(pathLocale);
      else persistLanguageCookie(pathLocale);
    }
    applyDocumentMeta();
  }, [location.pathname]);

  return (
    <>
      <AppRoutes />
      <PwaUpdateToast />
    </>
  );
}
