import { useState, type DragEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { Camera, FolderOpen, Info, UploadCloud } from 'lucide-react';
import Button from '../../ui/Button';
import ImageTile from './ImageTile';
import { cn } from '../../../utils/cn';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';
import type { ScanQueueItem } from '../../../store/useScanQueueStore';
import type { DragState } from './useGridMultiDrag';

export interface ImageGridProps {
  files: WorkflowFile[];
  isImageMode: boolean;
  selectedSet: Set<string>;
  dragSet: Set<string>;
  dragState: DragState | null;
  dragFiles: WorkflowFile[];
  batchItems: Record<string, ScanQueueItem>;
  gridRef: RefObject<HTMLUListElement | null>;
  tileEls: RefObject<Map<string, HTMLLIElement>>;
  onTilePointerDown: (event: ReactPointerEvent<HTMLLIElement>, id: string) => void;
  onToggleSelect: (id: string) => void;
  onEnhance: (file: WorkflowFile) => void;
  onRemove: (id: string) => void;
}

/** 파일 바둑판 그리드 · 삽입선 · 드래그 안내 · 묶음 드래그 미리보기 스택 */
export default function ImageGrid({
  files,
  isImageMode,
  selectedSet,
  dragSet,
  dragState,
  dragFiles,
  batchItems,
  gridRef,
  tileEls,
  onTilePointerDown,
  onToggleSelect,
  onEnhance,
  onRemove,
}: ImageGridProps) {
  return (
    <>
      {/* 바둑판 그리드 — Image → PDF 는 이미지, PDF → Image 는 PDF 페이지별 타일 */}
      <div className="relative mt-3">
        <ul
          ref={gridRef}
          data-testid="upload-grid"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 md:gap-3.5"
        >
          {files.map((file, index) => {
            const selected = selectedSet.has(file.id);
            const isDragSource = dragSet.has(file.id);
            const isDropTarget = dragState?.targetId === file.id;
            const isPdfPage = file.kind === 'pdf-page';
            const batchItem = isImageMode && !isPdfPage ? batchItems[file.id] : undefined;
            return (
              <ImageTile
                key={file.id}
                file={file}
                index={index}
                selected={selected}
                isDragSource={isDragSource}
                isDropTarget={isDropTarget}
                isImageMode={isImageMode}
                batchItem={batchItem}
                tileEls={tileEls}
                onPointerDown={onTilePointerDown}
                onToggleSelect={onToggleSelect}
                onEnhance={onEnhance}
                onRemove={onRemove}
              />
            );
          })}
        </ul>
        {dragState?.indicator && (
          <span
            aria-hidden
            data-testid="drop-indicator"
            className="pointer-events-none absolute z-10 w-1 rounded-full bg-blue-500 shadow-[0_0_0_3px_rgba(59,130,246,0.25)]"
            style={{
              left: dragState.indicator.left,
              top: dragState.indicator.top,
              height: dragState.indicator.height,
            }}
          />
        )}
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-400 md:text-xs">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="md:hidden">길게 눌러 선택 · 선택 후 다시 길게 눌러 여러 장 이동</span>
        <span className="hidden md:inline">드래그해 순서 변경 · 체크로 여러 장 선택 후 묶음 이동</span>
      </p>

      {/* 드래그 중 손가락을 따라다니는 스택 카드 프리뷰 */}
      {dragState && dragFiles.length > 0 && (
        <div
          data-testid="drag-preview"
          className="pointer-events-none fixed z-50 flex -translate-x-1/2 -translate-y-[calc(100%+18px)] items-center gap-2 rounded-2xl border border-blue-300 bg-white/95 px-2.5 py-2 shadow-xl shadow-blue-600/20 backdrop-blur"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <span className="relative block h-12 w-10 shrink-0">
            {dragFiles.slice(0, 3).map((file, index, visible) => (
              <img
                key={file.id}
                src={file.previewUrl}
                alt=""
                draggable={false}
                className={cn(
                  'absolute inset-0 h-full w-full rounded-md border border-white shadow-sm',
                  file.kind === 'pdf-page' ? 'bg-white object-contain' : 'object-cover',
                )}
                style={{
                  transform: `translate(${(index - (visible.length - 1) / 2) * 5}px, ${-index * 2}px) rotate(${(index - (visible.length - 1) / 2) * 6}deg)`,
                  zIndex: visible.length - index,
                }}
              />
            ))}
          </span>
          <span className="whitespace-nowrap rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
            {dragState.ids.length}장 이동 중
          </span>
        </div>
      )}
    </>
  );
}

export interface ImageDropZoneProps {
  isImageMode: boolean;
  hasFiles: boolean;
  accept: string;
  busy: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (list: FileList | null) => void;
  onOpenCamera: () => void;
}

/**
 * 파일 드롭존 (빈 상태 큰 안내 / 파일이 있을 때 컴팩트한 추가 바) + 숨김 파일 입력.
 */
export function ImageDropZone({
  isImageMode,
  hasFiles,
  accept,
  busy,
  inputRef,
  onPick,
  onOpenCamera,
}: ImageDropZoneProps) {
  const [dragActive, setDragActive] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    void onPick(event.dataTransfer.files);
  };

  return (
    <>
      {!hasFiles ? (
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors md:py-14',
            dragActive ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-slate-50/70',
          )}
        >
          <span
            className={cn(
              'flex h-12 w-12 items-center justify-center rounded-2xl ring-1 transition-transform md:h-14 md:w-14',
              dragActive
                ? 'scale-105 bg-blue-600 text-white ring-blue-600'
                : 'bg-blue-50 text-blue-600 ring-blue-100',
            )}
          >
            <UploadCloud className="h-6 w-6 md:h-7 md:w-7" aria-hidden />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-slate-800 md:mt-4 md:text-lg">
            {isImageMode ? '이미지를 여기에 끌어다 놓으세요' : 'PDF를 여기에 끌어다 놓으세요'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 md:text-sm">
            {isImageMode ? 'PNG · JPG · WEBP · GIF · 여러 장 선택 가능' : 'PDF 파일 · 여러 개 선택 가능'}
          </p>
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 md:mt-5">
            <Button
              variant="outline"
              loading={busy}
              onClick={() => inputRef.current?.click()}
              icon={<FolderOpen className="h-4 w-4" aria-hidden />}
            >
              파일 추가
            </Button>
            {isImageMode && (
              <Button
                variant="dark"
                data-testid="upload-camera-empty"
                onClick={onOpenCamera}
                icon={<Camera className="h-4 w-4" aria-hidden />}
              >
                카메라 스캔
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            'flex items-center gap-2.5 rounded-2xl border-2 border-dashed px-3 py-2.5 transition-colors md:px-4 md:py-3',
            dragActive ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-slate-50/70',
          )}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <UploadCloud className="h-4 w-4" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 break-keep text-[12px] text-slate-500 md:text-[13px]">
            {isImageMode ? '이미지 파일을 끌어다 놓아도 추가됩니다' : 'PDF 파일을 끌어다 놓아도 추가됩니다'}
          </p>
        </div>
      )}
      <input
        ref={inputRef}
        data-testid="file-input"
        type="file"
        accept={accept}
        multiple
        className="hidden"
        onChange={(event) => void onPick(event.target.files)}
      />
    </>
  );
}
