import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  Images,
  Info,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import StickyActionBar from './StickyActionBar';
import ScanCameraModal, { type CapturedScan } from './ScanCameraModal';
import ScanEnhanceModal, { type EnhanceSource } from './ScanEnhanceModal';
import { usePdfWorkflowStore, type WorkflowFile } from '../../store/usePdfWorkflowStore';
import { ko } from '../../i18n/ko';
import { cn } from '../../utils/cn';
import { formatBytes, middleTruncate } from '../../utils/format';
import { IMAGE_ACCEPT, PDF_ACCEPT } from '../../utils/imageFiles';

const LONG_PRESS_SELECT_MS = 380;
const LONG_PRESS_DRAG_MS = 320;
const MOVE_THRESHOLD_PX = 10;
const MOUSE_DRAG_THRESHOLD_PX = 6;

interface DropIndicator {
  left: number;
  top: number;
  height: number;
}

interface DragState {
  ids: string[];
  x: number;
  y: number;
  targetId: string | null;
  targetBefore: boolean;
  indicator: DropIndicator | null;
}

type PressMode = 'mouse' | 'long-select' | 'long-drag' | 'tap-toggle' | 'dragging' | 'idle';

interface PressState {
  pointerId: number;
  pointerType: string;
  id: string;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  timer: number | null;
  dragging: boolean;
  cancelled: boolean;
  longFired: boolean;
  mode: PressMode;
}

/** 포인터 위치에서 삽입할 빈칸(선택되지 않은 타일 기준)을 계산한다. */
function computeDrop(
  files: WorkflowFile[],
  dragIds: string[],
  x: number,
  y: number,
  gridEl: HTMLElement | null,
  tileEls: Map<string, HTMLLIElement>,
): { targetId: string | null; before: boolean; indicator: DropIndicator | null } | null {
  if (!gridEl) return null;
  const dragSet = new Set(dragIds);
  const remaining = files.filter((file) => !dragSet.has(file.id));
  const gridRect = gridEl.getBoundingClientRect();
  const tiles = remaining
    .map((file) => {
      const el = tileEls.get(file.id);
      return el ? { id: file.id, rect: el.getBoundingClientRect() } : null;
    })
    .filter((tile): tile is { id: string; rect: DOMRect } => tile !== null);
  if (tiles.length === 0) return null;

  // 상단 좌표가 비슷한 타일끼리 묶어 행을 만든다.
  const rows: Array<{ top: number; bottom: number; items: typeof tiles }> = [];
  for (const tile of tiles) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.top - tile.rect.top) <= 12) {
      last.items.push(tile);
      last.bottom = Math.max(last.bottom, tile.rect.bottom);
    } else {
      rows.push({ top: tile.rect.top, bottom: tile.rect.bottom, items: [tile] });
    }
  }

  const row = rows.find((candidate) => y <= candidate.bottom + 8) ?? rows[rows.length - 1];
  const gapInRow = row.items.findIndex((tile) => x < tile.rect.left + tile.rect.width / 2);
  const gapIndex =
    gapInRow >= 0
      ? remaining.findIndex((file) => file.id === row.items[gapInRow].id)
      : remaining.findIndex((file) => file.id === row.items[row.items.length - 1].id) + 1;

  const beforeTile =
    gapIndex < remaining.length ? tiles.find((tile) => tile.id === remaining[gapIndex].id) : undefined;
  const prevTile =
    gapIndex > 0 ? tiles.find((tile) => tile.id === remaining[gapIndex - 1].id) : undefined;

  let indicator: DropIndicator | null = null;
  const sameRow =
    beforeTile && prevTile && Math.abs(beforeTile.rect.top - prevTile.rect.top) <= 12;
  if (beforeTile && (!prevTile || sameRow)) {
    indicator = {
      left: beforeTile.rect.left - gridRect.left - 4,
      top: beforeTile.rect.top - gridRect.top + 4,
      height: beforeTile.rect.height - 8,
    };
  } else if (prevTile) {
    indicator = {
      left: prevTile.rect.right - gridRect.left + 1,
      top: prevTile.rect.top - gridRect.top + 4,
      height: prevTile.rect.height - 8,
    };
  }

  return {
    targetId: beforeTile ? beforeTile.id : prevTile ? prevTile.id : null,
    before: Boolean(beforeTile),
    indicator,
  };
}

function sourceName(file: WorkflowFile): string {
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

const TOOL_BUTTON =
  'inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700';

export default function UploadStep() {
  const navigate = useNavigate();
  const { mode, files, attachFiles, removeFile, replaceFile, moveFilesTo, clearFiles } =
    usePdfWorkflowStore();
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [enhanceSource, setEnhanceSource] = useState<EnhanceSource | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const gridRef = useRef<HTMLUListElement>(null);
  const tileEls = useRef<Map<string, HTMLLIElement>>(new Map());
  const filesRef = useRef(files);
  filesRef.current = files;
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const selectingRef = useRef(selecting);
  selectingRef.current = selecting;
  const dragStateRef = useRef<DragState | null>(dragState);
  dragStateRef.current = dragState;
  const pressRef = useRef<PressState | null>(null);

  // 삭제된 파일이 선택 상태에 남지 않게 한다.
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => files.some((file) => file.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [files]);

  // 선택한 카드가 하나도 없으면 선택 모드를 빠져나간다.
  useEffect(() => {
    if (selecting && selectedIds.length === 0) setSelecting(false);
  }, [selecting, selectedIds]);

  const applyDrag = (ids: string[], x: number, y: number) => {
    const drop = computeDrop(filesRef.current, ids, x, y, gridRef.current, tileEls.current);
    const next: DragState = {
      ids,
      x,
      y,
      targetId: drop?.targetId ?? null,
      targetBefore: drop?.before ?? true,
      indicator: drop?.indicator ?? null,
    };
    dragStateRef.current = next;
    setDragState(next);
  };

  const startDrag = (press: PressState, ids: string[]) => {
    if (press.timer) {
      window.clearTimeout(press.timer);
      press.timer = null;
    }
    press.dragging = true;
    press.mode = 'dragging';
    navigator.vibrate?.(10);
    applyDrag(ids, press.lastX, press.lastY);
  };

  const toggleSelection = (id: string) => {
    const prev = selectedRef.current;
    const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
    selectedRef.current = next;
    if (next.length > 0) setSelecting(true);
    setSelectedIds(next);
  };

  const handleTilePointerDown = (event: ReactPointerEvent<HTMLLIElement>, id: string) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    if (pressRef.current) return;

    const press: PressState = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      id,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      timer: null,
      dragging: false,
      cancelled: false,
      longFired: false,
      mode: 'idle',
    };
    pressRef.current = press;

    if (event.pointerType === 'mouse') {
      // 마우스는 이동하는 순간 바로 드래그를 시작한다.
      press.mode = 'mouse';
      return;
    }

    if (!selectingRef.current) {
      // 아직 선택 모드가 아니면 길게 눌러 선택 모드로 진입한다.
      press.mode = 'long-select';
      press.timer = window.setTimeout(() => {
        if (pressRef.current !== press) return;
        press.timer = null;
        press.longFired = true;
        press.mode = 'idle';
        navigator.vibrate?.(15);
        selectedRef.current = [press.id];
        setSelectedIds([press.id]);
        setSelecting(true);
      }, LONG_PRESS_SELECT_MS);
      return;
    }

    if (selectedRef.current.includes(id)) {
      // 이미 선택된 카드를 다시 길게 누르면 선택된 카드 전체가 한 묶음으로 드래그된다.
      press.mode = 'long-drag';
      press.timer = window.setTimeout(() => {
        if (pressRef.current !== press) return;
        press.timer = null;
        press.longFired = true;
        startDrag(press, [...selectedRef.current]);
      }, LONG_PRESS_DRAG_MS);
      return;
    }
    // 선택 모드에서 선택되지 않은 카드는 짧게 탭하면 선택 토글.
    press.mode = 'tap-toggle';
  };

  const handleWindowPointerMove = (event: PointerEvent) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    press.lastX = event.clientX;
    press.lastY = event.clientY;
    const distance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);

    if (press.dragging) {
      const current = dragStateRef.current;
      if (current) applyDrag(current.ids, event.clientX, event.clientY);
      return;
    }
    if (press.cancelled) return;

    if (press.mode === 'mouse') {
      if (distance > MOUSE_DRAG_THRESHOLD_PX) {
        const ids = selectedRef.current.includes(press.id) ? [...selectedRef.current] : [press.id];
        startDrag(press, ids);
      }
      return;
    }
    if (distance > MOVE_THRESHOLD_PX) {
      // 손가락이 움직였으면 스크롤 의도로 보고 길게 누르기 대기를 취소한다.
      if (press.timer) {
        window.clearTimeout(press.timer);
        press.timer = null;
      }
      press.cancelled = true;
    }
  };

  const handleWindowPointerUp = (event: PointerEvent) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    if (press.timer) {
      window.clearTimeout(press.timer);
      press.timer = null;
    }

    if (press.dragging) {
      pressRef.current = null;
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      setDragState(null);
      if (drag && drag.ids.length > 0) {
        if (drag.targetId) moveFilesTo(drag.ids, drag.targetId, drag.targetBefore);
        else moveFilesTo(drag.ids, null, false);
      }
      return;
    }

    pressRef.current = null;
    if (press.cancelled) return;
    const distance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);
    if (distance > MOVE_THRESHOLD_PX) return;
    if (press.longFired) return;

    if (press.pointerType === 'mouse') {
      if (selectingRef.current) {
        toggleSelection(press.id);
      } else if (event.shiftKey || event.ctrlKey || event.metaKey) {
        if (!selectingRef.current) setSelecting(true);
        toggleSelection(press.id);
      }
      return;
    }

    if (selectingRef.current) toggleSelection(press.id);
  };

  const handleWindowPointerCancel = (event: PointerEvent) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    if (press.timer) {
      window.clearTimeout(press.timer);
      press.timer = null;
    }
    pressRef.current = null;
    if (press.dragging) {
      dragStateRef.current = null;
      setDragState(null);
    }
  };

  const windowHandlersRef = useRef({
    move: handleWindowPointerMove,
    up: handleWindowPointerUp,
    cancel: handleWindowPointerCancel,
  });
  windowHandlersRef.current = {
    move: handleWindowPointerMove,
    up: handleWindowPointerUp,
    cancel: handleWindowPointerCancel,
  };

  useEffect(() => {
    const move = (event: PointerEvent) => windowHandlersRef.current.move(event);
    const up = (event: PointerEvent) => windowHandlersRef.current.up(event);
    const cancel = (event: PointerEvent) => windowHandlersRef.current.cancel(event);
    // 드래그가 시작된 뒤에는 손가락이 움직여도 페이지가 스크롤되지 않게 한다.
    const preventTouchScroll = (event: TouchEvent) => {
      if (dragStateRef.current) event.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', preventTouchScroll, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', preventTouchScroll);
      if (pressRef.current?.timer) window.clearTimeout(pressRef.current.timer);
      pressRef.current = null;
    };
  }, []);

  if (!mode) return <Navigate to="/" replace />;

  const isImageMode = mode === 'image-to-pdf';
  const accept = isImageMode ? IMAGE_ACCEPT : PDF_ACCEPT;
  const selectedSet = new Set(selectedIds);
  const dragSet = new Set(dragState?.ids ?? []);

  const selectedIndexes = files
    .map((file, index) => (selectedSet.has(file.id) ? index : -1))
    .filter((index) => index >= 0);
  const firstSelected = selectedIndexes[0];
  const lastSelected = selectedIndexes[selectedIndexes.length - 1];
  const canMoveBack = selectedIndexes.length > 0 && firstSelected > 0;
  const canMoveForward = selectedIndexes.length > 0 && lastSelected < files.length - 1;

  const dragFiles = dragState ? files.filter((file) => dragSet.has(file.id)) : [];

  const handleIncoming = async (list: FileList | File[] | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    setBusy(true);
    setErrors([]);
    setImportProgress(mode === 'pdf-to-image' ? { done: 0, total: 0 } : null);
    try {
      const { errors: nextErrors } = await attachFiles(incoming, (done, total) => {
        setImportProgress({ done, total });
      });
      setErrors(nextErrors);
    } finally {
      setBusy(false);
      setImportProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    void handleIncoming(event.dataTransfer.files);
  };

  const handleClearAll = () => {
    selectedRef.current = [];
    setSelectedIds([]);
    setSelecting(false);
    clearFiles();
  };

  const selectAll = () => {
    const all = filesRef.current.map((file) => file.id);
    selectedRef.current = all;
    setSelectedIds(all);
    setSelecting(true);
  };

  const clearSelection = () => {
    selectedRef.current = [];
    setSelectedIds([]);
    setSelecting(false);
  };

  const removeSelected = () => {
    const ids = [...selectedRef.current];
    selectedRef.current = [];
    setSelectedIds([]);
    setSelecting(false);
    for (const id of ids) removeFile(id);
  };

  const moveSelection = (direction: -1 | 1) => {
    if (selectedIndexes.length === 0) return;
    if (direction === -1 && canMoveBack) {
      moveFilesTo(selectedIds, files[firstSelected - 1].id, true);
    } else if (direction === 1 && canMoveForward) {
      moveFilesTo(selectedIds, files[lastSelected + 1].id, false);
    }
  };

  // PDF → Image 는 텍스트 인식 단계 없이 변환 설정으로 바로 넘어간다.
  const goNext = () => navigate(mode === 'pdf-to-image' ? '/merge' : '/ocr');

  // 카메라 촬영 → 촬영본을 바로 스캔 보정 모달로 넘긴다(저장 시 새 페이지로 추가).
  const handleCameraCaptured = (capture: CapturedScan) => {
    setCameraOpen(false);
    setEnhanceSource({
      mode: 'new',
      file: capture.file,
      initialCorners: capture.corners,
      initialDetected: capture.cornersDetected,
      initialConfidence: capture.confidence,
    });
  };

  const handleCameraPickFile = () => {
    setCameraOpen(false);
    window.setTimeout(() => inputRef.current?.click(), 0);
  };

  const openEnhanceForTile = (file: WorkflowFile) => {
    if (!isImageMode || file.kind !== 'image') return;
    setEnhanceSource({ mode: 'replace', file: file.file, fileId: file.id });
  };

  const handleEnhanceSave = async (savedFile: File, source: EnhanceSource) => {
    if (source.mode === 'replace' && source.fileId) {
      await replaceFile(source.fileId, savedFile);
    } else {
      const { errors: nextErrors } = await attachFiles([savedFile]);
      if (nextErrors.length > 0) setErrors(nextErrors);
    }
    setEnhanceSource(null);
  };

  return (
    <>
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6 md:pb-16 md:pt-10">
        {/* 스텝 제목 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">파일 첨부</h1>
            <p className="mt-1 break-keep text-[13px] text-slate-500 md:text-sm">
              {isImageMode
                ? 'PDF로 합칠 이미지를 불러오세요. 순서는 아래에서 바꿀 수 있습니다.'
                : '이미지로 변환할 PDF 파일을 불러오세요. 페이지별로 이미지가 만들어집니다.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            {isImageMode ? (
              <Images className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            ) : (
              <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            )}
            {ko.mode[mode]}
            <span className="text-slate-300">·</span>
            <span className="text-blue-600">변경</span>
          </button>
        </div>

        {/* 상단 고정 액션 바 — 대량 썸네일 스크롤 중에도 이전 · 파일 추가 · 다음 단계가 항상 상단에 남는다 */}
        <StickyActionBar testId="upload-sticky-bar" className="mt-3 md:mt-5">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-label="이전"
              data-testid="upload-prev-button"
              className="w-9 shrink-0 px-0"
              onClick={() => navigate('/')}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </Button>
            <p
              data-testid="upload-summary"
              className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-600 md:text-[13px]"
            >
              {files.length === 0
                ? isImageMode
                  ? '이미지를 첨부해 주세요'
                  : 'PDF를 첨부해 주세요'
                : `${isImageMode ? '이미지' : '페이지'} ${files.length}장 첨부됨${selecting ? ` · ${selectedIds.length}개 선택됨` : ''}`}
            </p>
            {isImageMode && (
              <Button
                variant="soft"
                size="sm"
                aria-label="카메라 스캔"
                title="카메라 스캔"
                data-testid="upload-camera-button"
                onClick={() => setCameraOpen(true)}
                icon={<Camera className="h-3.5 w-3.5" aria-hidden />}
                className="shrink-0 px-2 sm:px-3"
              >
                <span className="hidden sm:inline">카메라 스캔</span>
                <span className="sm:hidden">카메라</span>
              </Button>
            )}
            {files.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                data-testid="upload-add-files"
                loading={busy}
                onClick={() => inputRef.current?.click()}
                icon={<FolderOpen className="h-3.5 w-3.5" aria-hidden />}
                className="shrink-0"
              >
                파일 추가
              </Button>
            )}
            <Button
              size="sm"
              data-testid="upload-next-button"
              disabled={files.length === 0}
              onClick={goNext}
              className="shrink-0"
            >
              다음 단계
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </StickyActionBar>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 md:mt-6 md:p-7">
          {/* 드롭존: 파일이 없을 때는 큰 안내, 있을 때는 컴팩트한 추가 바 */}
          {files.length === 0 ? (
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
              <Button
                className="mt-3.5 md:mt-5"
                loading={busy}
                onClick={() => inputRef.current?.click()}
                icon={<FolderOpen className="h-4 w-4" aria-hidden />}
              >
                파일 선택
              </Button>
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
                'flex items-center gap-3 rounded-2xl border-2 border-dashed px-3 py-2.5 transition-colors md:px-4 md:py-3',
                dragActive ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-slate-50/70',
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <UploadCloud className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
                  {isImageMode ? '이미지 더 추가' : 'PDF 더 추가'}
                </p>
                <p className="hidden text-[11px] text-slate-500 md:block">
                  끌어다 놓거나 버튼으로 더 불러오세요
                </p>
              </div>
              <Button
                size="sm"
                loading={busy}
                onClick={() => inputRef.current?.click()}
                icon={<FolderOpen className="h-4 w-4" aria-hidden />}
              >
                파일 추가
              </Button>
            </div>
          )}
          <input
            ref={inputRef}
            data-testid="file-input"
            type="file"
            accept={accept}
            multiple
            className="hidden"
            onChange={(event) => void handleIncoming(event.target.files)}
          />

          {/* PDF 페이지 썸네일 렌더링 진행 상태 */}
          {mode === 'pdf-to-image' && busy && (
            <div
              role="status"
              data-testid="import-progress"
              className="mt-4 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] font-medium text-blue-700"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              <span className="min-w-0 truncate">
                {importProgress && importProgress.total > 0
                  ? `페이지 불러오는 중… ${importProgress.done} / ${importProgress.total}`
                  : '페이지 불러오는 중…'}
              </span>
            </div>
          )}

          {/* 오류 안내 */}
          {errors.length > 0 && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1 space-y-0.5">
                {errors.map((message) => (
                  <p key={message} className="break-words">
                    {message}
                  </p>
                ))}
              </div>
              <button
                type="button"
                aria-label="오류 닫기"
                onClick={() => setErrors([])}
                className="rounded-md p-0.5 text-red-400 hover:bg-red-100 hover:text-red-600"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          {/* 첨부된 파일 목록 */}
          {files.length > 0 && (
            <div className="mt-5 md:mt-7">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  {isImageMode ? '첨부된 이미지' : '변환할 페이지'}
                  <span
                    data-testid="tile-count"
                    className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-600"
                  >
                    {files.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-medium text-slate-500 transition-colors hover:text-red-600"
                >
                  전체 삭제
                </button>
              </div>

              {/* 선택 모드 툴바 */}
              {selecting && (
                <div
                  data-testid="selection-toolbar"
                  className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-2"
                >
                  <span className="mr-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold text-blue-700">
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden />
                    {selectedIds.length}개 선택됨
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={selectAll} className={TOOL_BUTTON}>
                      전체 선택
                    </button>
                    <IconButton
                      label="선택 항목 앞으로 이동"
                      size="sm"
                      disabled={!canMoveBack}
                      onClick={() => moveSelection(-1)}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden />
                    </IconButton>
                    <IconButton
                      label="선택 항목 뒤로 이동"
                      size="sm"
                      disabled={!canMoveForward}
                      onClick={() => moveSelection(1)}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    </IconButton>
                    <button
                      type="button"
                      onClick={removeSelected}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-red-600 transition-colors hover:border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      선택 삭제
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 text-[11.5px] font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                    >
                      완료
                    </button>
                  </div>
                </div>
              )}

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
                    return (
                      <li
                        key={file.id}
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
                        onPointerDown={(event) => handleTilePointerDown(event, file.id)}
                        onContextMenu={(event) => event.preventDefault()}
                        className={cn(
                          'tile-cv relative select-none touch-manipulation',
                          isDragSource && 'opacity-40',
                        )}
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
                              aria-label={
                                selected ? `${fileLabel(file)} 선택 해제` : `${fileLabel(file)} 선택`
                              }
                              aria-pressed={selected}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleSelection(file.id);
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
                                  openEnhanceForTile(file);
                                }}
                                className="absolute bottom-1.5 left-1.5 inline-flex h-6 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 text-[10.5px] font-semibold text-blue-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50"
                              >
                                <Sparkles className="h-3 w-3" aria-hidden />
                                보정
                              </button>
                            )}
                            {/* 개별 삭제 */}
                            <button
                              type="button"
                              aria-label={`${fileLabel(file)} 삭제`}
                              data-testid="tile-remove"
                              onClick={(event) => {
                                event.stopPropagation();
                                removeFile(file.id);
                              }}
                              className="absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-500 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            {selected && (
                              <span
                                aria-hidden
                                className="pointer-events-none absolute inset-0 bg-blue-600/10"
                              />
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
                <span className="md:hidden">
                  길게 눌러 선택 · 선택 후 다시 길게 눌러 여러 장 이동
                </span>
                <span className="hidden md:inline">
                  드래그해 순서 변경 · 체크로 여러 장 선택 후 묶음 이동
                </span>
              </p>
            </div>
          )}

        </div>
      </div>

      {/* 실시간 가이드 카메라 모달 (Image → PDF 전용) */}
      {cameraOpen && isImageMode && (
        <ScanCameraModal
          onClose={() => setCameraOpen(false)}
          onCaptured={handleCameraCaptured}
          onPickFile={handleCameraPickFile}
        />
      )}

      {/* 스캔 보정 · 손가락 지우기 모달 */}
      {enhanceSource && (
        <ScanEnhanceModal
          source={enhanceSource}
          onClose={() => setEnhanceSource(null)}
          onSave={handleEnhanceSave}
        />
      )}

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
