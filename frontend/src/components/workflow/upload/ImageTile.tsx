import type { PointerEvent as ReactPointerEvent } from 'react';
import { Check, FileText, Sparkles, Trash2, ZoomIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import ScanEnhanceSpinner from '../ScanEnhanceSpinner';
import { formatBytes, middleTruncate } from '../../../utils/format';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import type { ScanQueueItem, ScanQueueItemStatus } from '../../../store/useScanQueueStore';
import i18n from '../../../i18n';

export function sourceName(file: WorkflowFile): string {
  return file.kind === 'pdf-page' ? file.sourceFileName ?? file.file.name : file.file.name;
}

export function fileLabel(file: WorkflowFile): string {
  return file.kind === 'pdf-page'
    ? i18n.t('tile.pdfPageLabel', { 0: sourceName(file), 1: file.pageNumber ?? 1 })
    : file.file.name;
}

function fileMeta(file: WorkflowFile): string {
  if (file.kind === 'pdf-page') {
    const total = file.sourcePageCount ? ` / ${file.sourcePageCount}` : '';
    return `${i18n.t('tile.originalPage', { 0: file.pageNumber ?? 1 })}${total}`;
  }
  const parts: string[] = [formatBytes(file.file.size)];
  if (file.width && file.height) parts.push(`${file.width}×${file.height}`);
  return parts.join(' · ');
}

function batchStatusLabel(status: ScanQueueItemStatus): string {
  return i18n.t(`tile.status.${status}`);
}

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
  /** 없으면 `보정` 버튼을 표시하지 않는다. */
  onEnhance?: (file: WorkflowFile) => void;
  onRemove: (id: string) => void;
  /** 모바일 확대 아이콘(🔍) 탭 — 원본 크게 보기 모달을 연다. */
  onZoom?: (file: WorkflowFile) => void;
  /** 데스크톱: 썸네일 위에 마우스가 올라오면 호출(1초 타이머 시작). */
  onHoverStart?: (file: WorkflowFile, anchorRect: DOMRect) => void;
  /** 데스크톱: 썸네일에서 마우스가 벗어나면 호출(타이머 취소 · 프리뷰 닫힘). */
  onHoverCancel?: () => void;
}

/**
 * 파일 바둑판의 개별 타일
 * (썸네일 · 순서 배지 · 선택 체크 · 보정 상태 · 모바일 확대 아이콘 · 하단 빨간 휴지통 삭제 버튼)
 */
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
  onZoom,
  onHoverStart,
  onHoverCancel,
}: ImageTileProps) {
  const { t } = useTranslation();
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
        <div
          onPointerEnter={(event) => {
            if (event.pointerType !== 'mouse') return;
            onHoverStart?.(file, event.currentTarget.getBoundingClientRect());
          }}
          onPointerLeave={(event) => {
            if (event.pointerType !== 'mouse') return;
            onHoverCancel?.();
          }}
          className="relative aspect-[3/4] overflow-hidden bg-slate-100"
        >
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
              title={batchItem.errorMessage ?? batchStatusLabel(batchItem.status)}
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
          {/* 현재 출력 순서 배지 — 차분한 슬레이트 톤의 종이 페이지 배지(p.1, p.2 …). 파란색은 '선택됨' 체크 배지 전용 */}
          <span
            data-testid="order-badge"
            data-page-index={index + 1}
            aria-label={t('tile.pageBadge', { 0: index + 1 })}
            title={t('tile.pageBadge', { 0: index + 1 })}
            className="absolute left-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-slate-800/75 px-1.5 text-[10px] font-semibold leading-none tracking-tight text-white shadow-sm ring-1 ring-white/60 backdrop-blur-[2px]"
          >
            p.{index + 1}
          </span>
          {/* 선택 체크 */}
          <button
            type="button"
            aria-label={selected ? t('tile.deselect', { 0: fileLabel(file) }) : t('tile.select', { 0: fileLabel(file) })}
            aria-pressed={selected}
            data-tile-action
            onPointerDown={(event) => event.stopPropagation()}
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
          {onEnhance && isImageMode && !isPdfPage && (
            <button
              type="button"
              aria-label={t('tile.enhanceAria', { 0: fileLabel(file) })}
              data-testid="tile-enhance"
              data-tile-action
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onEnhance(file);
              }}
              className="absolute bottom-1.5 left-1.5 inline-flex h-6 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 text-[10.5px] font-semibold text-blue-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50"
            >
              <Sparkles className="h-3 w-3" aria-hidden />
              {t('tile.enhance')}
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
              title={batchItem.errorMessage ?? batchStatusLabel(batchItem.status)}
              className={cn(
                'absolute left-1/2 top-1.5 z-10 inline-flex h-5 -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[10px] font-bold shadow-sm ring-1',
                batchItem.status === 'done' && 'bg-emerald-50/95 text-emerald-700 ring-emerald-200',
                batchItem.status === 'canceled' && 'bg-slate-50/95 text-slate-400 ring-slate-200',
              )}
            >
              {batchItem.status === 'done' && (
                <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
              )}
              {batchStatusLabel(batchItem.status)}
            </span>
          )}
          {/* 모바일 전용 확대 아이콘 — 탭 영역 32×32px, 웹(데스크톱)은 1초 호버 미리보기가 메인 */}
          {onZoom && (
            <button
              type="button"
              aria-label={t('tile.zoomAria', { 0: fileLabel(file) })}
              title={t('tile.zoom')}
              data-testid="tile-zoom-button"
              data-tile-action
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onZoom(file);
              }}
              className="absolute bottom-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-md transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 active:scale-95 md:hidden"
            >
              <ZoomIn className="h-4 w-4" aria-hidden />
            </button>
          )}
          {selected && (
            <span aria-hidden className="pointer-events-none absolute inset-0 bg-blue-600/10" />
          )}
        </div>
        {/* 하단: 파일명 · 크기(왼쪽) + 빨간 휴지통 삭제 버튼(오른쪽 여백) */}
        <div className="flex items-center gap-1 px-2 py-1.5">
          <div className="min-w-0 flex-1">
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
          <button
            type="button"
            aria-label={t('tile.delete')}
            title={t('tile.delete')}
            data-testid="tile-delete-button"
            data-tile-action
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onRemove(file.id);
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 hover:text-red-600 active:bg-red-100"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </li>
  );
}
