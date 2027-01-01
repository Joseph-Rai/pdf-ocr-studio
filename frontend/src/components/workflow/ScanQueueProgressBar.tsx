import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ModelProgressBar from './ModelProgressBar';
import { useScanQueueStore } from '../../store/useScanQueueStore';
import { confirmCancelBatch } from '../../utils/alerts';
import { cn } from '../../utils/cn';
import { modelProgressLabel } from '../../utils/modelProgressCopy';
import { UVDOC_MODEL_SIZE_BYTES } from '../../utils/uvdoc';

/** 전부 성공 완료 토스트를 보여 주는 시간(약 2.5초) */
const SUCCESS_TOAST_MS = 2500;

/**
 * 일괄 스캔 보정 전역 진행 배너 (`document.body` 포털 · `fixed`).
 *
 * - 본문 레이아웃을 밀지 않도록 흐름 밖(포털 + `fixed`)에 띄운다.
 * - 진행 중 · 모델 준비 중: 헤더 아래 상단 `fixed` 슬림 플로팅 배너
 * - 전부 성공 완료: `emerald` 토스트로 약 2.5초만 보여 주고 자동 숨김
 * - 실패가 1장 이상 있을 때만: 실패 건수 + `실패한 N장 다시 시도` 버튼이 있는 배너 유지(닫기 가능)
 * - 취소됨: 짧은 안내 배너(닫기 가능)
 */
export default function ScanQueueProgressBar() {
  const { t } = useTranslation();
  const orderedIds = useScanQueueStore((state) => state.orderedIds);
  const itemsById = useScanQueueStore((state) => state.itemsById);
  const isRunning = useScanQueueStore((state) => state.isRunning);
  const isCanceled = useScanQueueStore((state) => state.isCanceled);
  const modelProgress = useScanQueueStore((state) => state.modelProgress);
  const completedCount = useScanQueueStore((state) => state.completedCount);
  const failedCount = useScanQueueStore((state) => state.failedCount);
  const currentId = useScanQueueStore((state) => state.currentId);
  const peakConcurrency = useScanQueueStore((state) => state.peakConcurrency);
  const fingerRequested = useScanQueueStore((state) => state.options.removeFinger);
  const cancelBatch = useScanQueueStore((state) => state.cancelBatch);
  const dismissBar = useScanQueueStore((state) => state.dismissBar);
  const retryFailed = useScanQueueStore((state) => state.retryFailed);
  const confirmingRef = useRef(false);

  const failedItemsCount = orderedIds.filter((id) => itemsById[id]?.status === 'error').length;
  const allSuccessDone =
    orderedIds.length > 0 && !isRunning && !isCanceled && failedCount === 0 && completedCount > 0;

  // 전부 성공 완료 → emerald 토스트를 약 2.5초만 보여 주고 자동 숨김
  useEffect(() => {
    if (!allSuccessDone) return;
    const timer = window.setTimeout(() => dismissBar(), SUCCESS_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [allSuccessDone, dismissBar]);

  if (orderedIds.length === 0) return null;
  if (typeof document === 'undefined') return null;

  const total = orderedIds.length;
  const canceledCount = orderedIds.filter((id) => itemsById[id]?.status === 'canceled').length;
  const finishedCount = completedCount + failedCount;
  const currentIndex = currentId ? orderedIds.indexOf(currentId) + 1 : finishedCount;
  const safeCurrentIndex = Math.max(1, Math.min(total, currentIndex || 1));
  const modelLoading = isRunning && modelProgress !== null;
  const cancelling = isRunning && isCanceled;
  const processing = isRunning && !isCanceled && !modelLoading;
  const percent = isRunning
    ? modelLoading
      ? Math.round(modelProgress?.percent ?? 0)
      : Math.min(99, Math.round(((finishedCount + (currentId ? 0.5 : 0)) / total) * 100))
    : 100;
  const currentItem = currentId ? itemsById[currentId] : null;
  /** removeFinger ON 으로 끝난 장 중 손가락 마스크가 잡힌 장 수 */
  const fingerDetectedCount = orderedIds.reduce(
    (count, id) => count + ((itemsById[id]?.fingerMaskPixels ?? 0) > 0 ? 1 : 0),
    0,
  );
  const remainingCount =
    orderedIds.filter((id) => itemsById[id]?.status === 'pending').length + (currentId ? 1 : 0);

  const handleCancel = () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    void confirmCancelBatch(remainingCount)
      .then((confirmed) => {
        if (confirmed) cancelBatch();
      })
      .finally(() => {
        confirmingRef.current = false;
      });
  };

  const state = isRunning
    ? modelLoading
      ? 'model'
      : 'running'
    : isCanceled
      ? 'canceled'
      : failedCount > 0
        ? 'failed'
        : 'success';

  const doneMessage =
    completedCount > 0 && failedCount === 0
      ? fingerRequested && fingerDetectedCount === 0
        ? t('scanq.fingerNone')
        : t('scanq.doneReplaced')
      : completedCount > 0
        ? t('scanq.partialDone', { 0: completedCount, 1: failedCount })
        : t('scanq.noneDone');

  const titleText = processing
    ? t('scanq.running', { 0: safeCurrentIndex, 1: total, 2: percent })
    : cancelling
      ? t('scanq.canceling')
      : isRunning
        ? t('scanq.preparing')
        : isCanceled
          ? t('scanq.canceled', {
              0: completedCount,
              1: canceledCount,
              2: failedCount,
            })
          : failedCount > 0
            ? t('scanq.doneFailed', { 0: completedCount, 1: failedCount })
            : t('scanq.doneOk', { 0: completedCount });

  const isSuccessToast = state === 'success';

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-14 z-50 flex justify-center px-3 pt-1.5 md:top-16 md:pt-2">
      <div
        data-testid="scan-queue-progress"
        data-state={state}
        data-running={isRunning ? 'true' : 'false'}
        data-canceled={isCanceled ? 'true' : 'false'}
        data-total={total}
        data-completed={completedCount}
        data-failed={failedCount}
        data-canceled-count={canceledCount}
        data-current-id={currentId ?? ''}
        data-current-index={processing ? safeCurrentIndex : ''}
        data-percent={percent}
        data-peak-concurrency={peakConcurrency}
        className={cn(
          'pointer-events-auto w-full max-w-xl overflow-hidden rounded-2xl border shadow-lg backdrop-blur-md',
          isSuccessToast
            ? 'border-emerald-300/60 bg-emerald-600/95 text-white shadow-emerald-900/20'
            : state === 'failed'
              ? 'border-amber-200 bg-white/95 text-slate-700 shadow-slate-900/15'
              : state === 'canceled'
                ? 'border-slate-200 bg-white/95 text-slate-600 shadow-slate-900/15'
                : 'border-blue-200 bg-white/95 text-slate-700 shadow-blue-900/15',
        )}
      >
        {modelLoading && modelProgress ? (
          <ModelProgressBar
            testId="scan-queue-model-progress"
            percent={modelProgress.percent}
            loadedBytes={modelProgress.loadedBytes}
            totalBytes={modelProgress.totalBytes || UVDOC_MODEL_SIZE_BYTES}
            phase={modelProgress.phase}
            label={modelProgressLabel(modelProgress.model, modelProgress.phase)}
            onCancel={cancelBatch}
            className="rounded-2xl border-0 bg-transparent px-3.5 py-2.5"
          />
        ) : isSuccessToast ? (
          <div className="flex items-center gap-2 px-3.5 py-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 text-[12.5px] font-bold leading-5">
              <span data-testid="scan-queue-title">{titleText}</span>
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-3.5 py-2">
              <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[12.5px] font-semibold text-slate-800">
                {processing ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" aria-hidden />
                ) : cancelling ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-500" aria-hidden />
                ) : isCanceled ? (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                ) : failedCount > 0 ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                )}
                <span data-testid="scan-queue-title" className="min-w-0 truncate break-keep">
                  {titleText}
                </span>
              </p>
              {processing && currentItem && (
                <span
                  data-testid="scan-queue-current-file"
                  className="hidden min-w-0 max-w-[40%] items-center gap-1 text-[11px] text-slate-500 sm:flex"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-blue-500" aria-hidden />
                  <span className="min-w-0 truncate">{currentItem.name}</span>
                </span>
              )}
              {processing && (
                <button
                  type="button"
                  data-testid="scan-queue-cancel"
                  onClick={handleCancel}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-3 w-3" aria-hidden />
                  {t('action.cancel')}
                </button>
              )}
              {!isRunning && failedCount > 0 && (
                <>
                  <button
                    type="button"
                    data-testid="scan-queue-retry"
                    onClick={retryFailed}
                    className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-2.5 text-[11.5px] font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden />
                    {t('scanq.retryFailed', { 0: failedItemsCount })}
                  </button>
                  <button
                    type="button"
                    data-testid="scan-queue-dismiss"
                    onClick={dismissBar}
                    className="inline-flex h-7 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800"
                  >
                    {t('action.close')}
                  </button>
                </>
              )}
              {!isRunning && isCanceled && (
                <button
                  type="button"
                  data-testid="scan-queue-dismiss"
                  onClick={dismissBar}
                  className="inline-flex h-7 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800"
                >
                  {t('action.close')}
                </button>
              )}
            </div>
            {!isRunning && failedCount > 0 && (
              <p
                data-testid="scan-queue-done-message"
                className="px-3.5 pb-2 text-[11px] leading-snug text-slate-500"
              >
                {doneMessage}
              </p>
            )}
            {processing && currentItem && (
              <p
                data-testid="scan-queue-current-file-mobile"
                className="flex min-w-0 items-center gap-1 px-3.5 pb-1.5 pl-9 text-[11px] text-slate-500 sm:hidden"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-blue-500" aria-hidden />
                <span className="min-w-0 truncate">{currentItem.name}</span>
              </p>
            )}
            {(isRunning || isCanceled) && (
              <div
                role="progressbar"
                aria-label={t('scanq.progressAria')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className={cn(
                  'h-1 w-full overflow-hidden',
                  isCanceled && !isRunning ? 'bg-slate-200' : 'bg-blue-100',
                )}
              >
                <div
                  data-testid="scan-queue-progress-fill"
                  className={cn(
                    'h-full rounded-r-full transition-[width] duration-200',
                    isCanceled && !isRunning ? 'bg-slate-400' : 'bg-blue-600',
                  )}
                  style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
