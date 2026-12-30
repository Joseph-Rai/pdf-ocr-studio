import type { PointerEvent as ReactPointerEvent } from 'react';
import { Check, FileText, Sparkles, X } from 'lucide-react';
import { cn } from '../../../utils/cn';
import ScanEnhanceSpinner from '../ScanEnhanceSpinner';
import { formatBytes, middleTruncate } from '../../../utils/format';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import type { ScanQueueItem, ScanQueueItemStatus } from '../../../store/useScanQueueStore';

export function sourceName(file: WorkflowFile): string {
  return file.kind === 'pdf-page' ? file.sourceFileName ?? file.file.name : file.file.name;
}

function fileLabel(file: WorkflowFile): string {
  return file.kind === 'pdf-page'
    ? `${sourceName(file)} ${file.pageNumber ?? 1}페이지`
    : file.file.name;
}

function fileMeta(file: WorkflowFile): string {
  if (file.kind === 'pdf-page') {
    const total = file.sourcePageCount ? ` / ${file.sourcePageCount}` : '';
    return `원본 p.${file.pageNumber ?? 1}${total}`;
  }
  const parts: string[] = [formatBytes(file.file.size)];
  if (file.width && file.height) parts.push(`${file.width}×${file.height}`);
  return parts.join(' · ');
}

const BATCH_STATUS_LABEL: Record<ScanQueueItemStatus, string> = {
  pending: '대기',
  processing: '보정 중',
  done: '보정 완료',
  error: '실패',
  canceled: '취소됨',
};

export interface ImageTileProps {
  file: WorkflowFile;
  /** 0-based 현재 출력 순서 */
  index: number;
  selected: boolean;
  isDragSource: boolean;
  isDropTarget: boolean;
  isImageMode: boolean;
  batchItem?: ScanQueueItem;
  tileEls: { current: Map<string, HTMLLIElement> };
  onPointerDown: (event: ReactPointerEvent<HTMLLIElement>, id: string) => void;
  onToggleSelect: (id: string) => void;
  onEnhance: (file: WorkflowFile) => void;
  onRemove: (id: string) => void;
}

/** 파일 바둑판의 개별 타일 (썸네일 · 순서 배지 · 선택 체크 · 보정 상태 · 보정/삭제 버튼) */
export default function ImageTile({
  file,
  index,
  selected,
  isDragSource,
  isDropTarget,
  isImageMode,
  batchItem,
  tileEls,
  onPointerDown,
  onToggleSelect,
  onEnhance,
  onRemove,
}: ImageTileProps) {
  const isPdfPage = file.kind === 'pdf-page';
  // 대기 · 보정 중 · 실패는 타일 전체를 덮는 커버 + ✨ 스피너, 완료 · 취소됨은 작은 배지만
  const batchCovered =
    batchItem?.status === 'pending' ||
    batchItem?.status === 'processing' ||
    batchItem?.status === 'error';
  return (
    <li
      ref={(element) => {
        if (element) tileEls.current.set(file.id, element);
        else tileEls.current.delete(file.id);
      }}
      data-testid="upload-tile"
      data-file-id={file.id}
      data-index={index}
      data-kind={file.kind}
      data-page-number={file.pageNumber ?? ''}
      data-source-name={isPdfPage ? sourceName(file) : ''}
      data-selected={selected ? 'true' : 'false'}
      onPointerDown={(event) => onPointerDown(event, file.id)}
      onContextMenu={(event) => event.preventDefault()}
      className={cn('tile-cv relative select-none touch-manipulation', isDragSource && 'opacity-40')}
    >
      <div
        className={cn(
          'overflow-hidden rounded-xl border-2 bg-white shadow-sm transition-shadow',
          selected
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : isDropTarget
              ? 'border-blue-400 ring-2 ring-blue-400/30'
              : 'border-slate-200',
        )}
      >
        <div className="relative aspect-[3/4] overflow-hidden bg-slate-100">
          {file.previewUrl ? (
            <img
              src={file.previewUrl}
              alt={fileLabel(file)}
              loading="lazy"
              decoding="async"
              draggable={false}
              className={cn(
                'absolute inset-0 h-full w-full',
                isPdfPage ? 'bg-white object-contain' : 'object-cover',
              )}
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center">
              <FileText className="h-8 w-8 text-red-400" aria-hidden />
            </span>
          )}
          {/* 일괄 스캔 보정 커버 (대기 · 보정 중 · 실패) — 타일 전체를 덮고 중앙에 ✨ 스피너 */}
          {batchItem && batchCovered && (
            <div
              data-testid="tile-batch-status"
              data-status={batchItem.status}
              data-finger-pixels={
                batchItem.fingerMaskPixels != null ? String(batchItem.fingerMaskPixels) : ''
              }
              title={batchItem.errorMessage ?? BATCH_STATUS_LABEL[batchItem.status]}
              className={cn(
                'absolute inset-0 flex items-center justify-center backdrop-blur-[1px]',
                batchItem.status === 'error' ? 'bg-red-950/50' : 'bg-slate-900/45',
              )}
            >
              <ScanEnhanceSpinner
                status={batchItem.status as 'pending' | 'processing' | 'error'}
                size="md"
              />
            </div>
          )}
          {/* 현재 출력 순서 배지 */}
          <span
            data-testid="order-badge"
            className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-blue-600/95 px-1.5 text-[11px] font-bold text-white shadow ring-2 ring-white"
          >
            {index + 1}
          </span>
          {/* 선택 체크 */}
          <button
            type="button"
            aria-label={selected ? `${fileLabel(file)} 선택 해제` : `${fileLabel(file)} 선택`}
            aria-pressed={selected}
            onClick={(event) => {
              event.stopPropagation();
              onToggleSelect(file.id);
            }}
            className={cn(
              'absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-sm transition-colors',
              selected
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-white/90 bg-slate-900/25 text-transparent hover:bg-slate-900/45',
            )}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
          </button>
          {/* 스캔 보정 (Image → PDF 이미지 타일 전용) */}
          {isImageMode && !isPdfPage && (
            <button
              type="button"
              aria-label={`${fileLabel(file)} 스캔 보정`}
              data-testid="tile-enhance"
              onClick={(event) => {
                event.stopPropagation();
                onEnhance(file);
              }}
              className="absolute bottom-1.5 left-1.5 inline-flex h-6 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 text-[10.5px] font-semibold text-blue-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50"
            >
              <Sparkles className="h-3 w-3" aria-hidden />
              보정
            </button>
          )}
          {/* 일괄 스캔 보정 완료 · 취소됨 작은 배지 (커버 없음) */}
          {batchItem && !batchCovered && (
            <span
              data-testid="tile-batch-status"
              data-status={batchItem.status}
              data-finger-pixels={
                batchItem.fingerMaskPixels != null ? String(batchItem.fingerMaskPixels) : ''
              }
              title={batchItem.errorMessage ?? BATCH_STATUS_LABEL[batchItem.status]}
              className={cn(
                'absolute left-1/2 top-1.5 z-10 inline-flex h-5 -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[10px] font-bold shadow-sm ring-1',
                batchItem.status === 'done' && 'bg-emerald-50/95 text-emerald-700 ring-emerald-200',
                batchItem.status === 'canceled' && 'bg-slate-50/95 text-slate-400 ring-slate-200',
              )}
            >
              {batchItem.status === 'done' && (
                <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
              )}
              {BATCH_STATUS_LABEL[batchItem.status]}
            </span>
          )}
          {/* 개별 삭제 */}
          <button
            type="button"
            aria-label={`${fileLabel(file)} 삭제`}
            data-testid="tile-remove"
            onClick={(event) => {
              event.stopPropagation();
              onRemove(file.id);
            }}
            className="absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-500 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
          {selected && (
            <span aria-hidden className="pointer-events-none absolute inset-0 bg-blue-600/10" />
          )}
        </div>
        <div className="px-2 py-1.5">
          <p
            className="truncate text-[11.5px] font-semibold text-slate-800 md:text-xs"
            title={sourceName(file)}
          >
            {middleTruncate(sourceName(file), 24)}
          </p>
          <p
            data-testid="tile-meta"
            className="mt-0.5 truncate text-[10.5px] text-slate-400 md:text-[11px]"
          >
            {fileMeta(file)}
          </p>
        </div>
      </div>
    </li>
  );
}
