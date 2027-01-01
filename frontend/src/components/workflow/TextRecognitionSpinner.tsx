import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';

export type TextRecognitionSpinnerStatus = 'queued' | 'running' | 'error';



type SpinnerSize = 'sm' | 'md' | 'lg';

const SIZE_STYLES: Record<
  SpinnerSize,
  { box: string; arc: string; disc: string; text: string }
> = {
  sm: {
    box: 'h-8 w-8 border-2',
    arc: '-inset-[2px] border-2',
    disc: 'h-5 w-5',
    text: 'text-[11px]',
  },
  md: {
    box: 'h-11 w-11 border-[3px]',
    arc: '-inset-[3px] border-[3px]',
    disc: 'h-8 w-8',
    text: 'text-base',
  },
  lg: {
    box: 'h-14 w-14 border-[3px]',
    arc: '-inset-[3px] border-[3px]',
    disc: 'h-10 w-10',
    text: 'text-lg',
  },
};

/**
 * 가운데 `T` 가 들어간 원형 배지 + 외곽 원형 테두리 스피너.
 * - queued  : 무채색(slate) · 회전 없음
 * - running : 녹색(emerald) `T` + 반투명 녹색 트랙 + 녹색 원호 테두리가 빙글빙글 회전
 * - error   : 빨간색(red) `T` + 빨간 테두리 · 회전 없음
 */
export default function TextRecognitionSpinner({
  status,
  size = 'md',
  className,
}: {
  status: TextRecognitionSpinnerStatus;
  size?: SpinnerSize;
  className?: string;
}) {
  const { t } = useTranslation();
  const style = SIZE_STYLES[size];
  const statusLabel = t(`recog.status.${status}`);
  return (
    <span
      data-testid="textrec-spinner"
      data-status={status}
      role="img"
      aria-label={t('recog.spinnerAria', { 0: statusLabel })}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full transition-colors',
        style.box,
        status === 'queued' && 'border-slate-300 bg-white/85',
        status === 'running' && 'border-emerald-500/25 bg-emerald-50/70',
        status === 'error' && 'border-red-500 bg-red-50/85',
        className,
      )}
    >
      {status === 'running' && (
        <span
          aria-hidden
          data-testid="textrec-spinner-arc"
          className={cn(
            'absolute animate-spin rounded-full border-b-transparent border-l-transparent border-r-emerald-500 border-t-emerald-500 [animation-duration:0.9s]',
            style.arc,
          )}
        />
      )}
      <span
        aria-hidden
        className={cn(
          'relative flex items-center justify-center rounded-full font-black leading-none tracking-tight',
          style.disc,
          style.text,
          status === 'queued' && 'bg-slate-200 text-slate-500',
          status === 'running' && 'bg-emerald-500 text-white shadow-sm shadow-emerald-600/30',
          status === 'error' && 'bg-red-500 text-white shadow-sm shadow-red-600/30',
        )}
      >
        T
      </span>
    </span>
  );
}
