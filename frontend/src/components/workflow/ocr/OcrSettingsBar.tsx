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
import Button from '../../ui/Button';
import { ko } from '../../../i18n/ko';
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
  return (
    <div className="flex items-center gap-2">
      <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-slate-600 md:text-[13px]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
        <span className="truncate">{filesCount}장 · 텍스트 인식</span>
      </p>
      <div className="flex items-center gap-1.5">
        {hasKey && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="ocr-key-change"
            aria-label="API Key 변경"
            onClick={onKeyChange}
            icon={<KeyRound className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />}
            className="shrink-0"
          >
            API Key 변경
          </Button>
        )}
        <span className="hidden shrink-0 md:contents">
          <Button
            variant="secondary"
            size="sm"
            aria-label="이전 단계"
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
            {ko.actions.skip}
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
            {ko.actions.runOcr}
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
        {/* API Key 변경 편집 헤더 — 취소하면 기존 키·인식 결과를 그대로 둔 채 돌아간다 */}
        {editingKey && (
          <div
            data-testid="ocr-key-edit-header"
            className="mb-3.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-3"
          >
            <p className="text-sm font-semibold text-slate-800">API 키 변경</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                data-testid="ocr-key-edit-cancel"
                onClick={onCancelKeyEdit}
                icon={<X className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              >
                취소
              </Button>
              <Button size="sm" data-testid="ocr-key-edit-done" onClick={onDoneKeyEdit}>
                완료
              </Button>
            </div>
          </div>
        )}
        {/* 저장 방식 라디오 (임시 미저장 · Google Drive) — API 키 입력창 위 */}
        <GoogleKeySync onKeyReady={onKeyReady} />

        {/* API 키 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="vision-api-key" className="text-sm font-semibold text-slate-800">
            Google Cloud Vision API 키
          </label>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
            <Lock className="h-3 w-3" aria-hidden />
            {driveSelected ? 'Google Drive 저장 · 서버 미저장' : '세션 메모리 전용 · 서버 미저장'}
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
            API 키 발급 방법 보기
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
          <span className="min-w-0">
            입력한 키는 브라우저 메모리에만 보관되어 탭을 닫으면 사라지며, 이 브라우저에서 Google Vision
            API로 직접 호출됩니다. 서버에는 저장되지 않습니다. ‘Google Drive’를 선택한 경우에만 내 Google
            Drive에 저장됩니다.
          </span>
        </p>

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
