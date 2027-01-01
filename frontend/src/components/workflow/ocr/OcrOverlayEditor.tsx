import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import type { OcrLine } from '../../../utils/ocr';

/**
 * 이미지 위 오버레이 텍스트 편집기.
 *
 * - 인식한 페이지의 실제 이미지를 그대로 보여 주고, 줄 단위 흰색 박스를 **원본 줄 위치 그대로**
 *   이미지 위에 겹쳐 그린다(자연 크기 대비 % 좌표).
 * - 박스를 누르면 그 자리에서 바로 글자를 고친다 — 박스는 원본 줄 상자에 1:1 로 고정돼 있어
 *   글자를 고쳐도 줄 위치가 밀리지 않는다.
 * - `−` / `100%` / `+` 로 확대하고, 눈 아이콘으로 박스를 숨겨 원본 글자와 바로 대조한다.
 * - 작은 글자도 손가락으로 누를 수 있게 박스마다 최소 높이를 두고, 글자 크기는 박스 높이에 맞춘다.
 */

const ZOOM_STEPS = [100, 125, 150, 200, 250] as const;
/** 작은 글자줄도 손가락으로 누를 수 있게 하는 최소 박스 높이(px) */
const MIN_BOX_HEIGHT_PX = 20;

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
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = ZOOM_STEPS[zoomIndex];
  const [boxesHidden, setBoxesHidden] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState({ w: imageWidth, h: imageHeight });
  /** 화면에 실제로 그려진 이미지 너비(px) — 박스 글자 크기를 박스 높이에 맞추는 데 쓴다 */
  const [displayWidth, setDisplayWidth] = useState(0);
  /** 이미지 로드 완료를 알리는 값 — 자연 크기를 다시 잰다 */
  const [imgTick, setImgTick] = useState(0);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const measure = () => {
      setDisplayWidth(img.getBoundingClientRect().width);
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

  return (
    <div data-testid="ocr-overlay-editor" className="flex min-h-0 flex-1 flex-col">
      {/* 도구 막대: 확대 − 100% + · 박스 숨기기/보기 */}
      <div className="flex items-center gap-1.5 px-4 pt-3 sm:px-5">
        <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 shadow-sm">
          <button
            type="button"
            data-testid="ocr-overlay-zoom-out"
            aria-label={t('ocr.overlay.zoomOut')}
            disabled={zoomIndex === 0}
            onClick={() => setZoomIndex((index) => Math.max(0, index - 1))}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-reset"
            aria-label={t('ocr.overlay.zoomReset')}
            onClick={() => setZoomIndex(0)}
            className="min-w-[54px] rounded-full px-1 text-center text-[12px] font-bold tabular-nums text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
          >
            {zoom}%
          </button>
          <button
            type="button"
            data-testid="ocr-overlay-zoom-in"
            aria-label={t('ocr.overlay.zoomIn')}
            disabled={zoomIndex === ZOOM_STEPS.length - 1}
            onClick={() => setZoomIndex((index) => Math.min(ZOOM_STEPS.length - 1, index + 1))}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          data-testid="ocr-overlay-toggle-boxes"
          aria-pressed={boxesHidden}
          onClick={() => setBoxesHidden((value) => !value)}
          className={cn(
            'ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold transition-all active:scale-95',
            boxesHidden
              ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
              : 'border-slate-200 bg-white text-slate-600 shadow-sm hover:border-slate-300 hover:bg-slate-50',
          )}
        >
          {boxesHidden ? (
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
          ) : (
            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
          )}
          {boxesHidden ? t('ocr.overlay.boxesShow') : t('ocr.overlay.boxesHide')}
        </button>
      </div>

      <p
        data-testid="ocr-overlay-helper"
        className="px-4 pt-2 text-[11.5px] font-medium leading-relaxed text-slate-500 sm:px-5"
      >
        {t('ocr.overlay.helper')}
      </p>

      {/* 스크롤 가능한 무대 — 이미지 + 흰색 줄 박스 */}
      <div
        data-testid="ocr-overlay-stage"
        className="relative mx-4 mt-2.5 mb-3 min-h-[170px] flex-1 overflow-auto overscroll-contain rounded-xl border border-slate-200 bg-slate-200/70 sm:mx-5"
      >
        <div data-testid="ocr-overlay-canvas" className="relative mx-auto" style={{ width: `${zoom}%` }}>
          <img
            ref={imgRef}
            src={imageUrl}
            alt={t('ocr.overlay.imageAlt')}
            onLoad={() => setImgTick((tick) => tick + 1)}
            draggable={false}
            className="block h-auto w-full select-none"
          />
          {!boxesHidden &&
            ready &&
            boxes.map((box, index) => {
              const { x, y, width, height } = box.bbox;
              const leftPct = clampRatio(x / pageW) * 100;
              const centerYPct = clampRatio((y + height / 2) / pageH) * 100;
              const rawWidthPct = Math.max(clampRatio(width / pageW) * 100, 1);
              const widthPct = Math.min(rawWidthPct, Math.max(100 - leftPct, 1));
              const heightPct = clampRatio(height / pageH) * 100;
              const boxPxHeight = height * scale;
              const fontPx = Math.max(8, Math.min(30, boxPxHeight > 0 ? boxPxHeight * 0.66 : 12));
              const isEdited = Boolean(edited[index]);
              return (
                <div
                  key={index}
                  data-testid="ocr-overlay-box-wrap"
                  data-index={index}
                  className="absolute hover:z-10 focus-within:z-20"
                  style={{
                    left: `${leftPct}%`,
                    top: `${centerYPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    minHeight: MIN_BOX_HEIGHT_PX,
                    transform: 'translateY(-50%)',
                    fontSize: `${fontPx}px`,
                  }}
                >
                  <input
                    type="text"
                    data-testid="ocr-overlay-box"
                    data-index={index}
                    data-edited={isEdited ? 'true' : 'false'}
                    value={values[index] ?? ''}
                    readOnly={readOnly}
                    onChange={(event) => onChange(index, event.target.value)}
                    aria-label={t('ocr.overlay.boxAria', { 0: index + 1 })}
                    spellCheck={false}
                    dir="auto"
                    className={cn(
                      'h-full w-full rounded-[3px] border px-1 py-0 leading-none text-slate-900 outline-none transition-shadow',
                      'bg-white/[0.93] backdrop-blur-[1px]',
                      isEdited
                        ? 'border-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,0.35)]'
                        : 'border-blue-300/80 shadow-sm',
                      'hover:border-blue-400 focus:border-transparent focus:bg-white focus:ring-2 focus:ring-blue-500',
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
