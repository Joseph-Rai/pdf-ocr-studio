import { Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import type { ModelLoadPhase } from '../../utils/modelLoader';
import { cn } from '../../utils/cn';

export interface ModelProgressBarProps {
  /** 0~100 */
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  phase?: ModelLoadPhase;
  onCancel?: () => void;
  className?: string;
  testId?: string;
  /** 진행 문구 (기본 `보정 기능 준비 중…`) — 화면에 쓰이는 친근한 사용자 문구 */
  label?: string;
  /** 진행바 접근성 이름 (기본 `보정 기능 준비 진행률`) */
  ariaLabel?: string;
}

/** 바이트를 MB 문자열로 (소수 첫째 자리) — 화면에는 쓰지 않고 내부 계산용으로만 남겨 둔다. */
export function formatModelMegabytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  return (safe / (1024 * 1024)).toFixed(1);
}

/** 진행 단계별 짧은 안내 문구 — 메시지 키(`model.phase*`)로 가져온다. */
const PHASE_LABEL_KEY: Record<ModelLoadPhase, string | null> = {
  checking: null,
  downloading: 'model.phaseDownloading',
  verifying: 'model.phaseAlmost',
  caching: 'model.phaseFinishing',
  initializing: 'model.phaseAlmost',
  running: 'model.phaseProcessing',
  ready: 'model.phaseReady',
};

/**
 * 보정 기능 준비 진행률 바 — `보정 기능 준비 중… (NN%)` + 취소 버튼.
 * 화면에는 용량(MB) · 형식 같은 내부 수치를 노출하지 않고 진행률만 친근하게 보여 준다.
 */
export default function ModelProgressBar({
  percent,
  loadedBytes,
  totalBytes,
  phase = 'downloading',
  onCancel,
  className,
  testId = 'model-progress',
  label = i18n.t('model.preparing'),
  ariaLabel = i18n.t('model.preparingAria'),
}: ModelProgressBarProps) {
  const { t } = useTranslation();
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(percent) ? percent : 0)));
  const phaseLabelKey = PHASE_LABEL_KEY[phase];
  const phaseLabel = phaseLabelKey ? t(phaseLabelKey) : null;
  const showCancel = Boolean(onCancel) && phase !== 'ready';
  const safeLoaded = Number.isFinite(loadedBytes) && loadedBytes > 0 ? loadedBytes : 0;
  const safeTotal = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0;
  // 전체 크기를 알 수 있는 다운로드 구간만 % 를 보여 준다.
  // 캐시에서 불러와 초기화만 하는 구간(initializing) · 추론(running)은 숫자 없이 진행 바만 돈다.
  const showPercent = phase !== 'checking' && phase !== 'initializing' && phase !== 'running';
  const hasTotal = safeTotal > 0;
  const determinate = showPercent && hasTotal;
  const showReceivedBytes = showPercent && !hasTotal && safeLoaded > 0;
  const receivedMegabytes = formatModelMegabytes(safeLoaded);
  const labelText = !showPercent
    ? label
    : hasTotal
      ? `${label} (${clamped}%)`
      : showReceivedBytes
        ? `${label} (${receivedMegabytes}MB)`
        : label;

  return (
    <div
      data-testid={testId}
      data-phase={phase}
      data-loaded-bytes={Math.round(safeLoaded)}
      data-total-bytes={Math.round(safeTotal)}
      data-indeterminate={determinate ? 'false' : 'true'}
      className={cn(
        'rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2.5 text-slate-700',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-slate-700">
          <Loader2
            className={cn('h-3.5 w-3.5 shrink-0 text-blue-600', phase !== 'ready' && 'animate-spin')}
            aria-hidden
          />
          <span data-testid="model-progress-label" className="min-w-0 break-keep">
            {labelText}
          </span>
        </p>
        {showCancel && (
          <button
            type="button"
            data-testid="model-progress-cancel"
            onClick={onCancel}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <X className="h-3 w-3" aria-hidden />
            {t('action.cancel')}
          </button>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={determinate ? clamped : undefined}
        aria-valuetext={showReceivedBytes ? `${receivedMegabytes}MB` : undefined}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100"
      >
        <div
          data-testid="model-progress-fill"
          className={cn(
            'h-full rounded-full bg-blue-600 transition-[width] duration-150',
            !determinate && 'w-1/2 animate-pulse',
          )}
          style={determinate ? { width: `${clamped}%` } : undefined}
        />
      </div>
      {phaseLabel && (
        <p data-testid="model-progress-phase" className="mt-1 text-[11px] text-slate-500">
          {phaseLabel}
        </p>
      )}
    </div>
  );
}
