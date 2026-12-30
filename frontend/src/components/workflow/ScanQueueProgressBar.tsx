import { useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import ModelProgressBar from './ModelProgressBar';
import { useScanQueueStore } from '../../store/useScanQueueStore';
import { confirmCancelBatch } from '../../utils/alerts';
import { cn } from '../../utils/cn';
import { UVDOC_MODEL_SIZE_BYTES } from '../../utils/uvdoc';

/**
 * 일괄 스캔 보정 전역 진행 바 (`WorkflowLayout` 안에 배치).
 * - 모든 워크플로 페이지(`/`, `/upload`, `/ocr`, `/merge`, `/complete`)로 이동해도 동일하게 표시된다.
 * - 모델 준비 중: `보정 기능 준비 중… (NN%)` + 진행 바 + 취소 (내부 엔진 · 용량 문구는 노출하지 않는다)
 * - 처리 중: `스캔 보정 중 (N / M · NN%)` + 현재 파일명 + 진행 바 + 취소
 * - 완료/실패: `스캔 보정 완료 (성공 N · 실패 M)` + 닫기
 */
export default function ScanQueueProgressBar() {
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
  const confirmingRef = useRef(false);

  if (orderedIds.length === 0) return null;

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

  return (
    <div
      data-testid="scan-queue-progress"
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
      className="border-b border-blue-200/70 bg-gradient-to-r from-blue-50/90 via-white/80 to-indigo-50/70"
    >
      <div className="mx-auto max-w-6xl px-4 py-2 md:px-6">
        {modelLoading && modelProgress ? (
          <ModelProgressBar
            testId="scan-queue-model-progress"
            percent={modelProgress.percent}
            loadedBytes={modelProgress.loadedBytes}
            totalBytes={modelProgress.totalBytes || UVDOC_MODEL_SIZE_BYTES}
            phase={modelProgress.phase}
            onCancel={cancelBatch}
          />
        ) : (
          <div
            data-testid="scan-queue-processing"
            className="rounded-xl border border-blue-200 bg-white/95 px-3 py-2 text-slate-700 shadow-sm"
          >
            <div className="flex items-center gap-2">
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
                  {processing
                    ? `스캔 보정 중 (${safeCurrentIndex} / ${total} · ${percent}%)`
                    : cancelling
                      ? '스캔 보정 취소 중…'
                      : isRunning
                        ? '보정 기능 준비 중…'
                        : isCanceled
                          ? `스캔 보정 취소됨 (완료 ${completedCount} · 취소 ${canceledCount} · 실패 ${failedCount})`
                          : `스캔 보정 완료 (성공 ${completedCount} · 실패 ${failedCount})`}
                </span>
              </p>
              {processing && (
                <button
                  type="button"
                  data-testid="scan-queue-cancel"
                  onClick={handleCancel}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-3 w-3" aria-hidden />
                  취소
                </button>
              )}
              {!isRunning && (
                <button
                  type="button"
                  data-testid="scan-queue-dismiss"
                  onClick={dismissBar}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800"
                >
                  닫기
                </button>
              )}
            </div>
            {processing && currentItem && (
              <p
                data-testid="scan-queue-current-file"
                className="mt-1 flex min-w-0 items-center gap-1 pl-5 text-[11.5px] text-slate-500"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-blue-500" aria-hidden />
                <span className="min-w-0 truncate">{currentItem.name}</span>
              </p>
            )}
            {!processing && !isRunning && !isCanceled && (
              <p data-testid="scan-queue-done-message" className="mt-1 pl-5 text-[11px] text-slate-500">
                {completedCount > 0 && failedCount === 0
                  ? fingerRequested && fingerDetectedCount === 0
                    ? '손가락은 감지되지 않아 따로 지우지 않았습니다. 손가락이 보이면 타일의 보정에서 브러시로 직접 칠해 주세요.'
                    : '보정된 이미지로 타일이 교체되었습니다.'
                  : completedCount > 0
                    ? `보정한 ${completedCount}장은 타일이 교체되고, ${failedCount}장은 원본 그대로 남았습니다.`
                    : '보정하지 못한 이미지는 원본 그대로 남았습니다.'}
              </p>
            )}
            <div
              role="progressbar"
              aria-label="스캔 보정 진행률"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100"
            >
              <div
                data-testid="scan-queue-progress-fill"
                className={cn(
                  'h-full rounded-full transition-[width] duration-200',
                  isCanceled && !isRunning ? 'bg-slate-400' : 'bg-blue-600',
                )}
                style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
