import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import type { SortCriterion, SortDirection } from '../../../store/usePdfWorkflowStore';

export interface SortControlsProps {
  criterion: SortCriterion;
  direction: SortDirection;
  onChangeCriterion: (criterion: SortCriterion) => void;
  onToggleDirection: () => void;
}

const CRITERIA: Array<{ value: SortCriterion; labelKey: string }> = [
  { value: 'manual', labelKey: 'sort.manual' },
  { value: 'name', labelKey: 'sort.name' },
  { value: 'date', labelKey: 'sort.date' },
];

/**
 * 파일 바둑판 정렬 컨트롤 — 기준(직접 · 이름순 · 날짜순) + 방향(오름차순 ↑ / 내림차순 ↓).
 * - `직접`: 파일을 첨부하거나 옮긴 순서 그대로. 방향 버튼은 꺼진다(자리 흔들림 방지).
 * - `이름순` · `날짜순`: 누른 순간 1회 재정렬하며, 이후 수동으로 순서를 바꾸면 자동으로 `직접` 으로 돌아온다.
 */
export default function SortControls({
  criterion,
  direction,
  onChangeCriterion,
  onToggleDirection,
}: SortControlsProps) {
  const { t } = useTranslation();
  const manual = criterion === 'manual';
  const ascending = direction === 'asc';
  return (
    <div data-testid="sort-controls" className="flex flex-wrap items-center gap-1.5">
      <div
        role="group"
        aria-label={t('sort.criteriaAria')}
        data-testid="sort-criteria"
        className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 p-0.5"
      >
        {CRITERIA.map((item) => {
          const active = criterion === item.value;
          return (
            <button
              key={item.value}
              type="button"
              data-testid={`sort-${item.value}`}
              aria-pressed={active}
              onClick={() => onChangeCriterion(item.value)}
              className={cn(
                'inline-flex h-6 items-center rounded-md px-2 text-[11.5px] font-semibold transition-colors',
                active
                  ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-200'
                  : 'text-slate-500 hover:text-slate-700',
              )}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        data-testid="sort-direction"
        data-direction={direction}
        disabled={manual}
        aria-label={
          manual
            ? t('sort.directionAriaDisabled')
            : ascending
              ? t('sort.directionAriaAsc')
              : t('sort.directionAriaDesc')
        }
        title={
          manual
            ? t('sort.directionTitleDisabled')
            : ascending
              ? t('sort.directionTitleToDesc')
              : t('sort.directionTitleToAsc')
        }
        onClick={onToggleDirection}
        className={cn(
          'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11.5px] font-semibold transition-colors',
          manual
            ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 opacity-60'
            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700',
        )}
      >
        {ascending ? (
          <ArrowUp className={cn('h-3.5 w-3.5', manual ? 'text-slate-400' : 'text-blue-600')} aria-hidden />
        ) : (
          <ArrowDown className={cn('h-3.5 w-3.5', manual ? 'text-slate-400' : 'text-blue-600')} aria-hidden />
        )}
        {ascending ? t('sort.asc') : t('sort.desc')}
      </button>
    </div>
  );
}
