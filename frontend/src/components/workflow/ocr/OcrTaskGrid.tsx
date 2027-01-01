import { Check, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../../i18n';
import TextRecognitionSpinner from '../TextRecognitionSpinner';
import { cn } from '../../../utils/cn';
import type { OcrErrorInfo } from '../../../utils/ocrError';
import type { TaskStatus } from '../../../utils/taskQueue';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';

/**
 * 타일이 보여 주는 상태.
 * - `idle`: 아직 텍스트 인식을 시작하지 않은 상태 — 원본 썸네일만 깨끗하게 보여 주고 `T` 배지 · 커버를 두지 않는다.
 * - `queued` · `running`: 인식 배치가 도는 동안 타일 위에 `T` 스피너 커버를 덮는다.
 * - `success`: 커버를 벗기고 우하단 `T` 버튼으로 인식된 텍스트를 연다.
 * - `error`: 붉은 오류 커버 · 배지 (기존 그대로).
 */
export type OcrTileStatus = TaskStatus | 'idle';

function taskStatusLabel(status: OcrTileStatus): string {
  return i18n.t(`ocr.status.${status}`);
}

export type OcrFilter = 'all' | TaskStatus;

const FILTERS: Array<{ key: OcrFilter; activeClass: string }> = [
  { key: 'all', activeClass: 'border-blue-600 bg-blue-600 text-white' },
  { key: 'running', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { key: 'queued', activeClass: 'border-slate-500 bg-slate-500 text-white' },
  { key: 'success', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { key: 'error', activeClass: 'border-red-600 bg-red-600 text-white' },
];

/** 타일 커버에 짧게 보여 주는 오류 문구 (예: `429 · 요청 한도 초과`, `네트워크 오류`) */
export function shortErrorText(info: OcrErrorInfo): string {
  return info.httpStatus !== undefined ? `${info.httpStatus} · ${info.label}` : info.label;
}

/** 타일 커버 title 속성에 넣는 원문 진단 (PC에서 마우스를 올렸을 때만 보인다) */
export function errorTitle(info: OcrErrorInfo): string {
  return i18n.t('ocr.errorTitle', { 0: shortErrorText(info), 1: info.message, 2: info.hint });
}

export interface OcrTaskView {
  fileId: string;
  fileName: string;
  /** 1-based 표시 순서 */
  order: number;
  status: OcrTileStatus;
  /** 실행 회차 (최초 1) */
  attempt: number;
  error?: OcrErrorInfo;
}

export interface OcrFilterBarProps {
  filter: OcrFilter;
  filterCounts: Record<OcrFilter, number>;
  onFilterChange: (filter: OcrFilter) => void;
}

/** 상태 필터 칩 — 1,000장 중 실패·진행 중 항목만 바로 추려 본다 */
export function OcrFilterBar({ filter, filterCounts, onFilterChange }: OcrFilterBarProps) {
  const { t } = useTranslation();
  return (
    <div
      data-testid="ocr-filter-bar"
      className="no-scrollbar -mx-0.5 flex items-center gap-1 overflow-x-auto px-0.5"
    >
      {FILTERS.map((item) => {
        const selectedFilter = filter === item.key;
        return (
          <button
            key={item.key}
            type="button"
            data-testid={`ocr-filter-${item.key}`}
            data-count={filterCounts[item.key]}
            data-active={selectedFilter ? 'true' : 'false'}
            aria-pressed={selectedFilter}
            onClick={() => onFilterChange(item.key)}
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors',
              selectedFilter
                ? item.activeClass
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
            )}
          >
            {t(`ocr.filter.${item.key}`)}
            <span
              className={cn('tabular-nums', selectedFilter ? 'text-white/85' : 'text-slate-400')}
            >
              {filterCounts[item.key]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface OcrTaskGridProps {
  visibleTasks: OcrTaskView[];
  filter: OcrFilter;
  fileById: Map<string, WorkflowFile>;
  onErrorTileClick: (fileId: string) => void;
  onShowAll: () => void;
  /** 인식 완료 타일의 우하단 `T` 버튼을 눌렀을 때 — 인식된 텍스트 모달을 연다 */
  onOpenText?: (fileId: string) => void;
  /** 실패 항목 선택 모드 — 실패 타일 위에 선택 체크를 띄우고, 탭으로 각각 선택/해제한다 */
  retrySelecting?: boolean;
  /** 선택 모드에서 체크된 실패 타일의 파일 ID */
  retrySelected?: ReadonlySet<string>;
}

/** 라이브 바둑판 그리드 (상태 필터 적용) + 필터 결과 없음 안내 */
export default function OcrTaskGrid({
  visibleTasks,
  filter,
  fileById,
  onErrorTileClick,
  onShowAll,
  onOpenText,
  retrySelecting = false,
  retrySelected,
}: OcrTaskGridProps) {
  const { t } = useTranslation();
  return (
    <>
      {/* 라이브 바둑판 그리드 (상태 필터 적용) */}
      <ul
        data-testid="ocr-live-grid"
        data-filter={filter}
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:mt-4 md:grid-cols-4 md:gap-3"
      >
        {visibleTasks.map((task) => {
          const file = fileById.get(task.fileId);
          const isError = task.status === 'error';
          const selectable = retrySelecting && isError;
          const selectedForRetry = selectable && Boolean(retrySelected?.has(task.fileId));
          return (
            <li
              key={task.fileId}
              className="tile-cv relative"
              data-testid="ocr-live-tile"
              data-status={task.status}
              data-file-id={task.fileId}
              data-order={task.order}
              data-selected={selectable ? (selectedForRetry ? 'true' : 'false') : undefined}
            >
              <button
                type="button"
                disabled={!isError}
                role={selectable ? 'checkbox' : undefined}
                aria-checked={selectable ? selectedForRetry : undefined}
                aria-label={
                  selectable
                    ? t('ocr.retryPicker.aria', {
                        0: task.order,
                        1: task.fileName,
                        2: selectedForRetry
                          ? t('ocr.retryPicker.ariaDeselect')
                          : t('ocr.retryPicker.ariaSelect'),
                      })
                    : isError && task.error
                      ? t('ocr.tile.ariaError', {
                          0: task.order,
                          1: task.fileName,
                          2: shortErrorText(task.error),
                        })
                      : t('ocr.tile.ariaStatus', {
                          0: task.order,
                          1: task.fileName,
                          2: taskStatusLabel(task.status),
                        })
                }
                onClick={() => {
                  if (!isError) return;
                  onErrorTileClick(task.fileId);
                }}
                className={cn(
                  'group relative block w-full overflow-hidden rounded-xl border-2 bg-white text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  isError ? 'cursor-pointer' : 'cursor-default',
                  selectable
                    ? selectedForRetry
                      ? 'border-blue-500 ring-2 ring-blue-500/20'
                      : 'border-slate-200 opacity-60 hover:opacity-100'
                    : task.status === 'error'
                      ? 'border-red-300'
                      : task.status === 'running'
                        ? 'border-emerald-300'
                        : task.status === 'success'
                          ? 'border-emerald-200'
                          : 'border-slate-200',
                )}
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[4/3]">
                  {file?.previewUrl ? (
                    <img
                      src={file.previewUrl}
                      alt={task.fileName}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <FileText className="h-7 w-7 text-slate-400" aria-hidden />
                    </span>
                  )}

                  {/* 인식 중(대기 · 진행): ✨ 스캔 보정 커버와 같은 반투명 슬레이트 커버 + T 스피너를 타일 위에 바로 덮는다 */}
                  {(task.status === 'queued' || task.status === 'running') && (
                    <div
                      data-testid="ocr-tile-cover"
                      data-status={task.status}
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-900/45 backdrop-blur-[1px]"
                    >
                      <TextRecognitionSpinner status={task.status} size="md" />
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10.5px] font-semibold shadow-sm',
                          task.status === 'running'
                            ? 'bg-emerald-500 text-white'
                            : 'bg-white/90 text-slate-600',
                        )}
                      >
                        {task.status === 'running' ? t('ocr.tile.runningShort') : t('ocr.tile.queuedShort')}
                      </span>
                    </div>
                  )}

                  {/* 실패: 붉은 틴트 커버 + 빨간 T 원형 + 짧은 오류 라벨(HTTP 상태 포함) 배지 */}
                  {task.status === 'error' && task.error && (
                    <div
                      data-testid="ocr-error-cover"
                      title={errorTitle(task.error)}
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-red-500/25 px-2 backdrop-blur-[1px]"
                    >
                      <TextRecognitionSpinner status="error" size="md" />
                      <span
                        data-testid="ocr-error-label"
                        className="max-w-full truncate rounded-full bg-red-600 px-2 py-0.5 text-[10.5px] font-bold text-white shadow-sm"
                      >
                        {shortErrorText(task.error)}
                      </span>
                    </div>
                  )}

                  {/* 순서 배지 */}
                  <span
                    className={cn(
                      'absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white shadow ring-2 ring-white',
                      task.status === 'error' ? 'bg-red-600' : 'bg-blue-600/95',
                    )}
                  >
                    {task.order}
                  </span>

                  {/* 실패 항목 선택 모드: 우상단 선택 체크 (파란 원) */}
                  {selectable && (
                    <span
                      data-testid="retry-check"
                      className={cn(
                        'absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-sm transition-colors',
                        selectedForRetry
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-white/90 bg-white/80 text-transparent',
                      )}
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                    </span>
                  )}

                  {/* 성공: 커버 벗겨짐 + 우상단 작은 녹색 체크 배지 */}
                  {task.status === 'success' && (
                    <span
                      data-testid="ocr-success-badge"
                      className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow ring-2 ring-white"
                    >
                      <Check className="h-3 w-3" strokeWidth={3.5} aria-hidden />
                    </span>
                  )}

                  {/* 재시도 회차 (2회 이상 시도한 경우) — 우하단 T 버튼과 겹치지 않게 왼쪽에 둔다 */}
                  {task.attempt > 1 && task.status !== 'queued' && (
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                      {t('ocr.tile.attempt', { 0: task.attempt })}
                    </span>
                  )}
                </div>
                <div className="flex h-6 items-center gap-1 px-1.5">
                  <span className="shrink-0 text-[10px] font-bold text-slate-400">{task.order}</span>
                  <span
                    className="min-w-0 truncate text-[10.5px] font-medium text-slate-600"
                    title={task.fileName}
                  >
                    {task.fileName}
                  </span>
                </div>
              </button>

              {/* 성공: 우하단 `T` 버튼 — 누르면 인식된 텍스트 모달을 연다.
                  타일 버튼 안에 중첩하지 않고 형제로 두어 클릭·키보드 동작이 섞이지 않게 한다. */}
              {task.status === 'success' && onOpenText && (
                <button
                  type="button"
                  data-testid="ocr-text-button"
                  aria-label={t('ocr.tile.textAria', { 0: task.order, 1: task.fileName })}
                  title={t('ocr.tile.textTitle')}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenText(task.fileId);
                  }}
                  className="absolute bottom-[calc(1.5rem+0.375rem)] right-1.5 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/85 text-white shadow-md ring-2 ring-white/90 backdrop-blur-sm transition-all hover:bg-slate-900 active:scale-95 focus-visible:outline-none focus-visible:ring-blue-500/70"
                >
                  <span className="text-[15px] font-black leading-none" aria-hidden>
                    T
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {/* 상태 필터 결과 없음 */}
      {visibleTasks.length === 0 && (
        <div
          data-testid="ocr-filter-empty"
          className="mt-3 rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center text-[13px] text-slate-500"
        >
          {t('ocr.filter.empty', { 0: t(`ocr.filter.${filter}`) })}{' '}
          <button
            type="button"
            onClick={onShowAll}
            className="font-semibold text-blue-600 underline underline-offset-2"
          >
            {t('ocr.filter.showAll')}
          </button>
        </div>
      )}
    </>
  );
}
