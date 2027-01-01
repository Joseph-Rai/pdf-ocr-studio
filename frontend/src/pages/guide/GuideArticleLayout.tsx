import { useCallback, useEffect, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  Lightbulb,
  ListChecks,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AppFooter from '../../components/ui/AppFooter';
import AppHeader from '../../components/ui/AppHeader';
import {
  findGuideById,
  GUIDE_HUB_PATH,
  guideCardSummaryKey,
  guideCardTitleKey,
  type GuideEntry,
} from '../../guide/guideCatalog';
import type { GuideArticle, GuideBlock, GuideCalloutTone } from '../../guide/articles';
import { setDocumentMetaOverride } from '../../i18n';
import { usePdfWorkflowStore } from '../../store/usePdfWorkflowStore';
import { cn } from '../../utils/cn';
import GuideCard from './GuideCard';
import InlineText from './InlineText';
import { GUIDE_ACCENTS, GUIDE_ICONS } from './guideVisuals';

const CALLOUT_STYLES: Record<
  GuideCalloutTone,
  { wrap: string; iconWrap: string; icon: typeof Info; title: string; text: string }
> = {
  info: {
    wrap: 'border-blue-200 bg-blue-50/70',
    iconWrap: 'bg-white text-blue-600 ring-blue-200',
    icon: Info,
    title: 'text-slate-900',
    text: 'text-slate-600',
  },
  tip: {
    wrap: 'border-emerald-200 bg-emerald-50/80',
    iconWrap: 'bg-white text-emerald-600 ring-emerald-200',
    icon: Lightbulb,
    title: 'text-emerald-900',
    text: 'text-emerald-800',
  },
  warn: {
    wrap: 'border-amber-200 bg-amber-50/80',
    iconWrap: 'bg-white text-amber-600 ring-amber-200',
    icon: AlertTriangle,
    title: 'text-amber-900',
    text: 'text-amber-800',
  },
};

function renderBlock(block: GuideBlock, key: number): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return (
        <p key={key} className="break-keep text-[13.5px] leading-[1.8] text-slate-600 md:text-[15px]">
          <InlineText text={block.text} />
        </p>
      );
    case 'heading':
      return (
        <h3 key={key} className="break-keep pt-1.5 text-[14.5px] font-bold text-slate-900 md:text-[16px]">
          {block.text}
        </h3>
      );
    case 'list':
      return (
        <ul key={key} className="space-y-1.5">
          {block.items.map((item, index) => (
            <li
              key={index}
              className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-600 md:text-[14.5px]"
            >
              <span aria-hidden className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
              <span className="break-keep">
                <InlineText text={item} />
              </span>
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol key={key} className="space-y-2.5">
          {block.items.map((item, index) => (
            <li
              key={index}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/50 md:p-4"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[12px] font-bold text-blue-700 ring-1 ring-blue-100">
                {index + 1}
              </span>
              <div className="min-w-0">
                <h4 className="break-keep text-[13.5px] font-bold text-slate-900 md:text-[15px]">
                  {item.title}
                </h4>
                <p className="mt-1 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
                  <InlineText text={item.text} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      );
    case 'callout': {
      const style = CALLOUT_STYLES[block.tone];
      const Icon = style.icon;
      return (
        <div key={key} className={cn('flex items-start gap-3 rounded-2xl border p-4 md:p-5', style.wrap)}>
          <span
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1',
              style.iconWrap,
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className={cn('break-keep text-[13px] font-bold md:text-[14px]', style.title)}>
              {block.title}
            </p>
            <p className={cn('mt-1 break-keep text-[12.5px] leading-relaxed md:text-[13.5px]', style.text)}>
              <InlineText text={block.text} />
            </p>
          </div>
        </div>
      );
    }
    case 'table':
      return (
        <div key={key}>
          <div
            data-testid="guide-table"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-[12.5px] md:text-[13.5px]">
                <thead>
                  <tr className="bg-slate-50">
                    {block.headers.map((header) => (
                      <th
                        key={header}
                        scope="col"
                        className="whitespace-nowrap border-b border-slate-200 px-3 py-2.5 font-bold text-slate-700 md:px-4"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="align-top">
                      {row.map((cell, cellIndex) => (
                        <td
                          key={cellIndex}
                          className={cn(
                            'break-keep px-3 py-2.5 leading-relaxed text-slate-600 md:px-4',
                            cellIndex === 0 && 'font-semibold text-slate-800',
                          )}
                        >
                          <InlineText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {block.note && (
            <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-400 md:text-xs">
              {block.note}
            </p>
          )}
        </div>
      );
    case 'image':
      return (
        <figure key={key} data-testid="guide-image" className="my-1">
          <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60">
            <img
              src={block.src}
              alt={block.alt}
              width={720}
              height={1558}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full"
            />
          </div>
          {block.caption && (
            <figcaption className="mx-auto mt-2 max-w-[420px] break-keep text-center text-[11.5px] leading-relaxed text-slate-400 md:text-xs">
              <InlineText text={block.caption} />
            </figcaption>
          )}
        </figure>
      );
    default:
      return null;
  }
}

/**
 * 활용 가이드 글 공통 틀 — `/guide/<slug>/` 4편이 함께 쓴다.
 *
 * - 상단 앱 헤더 + 스크롤해도 붙는 뒤로 가기 바(`가이드 목록` → `/guide/`)
 * - 히어로(제목 · 요약 · 업데이트 날짜 · 읽는 시간) → 빠른 요약 → 목차 → 본문 섹션
 * - 자주 묻는 질문(접기/펼치기) → 다음 가이드 카드 → 하단 CTA(`/upload`) → 공용 푸터
 * - 제목 · 요약 · 틀 문구는 7개 언어 `messages_*.properties`, 본문은 글 × 언어별 지연 청크(`guide/articles`)에서
 *   현재 앱 언어(`i18n.language`)로 불러온다 — 언어를 바꾸면 새로고침 없이 본문이 그 자리에서 전환된다.
 */
export default function GuideArticleLayout({
  entry,
  article,
}: {
  entry: GuideEntry;
  article: GuideArticle;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const workflowMode = usePdfWorkflowStore((state) => state.mode);
  const setWorkflowMode = usePdfWorkflowStore((state) => state.setMode);

  const title = t(guideCardTitleKey(entry.id));
  const summary = t(guideCardSummaryKey(entry.id));
  const nextEntry = entry.nextId ? findGuideById(entry.nextId) : undefined;
  const accent = GUIDE_ACCENTS[entry.accent];
  const Icon = GUIDE_ICONS[entry.id];

  // 문서 <title> · 메타 설명 · canonical · OG 를 이 글에 맞춘다(언어 전환 시에도 새 언어 문구로, 떠나면 원래대로).
  useEffect(() => {
    setDocumentMetaOverride({
      title: `${title} | Oxstone PDF OCR`,
      description: summary,
    });
  }, [title, summary]);

  // 글을 새로 열 때만 맨 위로 — 같은 글에서 언어만 바꿀 때는 읽던 위치를 지킨다(섹션 id 는 모든 언어가 같다).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [entry.id]);

  useEffect(() => () => setDocumentMetaOverride(null), []);

  /** 글 하단 CTA — 워크플로 가드(`/ocr` → `/`)에 막히지 않게 모드를 채우고 `/upload` 로 보낸다. */
  const goToUpload = useCallback(() => {
    if (!workflowMode) setWorkflowMode('image-to-pdf');
    navigate('/upload');
  }, [workflowMode, setWorkflowMode, navigate]);

  const scrollToSection = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div
      data-testid="guide-article-page"
      data-guide-id={entry.id}
      className="flex min-h-screen flex-col bg-slate-50"
    >
      <AppHeader />

      {/* 스크롤해도 상단에 붙는 뒤로 가기 바 — 앱 헤더(56/64px + 1px) 바로 아래 */}
      <div
        data-testid="guide-article-sticky-bar"
        className="sticky top-[57px] z-30 border-b border-slate-200/70 bg-white/85 shadow-sm shadow-slate-300/25 backdrop-blur-md md:top-[65px]"
      >
        <div className="mx-auto flex h-12 w-full max-w-3xl items-center gap-2 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              to={GUIDE_HUB_PATH}
              data-testid="guide-article-back"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
              {t('guide.article.backHub')}
            </Link>
            <span aria-hidden className="h-4 w-px shrink-0 bg-slate-200" />
            <span className="truncate text-[12.5px] font-semibold tracking-tight text-slate-800 md:text-[13.5px]">
              {title}
            </span>
          </div>
        </div>
      </div>

      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-64 bg-gradient-to-b from-blue-50/80 via-white/40 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-3xl px-4 pb-12 pt-5 md:px-6 md:pb-16 md:pt-8">
          <article>
            <header>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold md:text-xs',
                  accent.tag,
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {t('guide.article.badge')}
              </span>
              <h1 className="mt-3 break-keep text-[24px] font-bold leading-tight tracking-tight text-slate-900 md:text-[34px]">
                {title}
              </h1>
              <p className="mt-2.5 break-keep text-[13.5px] leading-relaxed text-slate-500 md:text-[15px]">
                {summary}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-medium text-slate-400 md:text-xs">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                  {t('guide.article.updated', { 0: entry.updatedAt })}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {t('guide.card.readingTime', { 0: entry.readingMinutes })}
                </span>
                <span>Oxstone PDF OCR</span>
              </div>
            </header>

            {/* 빠른 요약 */}
            <section
              data-testid="guide-quick-summary"
              className="mt-5 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 md:mt-6 md:p-5"
            >
              <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold text-slate-900 md:text-[15px]">
                <ListChecks className="h-4 w-4 text-blue-600" aria-hidden />
                {t('guide.article.summary')}
              </h2>
              <ul className="mt-2 space-y-1.5">
                {article.quickSummary.map((line, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-2 text-[12.5px] leading-relaxed text-slate-700 md:text-[13.5px]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
                    <span className="break-keep">
                      <InlineText text={line} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* 목차 */}
            <nav
              aria-label={t('guide.article.toc')}
              data-testid="guide-toc"
              className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-5 md:p-5"
            >
              <h2 className="text-[13px] font-bold text-slate-800 md:text-[13.5px]">
                {t('guide.article.toc')}
              </h2>
              <ol className="mt-2 grid grid-cols-1 gap-0.5 sm:grid-cols-2 sm:gap-x-3">
                {article.sections.map((section, index) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      data-testid={`guide-toc-${section.id}`}
                      onClick={(event) => {
                        event.preventDefault();
                        scrollToSection(section.id);
                      }}
                      className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-blue-50 hover:text-blue-700 md:text-[13px]"
                    >
                      <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">
                        {index + 1}
                      </span>
                      <span className="break-keep">{section.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            {/* 본문 섹션 */}
            {article.sections.map((section, index) => (
              <section
                key={section.id}
                id={section.id}
                data-testid={`guide-section-${section.id}`}
                className="mt-8 scroll-mt-[124px] md:mt-10"
              >
                <h2 className="flex items-start gap-2.5 text-[18px] font-bold leading-snug tracking-tight text-slate-900 md:text-[22px]">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[13px] font-bold text-white md:h-8 md:w-8 md:text-sm">
                    {index + 1}
                  </span>
                  <span className="break-keep">{section.title}</span>
                </h2>
                <div className="mt-3 space-y-3 md:mt-4 md:space-y-3.5">
                  {section.blocks.map((block, blockIndex) => renderBlock(block, blockIndex))}
                </div>
              </section>
            ))}

            {/* 자주 묻는 질문 */}
            <section data-testid="guide-faq" className="mt-9 md:mt-12">
              <h2 className="text-[19px] font-bold tracking-tight text-slate-900 md:text-[25px]">
                {t('guide.article.faq')}
              </h2>
              <div className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 md:mt-4">
                {article.faq.map((item) => (
                  <details key={item.question} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-left text-[13px] font-semibold leading-snug text-slate-800 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden md:px-5 md:py-4 md:text-[14.5px]">
                      <span className="break-keep">{item.question}</span>
                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <p className="break-keep px-4 pb-4 text-[12.5px] leading-relaxed text-slate-600 md:px-5 md:pb-5 md:text-[13.5px]">
                      <InlineText text={item.answer} />
                    </p>
                  </details>
                ))}
              </div>
            </section>

            {/* 다음 가이드 */}
            {nextEntry && (
              <section data-testid="guide-next" className="mt-8 md:mt-10">
                <h2 className="text-[13px] font-bold text-slate-500 md:text-[14px]">
                  {t('guide.article.next')}
                </h2>
                <GuideCard entry={nextEntry} variant="next" />
              </section>
            )}

            {/* 하단 CTA — 버튼은 하나만 */}
            <section
              data-testid="guide-cta"
              className="mt-8 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 md:mt-10 md:p-6"
            >
              <h2 className="break-keep text-[17px] font-bold tracking-tight text-slate-900 md:text-[20px]">
                {t('guide.cta.title')}
              </h2>
              <p className="mt-1.5 break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]">
                {t('guide.cta.desc')}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  data-testid="guide-cta-primary"
                  onClick={goToUpload}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-[13.5px] font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700"
                >
                  {t('guide.cta.button')}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </section>
          </article>

          <AppFooter variant="plain" current="guide" showHome className="mt-8 md:mt-10" />
        </div>
      </main>
    </div>
  );
}
