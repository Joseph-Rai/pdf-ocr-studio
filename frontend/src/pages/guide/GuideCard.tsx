import { ArrowRight, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  guideCardSummaryKey,
  guideCardTitleKey,
  type GuideEntry,
} from '../../guide/guideCatalog';
import { cn } from '../../utils/cn';
import { GUIDE_ACCENTS, GUIDE_ICONS } from './guideVisuals';

/**
 * 가이드 카드 — 허브(`/guide/`)의 카드 그리드와 글 끝 ‘다음 가이드’가 함께 쓴다.
 * - `hub`: 아이콘 + 제목 + 요약 + 읽는 시간 + ‘읽어보기 →’
 * - `next`: 다음 글로 이어지는 가로형 카드(제목 · 요약 · 화살표)
 */
export default function GuideCard({ entry, variant = 'hub' }: { entry: GuideEntry; variant?: 'hub' | 'next' }) {
  const { t } = useTranslation();
  const accent = GUIDE_ACCENTS[entry.accent];
  const Icon = GUIDE_ICONS[entry.id];
  const title = t(guideCardTitleKey(entry.id));
  const summary = t(guideCardSummaryKey(entry.id));

  if (variant === 'next') {
    return (
      <Link
        to={entry.path}
        data-testid={`guide-next-card-${entry.id}`}
        className={cn(
          'group mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:gap-4 md:p-5',
          accent.hover,
        )}
      >
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 transition-colors duration-200 md:h-12 md:w-12',
            accent.iconWrap,
          )}
        >
          <Icon className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-keep text-[14.5px] font-bold leading-snug tracking-tight text-slate-900 md:text-[16.5px]">
            {title}
          </span>
          <span className="mt-1 block break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
            {summary}
          </span>
        </span>
        <ArrowRight
          className="h-5 w-5 shrink-0 text-blue-600 transition-transform duration-200 group-hover:translate-x-1"
          aria-hidden
        />
      </Link>
    );
  }

  return (
    <Link
      to={entry.path}
      data-testid={`guide-card-${entry.id}`}
      className={cn(
        'group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:p-6',
        accent.hover,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-2xl ring-1 transition-colors duration-200 md:h-12 md:w-12',
            accent.iconWrap,
          )}
        >
          <Icon className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
        </span>
        {entry.id === 'apiKey' && (
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-sky-700">
            {t('guide.hub.apiKeyTag')}
          </span>
        )}
      </div>

      <h2 className="mt-3 break-keep text-[16px] font-bold leading-snug tracking-tight text-slate-900 md:mt-4 md:text-[19px]">
        {title}
      </h2>
      <p className="mt-1.5 flex-1 break-keep text-[12.5px] leading-relaxed text-slate-500 md:text-[13.5px]">
        {summary}
      </p>

      <div className="mt-3 flex items-center justify-between gap-2 md:mt-5">
        <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-400 md:text-xs">
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {t('guide.card.readingTime', { 0: entry.readingMinutes })}
        </span>
        <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-blue-600 md:text-[13.5px]">
          {t('guide.card.read')}
          <ArrowRight
            className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
            aria-hidden
          />
        </span>
      </div>
    </Link>
  );
}
