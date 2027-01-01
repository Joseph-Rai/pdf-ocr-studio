import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  ExternalLink,
  Info,
  KeyRound,
  Monitor,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setDocumentTitleKey } from '../i18n';
import AppHeader from '../components/ui/AppHeader';
import { useModalHistoryBack } from '../hooks/useModalHistoryBack';
import { usePdfWorkflowStore } from '../store/usePdfWorkflowStore';
import { cn } from '../utils/cn';
import { useGuideData, type GuideMode, type GuideShot } from './apiKeyGuide.data';

/** 시작 전에 꼭 알아야 할 결제(카드) 관련 사실 3가지 — `guide.ui.bp{1..3}` 키 */
const BILLING_POINT_KEYS = ['bp1', 'bp2', 'bp3'] as const;

/**
 * API 키 발급 가이드 본문 — 모달(`variant="modal"`)과 독립 페이지(`variant="page"`)가 함께 쓴다.
 *
 * - 실제 Google Cloud 콘솔을 로그인해 캡처하지 않고, 개인정보 없는 재구성 목업 이미지를 쓴다
 *   (`frontend/public/guide/api-key/*.png` — 비한국어 언어는 `.../en/*.png`).
 * - 화면 폭 768px 미만이면 `모바일 화면`을 기본으로 고르고, PC에서는 `PC 화면`을 기본으로 고른다.
 *   사용자가 상단 토글로 언제든 바꿀 수 있다.
 * - 상단 바(뒤로/닫기 + 제목)와 단계 바로가기는 스크롤해도 고정된다.
 *   - 모달: 사이트 헤더가 없으므로 `top-0`(바 높이 49px) / 단계 바 `top-[49px]`
 *   - 페이지: 사이트 헤더(56/64px + 1px 보더) 아래 `top-[57px] md:top-[65px]` / 단계 바 `top-[106px] md:top-[114px]`
 * - 모달에서는 `onClose` 로 닫아 `/ocr` 의 API 키 입력란(첨부 이미지·상태 그대로)으로 돌아가고,
 *   페이지에서는 `onClose`(첫 화면으로) · 하단 CTA 로 `/upload`(Image → PDF)에 들어간다.
 */
export function ApiKeyGuideContent({
  variant,
  onClose,
}: {
  variant: 'modal' | 'page';
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { GUIDE_STEPS, GUIDE_FAQ } = useGuideData();
  const isModal = variant === 'modal';
  const navigate = useNavigate();
  const workflowMode = usePdfWorkflowStore((state) => state.mode);
  const setWorkflowMode = usePdfWorkflowStore((state) => state.setMode);
  const [screenMode, setScreenMode] = useState<GuideMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop',
  );
  const [zoom, setZoom] = useState<{ shot: GuideShot; mode: GuideMode } | null>(null);

  // 페이지(SEO·직접 링크)일 때만 문서 제목을 바꾼다 — 모달은 `/ocr` 의 제목을 그대로 둔다.
  useEffect(() => {
    if (isModal) return;
    setDocumentTitleKey('meta.guideTitle');
    return () => {
      setDocumentTitleKey('meta.title');
    };
  }, [isModal]);

  useEffect(() => {
    if (!zoom) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoom(null);
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [zoom]);

  // 모달에서 Esc — 라이트박스가 열려 있으면 라이트박스만 닫고, 아니면 가이드 모달을 닫는다.
  useEffect(() => {
    if (!isModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || zoom) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModal, zoom, onClose]);

  const scrollToStep = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  /** 직접 열린 페이지의 하단 CTA — 워크플로 가드(`/ocr` → `/`)에 막히지 않게 `/upload` 로 보낸다. */
  const goToUpload = useCallback(() => {
    if (!workflowMode) setWorkflowMode('image-to-pdf');
    navigate('/upload');
  }, [workflowMode, setWorkflowMode, navigate]);

  return (
    <>
      {/* 스크롤해도 상단에 고정되는 컴팩트 바 */}
      <div
        data-testid="guide-sticky-bar"
        className={cn(
          'sticky z-30 border-b border-slate-200/70 bg-white/85 shadow-sm shadow-slate-300/25 backdrop-blur-md',
          isModal ? 'top-0' : 'top-[57px] md:top-[65px]',
        )}
      >
        <div className="mx-auto flex h-12 w-full max-w-4xl items-center justify-between gap-2 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="guide-back-button"
              onClick={onClose}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
              {isModal ? t('action.close') : t('guide.ui.backHome')}
            </button>
            <span aria-hidden className="h-4 w-px shrink-0 bg-slate-200" />
            <span className="truncate text-[12.5px] font-semibold tracking-tight text-slate-800 md:text-[13.5px]">
              {t('guide.ui.title')}
            </span>
          </div>
          <span className="hidden shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 sm:inline-flex">
            <KeyRound className="h-3 w-3" aria-hidden />
            Google Cloud Vision API
          </span>
        </div>
      </div>

      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-64 bg-gradient-to-b from-blue-50/80 via-white/40 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-4xl px-4 pb-12 pt-3 md:px-6 md:pb-16 md:pt-5">
          {/* 히어로 */}
          <header className="mt-1 md:mt-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11.5px] font-semibold text-blue-700 md:text-xs">
              <KeyRound className="h-3.5 w-3.5" aria-hidden />
              Google Cloud Vision API
            </span>
            <h1 className="mt-3 text-[24px] font-bold leading-tight tracking-tight text-slate-900 md:text-[34px]">
              {t('guide.ui.heroTitle')}
            </h1>
            <p className="mt-2 break-keep text-[13px] leading-relaxed text-slate-500 md:text-[15px]">
              {t('guide.ui.heroIntro')}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px] font-medium md:text-xs">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600 ring-1 ring-slate-200/80">
                {t('guide.ui.chipTime')}
              </span>
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-700 ring-1 ring-amber-200/80">
                {t('guide.ui.chipCard')}
              </span>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700 ring-1 ring-emerald-200/80">
                {t('guide.ui.chipFree')}
              </span>
            </div>
          </header>

          {/* 솔직한 안내 — 재구성 목업 이미지 고지 */}
          <p
            data-testid="guide-honest-note"
            className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-100/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-500 md:text-xs"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <span className="break-keep">
              {t('guide.ui.honestNote')}
            </span>
          </p>

          {/* 시작하기 전에 — 결제 계정(카드) 연결이 필요하다는 사실을 먼저 솔직하게 */}
          <section
            data-testid="guide-billing-notice"
            className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 md:mt-5 md:p-5"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 ring-1 ring-amber-200">
                <CreditCard className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="break-keep text-[14px] font-bold text-slate-900 md:text-[15px]">
                  {t('guide.ui.billingTitle')}
                </h2>
                <p className="mt-1 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
                  {t('guide.ui.billingIntro')}
                </p>
              </div>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
              {BILLING_POINT_KEYS.map((key) => (
                <li
                  key={key}
                  className="rounded-xl border border-amber-200/70 bg-white/85 px-3 py-2.5"
                >
                  <p className="text-[12.5px] font-bold text-slate-800 md:text-[13px]">
                    {t(`guide.ui.${key}.title`)}
                  </p>
                  <p className="mt-1 break-keep text-[11.5px] leading-relaxed text-slate-600 md:text-xs">
                    {t(`guide.ui.${key}.desc`)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          {/* 단계 바로가기 (sticky) — 상단 바(48px) 바로 아래에 붙는다 */}
          <nav
            aria-label={t('guide.ui.navAria')}
            data-testid="guide-step-nav"
            className={cn(
              'sticky z-20 -mx-4 mt-4 border-y border-slate-200/80 bg-slate-50/95 px-4 py-2 backdrop-blur md:mx-0 md:rounded-2xl md:border md:px-2.5 md:shadow-sm md:shadow-slate-200/50',
              isModal ? 'top-[49px]' : 'top-[106px] md:top-[114px]',
            )}
          >
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {GUIDE_STEPS.map((step) => (
                <a
                  key={step.id}
                  href={`#${step.id}`}
                  data-testid={`guide-nav-${step.id}`}
                  onClick={(event) => {
                    event.preventDefault();
                    scrollToStep(step.id);
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 md:text-xs"
                >
                  <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                    {step.num}
                  </span>
                  {step.navLabel}
                </a>
              ))}
            </div>
          </nav>

          {/* PC / 모바일 화면 전환 */}
          <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm shadow-slate-200/60 sm:flex-row sm:items-center sm:justify-between md:mt-5 md:px-5 md:py-3.5">
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-slate-900 md:text-sm">
                {t('guide.ui.modeTitle')}
              </p>
              <p className="mt-0.5 break-keep text-[11.5px] leading-relaxed text-slate-500 md:text-xs">
                {t('guide.ui.modeDesc')}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label={t('guide.ui.modeAria')}
              data-testid="guide-mode-toggle"
              className="inline-grid shrink-0 grid-cols-2 gap-1 self-start rounded-full bg-slate-100 p-1 sm:self-auto"
            >
              <button
                type="button"
                role="radio"
                aria-checked={screenMode === 'desktop'}
                data-testid="guide-mode-desktop"
                onClick={() => setScreenMode('desktop')}
                className={cn(
                  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-all duration-150',
                  screenMode === 'desktop'
                    ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-700',
                )}
              >
                <Monitor className="h-4 w-4" aria-hidden />
                {t('guide.ui.modeDesktop')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={screenMode === 'mobile'}
                data-testid="guide-mode-mobile"
                onClick={() => setScreenMode('mobile')}
                className={cn(
                  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-all duration-150',
                  screenMode === 'mobile'
                    ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-700',
                )}
              >
                <Smartphone className="h-4 w-4" aria-hidden />
                {t('guide.ui.modeMobile')}
              </button>
            </div>
          </div>

          {/* 5단계 */}
          {GUIDE_STEPS.map((step) => {
            const content = screenMode === 'desktop' ? step.desktop : step.mobile;
            return (
              <section
                key={step.id}
                id={step.id}
                data-testid={`guide-${step.id}`}
                className={isModal ? 'scroll-mt-[104px]' : 'scroll-mt-[172px]'}
              >
                <article className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-5 md:p-7">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[14px] font-bold text-white md:h-9 md:w-9 md:text-[15px]">
                      {step.num}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[17px] font-bold leading-snug tracking-tight text-slate-900 md:text-[21px]">
                          {step.title}
                        </h2>
                        {step.optional && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-500 ring-1 ring-slate-200">
                            {t('guide.ui.optional')}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 break-keep text-[12.5px] leading-relaxed text-slate-500 md:text-[13.5px]">
                        {step.summary}
                      </p>
                    </div>
                  </div>

                  {step.id === 'step-3' && <VisionAiWarning />}

                  {/* 번호는 안내 이미지 속 빨간/파란 번호와 1:1로 맞춘다 */}
                  <ol
                    data-testid={`guide-instructions-${step.id}-${screenMode}`}
                    className="mt-3.5 space-y-2 md:mt-4"
                  >
                    {content.instructions.map((line, index) => (
                      <li
                        key={index}
                        className="flex items-start gap-2.5 text-[13px] leading-relaxed text-slate-700 md:text-sm"
                      >
                        <span className="mt-0.5 flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full bg-rose-50 text-[11px] font-bold text-rose-600 ring-1 ring-rose-200">
                          {index + 1}
                        </span>
                        <span className="min-w-0 break-keep">{line}</span>
                      </li>
                    ))}
                  </ol>

                  <div className="mt-4 space-y-3.5 md:mt-5 md:space-y-4">
                    {content.shots.map((shot, index) => (
                      <ShotFigure
                        key={shot.src}
                        shot={shot}
                        mode={screenMode}
                        stepNum={step.num}
                        index={index}
                        onZoom={() => setZoom({ shot, mode: screenMode })}
                      />
                    ))}
                  </div>

                  {step.id === 'step-4' && <KeyStorageNote />}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {step.links.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`guide-link-${step.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-[12px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 md:text-[12.5px]"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        {link.label}
                      </a>
                    ))}
                  </div>
                </article>
              </section>
            );
          })}

          {/* 짧은 FAQ — 자주 겪는 오류 */}
          <section data-testid="guide-faq" className="mt-8 md:mt-12">
            <h2 className="text-center text-[19px] font-bold tracking-tight text-slate-900 md:text-[25px]">
              {t('guide.ui.faqTitle')}
            </h2>
            <div className="mx-auto mt-3 max-w-3xl divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 md:mt-5">
              {GUIDE_FAQ.map((item) => (
                <details key={item.question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-left text-[13px] font-semibold leading-snug text-slate-800 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden md:px-5 md:py-4 md:text-[14.5px]">
                    <span className="break-keep">{item.question}</span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <p className="break-keep px-4 pb-4 text-[12.5px] leading-relaxed text-slate-600 md:px-5 md:pb-5 md:text-[13.5px]">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* 마무리 CTA — 버튼은 하나만 */}
          <section
            data-testid="guide-cta"
            className="mt-8 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 md:mt-10 md:p-6"
          >
            <h2 className="text-[16px] font-bold tracking-tight text-slate-900 md:text-[19px]">
              {t('guide.ui.ctaTitle')}
            </h2>
            <p className="mt-1.5 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
              {isModal ? t('guide.ui.ctaModalDesc') : t('guide.ui.ctaPageDesc')}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              {isModal ? (
                <button
                  type="button"
                  data-testid="guide-cta-primary"
                  onClick={onClose}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[13.5px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
                >
                  {t('guide.ui.ctaBack')}
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="guide-cta-primary"
                  onClick={goToUpload}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[13.5px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
                >
                  {t('guide.ui.ctaStart')}
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </section>

          <footer className="mt-6 text-center text-[11px] leading-relaxed text-slate-400">
            <p>{t('guide.ui.footer')}</p>
            {!isModal && (
              <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                <Link
                  to="/privacy"
                  data-testid="guide-footer-privacy"
                  className="font-medium text-slate-500 underline-offset-2 transition-colors hover:text-blue-600 hover:underline"
                >
                  {t('legal.privacy.title')}
                </Link>
                <span aria-hidden>·</span>
                <Link
                  to="/terms"
                  data-testid="guide-footer-terms"
                  className="font-medium text-slate-500 underline-offset-2 transition-colors hover:text-blue-600 hover:underline"
                >
                  {t('legal.terms.title')}
                </Link>
              </p>
            )}
          </footer>
        </div>
      </main>

      {/* 이미지 크게 보기 (라이트박스) */}
      {zoom && (
        <div
          data-testid="guide-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={t('guide.ui.lightboxAria')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-3 backdrop-blur-sm md:p-8"
          onClick={() => setZoom(null)}
        >
          <div
            className="relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
              <p className="min-w-0 truncate text-[12.5px] font-semibold text-slate-700">
                {zoom.shot.caption}
              </p>
              <button
                type="button"
                autoFocus
                data-testid="guide-lightbox-close"
                onClick={() => setZoom(null)}
                aria-label={t('guide.ui.lightboxClose')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-2 md:p-3">
              <img
                src={zoom.shot.src}
                alt={zoom.shot.alt}
                data-testid="guide-lightbox-image"
                className={cn(
                  'mx-auto block h-auto rounded-lg',
                  zoom.mode === 'mobile' ? 'w-full max-w-[390px]' : 'w-full',
                )}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * `/ocr` 에서 여는 전체 화면 가이드 모달 — 같은 탭 안에서 포털로 띄운다.
 * - body 스크롤 잠금 · Android 뒤로가기(`useModalHistoryBack`) · Esc 로 닫힘.
 * - 닫으면 첨부 이미지와 작업 상태가 그대로 있는 `/ocr` 키 입력란으로 돌아간다.
 */
export function ApiKeyGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return createPortal(<ApiKeyGuideModalInner onClose={onClose} />, document.body);
}

/** 열려 있을 때만 마운트 — `useModalHistoryBack` 가 열림 동안만 history 가드 엔트리를 쌓는다. */
function ApiKeyGuideModalInner({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  useModalHistoryBack(onClose);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      data-testid="guide-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('guide.ui.modalAria')}
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-slate-50"
    >
      <ApiKeyGuideContent variant="modal" onClose={onClose} />
    </div>
  );
}

/** `/guide/api-key` — Google Cloud Vision API 키 발급 가이드 독립 페이지(SEO · 직접 링크용) */
export default function ApiKeyGuidePage() {
  const navigate = useNavigate();
  const goHome = useCallback(() => {
    navigate('/');
  }, [navigate]);

  return (
    <div data-testid="guide-page" className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <ApiKeyGuideContent variant="page" onClose={goHome} />
    </div>
  );
}

/** 안내 이미지 한 장 — 누르면 라이트박스로 크게 본다 */
function ShotFigure({
  shot,
  mode,
  stepNum,
  index,
  onZoom,
}: {
  shot: GuideShot;
  mode: GuideMode;
  stepNum: number;
  index: number;
  onZoom: () => void;
}) {
  const { t } = useTranslation();
  return (
    <figure
      data-testid={`guide-figure-step-${stepNum}-${mode}-${index}`}
      className={mode === 'mobile' ? 'mx-auto w-full max-w-[270px]' : 'w-full'}
    >
      <figcaption className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500 md:text-xs">
        <ZoomIn className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden />
        <span className="break-keep">{shot.caption}</span>
      </figcaption>
      <button
        type="button"
        onClick={onZoom}
        aria-label={t('guide.ui.zoomAria', { 0: shot.alt })}
        className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm transition-all hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <img
          data-testid={`guide-shot-step-${stepNum}-${mode}-${index}`}
          src={shot.src}
          alt={shot.alt}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full"
        />
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white">
          <ZoomIn className="h-3 w-3" aria-hidden />
          {t('guide.ui.zoomBadge')}
        </span>
      </button>
    </figure>
  );
}

/** 3단계 — Cloud Vision API vs Vision AI API 혼동 경고 */
function VisionAiWarning() {
  const { t } = useTranslation();
  return (
    <div
      data-testid="guide-vision-ai-warning"
      className="mt-3.5 rounded-2xl border-2 border-rose-300 bg-rose-50/80 p-3.5 md:mt-4 md:p-4"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden />
        <div className="min-w-0">
          <p className="break-keep text-[13.5px] font-bold leading-snug text-rose-800 md:text-[15px]">
            {t('guide.ui.warnTitle')}
          </p>
          <p className="mt-1 break-keep text-[12px] leading-relaxed text-rose-700 md:text-[13px]">
            {t('guide.ui.warnDesc')}
          </p>
        </div>
      </div>
      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-slate-800">
              Cloud Vision API <span className="text-emerald-600">✓</span>
            </p>
            <p className="break-all font-mono text-[10.5px] text-slate-500">
              {t('guide.ui.warnGood')}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-slate-500">
              Vision AI API <span className="text-rose-500">✗</span>
            </p>
            <p className="break-all font-mono text-[10.5px] text-slate-400">
              {t('guide.ui.warnBad')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 4단계 — 이 앱이 키를 어디에 두는지 짧은 안심 안내 */
function KeyStorageNote() {
  const { t } = useTranslation();
  return (
    <div
      data-testid="guide-key-storage-note"
      className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 text-[12px] leading-relaxed text-emerald-800 md:text-[12.5px]"
    >
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
      <div className="min-w-0 space-y-1 break-keep">
        <p className="font-bold text-emerald-900">{t('guide.ui.keyNoteTitle')}</p>
        <p>{t('guide.ui.keyNoteTemp')}</p>
        <p>{t('guide.ui.keyNoteDrive')}</p>
      </div>
    </div>
  );
}
