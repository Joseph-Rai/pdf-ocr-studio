import type { ReactNode } from 'react';
import { ArrowRight, Check, Info, ScanText, Sparkles, ThumbsUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import type { OcrEngine } from '../../../store/usePdfWorkflowStore';

interface EngineCardTone {
  hover: string;
  icon: string;
  selectedCard: string;
  badge: string;
  link: string;
  fit: string;
}

const CARD_TONES: Record<OcrEngine, EngineCardTone> = {
  free: {
    hover: 'hover:border-emerald-300 hover:shadow-emerald-600/10',
    icon: 'bg-emerald-50 text-emerald-600 ring-emerald-100 group-hover:bg-emerald-600 group-hover:text-white',
    selectedCard: 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-lg shadow-emerald-600/10',
    badge: 'bg-emerald-600',
    link: 'text-emerald-700',
    fit: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  },
  google: {
    hover: 'hover:border-blue-300 hover:shadow-blue-600/10',
    icon: 'bg-blue-50 text-blue-600 ring-blue-100 group-hover:bg-blue-600 group-hover:text-white',
    selectedCard: 'border-blue-400 ring-2 ring-blue-400/50 shadow-lg shadow-blue-600/10',
    badge: 'bg-blue-600',
    link: 'text-blue-600',
    fit: 'bg-blue-50 text-blue-800 ring-blue-100',
  },
};

const ENGINE_PILL_KEYS: Record<OcrEngine, [string, string, string]> = {
  free: ['ocr.engine.free.pill1', 'ocr.engine.free.pill2', 'ocr.engine.free.pill3'],
  google: ['ocr.engine.google.pill1', 'ocr.engine.google.pill2', 'ocr.engine.google.pill3'],
};

export interface OcrEngineCardsProps {
  engine: OcrEngine | null;
  disabled?: boolean;
  onSelect: (engine: OcrEngine) => void;
}

/**
 * 텍스트 인식 방식 선택 — 첫 화면(작업 선택)의 큰 카드와 같은 결의 2단 카드.
 * - `무료 (기본 품질)`: API 키 없이 브라우저 안에서 인식 (대상 언어 선택)
 * - `Google API (고품질)`: 개인 API 키로 인쇄체 + 손글씨 인식
 * 카드는 항상 둘 다 보이고 선택한 쪽에 표시가 붙어, 한 번 눌러 바로 바꿀 수 있다.
 */
export default function OcrEngineCards({ engine, disabled = false, onSelect }: OcrEngineCardsProps) {
  const { t } = useTranslation();

  const items: Array<{
    key: OcrEngine;
    title: string;
    description: string;
    fit: string;
    multilang: string;
    multilangTone: string;
    icon: ReactNode;
  }> = [
    {
      key: 'free',
      title: t('ocr.engine.free.title'),
      description: t('ocr.engine.free.desc'),
      fit: t('ocr.engine.free.fit'),
      multilang: t('ocr.engine.free.multilang'),
      multilangTone: 'border-amber-200 bg-amber-50 text-amber-900',
      icon: <ScanText className="h-6 w-6 md:h-8 md:w-8" aria-hidden />,
    },
    {
      key: 'google',
      title: t('ocr.engine.google.title'),
      description: t('ocr.engine.google.desc'),
      fit: t('ocr.engine.google.fit'),
      multilang: t('ocr.engine.google.multilang'),
      multilangTone: 'border-blue-200 bg-blue-50 text-blue-900',
      icon: <Sparkles className="h-6 w-6 md:h-8 md:w-8" aria-hidden />,
    },
  ];

  return (
    <div
      data-testid="ocr-engine-cards"
      className="mt-4 grid grid-cols-1 gap-3.5 md:mt-6 md:grid-cols-2 md:gap-5"
    >
      {items.map((item) => {
        const selected = engine === item.key;
        const tone = CARD_TONES[item.key];
        return (
          <button
            key={item.key}
            type="button"
            data-testid={`ocr-engine-card-${item.key}`}
            data-selected={selected ? 'true' : 'false'}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onSelect(item.key)}
            className={cn(
              'group relative flex flex-col rounded-2xl border bg-white p-4 text-left shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-sm md:p-7',
              selected ? tone.selectedCard : 'border-slate-200',
              !selected && tone.hover,
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  'flex h-12 w-12 items-center justify-center rounded-2xl ring-1 transition-colors duration-200 md:h-16 md:w-16',
                  tone.icon,
                )}
              >
                {item.icon}
              </span>
              {selected && (
                <span
                  data-testid={`ocr-engine-card-${item.key}-selected`}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow-sm',
                    tone.badge,
                  )}
                >
                  <Check className="h-3 w-3" strokeWidth={3.5} aria-hidden />
                  {t('ocr.engine.card.selected')}
                </span>
              )}
            </div>

            <div className="mt-3 md:mt-5">
              <h2 className="break-keep text-[25px] font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-[28px] md:text-[32px]">
                {item.title}
              </h2>
              <p className="mt-1.5 break-keep text-[13px] leading-snug text-slate-600 md:mt-2 md:text-[15px] md:leading-relaxed">
                {item.description}
              </p>
              <p
                data-testid={`ocr-engine-card-${item.key}-fit`}
                className={cn(
                  'mt-2 inline-flex items-start gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold leading-snug ring-1 break-keep md:mt-2.5 md:px-2.5 md:py-1.5 md:text-[12.5px]',
                  tone.fit,
                )}
              >
                <ThumbsUp className="mt-0.5 h-3.5 w-3.5 shrink-0 md:h-4 md:w-4" aria-hidden />
                <span className="min-w-0">{item.fit}</span>
              </p>
            </div>

            {/* 여러 언어가 섞인 문서(멀티 언어) 안내 — 무료 카드는 Google API 로 안내 */}
            <p
              data-testid={`ocr-engine-card-${item.key}-multilang`}
              className={cn(
                'mt-2.5 flex items-start gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold leading-snug break-keep md:mt-3 md:px-2.5 md:py-2 md:text-[12px]',
                item.multilangTone,
              )}
            >
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 md:h-4 md:w-4" aria-hidden />
              <span className="min-w-0">{item.multilang}</span>
            </p>

            <ul className="mt-3 flex flex-wrap gap-1.5 md:mt-4 md:gap-2">
              {ENGINE_PILL_KEYS[item.key].map((pillKey) => (
                <li
                  key={pillKey}
                  className="rounded-lg bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 ring-1 ring-slate-200/80 md:px-2.5 md:py-1 md:text-xs"
                >
                  {t(pillKey)}
                </li>
              ))}
            </ul>

            <span
              className={cn(
                'mt-3 inline-flex items-center gap-1 text-[14px] font-bold md:mt-5 md:text-base',
                tone.link,
              )}
            >
              {selected ? t('ocr.engine.card.selected') : t('ocr.engine.card.select')}
              <ArrowRight
                className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-1 md:h-5 md:w-5"
                aria-hidden
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}
