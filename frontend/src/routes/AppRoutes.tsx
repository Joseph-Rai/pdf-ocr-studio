import { useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import CompleteStep from '../components/workflow/CompleteStep';
import MergeStep from '../components/workflow/MergeStep';
import ModeStep from '../components/workflow/ModeStep';
import OcrStep from '../components/workflow/OcrStep';
import UploadStep from '../components/workflow/UploadStep';
import i18n, { currentLanguage, localeCodeFromSegment } from '../i18n';
import AuthLayout from '../layouts/AuthLayout';
import ApiKeyGuidePage from '../pages/ApiKeyGuidePage';
import GuideArticlePage from '../pages/GuideArticlePage';
import GuideHubPage from '../pages/GuideHubPage';
import LegalPage from '../pages/LegalPage';
import LoginPage from '../pages/LoginPage';
import SamplePage from '../pages/SamplePage';
import WorkflowLayout from './WorkflowLayout';

/** `/:locale` — 지원 언어(한국어 제외)의 랜딩(`/en/` · `/ja/` …). 모르는 세그먼트면 `/` 로 보낸다. */
function LocaleGate() {
  const { locale } = useParams();
  const code = localeCodeFromSegment(locale);
  useEffect(() => {
    if (code && code !== 'ko' && currentLanguage() !== code) void i18n.changeLanguage(code);
  }, [code]);
  if (!code || code === 'ko') return <Navigate to="/" replace />;
  return <Outlet />;
}

/** `/en/upload` 처럼 언어 접두사가 붙은 내부 경로 — 언어를 맞춘 뒤 접두사 없는 경로로 보낸다. */
function LocaleDeepRedirect() {
  const { locale, '*': rest } = useParams();
  const location = useLocation();
  const code = localeCodeFromSegment(locale);
  const [languageReady, setLanguageReady] = useState(false);
  useEffect(() => {
    if (!code || code === 'ko') return;
    if (currentLanguage() === code) {
      setLanguageReady(true);
      return;
    }
    let cancelled = false;
    void i18n.changeLanguage(code).finally(() => {
      if (!cancelled) setLanguageReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);
  if (!code) return <Navigate to="/" replace />;
  if (code !== 'ko' && !languageReady) return null;
  const target = `/${(rest ?? '').replace(/^\/+/, '')}${location.search}${location.hash}`;
  return <Navigate to={target === '/' ? '/' : target} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* 무로그인 PDF 변환 워크플로 — Image → PDF 5단계 · PDF → Image 3단계(파일 첨부 화면에서 바로 변환) */}
      <Route element={<WorkflowLayout />}>
        <Route path="/" element={<ModeStep />} />
        {/* 다국어 랜딩 — `/en/` · `/es/` · `/ja/` · `/zh-cn/` · `/ru/` · `/vi/` (한국어는 `/`) */}
        <Route path="/:locale" element={<LocaleGate />}>
          <Route index element={<ModeStep />} />
        </Route>
        <Route path="/upload" element={<UploadStep />} />
        <Route path="/ocr" element={<OcrStep />} />
        <Route path="/merge" element={<MergeStep />} />
        <Route path="/complete" element={<CompleteStep />} />
      </Route>

      {/* `/en/upload` 처럼 언어 접두사가 붙은 내부 경로는 언어를 적용한 뒤 이동한다 */}
      <Route path="/:locale/*" element={<LocaleDeepRedirect />} />

      {/* 활용 가이드 허브(`/guide/`) · 개별 글(`/guide/<slug>/`) · Cloud Vision API 키 발급 가이드 */}
      <Route path="/guide" element={<GuideHubPage />} />
      <Route path="/guide/api-key" element={<ApiKeyGuidePage />} />
      <Route path="/guide/:slug" element={<GuideArticlePage />} />

      {/* 개인정보처리방침 · 이용약관 — Google OAuth 프로덕션 검증 · 이용자 신뢰용 */}
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />

      {/* 스타터에서 이어받은 로그인 · 샘플(CRUD) 화면 */}
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AuthLayout />}>
        <Route path="/samples" element={<SamplePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
