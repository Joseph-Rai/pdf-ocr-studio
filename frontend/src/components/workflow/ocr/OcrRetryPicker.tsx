import { Check, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { cn } from '../../../utils/cn';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import { errorTitle, shortErrorText, type OcrTaskView } from './OcrTaskGrid';

export interface OcrRetryPickerProps {
  failedTasks: OcrTaskView[];
  fileById: Map<string, WorkflowFile>;
  retrySelected: Set<string>;
  selectedRetryCount: number;
  allRetriesSelected: boolean;
  onToggleAll: () => void;
  onToggleSelection: (fileId: string) => void;
  onCancel: () => void;
  onRetrySelected: () => void;
}

/** 실패 항목 선택 재시도 바둑판 — 메인 바둑판 위쪽에서 바로 열린다 */
export default function OcrRetryPicker({
  failedTasks,
  fileById,
  retrySelected,
  selectedRetryCount,
  allRetriesSelected,
  onToggleAll,
  onToggleSelection,
  onCancel,
  onRetrySelected,
}: OcrRetryPickerProps) {
  const { t } = useTranslation();
  return (
    <section
      data-testid="ocr-retry-picker"
      className="mt-3 rounded-2xl border-2 border-blue-200 bg-white p-3 shadow-sm shadow-blue-100/60 md:p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 mr-auto">
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900 md:text-sm">
            <RotateCcw className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            {t('ocr.retryPicker.title')}
          </h2>
          <p className="mt-0.5 break-keep text-[11.5px] text-slate-500 md:text-[13px]">
            {t('ocr.retryPicker.desc')}{' '}
            <span data-testid="retry-selection-count" className="font-semibold text-blue-700">
              {t('ocr.retryPicker.count', { 0: failedTasks.length, 1: selectedRetryCount })}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="retry-toggle-all"
            onClick={onToggleAll}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            {allRetriesSelected ? t('ocr.retryPicker.clearAll') : t('ocr.retryPicker.selectAll')}
          </button>
          <Button
            variant="secondary"
            size="sm"
            data-testid="retry-picker-cancel"
            onClick={onCancel}
            icon={<X className="h-3.5 w-3.5" aria-hidden />}
          >
            {t('action.cancel')}
          </Button>
          <Button
            size="sm"
            data-testid="retry-start"
            onClick={onRetrySelected}
            disabled={selectedRetryCount === 0}
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
          >
            {t('ocr.retry.start', { 0: selectedRetryCount })}
          </Button>
        </div>
      </div>

      <ul
        data-testid="retry-grid"
        className="mt-3 grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 md:gap-3"
      >
        {failedTasks.map((task) => {
          const file = fileById.get(task.fileId);
          const checked = retrySelected.has(task.fileId);
          return (
            <li key={task.fileId} className="tile-cv">
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                aria-label={t('ocr.retryPicker.aria', {
                  0: task.order,
                  1: task.fileName,
                  2: checked ? t('ocr.retryPicker.ariaDeselect') : t('ocr.retryPicker.ariaSelect'),
                })}
                data-testid="retry-tile"
                data-file-id={task.fileId}
                data-selected={checked ? 'true' : 'false'}
                onClick={() => onToggleSelection(task.fileId)}
                className={cn(
                  'block w-full overflow-hidden rounded-xl border-2 bg-white text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  checked
                    ? 'border-blue-500 ring-2 ring-blue-500/20'
                    : 'border-slate-200 opacity-60 hover:opacity-100',
                )}
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[4/3]">
                  {file?.previewUrl && (
                    <img
                      src={file.previewUrl}
                      alt={task.fileName}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  <div
                    className="absolute inset-0 bg-slate-900/20"
                    title={task.error ? errorTitle(task.error) : undefined}
                  />
                  <span className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow ring-2 ring-white">
                    {task.order}
                  </span>
                  <span
                    data-testid="retry-check"
                    className={cn(
                      'absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-sm transition-colors',
                      checked
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/90 bg-white/80 text-transparent',
                    )}
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                  </span>
                  {task.error && (
                    <span className="absolute inset-x-1.5 bottom-1.5 flex items-center">
                      <span className="max-w-full truncate rounded-md bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                        {shortErrorText(task.error)}
                      </span>
                    </span>
                  )}
                </div>
                <div className="px-2 py-1.5">
                  <p className="truncate text-[11px] font-semibold text-slate-800" title={task.fileName}>
                    {task.order}. {task.fileName}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
