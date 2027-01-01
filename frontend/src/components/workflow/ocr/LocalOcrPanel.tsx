import { FileSearch, Languages, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LocalOcrLangCode } from '../../../utils/localOcrLanguages';
import OcrLanguageCombo from './OcrLanguageCombo';

export interface LocalOcrPanelProps {
  /** 선택한 대상 언어 (단일 선택) */
  lang: LocalOcrLangCode;
  /** 콤보에서 언어를 고르면 즉시 반영 */
  onChange: (code: LocalOcrLangCode) => void;
  disabled?: boolean;
}

/**
 * 무료 AI 텍스트 인식 설정 패널.
 * - 앱 UI 언어와 별개인 **인식 대상 언어** — 검색 가능한 콤보 박스 **하나**에서 언어 하나를 고른다.
 * - 콤보를 열면 검색 입력창과 전체 지원 언어 목록이 펼쳐지고, 한 번에 언어 하나만 선택한다.
 *   (예전 체크카드 다중 선택 · `+ 언어 추가` 시트는 없앴다)
 * - 여러 언어가 섞인 문서는 Google API를 쓰도록 방식 카드 안내로 연결한다.
 * - 브라우저 안에서만 처리된다는 안내 + Searchable PDF 안내.
 *
 * 처음 쓰는 언어의 인식 도구 다운로드 진행은 상단 토스트 배너(`OcrToolPrepareToast`)로 보여 준다.
 */
export default function LocalOcrPanel({ lang, onChange, disabled = false }: LocalOcrPanelProps) {
  const { t } = useTranslation();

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

      {/* 대상 언어 — 검색 가능한 단일 콤보 (아래 한 줄은 영어 함께 인식 안내) */}
      <div className="mt-3">
        <OcrLanguageCombo lang={lang} disabled={disabled} onChange={onChange} />
        <p className="mt-1.5 break-keep text-[11.5px] leading-relaxed text-slate-500">
          {t('ocr.local.combo.hint')}
        </p>
      </div>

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
