import { useCallback, useEffect, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Gauge,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AppFooter from '../components/ui/AppFooter';
import AppHeader from '../components/ui/AppHeader';
import RouteFallback from '../components/ui/RouteFallback';
import { findGuideById, type GuideEntry } from '../guide/guideCatalog';
import { currentLanguage, localeLandingPath, setDocumentMetaOverride } from '../i18n';
import { LANDING_RELATED_GUIDES } from '../landing/relatedGuides';
import type { LandingId } from '../landing/types';
import { useLandingContent } from '../landing/useLandingContent';
import { usePdfWorkflowStore } from '../store/usePdfWorkflowStore';
import GuideCard from './guide/GuideCard';

/** `**강조**` 표시만 파란색으로 해석한다(HTML 없음). */
function renderAccent(text: string, accentClass: string): ReactNode {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .filter((part) => part.length > 0)
    .map((part, index) => {
      const match = /^\*\*([^*]+)\*\*$/.exec(part);
      return match ? (
        <span key={index} className={accentClass}>
          {match[1]}
        </span>
      ) : (
        <span key={index}>{part}</span>
      );
    });
}

/**
 * 검색 유입 전용 정적 랜딩 페이지 — `/pdf-ocr/`(무료 PDF OCR 변환) · `/doc-scanner/`(책·문서 스캔 자동 보정).
 *
 * - 각 페이지는 7개 언어 URL(`/pdf-ocr/` · `/en/pdf-ocr/` …)로 제공되고, 빌드 플러그인이
 *   같은 본문 데이터(`src/landing/locales/`)로 정적 HTML 의 제목 · 설명 · hreflang · JSON-LD 를 만든다.
 * - 본문은 페이지 × 언어별 지연 청크(`src/landing/index.ts`)에서 현재 앱 언어로 불러온다.
 * - 히어로와 하단 CTA 는 각각의 작업 흐름(무료 PDF OCR → `Image → PDF`, 문서 스캔 → `Doc Scanner` 카메라)으로 보낸다.
 */
export default function LandingPage({ pageId }: { pageId: LandingId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { content } = useLandingContent(pageId);
  const setMode = usePdfWorkflowStore((state) => state.setMode);
  const requestScanCameraAutoOpen = usePdfWorkflowStore((state) => state.requestScanCameraAutoOpen);

  // 문서 <title> · 메타 설명 · OG 를 이 페이지·이 언어 문구로 맞춘다(언어 전환 시에도 새 언어 문구로, 떠나면 원래대로).
  useEffect(() => {
    if (!content) return;
    setDocumentMetaOverride({ title: content.metaTitle, description: content.metaDescription });
  }, [content]);

  useEffect(() => () => setDocumentMetaOverride(null), []);

  // 다른 랜딩 페이지로 넘어갈 때만 맨 위로 — 같은 페이지에서 언어만 바꿀 때는 위치를 지킨다.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageId]);

  /** 이 랜딩의 작업 흐름으로 바로 이동 — `/` 에서 카드를 고른 것과 같은 상태를 만든다. */
  const start = useCallback(() => {
    if (pageId === 'docScanner') {
      setMode('scan');
      requestScanCameraAutoOpen();
    } else {
      setMode('image-to-pdf');
    }
    navigate('/upload');
  }, [pageId, setMode, requestScanCameraAutoOpen, navigate]);

  if (!content) return <RouteFallback fullPage />;

  const relatedEntries = LANDING_RELATED_GUIDES[pageId]
    .map((id) => findGuideById(id))
    .filter((entry): entry is GuideEntry => Boolean(entry));
  const homePath = localeLandingPath(currentLanguage());

  return (
    <div data-testid={`landing-page-${pageId}`} className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-64 bg-gradient-to-b from-blue-50/80 via-white/40 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-4xl px-4 pb-12 pt-5 md:px-6 md:pb-16 md:pt-9">
          <Link
            to={homePath}
            data-testid="landing-back"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {t('guide.hub.back')}
          </Link>

          <header className="mt-4 md:mt-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11.5px] font-semibold text-blue-700 md:text-xs">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              {content.badge}
            </span>
            <h1
              data-testid="landing-h1"
              className="mt-3 break-keep text-[25px] font-bold leading-tight tracking-tight text-slate-900 md:text-[36px]"
            >
              {renderAccent(content.h1, 'text-blue-600')}
            </h1>
            <p
              data-testid="landing-intro"
              className="mt-2.5 break-keep text-[13.5px] leading-relaxed text-slate-500 md:text-[15.5px]"
            >
              {content.intro}
            </p>

            <ul
              data-testid="landing-chips"
              className="mt-3.5 flex flex-wrap items-center gap-1.5 md:mt-4 md:gap-2"
            >
              {content.chips.map((chip) => (
                <li
                  key={chip}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 shadow-sm shadow-slate-200/50 md:text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
                  {chip}
                </li>
              ))}
            </ul>

            <div className="mt-4 md:mt-5">
              <button
                type="button"
                data-testid="landing-cta-primary"
                onClick={start}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[14px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
              >
                {content.ctaPrimary}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
              <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-400 md:text-xs">
                {content.ctaNote}
              </p>
            </div>
          </header>

          {/* 3단계 How-to — HowTo JSON-LD 와 같은 문구 */}
          <section
            aria-labelledby="landing-howto-heading"
            data-testid="landing-howto"
            className="mt-8 border-t border-slate-200/70 pt-7 md:mt-12 md:pt-10"
          >
            <h2
              id="landing-howto-heading"
              className="break-keep text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[26px]"
            >
              {content.howToHeading}
            </h2>
            <p className="mt-2 break-keep text-[12.5px] leading-relaxed text-slate-500 md:text-[14.5px]">
              {content.howToIntro}
            </p>
            <ol className="mt-4 grid grid-cols-1 gap-2.5 md:mt-6 md:grid-cols-3 md:gap-4">
              {content.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:flex-col md:gap-3 md:p-5"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[13px] font-bold text-white md:h-9 md:w-9 md:text-sm">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="break-keep text-[14px] font-bold text-slate-900 md:text-base">{step.title}</h3>
                    <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:mt-1.5 md:text-[13.5px]">
                      {step.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* 화면 미리보기 스크린샷 (있는 페이지만) */}
          {content.screenshots.length > 0 && (
            <section
              aria-labelledby="landing-screenshots-heading"
              data-testid="landing-screenshots"
              className="mt-9 md:mt-12"
            >
              <h2
                id="landing-screenshots-heading"
                className="break-keep text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[26px]"
              >
                {content.screenshotsHeading}
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 md:mt-6 md:gap-5">
                {content.screenshots.map((shot) => (
                  <figure key={shot.src} className="m-0">
                    <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60">
                      <img
                        src={shot.src}
                        alt={shot.alt}
                        width={720}
                        height={1558}
                        loading="lazy"
                        decoding="async"
                        className="block h-auto w-full"
                      />
                    </div>
                    <figcaption className="mx-auto mt-2 max-w-[360px] break-keep text-center text-[11.5px] leading-relaxed text-slate-400 md:text-xs">
                      {shot.caption}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* 실측 수치 — 추측 수치 금지, 저장소에 기록된 실측치만 */}
          <section
            aria-labelledby="landing-facts-heading"
            data-testid="landing-facts"
            className="mt-9 md:mt-12"
          >
            <h2
              id="landing-facts-heading"
              className="flex items-center gap-2 break-keep text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[26px]"
            >
              <Gauge className="h-5 w-5 shrink-0 text-blue-600 md:h-6 md:w-6" aria-hidden />
              {content.factsHeading}
            </h2>
            <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:mt-6 md:gap-3.5">
              {content.facts.map((fact) => (
                <div
                  key={fact.label}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm shadow-slate-200/60 md:px-5 md:py-4"
                >
                  <dt className="break-keep text-[11.5px] font-medium leading-snug text-slate-500 md:text-[12.5px]">
                    {fact.label}
                  </dt>
                  <dd className="mt-1 break-keep text-[16px] font-extrabold leading-snug tracking-tight text-slate-900 md:text-[19px]">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2.5 break-keep text-[11.5px] leading-relaxed text-slate-400 md:text-xs">
              {content.factsNote}
            </p>
          </section>

          {/* 자주 묻는 질문 — FAQPage JSON-LD 와 같은 문구 */}
          <section aria-labelledby="landing-faq-heading" data-testid="landing-faq" className="mt-9 md:mt-12">
            <h2
              id="landing-faq-heading"
              className="flex items-center gap-2 break-keep text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[26px]"
            >
              <ListChecks className="h-5 w-5 shrink-0 text-blue-600 md:h-6 md:w-6" aria-hidden />
              {content.faqHeading}
            </h2>
            <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 md:mt-5">
              {content.faq.map((item) => (
                <details key={item.question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-left text-[13.5px] font-semibold leading-snug text-slate-800 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden md:px-5 md:py-4 md:text-[15px]">
                    <span className="break-keep">{item.question}</span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 md:h-[18px] md:w-[18px]"
                      aria-hidden
                    />
                  </summary>
                  <p className="break-keep px-4 pb-4 text-[12.5px] leading-relaxed text-slate-600 md:px-5 md:pb-5 md:text-[14px]">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* 함께 보면 좋은 가이드 */}
          {relatedEntries.length > 0 && (
            <section aria-labelledby="landing-related-heading" data-testid="landing-related" className="mt-9 md:mt-12">
              <h2
                id="landing-related-heading"
                className="text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[26px]"
              >
                {content.relatedHeading}
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 md:mt-5 md:gap-4">
                {relatedEntries.map((entry) => (
                  <GuideCard key={entry.id} entry={entry} variant="hub" />
                ))}
              </div>
            </section>
          )}

          {/* 하단 CTA */}
          <section
            data-testid="landing-final-cta"
            className="mt-9 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 md:mt-12 md:p-6"
          >
            <h2 className="break-keep text-[17px] font-bold tracking-tight text-slate-900 md:text-[20px]">
              {content.finalCtaHeading}
            </h2>
            <p className="mt-1.5 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
              {content.finalCtaText}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                data-testid="landing-final-cta-button"
                onClick={start}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[13.5px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
              >
                {content.finalCtaButton}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </section>

          <AppFooter variant="plain" showHome className="mt-8 md:mt-10" />
        </div>
      </main>
    </div>
  );
}
