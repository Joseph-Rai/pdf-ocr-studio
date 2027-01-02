import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ModeStep from '../components/workflow/ModeStep';
import RouteFallback from '../components/ui/RouteFallback';
import { currentLanguage, localeCodeFromSegment, normalizeLanguage, setLanguage } from '../i18n';
import { landingPath } from '../landing/landingPaths';
import type { LandingId } from '../landing/types';
import WorkflowLayout from './WorkflowLayout';

// 첫 화면(ModeStep)과 워크플로 레이아웃만 즉시 로드한다 — 나머지 화면은 라우트별 지연 청크로 분리한다.
// (업로드 · OCR · 병합 · 완료 화면의 카메라/보정/인식 도구와 가이드 · 약관 콘텐츠, 스타터 로그인 화면)
const UploadStep = lazy(() => import('../components/workflow/UploadStep'));
const OcrStep = lazy(() => import('../components/workflow/OcrStep'));
const MergeStep = lazy(() => import('../components/workflow/MergeStep'));
const CompleteStep = lazy(() => import('../components/workflow/CompleteStep'));
const GuideHubPage = lazy(() => import('../pages/GuideHubPage'));
const ApiKeyGuidePage = lazy(() => import('../pages/ApiKeyGuidePage'));
const GuideArticlePage = lazy(() => import('../pages/GuideArticlePage'));
const LegalPage = lazy(() => import('../pages/LegalPage'));
const QueryProvider = lazy(() => import('../layouts/QueryProvider'));
const LoginPage = lazy(() => import('../pages/LoginPage'));
const AuthLayout = lazy(() => import('../layouts/AuthLayout'));
const SamplePage = lazy(() => import('../pages/SamplePage'));
const LandingPage = lazy(() => import('../pages/LandingPage'));

/** 워크플로 밖(가이드 · 약관 · 로그인)의 지연 라우트 — 전체 화면 폴백으로 감싼다. */
function lazyPage(node: ReactNode) {
  return <Suspense fallback={<RouteFallback fullPage />}>{node}</Suspense>;
}

/** `/:locale` — 지원 언어(한국어 제외)의 랜딩(`/en/` · `/ja/` …). 모르는 세그먼트면 `/` 로 보낸다. */
function LocaleGate() {
  const { locale } = useParams();
  const code = localeCodeFromSegment(locale);
  useEffect(() => {
    if (code && code !== 'ko' && currentLanguage() !== code) void setLanguage(code);
  }, [code]);
  if (!code || code === 'ko') return <Navigate to="/" replace />;
  return <Outlet />;
}

/**
 * `/:locale/pdf-ocr` · `/:locale/doc-scanner` — 검색 유입 전용 랜딩의 언어별 주소.
 * 지원 언어가 아니면 `/` 로, `ko` 접두사면 접두사 없는 한국어 주소로 보낸다.
 * 언어를 맞추는 동안은 로더를 보여 주고(정적 HTML 의 언어와 화면이 어긋나지 않게) 그 언어로 랜딩을 그린다.
 */
function LocaleLandingGate({ pageId }: { pageId: LandingId }) {
  const { locale } = useParams();
  const { i18n } = useTranslation();
  const code = localeCodeFromSegment(locale);
  useEffect(() => {
    if (code && code !== 'ko' && currentLanguage() !== code) void setLanguage(code);
  }, [code]);
  if (!code) return <Navigate to="/" replace />;
  if (code === 'ko') return <Navigate to={landingPath(pageId, 'ko')} replace />;
  const lang = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
  if (lang !== code) return <RouteFallback fullPage />;
  return <LandingPage pageId={pageId} />;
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
    void setLanguage(code).finally(() => {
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

      {/* 검색 유입 전용 정적 랜딩 — 무료 PDF OCR 변환(`/pdf-ocr/`) · 책·문서 스캔 보정(`/doc-scanner/`), 7개 언어 URL */}
      <Route path="/pdf-ocr" element={lazyPage(<LandingPage pageId="pdfOcr" />)} />
      <Route path="/doc-scanner" element={lazyPage(<LandingPage pageId="docScanner" />)} />
      <Route path="/:locale/pdf-ocr" element={lazyPage(<LocaleLandingGate pageId="pdfOcr" />)} />
      <Route path="/:locale/doc-scanner" element={lazyPage(<LocaleLandingGate pageId="docScanner" />)} />

      {/* `/en/upload` 처럼 언어 접두사가 붙은 내부 경로는 언어를 적용한 뒤 이동한다 */}
      <Route path="/:locale/*" element={<LocaleDeepRedirect />} />

      {/* 활용 가이드 허브(`/guide/`) · 개별 글(`/guide/<slug>/`) · Cloud Vision API 키 발급 가이드 */}
      <Route path="/guide" element={lazyPage(<GuideHubPage />)} />
      <Route path="/guide/api-key" element={lazyPage(<ApiKeyGuidePage />)} />
      <Route path="/guide/:slug" element={lazyPage(<GuideArticlePage />)} />

      {/* 개인정보처리방침 · 이용약관 — Google OAuth 프로덕션 검증 · 이용자 신뢰용 */}
      <Route path="/privacy" element={lazyPage(<LegalPage kind="privacy" />)} />
      <Route path="/terms" element={lazyPage(<LegalPage kind="terms" />)} />

      {/* 스타터에서 이어받은 로그인 · 샘플(CRUD) 화면 — React Query · axios 가 이 지연 청크에만 들어간다 */}
      <Route
        element={lazyPage(
          <QueryProvider>
            <Outlet />
          </QueryProvider>,
        )}
      >
        <Route path="/login" element={lazyPage(<LoginPage />)} />
        <Route element={lazyPage(<AuthLayout />)}>
          <Route path="/samples" element={lazyPage(<SamplePage />)} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
