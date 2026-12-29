import { Loader2, X } from 'lucide-react';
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
}

/** 바이트를 MB 문자열로 (소수 첫째 자리) */
export function formatModelMegabytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  return (safe / (1024 * 1024)).toFixed(1);
}

const PHASE_LABEL: Record<ModelLoadPhase, string | null> = {
  downloading: null,
  verifying: '무결성 확인 중…',
  caching: '캐시 저장 중…',
  ready: '준비 완료',
};

/**
 * 모델 다운로드 진행률 바 — `모델 준비 중… (NN% · XX / XX MB)` + 취소 버튼.
 * 향후 30MB급 `UVDoc` · LaMa ONNX 를 CDN 에서 지연 로딩할 때 재사용한다.
 */
export default function ModelProgressBar({
  percent,
  loadedBytes,
  totalBytes,
  phase = 'downloading',
  onCancel,
  className,
  testId = 'model-progress',
}: ModelProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(percent) ? percent : 0)));
  const phaseLabel = PHASE_LABEL[phase];
  const showCancel = Boolean(onCancel) && phase !== 'ready';

  return (
    <div
      data-testid={testId}
      data-phase={phase}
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
            모델 준비 중… ({clamped}% · {formatModelMegabytes(loadedBytes)} /{' '}
            {formatModelMegabytes(totalBytes)} MB)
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
            취소
          </button>
        )}
      </div>
      <div
        role="progressbar"
        aria-label="모델 준비 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100"
      >
        <div
          data-testid="model-progress-fill"
          className="h-full rounded-full bg-blue-600 transition-[width] duration-150"
          style={{ width: `${clamped}%` }}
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
