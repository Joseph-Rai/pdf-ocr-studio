import { Check, CheckCircle2, Download, FileSearch, Info, Languages, Plus, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import {
  LOCAL_OCR_MAX_SELECTED,
  localOcrLangLabel,
  localOcrLangSizeMb,
  localOcrLangsLabel,
  type LocalOcrLangCode,
} from '../../../utils/localOcrLanguages';

export interface LocalOcrPanelProps {
  /** 선택한 대상 언어 (1~2개) */
  langs: readonly LocalOcrLangCode[];
  /** 체크카드로 보여 줄 언어 목록 — 처음엔 한국어 · 영어, `+ 언어 추가` 로 덧붙인다. */
  cards: readonly LocalOcrLangCode[];
  onToggleLang: (code: LocalOcrLangCode) => void;
  onOpenPicker: () => void;
  /**
   * 선택한 언어별 데이터가 이미 기기에 저장돼 있는지.
   * `null` = 확인 중, `false` = 처음 내려받아야 함(안내 표시), `true` = 저장된 데이터 사용.
   */
  langReady: Record<string, boolean> | null;
  /** 방금 막힌 선택의 이유 — `max`: 이미 2개 선택됨, `min`: 마지막 1개는 해제 불가 */
  notice: 'max' | 'min' | null;
}

/**
 * 무료(기본 품질) 텍스트 인식 설정 패널.
 * - 앱 UI 언어와 별개인 **인식 대상 언어** 체크카드(처음엔 한국어 · 영어 + `+ 언어 추가`)
 * - 카드를 눌러 최대 2개까지 함께 선택 (이미 2개면 나머지 카드는 흐려지고, 탭하면 안내)
 * - `+ 언어 추가` → 하단 시트(`LanguagePickerSheet`)에서 전체 언어를 골라 카드로 추가
 * - 처음 쓰는 언어일 때만 보이는 1회 다운로드 안내
 * - 브라우저 안에서만 처리된다는 안내 + Searchable PDF 안내
 */
export default function LocalOcrPanel({
  langs,
  cards,
  onToggleLang,
  onOpenPicker,
  langReady,
  notice,
}: LocalOcrPanelProps) {
  const { t } = useTranslation();
  const full = langs.length >= LOCAL_OCR_MAX_SELECTED;

  /** 아직 기기에 없는 선택 언어 — 처음 한 번만 내려받는다는 안내를 보여 준다. */
  const missing = langReady ? langs.filter((code) => langReady[code] === false) : [];
  const allReady = Boolean(langReady) && missing.length === 0;

  return (
    <section
      data-testid="ocr-local-panel"
      className="scroll-mt-32 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-7"
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
          <Languages className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-800 md:text-base">
            {t('ocr.local.title')}
          </h2>
          <p className="mt-0.5 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
            {t('ocr.local.desc')}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="break-keep text-[11.5px] font-semibold text-slate-500" data-testid="ocr-local-lang-limit">
          {t('ocr.local.limitHint')}
        </p>
        <span
          data-testid="ocr-local-lang-count"
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums',
            full ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600',
          )}
        >
          {langs.length} / {LOCAL_OCR_MAX_SELECTED}
        </span>
      </div>

      {/* 대상 언어 체크카드 + `+ 언어 추가` — 앱 UI 언어와 별개 */}
      <div
        role="group"
        aria-label={t('ocr.local.title')}
        data-testid="ocr-local-lang-group"
        className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4"
      >
        {cards.map((code) => {
          const selected = langs.includes(code);
          const dimmed = !selected && full;
          const label = localOcrLangLabel(code, t);
          return (
            <button
              key={code}
              type="button"
              data-testid={`ocr-local-lang-${code}`}
              data-selected={selected ? 'true' : 'false'}
              data-state={selected ? 'selected' : dimmed ? 'dimmed' : 'idle'}
              aria-pressed={selected}
              title={label}
              onClick={() => onToggleLang(code)}
              className={cn(
                'inline-flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 md:text-sm',
                selected
                  ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm ring-2 ring-blue-500/20'
                  : dimmed
                    ? 'border-slate-200 bg-slate-50 text-slate-400 opacity-60'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50',
              )}
            >
              {selected && <Check className="h-4 w-4 shrink-0 text-blue-600" strokeWidth={3} aria-hidden />}
              <span className="truncate">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          data-testid="ocr-lang-add"
          aria-label={t('ocr.local.addLang')}
          onClick={onOpenPicker}
          className="inline-flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold text-slate-600 transition-colors hover:border-blue-400 hover:bg-blue-50/50 hover:text-blue-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 md:text-sm"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden />
          <span className="truncate">{t('ocr.local.addLang')}</span>
        </button>
      </div>

      {/* 선택이 막혔을 때의 가벼운 안내 */}
      {notice && (
        <p
          data-testid="ocr-lang-notice"
          data-reason={notice}
          role="status"
          aria-live="polite"
          className="mt-2 flex items-start gap-1.5 break-keep rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-relaxed text-amber-900"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0">
            {notice === 'max' ? t('ocr.local.limitNotice') : t('ocr.local.minNotice')}
          </span>
        </p>
      )}

      {/* 처음 쓰는 언어일 때만 보이는 1회 다운로드 안내 */}
      {missing.length > 0 && (
        <div data-testid="ocr-local-download-note" className="mt-3 space-y-2">
          {missing.map((code) => (
            <p
              key={code}
              data-testid={`ocr-local-download-note-${code}`}
              className="flex items-start gap-2 break-keep rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-700 md:text-[13px]"
            >
              <Download className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
              <span className="min-w-0">
                {t('ocr.local.downloadNote', {
                  0: localOcrLangLabel(code, t),
                  1: `${localOcrLangSizeMb(code)}MB`,
                })}
              </span>
            </p>
          ))}
        </div>
      )}
      {allReady && (
        <p
          data-testid="ocr-local-cached-note"
          className="mt-3 flex items-start gap-2 break-keep text-[12px] leading-relaxed text-emerald-700 md:text-[13px]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          <span className="min-w-0">{t('ocr.local.cachedNote', { 0: localOcrLangsLabel(langs, t) })}</span>
        </p>
      )}

      <p className="mt-3 flex items-start gap-1.5 break-keep text-[11px] leading-relaxed text-slate-500 md:text-xs">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
        <span className="min-w-0">{t('ocr.local.privacy')}</span>
      </p>

      {/* Searchable PDF 안내 */}
      <div className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 md:mt-5 md:p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200">
          <FileSearch className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
            {t('ocr.settings.searchableTitle')}
          </p>
          <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
            {t('ocr.settings.searchableDesc')}
          </p>
          <p className="mt-1.5 break-keep text-[11px] leading-relaxed text-slate-400">
            {t('ocr.local.freeNote')}
          </p>
        </div>
      </div>
    </section>
  );
}
