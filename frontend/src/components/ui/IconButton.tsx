import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: 'default' | 'danger' | 'primary' | 'success';
  size?: 'sm' | 'md';
}

const TONES = {
  default: 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800',
  danger: 'border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600',
  primary: 'border-blue-200 bg-blue-50 text-blue-600 hover:border-blue-300 hover:bg-blue-100',
  /** 다운로드 완료(✓) — 에메랄드 톤으로 즉시 전환(파란색에서 초록색으로 번지는 전환 효과 없음) */
  success: 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 duration-0',
} as const;

const SIZES = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-8 w-8 rounded-lg',
} as const;

export default function IconButton({
  label,
  tone = 'default',
  size = 'md',
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center border transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
        'disabled:cursor-not-allowed disabled:opacity-35',
        TONES[tone],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
