import { useState, type RefObject } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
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
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { OCR_MAX_CONCURRENCY } from '../../../utils/ocr';
import { trackEvent } from '../../../utils/analytics';
import { useGoogleAuthStore } from '../../../store/useGoogleAuthStore';
import { ApiKeyGuideModal } from '../../../pages/ApiKeyGuidePage';
import GoogleKeySync from './GoogleKeySync';

export interface OcrRunBarProps {
  filesCount: number;
  busy: boolean;
  /** 메모리에 API 키가 준비되어 있는지 — 있으면 요약 옆에 `API Key 변경` 을 둔다. */
  hasKey: boolean;
  onPrev: () => void;
  onSkip: () => void;
  onRun: () => void;
  onKeyChange: () => void;
}

/**
 * 상단 고정 액션 바의 실행 전 영역 — 장수 · 텍스트 인식 요약 + `API Key 변경` · 이전 · 건너뛰기 · 텍스트 인식.
 * 모바일에서는 보조 액션(이전 · 건너뛰기)과 실행 버튼을 하단 고정 바가 맡으므로 `API Key 변경` 만 남긴다.
 */
export function OcrRunBar({
  filesCount,
  busy,
  hasKey,
  onPrev,
  onSkip,
  onRun,
  onKeyChange,
}: OcrRunBarProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2">
      <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-slate-600 md:text-[13px]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
        <span className="truncate">{t('ocr.runBar.summary', { 0: filesCount })}</span>
      </p>
      <div className="flex items-center gap-1.5">
        {hasKey && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="ocr-key-change"
            aria-label={t('ocr.keyChange')}
            onClick={onKeyChange}
            icon={<KeyRound className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />}
            className="shrink-0"
          >
            {t('ocr.keyChange')}
          </Button>
        )}
        <span className="hidden shrink-0 md:contents">
          <Button
            variant="secondary"
            size="sm"
            aria-label={t('action.prevStep')}
            data-testid="ocr-prev-button"
            className="w-9 shrink-0 p-0"
            onClick={onPrev}
          >
            <ArrowLeft className="h-5 w-5 shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
          </Button>
        </span>
        <span className="hidden shrink-0 md:contents">
          <Button
            variant="secondary"
            size="sm"
            data-testid="ocr-skip-button"
            onClick={onSkip}
            disabled={busy}
            icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
          >
            {t('action.skip')}
          </Button>
        </span>
        <span className="hidden shrink-0 md:contents">
          <Button
            size="sm"
            data-testid="ocr-run-button"
            onClick={onRun}
            loading={busy}
            icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
          >
            {t('action.runOcr')}
          </Button>
        </span>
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
  previousPageCount: number;
  /** `API Key 변경` 으로 연 편집 상태 — 취소 · 완료 버튼을 보여 준다. */
  editingKey?: boolean;
  onCancelKeyEdit?: () => void;
  onDoneKeyEdit?: () => void;
  /** Google Drive 에서 키를 불러와 준비되면 호출 — 키 입력 패널을 넘긴다. */
  onKeyReady?: () => void;
}

/** 실행 전 설정 영역 — 건너뛰기 안내 · Google Cloud Vision API 키 · 인식 언어 힌트 · Searchable PDF 안내 */
export default function OcrSettingsBar({
  ocrApiKey,
  onApiKeyChange,
  keyInputRef,
  showKey,
  onToggleShowKey,
  previousPageCount,
  editingKey = false,
  onCancelKeyEdit,
  onDoneKeyEdit,
  onKeyReady,
}: OcrSettingsBarProps) {
  const { t } = useTranslation();
  const driveSelected = useGoogleAuthStore((state) => state.keyStorageMode === 'drive');
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <>
      {/* 건너뛰기 안내 배너 */}
      <div className="mt-4 hidden items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-3.5 md:flex md:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-blue-100">
          <SkipForward className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
            {t('ocr.settings.skipNoticeTitle')}
          </p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
            {t('ocr.settings.skipNoticeBody', { 0: t('action.skip') })}
          </p>
        </div>
      </div>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-5 md:p-7">
        {/* API Key 변경 편집 헤더 — 취소하면 기존 키·인식 결과를 그대로 둔 채 돌아간다 */}
        {editingKey && (
          <div
            data-testid="ocr-key-edit-header"
            className="mb-3.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-3"
          >
            <p className="text-sm font-semibold text-slate-800">{t('ocr.keyChange')}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                data-testid="ocr-key-edit-cancel"
                onClick={onCancelKeyEdit}
                icon={<X className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              >
                {t('action.cancel')}
              </Button>
              <Button size="sm" data-testid="ocr-key-edit-done" onClick={onDoneKeyEdit}>
                {t('action.done')}
              </Button>
            </div>
          </div>
        )}
        {/* 저장 방식 라디오 (임시 미저장 · Google Drive) — API 키 입력창 위 */}
        <GoogleKeySync onKeyReady={onKeyReady} />

        {/* API 키 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="vision-api-key" className="text-sm font-semibold text-slate-800">
            {t('ocr.settings.apiKeyLabel')}
          </label>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
            <Lock className="h-3 w-3" aria-hidden />
            {driveSelected ? t('ocr.settings.lockDrive') : t('ocr.settings.lockMemory')}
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
            placeholder={t('ocr.settings.placeholder')}
            autoComplete="off"
            spellCheck={false}
            className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-12 font-mono text-sm text-slate-800 shadow-sm transition-shadow placeholder:font-sans placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
          />
          <button
            type="button"
            aria-label={showKey ? t('ocr.settings.hideKey') : t('ocr.settings.showKey')}
            onClick={onToggleShowKey}
            className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            {showKey ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
          </button>
        </div>
        {/* API 키 발급 가이드 — 같은 탭 안의 전체 화면 모달로 열어 첨부 이미지·작업 상태를 그대로 보존한다 */}
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            data-testid="api-key-guide-link"
            onClick={() => {
              trackEvent('guide_open', { source: 'ocr' });
              setGuideOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[12px] font-semibold text-blue-600 underline-offset-4 transition-colors hover:text-blue-700 hover:underline"
          >
            {t('ocr.settings.guideLink')}
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </button>
        </div>
        <ApiKeyGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
        {/* Cloud Vision API vs Vision AI API 구분 안내 */}
        <p
          data-testid="vision-api-service-guide"
          className="mt-2 flex items-start gap-1.5 break-keep rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-[11px] leading-relaxed text-slate-600 md:text-xs"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
          <span className="min-w-0">{t('ocr.settings.visionServiceGuide')}</span>
        </p>
        <p className="mt-2 flex items-start gap-1.5 break-keep text-[11px] leading-relaxed text-slate-500 md:text-xs">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
          <span className="min-w-0">{t('ocr.settings.keyPrivacy')}</span>
        </p>

        {/* Searchable PDF 안내 */}
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 md:mt-6 md:p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200">
            <FileSearch className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-800 md:text-sm">{t('ocr.settings.searchableTitle')}</p>
            <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
              {t('ocr.settings.searchableDesc')}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {t('ocr.settings.searchableQuota', { 0: OCR_MAX_CONCURRENCY })}
            </p>
          </div>
        </div>

        {/* 이전 실행 결과 안내 */}
        {previousPageCount > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-medium text-emerald-700 md:text-[13px]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            {t('ocr.settings.previousPages', { 0: previousPageCount })}
          </div>
        )}
      </section>
    </>
  );
}
