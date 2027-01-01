import { AlertCircle, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';

export type ScanEnhanceSpinnerStatus = 'pending' | 'processing' | 'error';



type SpinnerSize = 'sm' | 'md' | 'lg';

const SIZE_STYLES: Record<
  SpinnerSize,
  { box: string; arc: string; disc: string; icon: string; text: string }
> = {
  sm: {
    box: 'h-8 w-8 border-2',
    arc: '-inset-[2px] border-2',
    disc: 'h-5 w-5',
    icon: 'h-3 w-3',
    text: 'text-[10px]',
  },
  md: {
    box: 'h-11 w-11 border-[3px]',
    arc: '-inset-[3px] border-[3px]',
    disc: 'h-8 w-8',
    icon: 'h-4 w-4',
    text: 'text-[11px]',
  },
  lg: {
    box: 'h-14 w-14 border-[3px]',
    arc: '-inset-[3px] border-[3px]',
    disc: 'h-10 w-10',
    icon: 'h-5 w-5',
    text: 'text-xs',
  },
};

/**
 * 스캔 보정 전용 원형 스피너 — 가운데 `✨`(Sparkles) 아이콘 + 외곽 원형 테두리 + 상태 라벨.
 * 텍스트 인식의 `T` 스피너(`TextRecognitionSpinner`)와 대칭되는 부품이며 `T` 는 쓰지 않는다.
 * - pending    : 무채색(slate) 테두리 · 회전 없음 · 회색 `✨` · "대기"
 * - processing : 인디고(indigo-500) 원호 테두리 회전 · 인디고 `✨` · "보정 중"
 * - error      : 빨간색(red) 테두리 · 회전 없음 · 빨간 `AlertCircle` · "실패"
 */
export default function ScanEnhanceSpinner({
  status,
  size = 'md',
  className,
}: {
  status: ScanEnhanceSpinnerStatus;
  size?: SpinnerSize;
  className?: string;
}) {
  const { t } = useTranslation();
  const style = SIZE_STYLES[size];
  const statusLabel = t(`model.status.${status}`);
  return (
    <span
      data-testid="scan-spinner"
      data-status={status}
      role="img"
      aria-label={t('model.spinnerAria', { 0: statusLabel })}
      className={cn('inline-flex flex-col items-center gap-1.5', className)}
    >
      <span
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center rounded-full transition-colors',
          style.box,
          status === 'pending' && 'border-slate-300 bg-white/85',
          status === 'processing' && 'border-indigo-500/25 bg-indigo-50/70',
          status === 'error' && 'border-red-500 bg-red-50/85',
        )}
      >
        {status === 'processing' && (
          <span
            aria-hidden
            data-testid="scan-spinner-arc"
            className={cn(
              'absolute animate-spin rounded-full border-b-transparent border-l-transparent border-r-indigo-500 border-t-indigo-500 [animation-duration:0.9s]',
              style.arc,
            )}
          />
        )}
        <span
          aria-hidden
          className={cn(
            'relative flex items-center justify-center rounded-full leading-none',
            style.disc,
            status === 'pending' && 'bg-slate-200 text-slate-500',
            status === 'processing' && 'bg-indigo-500 text-white shadow-sm shadow-indigo-600/30',
            status === 'error' && 'bg-red-500 text-white shadow-sm shadow-red-600/30',
          )}
        >
          {status === 'error' ? (
            <AlertCircle className={style.icon} strokeWidth={2.5} />
          ) : (
            <Sparkles className={style.icon} strokeWidth={2.25} />
          )}
        </span>
      </span>
      <span
        data-testid="scan-spinner-label"
        className={cn(
          'whitespace-nowrap rounded-full px-2 py-0.5 font-semibold leading-none shadow-sm',
          style.text,
          status === 'pending' && 'bg-white/90 text-slate-600',
          status === 'processing' && 'bg-indigo-500 text-white',
          status === 'error' && 'bg-red-600 text-white',
        )}
      >
        {statusLabel}
      </span>
    </span>
  );
}
