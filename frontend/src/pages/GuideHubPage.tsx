import { useCallback, useEffect } from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AppFooter from '../components/ui/AppFooter';
import AppHeader from '../components/ui/AppHeader';
import { GUIDE_ENTRIES } from '../guide/guideCatalog';
import { setDocumentMetaOverride } from '../i18n';
import { usePdfWorkflowStore } from '../store/usePdfWorkflowStore';
import GuideCard from './guide/GuideCard';

/**
 * `/guide/` — 활용 가이드 허브.
 *
 * - 4편의 새 실전 가이드 + 기존 `/guide/api-key/`(Cloud Vision API 키 발급)를 카드 그리드로 모은다.
 * - 카드 문구(제목 · 요약)는 `guide.card.<id>.*` 키(7개 언어), 본문은 각 글 페이지가 맡는다.
 * - 정적 HTML(`dist/guide/index.html`)이 같은 제목 · 설명 · canonical(`…/guide/`)을 갖는다.
 */
export default function GuideHubPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const workflowMode = usePdfWorkflowStore((state) => state.mode);
  const setWorkflowMode = usePdfWorkflowStore((state) => state.setMode);

  const metaTitle = t('guide.hub.metaTitle');
  const metaDescription = t('guide.hub.metaDescription');

  useEffect(() => {
    setDocumentMetaOverride({ title: metaTitle, description: metaDescription });
    window.scrollTo(0, 0);
  }, [metaTitle, metaDescription]);

  useEffect(() => () => setDocumentMetaOverride(null), []);

  const goToUpload = useCallback(() => {
    if (!workflowMode) setWorkflowMode('image-to-pdf');
    navigate('/upload');
  }, [workflowMode, setWorkflowMode, navigate]);

  return (
    <div data-testid="guide-hub-page" className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-64 bg-gradient-to-b from-blue-50/80 via-white/40 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-5xl px-4 pb-12 pt-5 md:px-6 md:pb-16 md:pt-9">
          <Link
            to="/"
            data-testid="guide-hub-back"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {t('guide.hub.back')}
          </Link>

          <header className="mt-4 max-w-2xl md:mt-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11.5px] font-semibold text-blue-700 md:text-xs">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              {t('guide.hub.badge')}
            </span>
            <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-tight text-slate-900 md:text-[38px]">
              {t('guide.hub.title')}
            </h1>
            <p className="mt-2.5 break-keep text-[13.5px] leading-relaxed text-slate-500 md:text-[15.5px]">
              {t('guide.hub.intro')}
            </p>
          </header>

          <div
            data-testid="guide-hub-grid"
            className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:mt-9 md:gap-5"
          >
            {GUIDE_ENTRIES.map((entry) => (
              <GuideCard key={entry.id} entry={entry} variant="hub" />
            ))}
          </div>

          <section
            data-testid="guide-hub-cta"
            className="mt-9 flex flex-col items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:flex-row sm:items-center sm:justify-between md:mt-12 md:p-6"
          >
            <div className="min-w-0">
              <h2 className="break-keep text-[16px] font-bold tracking-tight text-slate-900 md:text-[19px]">
                {t('guide.cta.title')}
              </h2>
              <p className="mt-1 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
                {t('guide.cta.desc')}
              </p>
            </div>
            <button
              type="button"
              data-testid="guide-hub-cta-primary"
              onClick={goToUpload}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[13.5px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
            >
              {t('guide.cta.button')}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </section>

          <AppFooter variant="plain" current="guide" showHome className="mt-8 md:mt-10" />
        </div>
      </main>
    </div>
  );
}
