import { useState, type RefObject } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  Info,
  KeyRound,
  Lock,
  ShieldCheck,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import Button from '../../ui/Button';
import { ko } from '../../../i18n/ko';
import { cn } from '../../../utils/cn';
import { OCR_MAX_CONCURRENCY } from '../../../utils/ocr';
import type { OcrLanguage } from '../../../store/usePdfWorkflowStore';

const LANGUAGES: Array<{ value: OcrLanguage; label: string; hint: string }> = [
  { value: 'auto', label: ko.ocr.language.auto, hint: ko.ocr.language.autoHint },
  { value: 'ko+en', label: '한국어 + 영어', hint: ko.ocr.language.hint },
  { value: 'ko', label: '한국어', hint: ko.ocr.language.hint },
  { value: 'en', label: '영어', hint: ko.ocr.language.hint },
  { value: 'ja', label: '일본어', hint: ko.ocr.language.hint },
];

export interface OcrRunBarProps {
  filesCount: number;
  ocrLanguage: OcrLanguage;
  busy: boolean;
  onPrev: () => void;
  onSkip: () => void;
  onRun: () => void;
}

/** 상단 고정 액션 바의 실행 전 영역 — 장수 · 인식 언어 요약 + 이전 · 건너뛰기 · 텍스트 인식 실행 */
export function OcrRunBar({
  filesCount,
  ocrLanguage,
  busy,
  onPrev,
  onSkip,
  onRun,
}: OcrRunBarProps) {
  const languageLabel =
    LANGUAGES.find((language) => language.value === ocrLanguage)?.label ?? ocrLanguage;
  // 자동 인식(기본)은 "인식 언어 자동 인식", 특정 언어를 고른 경우에는 힌트임을 드러내도록 "언어 힌트 …" 로 요약한다.
  const languageSummary =
    ocrLanguage === 'auto'
      ? ko.ocr.language.summaryAuto
      : `${ko.ocr.language.summaryHintPrefix} ${languageLabel}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-slate-600 md:text-[13px]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
        <span className="truncate">
          {filesCount}장 · {languageSummary}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          aria-label="이전"
          data-testid="ocr-prev-button"
          className="w-9 px-0"
          onClick={onPrev}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          data-testid="ocr-skip-button"
          onClick={onSkip}
          disabled={busy}
          icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
        >
          {ko.actions.skip}
        </Button>
        <Button
          size="sm"
          data-testid="ocr-run-button"
          onClick={onRun}
          loading={busy}
          icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
        >
          {ko.actions.runOcr}
        </Button>
      </div>
    </div>
  );
}

export interface OcrSettingsBarProps {
  ocrApiKey: string;
  onApiKeyChange: (value: string) => void;
  keyInputRef: RefObject<HTMLInputElement | null>;
  showKey: boolean;
  onToggleShowKey: () => void;
  ocrLanguage: OcrLanguage;
  onLanguageChange: (language: OcrLanguage) => void;
  previousPageCount: number;
}

/** 실행 전 설정 영역 — 건너뛰기 안내 · Google Cloud Vision API 키 · 인식 언어 힌트 · Searchable PDF 안내 */
export default function OcrSettingsBar({
  ocrApiKey,
  onApiKeyChange,
  keyInputRef,
  showKey,
  onToggleShowKey,
  ocrLanguage,
  onLanguageChange,
  previousPageCount,
}: OcrSettingsBarProps) {
  // 인식 언어 힌트는 `고급 설정 ▾` 를 펼쳤을 때만 표시한다(기본 접힘 · 기본값 'auto').
  const [advancedOpen, setAdvancedOpen] = useState(false);
  return (
    <>
      {/* 건너뛰기 안내 배너 */}
      <div className="mt-4 hidden items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-3.5 md:flex md:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-blue-100">
          <SkipForward className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
            텍스트 인식을 건너뛰어도 변환은 그대로 진행됩니다.
          </p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
            텍스트 인식이 필요 없다면 위{' '}
            <span className="font-semibold text-blue-700">‘{ko.actions.skip}’</span> 버튼으로 바로 다음
            단계로 이동하세요.
          </p>
        </div>
      </div>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-5 md:p-7">
        {/* API 키 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="vision-api-key" className="text-sm font-semibold text-slate-800">
            Google Cloud Vision API 키
          </label>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
            <Lock className="h-3 w-3" aria-hidden />
            세션 메모리 전용 · 서버 미저장
          </span>
        </div>
        <div className="relative mt-2">
          <KeyRound
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            ref={keyInputRef}
            id="vision-api-key"
            data-testid="vision-api-key"
            type={showKey ? 'text' : 'password'}
            value={ocrApiKey}
            onChange={(event) => onApiKeyChange(event.target.value)}
            placeholder="AIzaSy… (Google Cloud Vision API 키)"
            autoComplete="off"
            spellCheck={false}
            className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-12 font-mono text-sm text-slate-800 shadow-sm transition-shadow placeholder:font-sans placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
          />
          <button
            type="button"
            aria-label={showKey ? 'API 키 숨기기' : 'API 키 표시'}
            onClick={onToggleShowKey}
            className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            {showKey ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
          </button>
        </div>
        {/* Cloud Vision API vs Vision AI API 구분 안내 */}
        <p
          data-testid="vision-api-service-guide"
          className="mt-2 flex items-start gap-1.5 break-keep rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-[11px] leading-relaxed text-slate-600 md:text-xs"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
          <span className="min-w-0">
            Google Cloud 콘솔에서{' '}
            <strong className="font-semibold text-slate-800">Cloud Vision API</strong>{' '}
            <span className="whitespace-nowrap">
              (
              <code className="font-mono text-[10px] text-slate-500">vision.googleapis.com</code>
              )
            </span>
            를 사용 설정해 주세요. 이름이 비슷한{' '}
            <strong className="font-semibold text-slate-800">Vision AI API</strong>는 다른 서비스예요.
          </span>
        </p>
        <p className="mt-2 flex items-start gap-1.5 break-keep text-[11px] leading-relaxed text-slate-500 md:text-xs">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
          입력한 키는 브라우저 메모리에만 보관되어 탭을 닫으면 사라지며, 이 브라우저에서 Google Vision
          API로 직접 호출됩니다. 서버에는 저장되지 않습니다.
        </p>

        {/* 고급 설정 토글 — 평소에는 API 키 입력란만 깔끔하게 보여 준다 */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="ocr-advanced-toggle"
            aria-expanded={advancedOpen}
            aria-controls="ocr-language-section"
            onClick={() => setAdvancedOpen((open) => !open)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            {advancedOpen ? '고급 설정 ▴' : '고급 설정 ▾'}
          </button>
          <span className="text-[11px] text-slate-400">인식 언어 힌트 등</span>
        </div>

        {/* 인식 언어 힌트 (고급 설정을 펼쳤을 때만) */}
        {advancedOpen && (
        <div
          id="ocr-language-section"
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 md:p-4"
          data-testid="ocr-language-section"
        >
          <p className="text-sm font-semibold text-slate-800">{ko.ocr.language.title}</p>
          <p
            data-testid="ocr-language-hint-note"
            className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]"
          >
            {ko.ocr.language.description}
          </p>
          <div
            role="radiogroup"
            aria-label={ko.ocr.language.title}
            className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5"
          >
            {LANGUAGES.map((language) => {
              const activeLanguage = ocrLanguage === language.value;
              const isAuto = language.value === 'auto';
              return (
                <button
                  key={language.value}
                  type="button"
                  role="radio"
                  aria-checked={activeLanguage}
                  data-testid={`ocr-language-${language.value}`}
                  onClick={() => onLanguageChange(language.value)}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-all',
                    // 모바일에서는 기본값(자동 인식)을 한 줄 전체로 두어 첫 줄에 강조한다.
                    isAuto && 'col-span-2 sm:col-span-1',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                    activeLanguage
                      ? 'border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-600/15'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  <span className="text-[13px] font-semibold leading-tight">{language.label}</span>
                  <span
                    className={cn(
                      'mt-0.5 text-[10px]',
                      activeLanguage ? 'text-blue-500' : 'text-slate-400',
                    )}
                  >
                    {language.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Searchable PDF 안내 */}
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 md:mt-6 md:p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200">
            <FileSearch className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-800 md:text-sm">Searchable PDF 생성</p>
            <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
              원본 이미지 위에 투명 텍스트 레이어를 얹어, 검색과 복사가 가능한 Searchable PDF로 만듭니다.
            </p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Google Cloud Vision의 월 1,000페이지 무료 한도 안에서 사용자 본인 API 키로 과금됩니다. 최대{' '}
              {OCR_MAX_CONCURRENCY}개씩 병렬로 요청합니다.
            </p>
          </div>
        </div>

        {/* 이전 실행 결과 안내 */}
        {previousPageCount > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-medium text-emerald-700 md:text-[13px]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            이전에 {previousPageCount}개 페이지를 인식했습니다. 다시 실행하면 결과가 갱신됩니다.
          </div>
        )}
      </section>
    </>
  );
}
