import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { WorkflowFile } from '../../../store/usePdfWorkflowStore';

const LONG_PRESS_SELECT_MS = 380;
const LONG_PRESS_DRAG_MS = 320;
const MOVE_THRESHOLD_PX = 10;
const MOUSE_DRAG_THRESHOLD_PX = 6;
/** 터치 짧은 탭 직후 브라우저가 합성하는 호환 click 1회를 무시하는 시간 창(ms). */
const GHOST_CLICK_GUARD_MS = 400;

export interface DropIndicator {
  left: number;
  top: number;
  height: number;
}

export interface DragState {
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

export interface UseGridMultiDragOptions {
  files: WorkflowFile[];
  moveFilesTo: (ids: string[], targetId: string | null, before: boolean) => void;
  removeFile: (id: string) => void;
}

/**
 * 파일 바둑판의 다중 선택 · 묶음 드래그 정렬 훅.
 * - 모바일: 짧게 탭하면 즉시 선택 토글(첫 장도 가능), 380ms 길게 눌러 선택 모드 진입,
 *   선택 카드 320ms 다시 길게 눌러 묶음 드래그
 * - 데스크톱: 썸네일 본문 클릭으로 즉시 선택 토글(첫 장도 가능), 마우스 드래그로 이동,
 *   체크 · Shift/Ctrl 클릭으로 다중 선택
 */
export function useGridMultiDrag({ files, moveFilesTo, removeFile }: UseGridMultiDragOptions) {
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
  /**
   * 터치 짧은 탭의 `pointerup` 직후 따라오는 합성 `click` 1회를 삼키기 위한 가드.
   * 탭으로 선택 툴바가 그리드 위에 삽입되면, 그 좌표에 새로 생긴 `전체 선택` 버튼 위로
   * 합성 click 이 떨어져 `1개 선택 → 전체 선택` 으로 튀는 버그를 막는다.
   * 다음 pointerdown(진짜 두 번째 탭)이 오면 가드를 해제하므로 정상 조작에는 영향이 없다.
   */
  const ghostClickGuardRef = useRef<{ deadline: number } | null>(null);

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
    // 두 번째 손가락 등 진행 중인 포인터가 있으면 무시한다.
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

    // 클릭 · 탭 모두 첫 장부터 바로 선택을 토글한다(선택 모드가 아니어도 동작).
    // 드래그 임계값을 넘겨 이동한 경우 · 길게 누르기 동작은 위에서 이미 걸러진다.
    if (press.pointerType !== 'mouse') {
      ghostClickGuardRef.current = { deadline: performance.now() + GHOST_CLICK_GUARD_MS };
    }
    toggleSelection(press.id);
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

    // 터치 탭 직후의 합성 click 1회만 캡처 단계에서 삼킨다.
    // - 가드가 걸린 시간 창(GHOST_CLICK_GUARD_MS) 안의 첫 click 1회만 무시하고 즉시 소진한다.
    // - 새로운 pointerdown 이 들어오면(정상적인 두 번째 탭 · 버튼 탭) 가드를 먼저 해제해
    //   진짜 사용자 클릭은 절대 삼키지 않는다.
    const clearGhostClickGuard = () => {
      if (ghostClickGuardRef.current) ghostClickGuardRef.current = null;
    };
    const swallowGhostClick = (event: MouseEvent) => {
      const guard = ghostClickGuardRef.current;
      if (!guard) return;
      ghostClickGuardRef.current = null;
      if (performance.now() > guard.deadline) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    window.addEventListener('pointerdown', clearGhostClickGuard, true);
    window.addEventListener('click', swallowGhostClick, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('pointerdown', clearGhostClickGuard, true);
      window.removeEventListener('click', swallowGhostClick, true);
      document.removeEventListener('touchmove', preventTouchScroll);
      if (pressRef.current?.timer) window.clearTimeout(pressRef.current.timer);
      pressRef.current = null;
    };
  }, []);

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

  const resetSelection = () => {
    selectedRef.current = [];
    setSelectedIds([]);
    setSelecting(false);
  };

  return {
    selecting,
    selectedIds,
    selectedSet,
    selectedRef,
    dragState,
    dragSet,
    dragFiles,
    gridRef,
    tileEls,
    canMoveBack,
    canMoveForward,
    handleTilePointerDown,
    toggleSelection,
    selectAll,
    clearSelection,
    removeSelected,
    moveSelection,
    resetSelection,
  };
}
