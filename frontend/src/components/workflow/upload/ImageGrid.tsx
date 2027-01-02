import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { Camera, FolderOpen, Info, UploadCloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import ImageTile from './ImageTile';
import ImageZoomModal from './ImageZoomModal';
import ThumbnailHoverPreview, { HOVER_PREVIEW_DELAY_MS } from './ThumbnailHoverPreview';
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
  /** 없으면 타일의 `보정` 버튼을 표시하지 않는다(변환 설정 화면의 순서 편집 바둑판). */
  onEnhance?: (file: WorkflowFile) => void;
  onRemove: (id: string) => void;
  /** 바둑판 ul 의 data-testid (기본 upload-grid) */
  gridTestId?: string;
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
  gridTestId = 'upload-grid',
}: ImageGridProps) {
  const { t } = useTranslation();
  // --- 데스크톱 1초 호버 원본 미리보기 (마우스 호버 환경 전용) ---
  const [hoverPreview, setHoverPreview] = useState<{ file: WorkflowFile; anchorRect: DOMRect } | null>(
    null,
  );
  const hoverTimerRef = useRef<number | null>(null);
  const hoverPendingRef = useRef<{ file: WorkflowFile; anchorRect: DOMRect } | null>(null);
  const hoverOpenRef = useRef(false);
  hoverOpenRef.current = hoverPreview !== null;
  // 최신 files 를 타이머 콜백에서 참조하기 위한 ref
  const filesRef = useRef(files);
  filesRef.current = files;

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current != null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverPendingRef.current = null;
  }, []);

  const closeHoverPreview = useCallback(() => {
    clearHoverTimer();
    setHoverPreview((prev) => (prev === null ? prev : null));
  }, [clearHoverTimer]);

  const startHoverTimer = useCallback(
    (file: WorkflowFile, anchorRect: DOMRect) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      // 마우스 호버가 가능한 데스크톱 환경에서만 — 터치 기기에서는 확대 아이콘 모달을 쓴다.
      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      clearHoverTimer();
      const target = { file, anchorRect };
      hoverPendingRef.current = target;
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        hoverPendingRef.current = null;
        // 타이머가 도는 사이에 타일이 사라졌으면 띄우지 않는다.
        if (!filesRef.current.some((item) => item.id === target.file.id)) return;
        setHoverPreview(target);
      }, HOVER_PREVIEW_DELAY_MS);
    },
    [clearHoverTimer],
  );

  // 드래그 시작 · pointerdown · 클릭 · 스크롤 · 휠 시 즉시 타이머 취소 + 프리뷰 닫힘
  useEffect(() => {
    const cancelOnInterrupt = () => {
      if (
        hoverTimerRef.current != null ||
        hoverPendingRef.current !== null ||
        hoverOpenRef.current
      ) {
        closeHoverPreview();
      }
    };
    window.addEventListener('scroll', cancelOnInterrupt, true);
    window.addEventListener('wheel', cancelOnInterrupt, { capture: true, passive: true });
    window.addEventListener('pointerdown', cancelOnInterrupt, true);
    window.addEventListener('click', cancelOnInterrupt, true);
    return () => {
      window.removeEventListener('scroll', cancelOnInterrupt, true);
      window.removeEventListener('wheel', cancelOnInterrupt, true);
      window.removeEventListener('pointerdown', cancelOnInterrupt, true);
      window.removeEventListener('click', cancelOnInterrupt, true);
      clearHoverTimer();
    };
  }, [closeHoverPreview, clearHoverTimer]);

  // --- 모바일 확대 아이콘 → 원본 크게 보기 모달 ---
  const [zoomFile, setZoomFile] = useState<WorkflowFile | null>(null);
  const handleZoom = useCallback(
    (file: WorkflowFile) => {
      closeHoverPreview();
      setZoomFile(file);
    },
    [closeHoverPreview],
  );

  // 목록에서 사라진 항목의 프리뷰 · 모달은 닫는다.
  useEffect(() => {
    if (hoverPreview && !files.some((item) => item.id === hoverPreview.file.id)) {
      closeHoverPreview();
    }
    if (zoomFile && !files.some((item) => item.id === zoomFile.id)) {
      setZoomFile(null);
    }
  }, [files, hoverPreview, zoomFile, closeHoverPreview]);

  return (
    <>
      {/* 바둑판 그리드 — Image → PDF 는 이미지, PDF → Image 는 PDF 페이지별 타일 */}
      <div className="relative mt-3">
        <ul
          ref={gridRef}
          data-testid={gridTestId}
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
                onZoom={handleZoom}
                onHoverStart={startHoverTimer}
                onHoverCancel={closeHoverPreview}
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
        <span className="md:hidden">{t('upload.grid.hintMobile')}</span>
        <span className="hidden md:inline">{t('upload.grid.hintDesktop')}</span>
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
            {t('upload.grid.movingCount', { 0: dragState.ids.length })}
          </span>
        </div>
      )}

      {/* 데스크톱 1초 호버 원본 미리보기 (포털 · pointer-events-none) */}
      {hoverPreview && (
        <ThumbnailHoverPreview
          key={hoverPreview.file.id}
          file={hoverPreview.file}
          anchorRect={hoverPreview.anchorRect}
        />
      )}

      {/* 모바일 확대 아이콘(🔍) 라이트박스 모달 */}
      {zoomFile && <ImageZoomModal key={zoomFile.id} file={zoomFile} onClose={() => setZoomFile(null)} />}
    </>
  );
}

export interface ImageDropZoneProps {
  isImageMode: boolean;
  /** Doc Scanner — 촬영·첨부 문구와 카메라 버튼을 가장 눈에 띄게 보여 준다. */
  isScanMode?: boolean;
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
  isScanMode = false,
  hasFiles,
  accept,
  busy,
  inputRef,
  onPick,
  onOpenCamera,
}: ImageDropZoneProps) {
  const { t } = useTranslation();
  const [dragActive, setDragActive] = useState(false);
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`);
  const pasteHint = t('upload.dropzone.pasteHint', { 0: isMac ? '⌘+V' : 'Ctrl+V' });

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
            {isScanMode
              ? t('upload.dropzone.dropScan')
              : isImageMode
                ? t('upload.dropzone.dropImage')
                : t('upload.dropzone.dropPdf')}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 md:text-sm">
            {isScanMode
              ? t('upload.dropzone.hintScan')
              : isImageMode
                ? t('upload.dropzone.hintImage')
                : t('upload.dropzone.hintPdf')}
          </p>
          {isImageMode && (
            <p
              data-testid="dropzone-paste-hint"
              className="mt-1 hidden text-[11px] font-medium text-slate-400 md:block"
            >
              {pasteHint}
            </p>
          )}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 md:mt-5">
            {isScanMode ? (
              <>
                <Button
                  variant="accent"
                  size="lg"
                  data-testid="upload-camera-empty"
                  onClick={onOpenCamera}
                  icon={<Camera className="h-5 w-5" aria-hidden />}
                  className="px-5"
                >
                  {t('upload.camera')}
                </Button>
                <Button
                  variant="outline"
                  loading={busy}
                  onClick={() => inputRef.current?.click()}
                  icon={<FolderOpen className="h-4 w-4" aria-hidden />}
                >
                  {t('upload.addFiles')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  loading={busy}
                  onClick={() => inputRef.current?.click()}
                  icon={<FolderOpen className="h-4 w-4" aria-hidden />}
                >
                  {t('upload.addFiles')}
                </Button>
                {isImageMode && (
                  <Button
                    variant="accent"
                    data-testid="upload-camera-empty"
                    onClick={onOpenCamera}
                    icon={<Camera className="h-4 w-4" aria-hidden />}
                  >
                    {t('upload.camera')}
                  </Button>
                )}
              </>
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
            'hidden items-center gap-2.5 rounded-2xl border-2 border-dashed px-3 py-2.5 transition-colors md:flex md:px-4 md:py-3',
            dragActive ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-slate-50/70',
          )}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <UploadCloud className="h-4 w-4" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 break-keep text-[12px] text-slate-500 md:text-[13px]">
            {isScanMode
              ? t('upload.dropzone.dropHintScan')
              : isImageMode
                ? t('upload.dropzone.dropHintImage')
                : t('upload.dropzone.dropHintPdf')}
          </p>
          {isImageMode && (
            <span
              data-testid="dropzone-paste-hint-compact"
              className="hidden shrink-0 text-[11px] font-medium text-slate-400 lg:inline"
            >
              {pasteHint}
            </span>
          )}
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
