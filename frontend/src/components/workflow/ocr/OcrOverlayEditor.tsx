import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CircleHelp, Eye, GripVertical, Minus, MoveDiagonal2, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';

/**
 * 이미지 위 오버레이 텍스트 편집기.
 *
 * - 인식한 페이지의 실제 이미지를 그대로 보여 주고, 줄 단위 흰색 박스를 **원본 줄 위치 그대로**
 *   이미지 위에 겹쳐 그린다(자연 크기 대비 % 좌표).
 * - 기본 배율은 **4배(400%)** — 빽빽한 문서도 줄 박스가 실제 줄 높이 그대로 보일 만큼 커져서
 *   박스를 최소 높이로 늘리지 않고 **원본 `bbox` 에 1:1 로 밀착**시킨다(겹침 없음).
 * - 박스를 누르면 그 자리에서 바로 글자를 고친다 — 박스는 원본 줄 상자에 1:1 로 고정돼 있어
 *   글자를 고쳐도 줄 위치가 밀리지 않는다.
 * - `−` / `400%` / `+` 로 확대하고, **무대 위에서 두 손가락으로 벌리거나 오므리면**(핀치 줌)
 *   브라우저 전체 확대 대신 편집기 배율(100%~400%)이 바뀌며 두 손가락의 중심점이 제자리에 남는다.
 *   `원문 보기` 를 누르고 있는 동안에만 텍스트 박스를 투명하게 만들어 원본 글자와 바로 대조한다.
 *   박스는 감추지 않고 투명도만 낮추며, 버튼은 포커스를 빼앗지 않으므로 편집 중이던 박스의
 *   커서와 선택 위치가 그대로 유지된다.
 * - `+ 박스` 로 지금 보이는 화면 중앙에 새 박스를 추가하고, 박스를 선택하면
 *   `A−` · `A+`(글씨 크기) · 휴지통(삭제) 컨트롤 바와 왼쪽 이동 손잡이 · 우하단 크기 조절 손잡이가 나타난다.
 *   글씨 크기의 단일 소스는 박스 높이(`bbox.height`)다 — `A−` · `A+` 는 글씨 크기와 함께 박스 높이도
 *   같은 비율로 바꾼다(윗변 y · 너비 width 는 그대로라 자리가 흔들리지 않는다).
 * - 위치 이동은 **1초 꾹 누르기(모바일·마우스 공통)** 로 시작해 끌고 손을 떼면 고정되고,
 *   선택한 박스의 왼쪽 손잡이를 잡으면 기다리지 않고 바로 끌 수 있다. 꾹 누르기로 이동 모드에
 *   들어갈 때는 포커스를 풀고 글자 선택을 지워 Android 의 `모두 선택` 같은 길게 누르기 메뉴를 막는다.
 * - 이동 모드에 들어간 뒤에만 스크롤을 잠근다(`touch-action: none` + `touchmove`/`pointermove` 막기).
 * - 스테이지의 빈 곳(배경 이미지 · 박스 바깥 여백)을 클릭·탭하면 선택을 풀고 포커스된 입력칸도 blur 한다.
 *   박스 · 손잡이 · 컨트롤 바 · 버튼 · 입력칸은 건드리지 않고, `원문 보기` · 핀치 줌 · 드래그 직후에도 풀지 않는다.
 */

const ZOOM_STEPS = [100, 150, 200, 300, 400] as const;
/** 편집기 배율 범위(%) — 버튼 단계와 핀치 줌 모두 이 안에서 움직인다 */
const MIN_ZOOM = ZOOM_STEPS[0];
const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];
/** 기본 배율 — 4배(400%)에서 문서를 연다 */
const DEFAULT_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];
/** 처음 열 때 첫 번째 줄이 화면 가장자리에 붙지 않도록 남기는 여백(px) */
const INITIAL_SCROLL_PADDING_PX = 16;
/** 원문 보기 중 텍스트 박스 불투명도 */
const PEEK_BOX_OPACITY = 0.08;
/** 글자 높이가 박스 높이에서 차지하는 비율 — 원문 줄 높이에 꼭 맞춘다 */
const FONT_HEIGHT_RATIO = 0.78;
/** 빽빽한 문서의 작은 글씨도 원문 높이 그대로 그릴 수 있게 하한을 낮춘다 */
const MIN_FONT_PX = 4;
/** 박스 높이에 맞춘 글자 크기 상한 — 박스 높이를 키우면 글씨도 그만큼 커질 수 있어야 한다 */
const MAX_FONT_PX = 384;
/** 입력칸 좌우 여백(px-0.5 = 2px) — 가로 맞춤 계산에서 뺀다 */
const INPUT_PADDING_X_PX = 2;
/** 캤버스로 잰 너비와 입력칸이 실제로 그리는 너비의 미세 차이(약 1%)를 덮는 여유률 */
const WIDTH_FIT_SAFETY = 0.96;

/** 1초 정도 꾹 누르면 이동 모드로 들어간다(살짝 여유를 둔 800ms) */
const LONG_PRESS_MS = 800;
/** 꾹 누르는 동안 이만큼 손이 움직이면 스크롤·글자 선택으로 보고 이동 모드를 포기한다 */
const LONG_PRESS_SLOP_PX = 8;
/** 글씨 크기 조절 한 단계(자동 크기 대비 10%) */
const FONT_SCALE_STEP = 0.1;
const MIN_FONT_SCALE = 0.5;
const MAX_FONT_SCALE = 3;
/** 사용자가 키운 글씨도 이 상한을 넘지 않게 한다 */
const MAX_SCALED_FONT_PX = MAX_FONT_PX;
/** 박스 최소 크기 — 이미지 자연 크기 대비 비율(하한 px 포함) */
const MIN_BOX_WIDTH_RATIO = 0.03;
const MIN_BOX_HEIGHT_RATIO = 0.008;
/** 새 박스 기본 크기 — 이미지 자연 크기 대비 비율 */
const ADD_BOX_WIDTH_RATIO = 0.35;
const ADD_BOX_HEIGHT_RATIO = 0.03;
/** 이동 손잡이가 박스 왼쪽 바깥에 설 수 있는 최소 여백(화면 px) */
const DRAG_HANDLE_OUTSIDE_PX = 26;

/** 같은 글꼴 스택으로 문자열 너비를 재는 캔버스 — 글자 크기를 가로 폭에도 맞춘다 */
let measureContext: CanvasRenderingContext2D | null | undefined;
function measureTextUnitWidth(text: string, fontFamily: string): number {
  if (measureContext === undefined) {
    measureContext =
      typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }
  if (!measureContext) return 0;
  measureContext.font = `100px ${fontFamily}`;
  return measureContext.measureText(text).width;
}

/**
 * 박스 픽셀 크기 안에 원문과 같은 크기로 들어가도록 글자 크기를 정한다.
 * - 높이: `박스 높이 × 0.78`
 * - 가로: 실제 문자열 너비가 박스 안쪽 폭을 넘지 않는 최대 크기
 * 둘 중 작은 값 → 긴 줄도 가로로 잘리지 않고 원문 높이에 최대한 가깝게 그려진다.
 */
function fitFontPx(
  text: string,
  boxPxHeight: number,
  boxPxWidth: number,
  fontFamily: string,
): number {  const heightLimit = Math.min(
    MAX_FONT_PX,
    Math.max(MIN_FONT_PX, boxPxHeight > 0 ? boxPxHeight * FONT_HEIGHT_RATIO : 12),
  );
  if (!text.trim() || boxPxWidth <= 0) return heightLimit;
  const unitWidth = measureTextUnitWidth(text, fontFamily);
  if (unitWidth <= 0) return heightLimit;
  const usableWidth = Math.max(1, (boxPxWidth - INPUT_PADDING_X_PX * 2 - 1) * WIDTH_FIT_SAFETY);
  const widthLimit = (usableWidth / unitWidth) * 100;
  return Math.max(MIN_FONT_PX, Math.min(heightLimit, widthLimit));
}

type SelectionDirection = 'forward' | 'backward' | 'none';

interface FocusMemo {
  boxId: string;
  start: number;
  end: number;
  direction: SelectionDirection;
}

export interface OcrOverlayBox {
  /** 박스를 지우거나 옮겨도 따라다니는 고유 id */
  id: string;
  text: string;
  /** 이미지 자연 크기(px) 기준 좌표 */
  bbox: { x: number; y: number; width: number; height: number };
  /** 자동으로 맞춘 글자 크기에 곱하는 배율(1 = 자동) */
  fontScale: number;
  /** 인식 원본과 달라진 박스인지(글자 수정 · 이동 · 크기 · 글씨 · 새 박스) */
  edited: boolean;
}

export interface OcrOverlayEditorProps {
  /** 편집할 페이지 이미지 (object URL) */
  imageUrl: string;
  /** 줄 단위 상자 — `text` 는 현재 입력값, `bbox` 는 원본 이미지 픽셀 좌표 */
  boxes: OcrOverlayBox[];
  /** 인식 결과의 페이지 크기(px) — 이미지가 아직 로드되지 않았을 때만 대신 쓴다 */
  imageWidth: number;
  imageHeight: number;
  /** 박스 글자 변경 */
  onChangeText: (id: string, value: string) => void;
  /** 박스 위치·크기·글씨 배율 변경 */
  onChangeBox: (id: string, patch: { bbox?: OcrOverlayBox['bbox']; fontScale?: number }) => void;
  /** 새 박스 추가 — 화면에 보이는 영역 중앙에 만들 박스를 넘긴다 */
  onAddBox: (box: OcrOverlayBox) => void;
  /** 선택한 박스 삭제 */
  onDeleteBox: (id: string) => void;
  /** `?` 사용법 열기 */
  onOpenHelp: () => void;
  readOnly?: boolean;
}

type DragKind = 'move' | 'resize';

interface ActiveDrag {
  kind: DragKind;
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startBox: OcrOverlayBox['bbox'];
  /** 캔버스 화면 px / 이미지 자연 px */
  scaleX: number;
  scaleY: number;
}

/** 배율을 바꿀 때 기준점이 이미지의 어느 위치를 가리켰는지 — 확대/축소 뒤 같은 자리에 남긴다 */
interface ZoomAnchor {
  /** 캔버스 안에서의 가로 위치 비율(0~1) */
  fracX: number;
  /** 캔버스 안에서의 세로 위치 비율(0~1) */
  fracY: number;
  /** 무대 화면 안에서 기준점이 있을 가로 위치(px) */
  viewportX: number;
  /** 무대 화면 안에서 기준점이 있을 세로 위치(px) */
  viewportY: number;
}

/** 진행 중인 두 손가락 핀치 줌 */
interface ActivePinch {
  /** 두 손가락이 처음 닿았을 때의 거리(px) */
  startDistance: number;
  /** 핀치를 시작한 배율(%) */
  startZoom: number;
  /** 처음 중심점이 가리킨 이미지 위치 — 손을 움직여도 이 점을 제자리에 둔다 */
  anchor: ZoomAnchor | null;
}

interface LongPressGuard {
  timer: number;
  cleanup: () => void;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export default function OcrOverlayEditor({
  imageUrl,
  boxes,
  imageWidth,
  imageHeight,
  onChangeText,
  onChangeBox,
  onAddBox,
  onDeleteBox,
  onOpenHelp,
  readOnly = false,
}: OcrOverlayEditorProps) {
  const { t } = useTranslation();
  /** 편집기 배율(%) — 100~400 사이 연속 값(핀치 줌) · 버튼은 단계별로 움직인다 */
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  /** 진행 중인 핀치 줌 — 두 손가락 중심점과 시작 배율을 기억한다 */
  const pinchRef = useRef<ActivePinch | null>(null);
  /** 다음 프레임에 반영할 핀치 목표 배율 */
  const pinchTargetRef = useRef<number | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  /** `원문 보기` 를 누르고 있는 동안만 true */
  const [peeking, setPeeking] = useState(false);
  const peekingRef = useRef(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  /** 박스 id → 입력칸 (박스를 지우거나 순서가 바뀌어도 같은 상자를 찾는다) */
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  /** 마지막으로 포커스된 박스와 선택 범위 — 원문 보기가 끝나면 그대로 되돌린다 */
  const focusMemoRef = useRef<FocusMemo | null>(null);
  /** 배율을 바꾸기 전에 기준점이 가리킨 이미지 위치 — 배율이 바뀌어도 그 점을 같은 자리에 둔다 */
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const didInitialScrollRef = useRef(false);
  const [natural, setNatural] = useState({ w: imageWidth, h: imageHeight });
  /** 화면에 실제로 그려진 이미지 너비(px) — 박스 글자 크기를 박스 높이에 맞추는 데 쓴다 */
  const [displayWidth, setDisplayWidth] = useState(0);
  /** 입력칸이 물려받는 글꼴 스택 — 글자 너비를 잴 때 같은 글꼴로 잰다 */
  const [fontFamily, setFontFamily] = useState('sans-serif');
  /** 이미지 로드 완료를 알리는 값 — 자연 크기를 다시 잰다 */
  const [imgTick, setImgTick] = useState(0);
  /** 지금 선택한(조절 손잡이·컨트롤 바가 붙는) 박스 */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 진행 중인 이동/크기 조절 드래그 */
  const [dragState, setDragState] = useState<ActiveDrag | null>(null);
  const dragStateRef = useRef<ActiveDrag | null>(null);
  dragStateRef.current = dragState;
  /** 꾹 누르기 대기 중인 타이머 */
  const longPressRef = useRef<LongPressGuard | null>(null);
  /** 방금 드래그 · 핀치가 끝나 뒤따르는 클릭/포커스로 글자 편집이 시작되거나 선택이 풀리지 않게 하는 시각(ms) */
  const suppressClickUntilRef = useRef(0);
  /** 마지막 포인터 누름이 박스 · 버튼 위에서 시작됐는지 — 선택 직후 컨트롤 바가 끼어들어
   *  손을 뗀 자리가 배경으로 밀려도 빈 곳 클릭으로 오인해 선택을 풀지 않는다 */
  const pointerDownOnBoxRef = useRef<{ onBox: boolean; at: number } | null>(null);
  /** 새로 추가한 박스 — 다음 렌더 뒤에 포커스를 준다 */
  const pendingFocusIdRef = useRef<string | null>(null);
  const addedSeqRef = useRef(0);
  /** 타이머 콜백에서도 최신 박스를 보도록 */
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const measure = () => {
      setDisplayWidth(img.getBoundingClientRect().width);
      const stack = window.getComputedStyle(img).fontFamily;
      if (stack) setFontFamily((prev) => (prev === stack ? prev : stack));
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setNatural((prev) =>
          prev.w === img.naturalWidth && prev.h === img.naturalHeight
            ? prev
            : { w: img.naturalWidth, h: img.naturalHeight },
        );
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    return () => observer.disconnect();
  }, [imageUrl, imgTick]);

  const pageW = natural.w > 0 ? natural.w : imageWidth;
  const pageH = natural.h > 0 ? natural.h : imageHeight;
  const ready = pageW > 0 && pageH > 0;
  const scale = ready && displayWidth > 0 ? displayWidth / pageW : 0;

  const minBoxW = Math.max(pageW * MIN_BOX_WIDTH_RATIO, 12);
  const minBoxH = Math.max(pageH * MIN_BOX_HEIGHT_RATIO, 8);

  /** 박스에 포커스가 들어오거나 선택 범위가 바뀔 때마다 기억한다 */
  const rememberFocus = useCallback((boxId: string, el: HTMLInputElement) => {
    focusMemoRef.current = {
      boxId,
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
      direction: (el.selectionDirection ?? 'none') as SelectionDirection,
    };
  }, []);

  /** 지금 포커스된 박스가 있으면 그 위치와 선택 범위를 기억한다 */
  const captureFocus = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement) {
      const boxId = active.dataset.boxId;
      if (boxId && inputRefs.current.get(boxId) === active) {
        rememberFocus(boxId, active);
      }
    }
  }, [rememberFocus]);

  /** 원문 보기 전에 포커스돼 있던 박스로 커서(포커스 + 선택 위치)를 되돌린다 */
  const restoreFocus = useCallback(() => {
    const memo = focusMemoRef.current;
    if (!memo) return;
    const apply = () => {
      const el = inputRefs.current.get(memo.boxId);
      if (!el) return;
      if (document.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      if (el.selectionStart !== memo.start || el.selectionEnd !== memo.end) {
        try {
          el.setSelectionRange(memo.start, memo.end, memo.direction);
        } catch {
          /* 선택 범위를 지원하지 않는 입력 형식이면 포커스만 유지한다 */
        }
      }
    };
    // 투명도가 원래대로 돌아온 뒤 한 프레임에 복원하고, 모바일 브라우저가 한 박자 늦게
    // 포커스를 흔드는 경우까지 한 번 더 확인한다.
    window.requestAnimationFrame(() => {
      apply();
      window.requestAnimationFrame(apply);
    });
  }, []);

  const startPeek = useCallback(() => {
    captureFocus();
    if (peekingRef.current) return;
    peekingRef.current = true;
    setPeeking(true);
  }, [captureFocus]);

  const endPeek = useCallback(() => {
    if (!peekingRef.current) return;
    peekingRef.current = false;
    setPeeking(false);
    restoreFocus();
  }, [restoreFocus]);

  // 원문 보기 중 창을 벗어나거나 화면이 가려지면 원래 상태로 돌린다(누른 채로 잃어버림 방지)
  useEffect(() => {
    if (!peeking) return;
    const handleBlur = () => endPeek();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') endPeek();
    };
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [peeking, endPeek]);

  /** 기준점(화면 좌표)이 지금 이미지의 어느 위치를 가리키는지 기억한다 */
  const captureZoomAnchor = useCallback((clientX?: number, clientY?: number): ZoomAnchor | null => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return null;
    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;
    const innerLeft = stageRect.left + stage.clientLeft;
    const innerTop = stageRect.top + stage.clientTop;
    const focalX = clientX ?? innerLeft + stage.clientWidth / 2;
    const focalY = clientY ?? innerTop + stage.clientHeight / 2;
    return {
      fracX: (focalX - canvasRect.left) / canvasRect.width,
      fracY: (focalY - canvasRect.top) / canvasRect.height,
      viewportX: focalX - innerLeft,
      viewportY: focalY - innerTop,
    };
  }, []);

  /** 새 배율을 적용한다 — 기준점을 제자리에 두는 스크롤은 아래 layout effect 가 맞춘다 */
  const applyZoomWithAnchor = useCallback((nextZoom: number, anchor: ZoomAnchor | null) => {
    const clamped = Math.round(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM));
    if (clamped === zoomRef.current) return;
    if (anchor) zoomAnchorRef.current = anchor;
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  /** 지금 보는 화면 중심을 기준으로 배율을 바꾼다 */
  const changeZoomTo = (nextZoom: number) => {
    if (nextZoom === zoomRef.current) return;
    applyZoomWithAnchor(nextZoom, captureZoomAnchor());
  };

  /** `−` 버튼 — 현재 배율보다 한 단계 작은 기본 단계로 */
  const zoomOutToStep = () => {
    const next = [...ZOOM_STEPS].reverse().find((step) => step < zoomRef.current - 0.5);
    if (next !== undefined) changeZoomTo(next);
  };

  /** `+` 버튼 — 현재 배율보다 한 단계 큰 기본 단계로 */
  const zoomInToStep = () => {
    const next = ZOOM_STEPS.find((step) => step > zoomRef.current + 0.5);
    if (next !== undefined) changeZoomTo(next);
  };

  // 배율이 바뀌면 기준점(핀치 중심 · 화면 중심)이 같은 자리에 남도록 스크롤을 맞춘다
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!anchor || !stage || !canvas) return;
    zoomAnchorRef.current = null;
    const targetLeft = canvas.offsetLeft + anchor.fracX * canvas.offsetWidth - anchor.viewportX;
    const targetTop = canvas.offsetTop + anchor.fracY * canvas.offsetHeight - anchor.viewportY;
    stage.scrollLeft = clamp(targetLeft, 0, Math.max(0, stage.scrollWidth - stage.clientWidth));
    stage.scrollTop = clamp(targetTop, 0, Math.max(0, stage.scrollHeight - stage.clientHeight));
  }, [zoom]);

  // 처음 열 때(이미지 로드 후) 첫 번째 텍스트 박스가 바로 보이도록 스크롤을 맞춘다
  useEffect(() => {
    if (didInitialScrollRef.current) return;
    if (!ready || displayWidth <= 0) return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    didInitialScrollRef.current = true;
    const first = boxes[0];
    const frame = window.requestAnimationFrame(() => {
      if (!first) {
        stage.scrollLeft = 0;
        stage.scrollTop = 0;
        return;
      }
      const canvasW = canvas.offsetWidth;
      const canvasH = canvas.offsetHeight;
      const leftPx = clampRatio(first.bbox.x / pageW) * canvasW;
      const topPx = clampRatio(first.bbox.y / pageH) * canvasH;
      stage.scrollLeft = Math.max(0, leftPx - INITIAL_SCROLL_PADDING_PX);
      stage.scrollTop = Math.max(0, topPx - INITIAL_SCROLL_PADDING_PX);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [ready, displayWidth, boxes, pageW, pageH]);

  // 고른 박스가 사라지면(삭제 · 저장 뒤 초안 초기화) 선택을 푼다
  useEffect(() => {
    if (selectedId && !boxes.some((box) => box.id === selectedId)) {
      setSelectedId(null);
    }
  }, [boxes, selectedId]);

  // 새 박스를 추가하면 바로 그 박스에 포커스를 주고 입력을 시작한다
  useEffect(() => {
    const id = pendingFocusIdRef.current;
    if (!id) return;
    const el = inputRefs.current.get(id);
    if (!el) return;
    pendingFocusIdRef.current = null;
    el.focus({ preventScroll: true });
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      /* 선택 범위를 지원하지 않는 입력 형식이면 포커스만 준다 */
    }
  }, [boxes]);

  const disarmLongPress = useCallback(() => {
    const guard = longPressRef.current;
    if (!guard) return;
    longPressRef.current = null;
    guard.cleanup();
  }, []);

  // 편집기를 닫으면 대기 중인 꾹 누르기 타이머를 정리한다
  useEffect(() => () => disarmLongPress(), [disarmLongPress]);

  // 두 손가락 핀치 줌 — 무대 위에서만 브라우저 전체 확대를 막고 편집기 배율(100%~400%)을 바꾼다.
  // 두 손가락이 처음 닿은 중심점이 가리키던 이미지 위치가 손을 떼기까지 제자리에 남는다.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const cancelPinchFrame = () => {
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
    };
    const touchDistance = (touches: TouchList) => {
      const a = touches[0];
      const b = touches[1];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      const distance = touchDistance(event.touches);
      if (distance <= 0) return;
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      // 두 손가락이 닿는 순간 꾹 누르기 이동 모드를 취소한다(핀치 중 이동 모드로 넘어가지 않게)
      disarmLongPress();
      cancelPinchFrame();
      pinchRef.current = {
        startDistance: distance,
        startZoom: zoomRef.current,
        anchor: captureZoomAnchor(midX, midY),
      };
      pinchTargetRef.current = null;
      // 손을 떼는 순간 생기는 탭으로 글자 편집이 다시 시작되지 않게 잠깐 막는다
      suppressClickUntilRef.current = Date.now() + 500;
    };
    const handleTouchMove = (event: TouchEvent) => {
      const pinch = pinchRef.current;
      if (!pinch || event.touches.length !== 2) return;
      // 브라우저의 페이지 확대·스크롤로 넘기지 않고 편집기 배율만 바꾼다
      if (event.cancelable) event.preventDefault();
      const distance = touchDistance(event.touches);
      pinchTargetRef.current = pinch.startZoom * (distance / pinch.startDistance);
      if (pinchRafRef.current !== null) return;
      pinchRafRef.current = window.requestAnimationFrame(() => {
        pinchRafRef.current = null;
        const current = pinchRef.current;
        const target = pinchTargetRef.current;
        pinchTargetRef.current = null;
        if (!current || target === null) return;
        applyZoomWithAnchor(target, current.anchor);
      });
    };
    const handleTouchEnd = (event: TouchEvent) => {
      const pinch = pinchRef.current;
      if (!pinch) return;
      if (event.touches.length >= 2) return;
      // 마지막 프레임에 남은 목표 배율이 있으면 손을 떼기 전에 반영한다
      const target = pinchTargetRef.current;
      cancelPinchFrame();
      pinchTargetRef.current = null;
      pinchRef.current = null;
      if (target !== null) applyZoomWithAnchor(target, pinch.anchor);
      suppressClickUntilRef.current = Date.now() + 350;
    };
    stage.addEventListener('touchstart', handleTouchStart, { passive: true });
    stage.addEventListener('touchmove', handleTouchMove, { passive: false });
    stage.addEventListener('touchend', handleTouchEnd);
    stage.addEventListener('touchcancel', handleTouchEnd);
    return () => {
      stage.removeEventListener('touchstart', handleTouchStart);
      stage.removeEventListener('touchmove', handleTouchMove);
      stage.removeEventListener('touchend', handleTouchEnd);
      stage.removeEventListener('touchcancel', handleTouchEnd);
      cancelPinchFrame();
      pinchRef.current = null;
      pinchTargetRef.current = null;
    };
  }, [applyZoomWithAnchor, captureZoomAnchor, disarmLongPress]);

  const beginDrag = useCallback(
    (kind: DragKind, id: string, pointerId: number, startClientX: number, startClientY: number, viaLongPress: boolean) => {
      if (readOnly || peekingRef.current) return;
      const box = boxesRef.current.find((item) => item.id === id);
      const canvas = canvasRef.current;
      if (!box || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (viaLongPress) {
        // 꾹 누르기로 이동 모드에 들어가면 글자 편집을 접고(키보드 정리) 손맛을 준다
        const active = document.activeElement;
        if (active instanceof HTMLInputElement && active.dataset.testid === 'ocr-overlay-box') {
          try {
            active.setSelectionRange(0, 0);
          } catch {
            /* 선택 범위를 지원하지 않는 입력 형식이면 무시한다 */
          }
          active.blur();
        }
        // Android 길게 누르기 메뉴(모두 선택 등)가 뜨지 않도록 글자 선택을 지운다
        window.getSelection()?.removeAllRanges();
        if (typeof navigator.vibrate === 'function') navigator.vibrate(25);
        // 손을 떼며 생기는 클릭·포커스가 다시 글자 편집을 켜지 않게 잠깐 막는다
        suppressClickUntilRef.current = Date.now() + 400;
      }
      setSelectedId(id);
      setDragState({
        kind,
        id,
        pointerId,
        startClientX,
        startClientY,
        startBox: { ...box.bbox },
        scaleX: rect.width / pageW,
        scaleY: rect.height / pageH,
      });
    },
    [pageW, pageH, readOnly],
  );

  const endDrag = useCallback(() => {
    suppressClickUntilRef.current = Date.now() + 350;
    setDragState(null);
  }, []);

  // 이동 · 크기 조절 드래그 — 이동 모드에 들어간 뒤에만 창 전체에서 포인터를 따라가고 스크롤을 잠근다
  useEffect(() => {
    if (!dragState) return;
    const { kind, id, pointerId, startClientX, startClientY, startBox, scaleX, scaleY } = dragState;
    const guardMinW = Math.min(minBoxW, pageW);
    const guardMinH = Math.min(minBoxH, pageH);

    const handleMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      event.preventDefault();
      const dx = scaleX > 0 ? (event.clientX - startClientX) / scaleX : 0;
      const dy = scaleY > 0 ? (event.clientY - startClientY) / scaleY : 0;
      if (kind === 'move') {
        const x = clamp(startBox.x + dx, 0, Math.max(0, pageW - startBox.width));
        const y = clamp(startBox.y + dy, 0, Math.max(0, pageH - startBox.height));
        onChangeBox(id, {
          bbox: { x: round1(x), y: round1(y), width: startBox.width, height: startBox.height },
        });
      } else {
        const maxW = Math.max(guardMinW, pageW - startBox.x);
        const maxH = Math.max(guardMinH, pageH - startBox.y);
        const width = clamp(startBox.width + dx, Math.min(guardMinW, maxW), maxW);
        const height = clamp(startBox.height + dy, Math.min(guardMinH, maxH), maxH);
        onChangeBox(id, {
          bbox: { x: startBox.x, y: startBox.y, width: round1(width), height: round1(height) },
        });
      }
    };
    const finish = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      endDrag();
    };
    // 이동 모드에서는 손가락 스크롤을 막는다 — 터치 스크롤은 touchmove 를 막아야 멈춘다
    const preventTouchScroll = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    // 이동 중 길게 누르기 메뉴(모두 선택 등)가 뜨지 않게 한다
    const preventContextMenu = (event: Event) => event.preventDefault();
    const handleBlur = () => endDrag();

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
    window.addEventListener('contextmenu', preventContextMenu, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('touchmove', preventTouchScroll);
      window.removeEventListener('contextmenu', preventContextMenu, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [dragState, pageW, pageH, minBoxW, minBoxH, onChangeBox, endDrag]);

  /** 박스 본문을 길게 누르면 1초 뒤 이동 모드로 들어간다 — 그 전에 손이 움직이면 스크롤로 본다 */
  const handleBoxPointerDown = (box: OcrOverlayBox, event: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly || peekingRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (dragStateRef.current || pinchRef.current) return;
    setSelectedId(box.id);
    disarmLongPress();
    const id = box.id;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const timer = window.setTimeout(() => {
      disarmLongPress();
      if (pinchRef.current) return;
      beginDrag('move', id, pointerId, startX, startY, true);
    }, LONG_PRESS_MS);
    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > LONG_PRESS_SLOP_PX) disarmLongPress();
    };
    const handleEnd = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) disarmLongPress();
    };
    // 꾹 누르기를 기다리는 동안에도 길게 누르기 메뉴(모두 선택 등)가 뜨지 않게 한다
    const preventContextMenu = (ev: Event) => ev.preventDefault();
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    window.addEventListener('contextmenu', preventContextMenu, true);
    longPressRef.current = {
      timer,
      cleanup: () => {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleEnd);
        window.removeEventListener('pointercancel', handleEnd);
        window.removeEventListener('contextmenu', preventContextMenu, true);
      },
    };
  };

  /** 이동 · 크기 손잡이는 기다리지 않고 잡자마자 드래그를 시작한다 */
  const handleHandlePointerDown = (
    kind: DragKind,
    id: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (readOnly || peekingRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    disarmLongPress();
    setSelectedId(id);
    beginDrag(kind, id, event.pointerId, event.clientX, event.clientY, false);
  };

  /** 지금 보이는 화면 중앙에 새 박스를 만들어 바로 입력할 수 있게 한다 */
  const handleAddBox = () => {
    if (readOnly) return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas || !ready) return;
    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    // 스테이지 뷰포트가 이미지의 어느 부분을 보여 주는지(이미지 자연 px)
    const visLeft = clamp(((stageRect.left - canvasRect.left) / canvasRect.width) * pageW, 0, pageW);
    const visRight = clamp(((stageRect.right - canvasRect.left) / canvasRect.width) * pageW, 0, pageW);
    const visTop = clamp(((stageRect.top - canvasRect.top) / canvasRect.height) * pageH, 0, pageH);
    const visBottom = clamp(((stageRect.bottom - canvasRect.top) / canvasRect.height) * pageH, 0, pageH);
    const visW = Math.max(visRight - visLeft, 0);
    const visH = Math.max(visBottom - visTop, 0);

    const width = Math.max(
      Math.min(minBoxW, pageW),
      Math.min(pageW * ADD_BOX_WIDTH_RATIO, visW > 0 ? visW * 0.86 : pageW, pageW),
    );
    const height = Math.max(
      Math.min(minBoxH, pageH),
      Math.min(pageH * ADD_BOX_HEIGHT_RATIO, visH > 0 ? visH * 0.3 : pageH, pageH),
    );
    const centerX = visW > 0 ? (visLeft + visRight) / 2 : pageW / 2;
    const centerY = visH > 0 ? (visTop + visBottom) / 2 : pageH / 2;
    const x = clamp(centerX - width / 2, 0, Math.max(0, pageW - width));
    const y = clamp(centerY - height / 2, 0, Math.max(0, pageH - height));

    addedSeqRef.current += 1;
    const id = `added-${Date.now().toString(36)}-${addedSeqRef.current}`;
    onAddBox({
      id,
      text: '',
      bbox: { x: round1(x), y: round1(y), width: round1(width), height: round1(height) },
      fontScale: 1,
      edited: true,
    });
    setSelectedId(id);
    pendingFocusIdRef.current = id;
  };

  const selectedBox = useMemo(
    () => (selectedId ? boxes.find((box) => box.id === selectedId) ?? null : null),
    [boxes, selectedId],
  );

  /**
   * `A−` · `A+` — 글씨 크기와 **박스 높이**를 같은 비율로 함께 바꿔요.
   *
   * 박스 높이(`bbox.height`)가 글씨 크기의 기준이고, `fontScale` 은 인식한 원래 높이 대비
   * 지금 높이의 비율(표시 퍼센트)이다. 글자 크기는 `지금 높이 / fontScale`(원래 높이)에서
   * 자동 크기를 구한 뒤 `fontScale` 을 한 번만 곱해 — 높이와 fontScale 을 이중으로 곱하는
   * 제곱 폭주 없이 둘이 항상 같은 비율로 움직인다.
   * `x` · `width` 는 그대로 두고, **세로 가운데 `centerY = y + height / 2` 를 고정**한 채
   * 높이를 키우거나 줄인다 — 키울 때는 위·아래로 대칭으로 커지고 줄일 때도 위쪽으로 쏠리지
   * 않는다. 페이지 위·아래 경계에 닿을 때만 `y` 를 안쪽으로 밀어 넣는다(clamp). 모서리 손잡이로
   * 높이를 수동 조절한 뒤에도 현재 `height / fontScale` 비율을 기준으로 자연스럽게 이어진다.
   */
  const changeFontScale = (delta: number) => {
    if (!selectedBox || readOnly) return;
    const currentScale = clamp(selectedBox.fontScale, MIN_FONT_SCALE, MAX_FONT_SCALE);
    const nextScale = clamp(
      Math.round((currentScale + delta) * 10) / 10,
      MIN_FONT_SCALE,
      MAX_FONT_SCALE,
    );
    if (nextScale === currentScale) return;
    const { height, y } = selectedBox.bbox;
    const baseHeight = height / currentScale;
    const centerY = y + height / 2;
    const nextHeight = clamp(round1(baseHeight * nextScale), Math.min(minBoxH, pageH), pageH);
    const nextY = clamp(round1(centerY - nextHeight / 2), 0, Math.max(0, pageH - nextHeight));
    onChangeBox(selectedBox.id, {
      fontScale: nextScale,
      bbox: { ...selectedBox.bbox, y: nextY, height: nextHeight },
    });
  };

  const handleDeleteSelected = () => {
    if (!selectedBox || readOnly) return;
    const id = selectedBox.id;
    disarmLongPress();
    onDeleteBox(id);
    setSelectedId(null);
  };

  /**
   * 스테이지의 빈 곳(배경 이미지 · 박스 바깥 여백)을 클릭·탭하면 선택을 풀고 입력칸 포커스도 뺀다.
   * - 박스 · 손잡이 · 컨트롤 바 · 버튼 · 입력칸 위의 클릭은 그대로 둔다.
   * - `원문 보기`(peek) 중에는 절대 풀지 않는다(누르는 동안 박스는 pointer-events-none 이라
   *   빈 곳으로 보이지만 선택 · 커서를 유지해야 한다).
   * - 핀치 줌 · 드래그 직후의 따라오는 클릭은 `suppressClickUntilRef` 로 걸러 선택을 유지한다.
   */
  const handleStageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (peekingRef.current || pinchRef.current || dragStateRef.current) return;
    if (Date.now() < suppressClickUntilRef.current) return;
    // 누름이 박스 · 버튼 위에서 시작됐는데 그 사이 컨트롤 바가 생겨 손 뗀 자리가 배경으로 밀린 클릭 — 선택 유지
    const down = pointerDownOnBoxRef.current;
    pointerDownOnBoxRef.current = null;
    if (down && down.onBox && Date.now() - down.at < 1500) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        '[data-testid="ocr-overlay-box-wrap"], [data-testid="ocr-overlay-box"], [data-testid="ocr-overlay-drag-handle"], [data-testid="ocr-overlay-resize-handle"], [data-testid="ocr-overlay-controls"], button, input',
      )
    ) {
      return;
    }
    disarmLongPress();
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.dataset.boxId) {
      active.blur();
    }
    if (selectedId !== null) setSelectedId(null);
  };

  return (
    <div
      data-testid="ocr-overlay-editor"
      data-zoom={Math.round(zoom)}
      data-peeking={peeking ? 'true' : 'false'}
      data-selected-box={selectedId ?? ''}
      data-dragging-box={dragState?.id ?? ''}
      data-drag-kind={dragState?.kind ?? ''}
      className="flex min-h-0 flex-1 flex-col"
    >
      {/* 도구 막대: 확대 − 400% + · 박스 추가 · 사용법 · 원문 보기(누르고 있는 동안만) */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pt-2 sm:px-4">
        <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 shadow-sm">
          <button
            type="button"
            data-testid="ocr-overlay-zoom-out"
            aria-label={t('ocr.overlay.zoomOut')}
            disabled={zoom <= MIN_ZOOM}
            onMouseDown={(event) => event.preventDefault()}
            onClick={zoomOutToStep}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-reset"
            aria-label={t('ocr.overlay.zoomReset')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeZoomTo(DEFAULT_ZOOM)}
            className="min-w-[54px] rounded-full px-1 text-center text-[12px] font-bold tabular-nums text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
          >
            {Math.round(zoom)}%
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-in"
            aria-label={t('ocr.overlay.zoomIn')}
            disabled={zoom >= MAX_ZOOM}
            onMouseDown={(event) => event.preventDefault()}
            onClick={zoomInToStep}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          data-testid="ocr-overlay-add-box"
          aria-label={t('ocr.overlay.addBox')}
          title={t('ocr.overlay.addBox')}
          disabled={readOnly}
          onMouseDown={(event) => event.preventDefault()}
          onClick={handleAddBox}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 text-[12px] font-bold text-blue-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden />
          {t('ocr.overlay.addBoxShort')}
        </button>
        <button
          type="button"
          data-testid="ocr-overlay-help"
          aria-label={t('ocr.overlay.helpAria')}
          title={t('ocr.overlay.helpAria')}
          onClick={onOpenHelp}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 active:scale-95"
        >
          <CircleHelp className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          data-testid="ocr-overlay-peek"
          data-peeking={peeking ? 'true' : 'false'}
          aria-label={t('ocr.overlay.peekAria')}
          aria-pressed={peeking}
          // 포커스를 input 에서 빼앗지 않는다(커서 · 선택 유지). 길게 눌러도 선택/메뉴가 뜨지 않게 한다.
          onPointerDown={(event) => {
            event.preventDefault();
            startPeek();
          }}
          onPointerUp={endPeek}
          onPointerCancel={endPeek}
          onPointerLeave={endPeek}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
              event.preventDefault();
              startPeek();
            }
          }}
          onKeyUp={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.preventDefault();
              endPeek();
            }
          }}
          onBlur={endPeek}
          className={cn(
            'ml-auto inline-flex h-9 shrink-0 touch-none select-none items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold transition-colors active:scale-95',
            peeking
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-600 shadow-sm hover:border-slate-300 hover:bg-slate-50',
          )}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t('ocr.overlay.peek')}
        </button>
      </div>

      {/* 선택한 박스 컨트롤 바: 글씨 크기 A− · A+ · 삭제 */}
      {selectedBox && !readOnly && (
        <div
          data-testid="ocr-overlay-controls"
          role="toolbar"
          aria-label={t('ocr.overlay.controlsAria')}
          className="mx-3 mt-1.5 flex shrink-0 items-center gap-1 self-start rounded-full border border-blue-200 bg-blue-50/80 py-0.5 pl-3 pr-1 sm:mx-4"
        >
          <span className="mr-0.5 text-[11px] font-bold text-blue-700" aria-hidden>
            {t('ocr.overlay.fontLabel')}
          </span>
          <button
            type="button"
            data-testid="ocr-overlay-font-dec"
            aria-label={t('ocr.overlay.fontDec')}
            title={t('ocr.overlay.fontDec')}
            disabled={readOnly || selectedBox.fontScale <= MIN_FONT_SCALE}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeFontScale(-FONT_SCALE_STEP)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-extrabold text-slate-700 transition-colors hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span aria-hidden>A−</span>
          </button>
          <span
            data-testid="ocr-overlay-font-value"
            aria-live="polite"
            className="min-w-[44px] text-center text-[12px] font-bold tabular-nums text-slate-700"
          >
            {Math.round(selectedBox.fontScale * 100)}%
          </span>
          <button
            type="button"
            data-testid="ocr-overlay-font-inc"
            aria-label={t('ocr.overlay.fontInc')}
            title={t('ocr.overlay.fontInc')}
            disabled={readOnly || selectedBox.fontScale >= MAX_FONT_SCALE}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeFontScale(FONT_SCALE_STEP)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-extrabold text-slate-700 transition-colors hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span aria-hidden>A+</span>
          </button>
          <span className="mx-0.5 h-5 w-px bg-blue-200" aria-hidden />
          <button
            type="button"
            data-testid="ocr-overlay-box-delete"
            aria-label={t('ocr.overlay.deleteBox')}
            title={t('ocr.overlay.deleteBox')}
            disabled={readOnly}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleDeleteSelected}
            className="flex h-8 w-8 items-center justify-center rounded-full text-rose-600 transition-colors hover:bg-rose-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      <p
        data-testid="ocr-overlay-helper"
        className="shrink-0 px-3 pt-1.5 text-[11px] font-medium leading-snug text-slate-500 sm:px-4 sm:text-[11.5px]"
      >
        {t('ocr.overlay.helper')}
      </p>

      {/* 스크롤 가능한 무대 — 이미지 + 흰색 줄 박스 */}
      <div
        ref={stageRef}
        data-testid="ocr-overlay-stage"
        onPointerDown={(event) => {
          const target = event.target;
          pointerDownOnBoxRef.current = {
            onBox:
              target instanceof Element &&
              Boolean(
                target.closest(
                  '[data-testid="ocr-overlay-box-wrap"], [data-testid="ocr-overlay-box"], [data-testid="ocr-overlay-drag-handle"], [data-testid="ocr-overlay-resize-handle"], [data-testid="ocr-overlay-controls"], button, input',
                ),
              ),
            at: Date.now(),
          };
        }}
        onClick={handleStageClick}
        // 한 손가락 스크롤은 그대로 두고, 두 손가락 핀치는 편집기가 가로채 배율을 바꾼다.
        // 이동 모드일 때만 touch-action: none 으로 스크롤을 잠근다.
        style={{ touchAction: dragState ? 'none' : 'pan-x pan-y' }}
        className="relative mx-2 mt-2 mb-2 min-h-[170px] flex-1 overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-slate-200/70 sm:mx-3 sm:mt-2.5 sm:mb-3 sm:rounded-xl"
      >
        <div
          ref={canvasRef}
          data-testid="ocr-overlay-canvas"
          className="relative mx-auto"
          style={{ width: `${zoom}%` }}
        >
          <img
            ref={imgRef}
            data-testid="ocr-overlay-image"
            src={imageUrl}
            alt={t('ocr.overlay.imageAlt')}
            onLoad={() => setImgTick((tick) => tick + 1)}
            draggable={false}
            className="block h-auto w-full select-none"
          />
          {ready &&
            boxes.map((box, index) => {
              const { x, y, width, height } = box.bbox;
              const leftPct = clampRatio(x / pageW) * 100;
              const centerYPct = clampRatio((y + height / 2) / pageH) * 100;
              const rawWidthPct = Math.max(clampRatio(width / pageW) * 100, 1);
              const widthPct = Math.min(rawWidthPct, Math.max(100 - leftPct, 1));
              const heightPct = clampRatio(height / pageH) * 100;
              const boxPxHeight = height * scale;
              const boxPxWidth = width * scale;
              const text = box.text;
              // 원문 박스 높이와 가로 폭 둘 다에 맞춘 글자 크기 — 작은 글씨도 원문 크기 그대로,
              // 긴 줄도 가로로 잘리지 않는다. A−·A+ 는 박스 높이 자체를 바꾸므로, 글씨 크기는
              // **지금 높이를 fontScale 로 나눈 원래 높이**에서 자동 크기를 구한 뒤 fontScale 을
              // 한 번만 곱한다 — 지금 높이에 또 곱하면 scale² 로 폭주한다.
              // · 높이 제한이 걸리는 박스: 0.78×높이 그대로(높이와 글씨가 1:1 비례)
              // · 가로 폭이 빠듯한 긴 줄: 폭에 맞춘 크기 × fontScale(글씨가 함께 커지고 줄바꿈 없음)
              const boxFontScale = clamp(box.fontScale, MIN_FONT_SCALE, MAX_FONT_SCALE);
              const baseBoxPxHeight = boxPxHeight / boxFontScale;
              const fontPx = Math.max(
                MIN_FONT_PX,
                Math.min(
                  MAX_SCALED_FONT_PX,
                  fitFontPx(text, baseBoxPxHeight, boxPxWidth, fontFamily) * boxFontScale,
                ),
              );
              const isEdited = box.edited;
              const isSelected = selectedId === box.id;
              const isDragging = dragState?.id === box.id;
              const dragHandleOutside = x * scale >= DRAG_HANDLE_OUTSIDE_PX;
              return (
                <div
                  key={box.id}
                  data-testid="ocr-overlay-box-wrap"
                  data-index={index}
                  data-box-id={box.id}
                  data-selected={isSelected ? 'true' : 'false'}
                  data-dragging={isDragging ? 'true' : 'false'}
                  data-drag-kind={isDragging ? dragState?.kind : undefined}
                  onPointerDown={(event) => handleBoxPointerDown(box, event)}
                  onContextMenu={(event) => event.preventDefault()}
                  className={cn(
                    'absolute hover:z-10 focus-within:z-20 [-webkit-touch-callout:none]',
                    isSelected && 'z-30',
                    isDragging && 'z-40 cursor-grabbing',
                    peeking && 'pointer-events-none',
                  )}
                  style={{
                    left: `${leftPct}%`,
                    top: `${centerYPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    transform: 'translateY(-50%)',
                    fontSize: `${fontPx}px`,
                    // 이동 모드에 들어간 뒤에만 이 박스에서 터치 스크롤을 막는다
                    touchAction: isDragging ? 'none' : undefined,
                    // 원문 보기 중에는 박스를 없애거나 잠그지 않고 투명도만 낮춘다 —
                    // input 은 그대로 살아 있어 포커스 · 커서 · 선택 위치가 유지된다.
                    opacity: peeking ? PEEK_BOX_OPACITY : 1,
                  }}
                >
                  <input
                    ref={(el) => {
                      if (el) inputRefs.current.set(box.id, el);
                      else inputRefs.current.delete(box.id);
                    }}
                    type="text"
                    data-testid="ocr-overlay-box"
                    data-index={index}
                    data-box-id={box.id}
                    data-edited={isEdited ? 'true' : 'false'}
                    value={text}
                    readOnly={readOnly}
                    onChange={(event) => {
                      onChangeText(box.id, event.target.value);
                      rememberFocus(box.id, event.currentTarget);
                    }}
                    onFocus={(event) => {
                      // 꾹 누르기 · 손잡이 드래그 직후의 포커스는 글자 편집을 시작하지 않는다
                      if (Date.now() < suppressClickUntilRef.current) {
                        event.currentTarget.blur();
                        return;
                      }
                      setSelectedId(box.id);
                      rememberFocus(box.id, event.currentTarget);
                    }}
                    onClick={(event) => {
                      if (Date.now() < suppressClickUntilRef.current) {
                        event.preventDefault();
                        event.stopPropagation();
                      }
                    }}
                    onKeyDown={(event) => {
                      // 한 줄 전용 입력칸 — 엔터로 줄을 나누거나 폼을 제출하지 않게 막는다
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                    onSelect={(event) => rememberFocus(box.id, event.currentTarget)}
                    onKeyUp={(event) => rememberFocus(box.id, event.currentTarget)}
                    onMouseUp={(event) => rememberFocus(box.id, event.currentTarget)}
                    onContextMenu={(event) => event.preventDefault()}
                    onBlur={() => {
                      // 원문 보기 때문에 흔들린 포커스는 기억을 지우지 않는다
                      if (!peekingRef.current && focusMemoRef.current?.boxId === box.id) {
                        focusMemoRef.current = null;
                      }
                    }}
                    aria-label={t('ocr.overlay.boxAria', { 0: index + 1 })}
                    spellCheck={false}
                    dir="auto"
                    className={cn(
                      'h-full w-full rounded-[2px] px-0.5 py-0 leading-none text-slate-900 outline-none',
                      // 길게 누를 때 Android 가 글자를 잡아 '모두 선택' 메뉴를 띄우지 않게 한다.
                      // 짧게 눌러 편집을 시작하면(focus) 평소처럼 글자 선택·커서 이동이 된다.
                      'select-none [-webkit-touch-callout:none] focus:select-text',
                      // 테두리는 상자 크기를 줄이지 않는 안쪽 그림자로 그어 박스를 bbox 에 1:1 로 맞춘다
                      'bg-white/[0.93] backdrop-blur-[1px]',
                      isEdited
                        ? 'shadow-[inset_0_0_0_1px_rgb(52,211,153)]'
                        : 'shadow-[inset_0_0_0_1px_rgba(147,197,253,0.85)]',
                      'hover:shadow-[inset_0_0_0_1px_rgb(96,165,250)] focus:bg-white focus:shadow-none focus:ring-2 focus:ring-blue-500',
                      isSelected && 'shadow-[inset_0_0_0_2px_rgb(37,99,235)]',
                      isDragging && 'cursor-grabbing shadow-[inset_0_0_0_2px_rgb(37,99,235)]',
                    )}
                  />
                  {isEdited && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -top-1 -right-1 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white"
                    />
                  )}
                  {isSelected && !peeking && !readOnly && (
                    <>
                      <button
                        type="button"
                        data-testid="ocr-overlay-drag-handle"
                        aria-label={t('ocr.overlay.dragHandle')}
                        title={t('ocr.overlay.dragHandle')}
                        onPointerDown={(event) => handleHandlePointerDown('move', box.id, event)}
                        onMouseDown={(event) => event.preventDefault()}
                        onContextMenu={(event) => event.preventDefault()}
                        className={cn(
                          'absolute top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 touch-none select-none items-center justify-center rounded-full border border-blue-300 bg-white text-blue-600 shadow-md transition-colors hover:bg-blue-50 active:cursor-grabbing active:scale-95',
                          'cursor-grab',
                          dragHandleOutside ? 'right-full mr-0.5' : 'left-0 -translate-x-1/2',
                        )}
                      >
                        <GripVertical className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <button
                        type="button"
                        data-testid="ocr-overlay-resize-handle"
                        aria-label={t('ocr.overlay.resizeHandle')}
                        title={t('ocr.overlay.resizeHandle')}
                        onPointerDown={(event) => handleHandlePointerDown('resize', box.id, event)}
                        onMouseDown={(event) => event.preventDefault()}
                        onContextMenu={(event) => event.preventDefault()}
                        className="absolute -right-2 -bottom-2 z-10 flex h-6 w-6 cursor-nwse-resize touch-none select-none items-center justify-center rounded-full border border-blue-300 bg-white text-blue-600 shadow-md transition-colors hover:bg-blue-50"
                      >
                        <MoveDiagonal2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
