import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  columns?: number;
}

export default function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  disabled = false,
  columns,
}: SegmentedControlProps<T>) {
  const columnCount = columns ?? options.length;
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="grid gap-1 rounded-xl bg-slate-100 p-1"
      style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-all',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              active
                ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200'
                : 'text-slate-500 hover:text-slate-800',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {option.icon}
            <span className="leading-tight">{option.label}</span>
            {option.hint && (
              <span className="text-[10px] font-normal leading-tight text-slate-400">{option.hint}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
