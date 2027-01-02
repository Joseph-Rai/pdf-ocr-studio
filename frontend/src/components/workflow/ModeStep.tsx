import type { ReactNode } from 'react';
import {
  ArrowRight,
  Camera,
  ChevronDown,
  CloudOff,
  FileImage,
  Images,
  ShieldCheck,
  Smartphone,
  Sparkles,
  SquarePen,
  UserX,
  WifiOff,
  Zap,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import AppFooter from '../ui/AppFooter';
import {
  findGuideById,
  guideCardSummaryKey,
  guideCardTitleKey,
  GUIDE_HUB_PATH,
  MAIN_GUIDE_IDS,
  type GuideEntry,
} from '../../guide/guideCatalog';
import { normalizeLanguage } from '../../i18n';
import { landingPath } from '../../landing/landingPaths';
import { usePdfWorkflowStore, type WorkflowMode } from '../../store/usePdfWorkflowStore';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';
import { trackEvent } from '../../utils/analytics';

interface ModeCardProps {
  mode: WorkflowMode;
  title: ReactNode;
  description: string;
  features: string[];
  icon: ReactNode;
  /** 카드마다 포인트 색을 달리해 `Image → PDF`(블루) · `PDF → Image`(레드) · `Doc Scanner`(에메랄드)가 한눈에 갈리게 한다. */
  accent: 'blue' | 'red' | 'emerald';
  onSelect: (mode: WorkflowMode) => void;
}

const CARD_ACCENT = {
  blue: {
    hover: 'hover:border-blue-300 hover:shadow-blue-600/10',
    icon: 'bg-blue-50 text-blue-600 ring-blue-100 group-hover:bg-blue-600 group-hover:text-white',
    start: 'text-blue-600',
  },
  red: {
    hover: 'hover:border-red-300 hover:shadow-red-600/10',
    icon: 'bg-red-50 text-red-600 ring-red-100 group-hover:bg-red-600 group-hover:text-white',
    start: 'text-red-600',
  },
  emerald: {
    hover: 'hover:border-emerald-300 hover:shadow-emerald-600/10',
    icon: 'bg-emerald-50 text-emerald-600 ring-emerald-100 group-hover:bg-emerald-600 group-hover:text-white',
    start: 'text-emerald-600',
  },
} as const;

function ModeCard({ mode, title, description, features, icon, accent, onSelect }: ModeCardProps) {
  const { t } = useTranslation();
  const tone = CARD_ACCENT[accent];
  return (
    <button
      type="button"
      data-testid={`mode-card-${mode}`}
      onClick={() => onSelect(mode)}
      className={`group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-2.5 text-left shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:p-6 ${tone.hover}`}
    >
      <div className="flex items-start justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-2xl ring-1 transition-colors duration-200 md:h-14 md:w-14 ${tone.icon}`}>
          {icon}
        </span>
      </div>

      <div className="mt-1.5 md:mt-5">
        <h2 className="whitespace-nowrap text-[22px] font-extrabold leading-[1.05] tracking-tight text-slate-900 sm:text-[30px] md:text-[30px] lg:text-[34px]">{title}</h2>
        <p className="mt-0.5 break-keep text-[12px] leading-snug text-slate-600 md:mt-2 md:text-[14px] md:leading-relaxed">{description}</p>
      </div>

      <ul className="mt-1.5 flex flex-wrap gap-1 md:mt-4 md:gap-2">
        {features.map((feature) => (
          <li
            key={feature}
            className="rounded-lg bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200/80 md:px-2.5 md:py-1 md:text-xs"
          >
            {feature}
          </li>
        ))}
      </ul>

      <span className={`mt-1.5 inline-flex items-center gap-1 text-[13.5px] font-bold md:mt-5 md:text-base ${tone.start}`}>
        {t('mode.card.start')}
        <ArrowRight className="h-[16px] w-[16px] transition-transform duration-200 group-hover:translate-x-1 md:h-5 md:w-5" aria-hidden />
      </span>
    </button>
  );
}

const TRUST_ITEMS = [
  { icon: ShieldCheck, titleKey: 'mode.trust.local.title', descKey: 'mode.trust.local.desc' },
  { icon: WifiOff, titleKey: 'mode.trust.noUpload.title', descKey: 'mode.trust.noUpload.desc' },
  { icon: Zap, titleKey: 'mode.trust.free.title', descKey: 'mode.trust.free.desc' },
  { icon: UserX, titleKey: 'mode.trust.noLogin.title', descKey: 'mode.trust.noLogin.desc' },
];

/** 첫 화면 차별점 배지 3종 — 서버 전송 없음 · 이미지 위 오버레이 편집 · 촬영 자동 보정 */
const HERO_CHIPS = [
  { icon: CloudOff, key: 'mode.heroChip.noUpload' },
  { icon: SquarePen, key: 'mode.heroChip.overlayEdit' },
  { icon: Camera, key: 'mode.heroChip.scanEnhance' },
];

/** 검색 유입용 3단계 안내 — `index.html` 의 HowTo JSON-LD 와 같은 문구를 쓴다. */
const LANDING_STEPS = [
  { titleKey: 'mode.steps.1.title', descKey: 'mode.steps.1.desc' },
  { titleKey: 'mode.steps.2.title', descKey: 'mode.steps.2.desc' },
  { titleKey: 'mode.steps.3.title', descKey: 'mode.steps.3.desc' },
];

/** 자주 묻는 질문 6문항 — `index.html` 의 FAQPage JSON-LD 와 문구가 한 글자도 다르지 않아야 한다. */
const LANDING_FAQ = [
  { questionKey: 'mode.faq.q1', answerKey: 'mode.faq.a1' },
  { questionKey: 'mode.faq.q2', answerKey: 'mode.faq.a2' },
  { questionKey: 'mode.faq.q3', answerKey: 'mode.faq.a3' },
  { questionKey: 'mode.faq.q4', answerKey: 'mode.faq.a4' },
  { questionKey: 'mode.faq.q5', answerKey: 'mode.faq.a5' },
  { questionKey: 'mode.faq.q6', answerKey: 'mode.faq.a6' },
];

/** 메인 하단 ‘자주 찾는 활용 가이드’ — 4편의 실전 가이드(API 키 발급 가이드는 허브에서). */
const MAIN_GUIDE_ENTRIES = MAIN_GUIDE_IDS.map((id) => findGuideById(id)).filter(
  (entry): entry is GuideEntry => Boolean(entry),
);

export default function ModeStep() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
  const { setMode, requestScanCameraAutoOpen } = usePdfWorkflowStore();
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);
  const openInstallGuide = usePwaInstallStore((state) => state.openGuide);

  const handleSelect = (mode: WorkflowMode) => {
    setMode(mode);
    // `Doc Scanner` 카드는 누르자마자 카메라 스캔 모달이 열린다 — `/upload` 가 마운트되며 1회만 소비한다.
    if (mode === 'scan') requestScanCameraAutoOpen();
    trackEvent('mode_select', { mode });
    navigate('/upload');
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-3 md:px-6 md:pb-12 md:pt-14">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-[11px] font-semibold text-blue-700 md:py-1 md:text-xs">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          {t('mode.badge')}
        </span>
        <h1 className="mt-2.5 break-keep text-[24px] font-bold leading-tight tracking-tight text-slate-900 md:mt-4 md:text-[40px] md:leading-[1.15]">
          <Trans i18nKey="mode.heroTitle" components={{ accent: <span className="text-blue-600" /> }} />
        </h1>
        <p className="mt-2 text-balance break-keep text-[13px] leading-snug text-slate-500 md:mt-3 md:text-base md:leading-relaxed">
          {t('mode.heroSubtitle')}
        </p>
        {/* 첫 화면 차별점 배지 — 서버 전송 없음 · 이미지 위 오버레이 편집 · 촬영 자동 보정 */}
        <ul
          data-testid="mode-hero-chips"
          className="mt-2.5 flex flex-wrap items-center justify-center gap-1 md:mt-4 md:gap-2"
        >
          {HERO_CHIPS.map((item) => (
            <li
              key={item.key}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/90 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 shadow-sm shadow-slate-200/50 md:px-2.5 md:py-1 md:text-xs"
            >
              <item.icon className="h-3 w-3 shrink-0 text-blue-600 md:h-3.5 md:w-3.5" aria-hidden />
              {t(item.key)}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 md:mt-10 md:grid-cols-3 md:gap-5">
        <ModeCard
          mode="image-to-pdf"
          title={
            <>
              <span className="text-slate-900">Image</span>{' '}
              <span className="mx-0.5 font-bold text-slate-400">→</span>{' '}
              <span className="text-red-600">PDF</span>
            </>
          }
          description={t('mode.imageToPdf.description')}
          features={[
            t('mode.imageToPdf.feature1'),
            t('mode.imageToPdf.feature2'),
            t('mode.imageToPdf.feature3'),
            t('mode.imageToPdf.feature4'),
          ]}
          icon={<Images className="h-5 w-5 md:h-7 md:w-7" aria-hidden />}
          accent="blue"
          onSelect={handleSelect}
        />
        <ModeCard
          mode="pdf-to-image"
          title={
            <>
              <span className="text-red-600">PDF</span>{' '}
              <span className="mx-0.5 font-bold text-slate-400">→</span>{' '}
              <span className="text-slate-900">Image</span>
            </>
          }
          description={t('mode.pdfToImage.description')}
          features={[
            t('mode.pdfToImage.feature1'),
            t('mode.pdfToImage.feature2'),
            t('mode.pdfToImage.feature3'),
            t('mode.pdfToImage.feature4'),
          ]}
          icon={<FileImage className="h-5 w-5 md:h-7 md:w-7" aria-hidden />}
          accent="red"
          onSelect={handleSelect}
        />
        <ModeCard
          mode="scan"
          title={<span className="text-slate-900">Doc Scanner</span>}
          description={t('mode.scan.description')}
          features={[
            t('mode.scan.feature1'),
            t('mode.scan.feature2'),
            t('mode.scan.feature3'),
          ]}
          icon={<Camera className="h-5 w-5 md:h-7 md:w-7" aria-hidden />}
          accent="emerald"
          onSelect={handleSelect}
        />
      </div>

      {/* 한 줄 포지셔닝 — 경쟁 서비스가 유료로 빼 놓은 보정을 무료로 제공한다는 점 */}
      <p
        data-testid="mode-positioning-line"
        className="mt-4 flex items-center justify-center gap-1.5 break-keep px-2 text-center text-[12px] font-semibold text-slate-600 md:mt-6 md:text-[13.5px]"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 md:h-4 md:w-4" aria-hidden />
        {t('mode.positioning')}
      </p>

      {/* "홈 화면에 추가" 조용한 한 줄 — 이미 앱처럼 열고 있으면 숨긴다 */}
      {!isInstalled && (
        <div className="mt-4 flex justify-center md:mt-6">
          <button
            type="button"
            data-testid="pwa-install-trigger-mode"
            onClick={openInstallGuide}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3.5 py-2 text-[12px] font-medium text-slate-600 shadow-sm shadow-slate-200/60 transition-colors hover:border-blue-300 hover:text-blue-700 md:text-[12.5px]"
          >
            <Smartphone className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            {t('mode.installTrigger')}
          </button>
        </div>
      )}

      <div
        data-testid="mode-trust-grid"
        className="mt-5 grid grid-cols-2 gap-2 md:mt-10 md:grid-cols-4 md:gap-4"
      >
        {TRUST_ITEMS.map((item) => (
          <div
            key={item.titleKey}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-2.5 py-3 text-center md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 md:h-9 md:w-9">
              <item.icon className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden />
            </span>
            <div className="min-w-0 w-full">
              <p className="break-keep text-[11px] font-semibold leading-snug text-slate-800 md:text-[13px]">
                {t(item.titleKey)}
              </p>
              <p className="mt-0.5 break-keep text-[10px] leading-snug text-slate-500 md:mt-0 md:text-xs">
                {t(item.descKey)}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* 검색 유입용 안내 — 첫 화면의 작업 카드·신뢰 배지 아래에 이어지는 3단계 가이드와 FAQ */}
      <section
        aria-labelledby="landing-guide-heading"
        data-testid="mode-seo-guide"
        className="mt-10 border-t border-slate-200/70 pt-8 md:mt-16 md:pt-12"
      >
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="landing-guide-heading"
            className="text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[28px]"
          >
            {t('mode.guide.heading')}
          </h2>
          <p className="mt-2.5 break-keep text-[12.5px] leading-relaxed text-slate-500 md:mt-3 md:text-[15px]">
            {t('mode.guide.intro')}
          </p>
        </div>

        <ol
          data-testid="mode-howto-steps"
          className="mt-5 grid grid-cols-1 gap-2.5 md:mt-8 md:grid-cols-3 md:gap-4"
        >
          {LANDING_STEPS.map((step, index) => (
            <li
              key={step.titleKey}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:flex-col md:gap-3 md:p-5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[13px] font-bold text-white md:h-9 md:w-9 md:text-sm">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[14px] font-bold text-slate-900 md:text-base">{t(step.titleKey)}</h3>
                <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:mt-1.5 md:text-[13.5px]">
                  {t(step.descKey)}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-9 md:mt-14">
          <h2 className="text-center text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[28px]">
            {t('mode.faq.heading')}
          </h2>
          <div
            data-testid="mode-faq"
            className="mx-auto mt-4 max-w-3xl divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 md:mt-6"
          >
            {LANDING_FAQ.map((item) => (
              <details key={item.questionKey} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-left text-[13.5px] font-semibold leading-snug text-slate-800 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden md:px-5 md:py-4 md:text-[15px]">
                  <span className="break-keep">{t(item.questionKey)}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 md:h-[18px] md:w-[18px]"
                    aria-hidden
                  />
                </summary>
                <p className="break-keep px-4 pb-4 text-[12.5px] leading-relaxed text-slate-600 md:px-5 md:pb-5 md:text-[14px]">
                  {t(item.answerKey)}
                </p>
              </details>
            ))}
          </div>
        </div>

        {/* FAQ 아래 컴팩트한 활용 가이드 4장 — 1줄 제목 + 1줄 요약 + ‘읽어보기 →’ */}
        <div data-testid="mode-guides-section" className="mt-9 md:mt-14">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[28px]">
              {t('mode.guides.heading')}
            </h2>
            <p className="mt-2 break-keep text-[12.5px] leading-relaxed text-slate-500 md:mt-2.5 md:text-[14.5px]">
              {t('mode.guides.intro')}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:mt-6 md:gap-4">
            {MAIN_GUIDE_ENTRIES.map((entry) => (
              <Link
                key={entry.id}
                to={entry.path}
                data-testid={`mode-guide-card-${entry.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:p-4"
              >
                <h3 className="break-keep text-[13.5px] font-bold leading-snug tracking-tight text-slate-900 md:text-[15px]">
                  {t(guideCardTitleKey(entry.id))}
                </h3>
                <p className="mt-1 break-keep text-[11.5px] leading-snug text-slate-500 md:text-[12.5px]">
                  {t(guideCardSummaryKey(entry.id))}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-bold text-blue-600 md:text-[13px]">
                  {t('guide.card.read')}
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </Link>
            ))}
          </div>
          <div className="mt-4 flex justify-center md:mt-5">
            <Link
              to={GUIDE_HUB_PATH}
              data-testid="mode-guides-all-link"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-slate-600 shadow-sm shadow-slate-200/60 transition-colors hover:border-blue-200 hover:text-blue-700"
            >
              {t('mode.guides.all')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          {/* 검색 유입 전용 랜딩으로 가는 안쪽 링크 — 지금 언어의 랜딩 주소로 연결 */}
          <div
            data-testid="mode-seo-landings"
            className="mt-3 flex flex-wrap items-center justify-center gap-2 md:mt-3.5"
          >
            <Link
              to={landingPath('pdfOcr', lang)}
              data-testid="mode-seo-link-pdf-ocr"
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50/70 px-3.5 py-1.5 text-[12px] font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-50"
            >
              {t('mode.seoLinks.pdfOcr')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              to={landingPath('docScanner', lang)}
              data-testid="mode-seo-link-doc-scanner"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-3.5 py-1.5 text-[12px] font-semibold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              {t('mode.seoLinks.docScanner')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* 하단 링크 — 가이드 · 개인정보처리방침 · 이용약관 (Google OAuth 검수 · 이용자 신뢰용) */}
      <AppFooter
        variant="brand"
        className="mt-8 border-t border-slate-200/70 pt-5 md:mt-12 md:pt-6"
      />
    </div>
  );
}
