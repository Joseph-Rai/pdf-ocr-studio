import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import type { OcrLine } from '../../../utils/ocr';

/**
 * 이미지 위 오버레이 텍스트 편집기.
 *
 * - 인식한 페이지의 실제 이미지를 그대로 보여 주고, 줄 단위 흰색 박스를 **원본 줄 위치 그대로**
 *   이미지 위에 겹쳐 그린다(자연 크기 대비 % 좌표).
 * - 기본 배율은 **4배(400%)** — 빽빽한 문서도 줄 박스가 실제 줄 높이 그대로 보일 만큼 커져서
 *   박스를 최소 높이로 늘리지 않고 **원본 `bbox` 에 1:1 로 밀착**시킨다(겹침 없음).
 * - 박스를 누르면 그 자리에서 바로 글자를 고친다 — 박스는 원본 줄 상자에 1:1 로 고정돼 있어
 *   글자를 고쳐도 줄 위치가 밀리지 않는다.
 * - `−` / `400%` / `+` 로 확대하고, **`원문 보기` 를 누르고 있는 동안에만** 텍스트 박스를
 *   투명하게 만들어 원본 글자와 바로 대조한다. 박스는 감추지 않고 투명도만 낮추며,
 *   버튼은 포커스를 빼앗지 않으므로 편집 중이던 박스의 커서와 선택 위치가 그대로 유지된다.
 */

const ZOOM_STEPS = [100, 150, 200, 300, 400] as const;
/** 기본 배율 — 4배(400%)에서 문서를 연다 */
const DEFAULT_ZOOM_INDEX = ZOOM_STEPS.length - 1;
/** 처음 열 때 첫 번째 줄이 화면 가장자리에 붙지 않도록 남기는 여백(px) */
const INITIAL_SCROLL_PADDING_PX = 16;
/** 원문 보기 중 텍스트 박스 불투명도 */
const PEEK_BOX_OPACITY = 0.08;
/** 글자 높이가 박스 높이에서 차지하는 비율 — 원문 줄 높이에 꼭 맞춘다 */
const FONT_HEIGHT_RATIO = 0.78;
/** 빽빽한 문서의 작은 글씨도 원문 높이 그대로 그릴 수 있게 하한을 낮춘다 */
const MIN_FONT_PX = 4;
/** 4배 확대에서 큰 제목 줄까지 원문 크기대로 그릴 수 있는 상한 */
const MAX_FONT_PX = 128;
/** 입력칸 좌우 여백(px-0.5 = 2px) — 가로 맞춤 계산에서 뺀다 */
const INPUT_PADDING_X_PX = 2;
/** 캤버스로 잰 너비와 입력칸이 실제로 그리는 너비의 미세 차이(약 1%)를 덮는 여유률 */
const WIDTH_FIT_SAFETY = 0.96;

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
): number {
  const heightLimit = Math.min(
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
  index: number;
  start: number;
  end: number;
  direction: SelectionDirection;
}

export interface OcrOverlayEditorProps {
  /** 편집할 페이지 이미지 (object URL) */
  imageUrl: string;
  /** 줄 단위 상자 — `text` 는 저장된 줄 텍스트, `bbox` 는 원본 이미지 픽셀 좌표 */
  boxes: OcrLine[];
  /** 인식 결과의 페이지 크기(px) — 이미지가 아직 로드되지 않았을 때만 대신 쓴다 */
  imageWidth: number;
  imageHeight: number;
  /** 박스마다 현재 입력값(수정 중인 초안 포함) */
  values: string[];
  /** 저장된 값과 달라진 박스 여부 — 고친 줄에 작은 표시를 남긴다 */
  edited: boolean[];
  onChange: (index: number, value: string) => void;
  readOnly?: boolean;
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
  values,
  edited,
  onChange,
  readOnly = false,
}: OcrOverlayEditorProps) {
  const { t } = useTranslation();
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const zoom = ZOOM_STEPS[zoomIndex];
  /** `원문 보기` 를 누르고 있는 동안만 true */
  const [peeking, setPeeking] = useState(false);
  const peekingRef = useRef(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  /** 마지막으로 포커스된 박스와 선택 범위 — 원문 보기가 끝나면 그대로 되돌린다 */
  const focusMemoRef = useRef<FocusMemo | null>(null);
  /** 확대/축소 직전에 보던 화면 중심 비율 — 배율이 바뀌어도 같은 곳을 본다 */
  const scrollAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const didInitialScrollRef = useRef(false);
  const [natural, setNatural] = useState({ w: imageWidth, h: imageHeight });
  /** 화면에 실제로 그려진 이미지 너비(px) — 박스 글자 크기를 박스 높이에 맞추는 데 쓴다 */
  const [displayWidth, setDisplayWidth] = useState(0);
  /** 입력칸이 물려받는 글꼴 스택 — 글자 너비를 잴 때 같은 글꼴로 잰다 */
  const [fontFamily, setFontFamily] = useState('sans-serif');
  /** 이미지 로드 완료를 알리는 값 — 자연 크기를 다시 잰다 */
  const [imgTick, setImgTick] = useState(0);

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

  /** 박스에 포커스가 들어오거나 선택 범위가 바뀔 때마다 기억한다 */
  const rememberFocus = useCallback((index: number, el: HTMLInputElement) => {
    focusMemoRef.current = {
      index,
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
      direction: (el.selectionDirection ?? 'none') as SelectionDirection,
    };
  }, []);

  /** 지금 포커스된 박스가 있으면 그 위치와 선택 범위를 기억한다 */
  const captureFocus = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement) {
      const index = Number(active.dataset.index);
      if (Number.isInteger(index) && inputRefs.current[index] === active) {
        rememberFocus(index, active);
      }
    }
  }, [rememberFocus]);

  /** 원문 보기 전에 포커스돼 있던 박스로 커서(포커스 + 선택 위치)를 되돌린다 */
  const restoreFocus = useCallback(() => {
    const memo = focusMemoRef.current;
    if (!memo) return;
    const apply = () => {
      const el = inputRefs.current[memo.index];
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

  /** 배율을 바꾸기 전에 지금 보던 화면 중심을 기억해 둔다 */
  const changeZoom = (nextIndex: number) => {
    const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, nextIndex));
    if (next === zoomIndex) return;
    const stage = stageRef.current;
    if (stage) {
      scrollAnchorRef.current = {
        x: (stage.scrollLeft + stage.clientWidth / 2) / Math.max(stage.scrollWidth, 1),
        y: (stage.scrollTop + stage.clientHeight / 2) / Math.max(stage.scrollHeight, 1),
      };
    }
    setZoomIndex(next);
  };

  // 배율이 바뀌면 기억해 둔 화면 중심으로 스크롤을 옮긴다
  useEffect(() => {
    const anchor = scrollAnchorRef.current;
    const stage = stageRef.current;
    if (!anchor || !stage) return;
    scrollAnchorRef.current = null;
    stage.scrollLeft = Math.max(0, anchor.x * stage.scrollWidth - stage.clientWidth / 2);
    stage.scrollTop = Math.max(0, anchor.y * stage.scrollHeight - stage.clientHeight / 2);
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

  return (
    <div
      data-testid="ocr-overlay-editor"
      data-zoom={zoom}
      data-peeking={peeking ? 'true' : 'false'}
      className="flex min-h-0 flex-1 flex-col"
    >
      {/* 도구 막대: 확대 − 400% + · 원문 보기(누르고 있는 동안만) */}
      <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2 sm:px-4">
        <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 shadow-sm">
          <button
            type="button"
            data-testid="ocr-overlay-zoom-out"
            aria-label={t('ocr.overlay.zoomOut')}
            disabled={zoomIndex === 0}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeZoom(zoomIndex - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-reset"
            aria-label={t('ocr.overlay.zoomReset')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeZoom(DEFAULT_ZOOM_INDEX)}
            className="min-w-[54px] rounded-full px-1 text-center text-[12px] font-bold tabular-nums text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
          >
            {zoom}%
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-in"
            aria-label={t('ocr.overlay.zoomIn')}
            disabled={zoomIndex === ZOOM_STEPS.length - 1}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => changeZoom(zoomIndex + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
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
              const text = values[index] ?? '';
              // 원문 박스 높이와 가로 폭 둘 다에 맞춘 글자 크기 — 작은 글씨도 원문 크기 그대로,
              // 긴 줄도 가로로 잘리지 않는다.
              const fontPx = fitFontPx(text, boxPxHeight, boxPxWidth, fontFamily);
              const isEdited = Boolean(edited[index]);
              return (
                <div
                  key={index}
                  data-testid="ocr-overlay-box-wrap"
                  data-index={index}
                  className={cn(
                    'absolute hover:z-10 focus-within:z-20',
                    peeking && 'pointer-events-none',
                  )}
                  style={{
                    left: `${leftPct}%`,
                    top: `${centerYPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    transform: 'translateY(-50%)',
                    fontSize: `${fontPx}px`,
                    // 원문 보기 중에는 박스를 없애거나 잠그지 않고 투명도만 낮춘다 —
                    // input 은 그대로 살아 있어 포커스 · 커서 · 선택 위치가 유지된다.
                    opacity: peeking ? PEEK_BOX_OPACITY : 1,
                  }}
                >
                  <input
                    ref={(el) => {
                      inputRefs.current[index] = el;
                    }}
                    type="text"
                    data-testid="ocr-overlay-box"
                    data-index={index}
                    data-edited={isEdited ? 'true' : 'false'}
                    value={text}
                    readOnly={readOnly}
                    onChange={(event) => {
                      onChange(index, event.target.value);
                      rememberFocus(index, event.currentTarget);
                    }}
                    onFocus={(event) => rememberFocus(index, event.currentTarget)}
                    onKeyDown={(event) => {
                      // 한 줄 전용 입력칸 — 엔터로 줄을 나누거나 폼을 제출하지 않게 막는다
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                    onSelect={(event) => rememberFocus(index, event.currentTarget)}
                    onKeyUp={(event) => rememberFocus(index, event.currentTarget)}
                    onMouseUp={(event) => rememberFocus(index, event.currentTarget)}
                    onBlur={() => {
                      // 원문 보기 때문에 흔들린 포커스는 기억을 지우지 않는다
                      if (!peekingRef.current && focusMemoRef.current?.index === index) {
                        focusMemoRef.current = null;
                      }
                    }}
                    aria-label={t('ocr.overlay.boxAria', { 0: index + 1 })}
                    spellCheck={false}
                    dir="auto"
                    className={cn(
                      'h-full w-full rounded-[2px] px-0.5 py-0 leading-none text-slate-900 outline-none',
                      // 테두리는 상자 크기를 줄이지 않는 안쪽 그림자로 그어 박스를 bbox 에 1:1 로 맞춘다
                      'bg-white/[0.93] backdrop-blur-[1px]',
                      isEdited
                        ? 'shadow-[inset_0_0_0_1px_rgb(52,211,153)]'
                        : 'shadow-[inset_0_0_0_1px_rgba(147,197,253,0.85)]',
                      'hover:shadow-[inset_0_0_0_1px_rgb(96,165,250)] focus:bg-white focus:shadow-none focus:ring-2 focus:ring-blue-500',
                    )}
                  />
                  {isEdited && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -top-1 -right-1 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white"
                    />
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
