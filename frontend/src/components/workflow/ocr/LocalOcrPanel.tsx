import { Check, CheckCircle2, Download, FileSearch, Languages, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import {
  LOCAL_OCR_LANGUAGES,
  LOCAL_OCR_LANG_LABEL_KEYS,
  localOcrLangSizeMb,
  type LocalOcrLangCode,
} from '../../../utils/localOcrLanguages';

export interface LocalOcrPanelProps {
  lang: LocalOcrLangCode;
  onLangChange: (lang: LocalOcrLangCode) => void;
  /**
   * 선택한 언어 데이터가 이미 기기에 저장돼 있는지.
   * `null` = 확인 중, `false` = 처음 내려받아야 함(안내 표시), `true` = 저장된 데이터 사용.
   */
  langReady: boolean | null;
}

/**
 * 무료(기본 품질) 텍스트 인식 설정 패널.
 * - 앱 UI 언어와 별개인 **인식 대상 언어** 선택기(7개 언어)
 * - 처음 쓰는 언어일 때만 보이는 1회 다운로드 안내
 * - 브라우저 안에서만 처리된다는 안내 + Searchable PDF 안내
 */
export default function LocalOcrPanel({ lang, onLangChange, langReady }: LocalOcrPanelProps) {
  const { t } = useTranslation();
  const langLabel = t(LOCAL_OCR_LANG_LABEL_KEYS[lang]);
  const sizeMb = localOcrLangSizeMb(lang);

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

      {/* 대상 언어 선택기 — 앱 UI 언어와 별개 */}
      <div
        role="group"
        aria-label={t('ocr.local.title')}
        data-testid="ocr-local-lang-group"
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4"
      >
        {LOCAL_OCR_LANGUAGES.map((code) => {
          const selected = code === lang;
          return (
            <button
              key={code}
              type="button"
              data-testid={`ocr-local-lang-${code}`}
              data-selected={selected ? 'true' : 'false'}
              aria-pressed={selected}
              onClick={() => onLangChange(code)}
              className={cn(
                'inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[13px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 md:text-sm',
                selected
                  ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50',
              )}
            >
              {selected && <Check className="h-4 w-4 shrink-0 text-blue-600" strokeWidth={3} aria-hidden />}
              <span className="truncate">{t(LOCAL_OCR_LANG_LABEL_KEYS[code])}</span>
            </button>
          );
        })}
      </div>

      {/* 처음 쓰는 언어일 때만 보이는 1회 다운로드 안내 */}
      {langReady === false && (
        <p
          data-testid="ocr-local-download-note"
          className="mt-3 flex items-start gap-2 break-keep rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-700 md:text-[13px]"
        >
          <Download className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
          <span className="min-w-0">
            {t('ocr.local.downloadNote', { 0: langLabel, 1: `${sizeMb}MB` })}
          </span>
        </p>
      )}
      {langReady === true && (
        <p
          data-testid="ocr-local-cached-note"
          className="mt-3 flex items-start gap-2 break-keep text-[12px] leading-relaxed text-emerald-700 md:text-[13px]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          <span className="min-w-0">{t('ocr.local.cachedNote', { 0: langLabel })}</span>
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
