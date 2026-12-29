import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import MobileActionBar from '../ui/MobileActionBar';
import { usePdfWorkflowStore, type OcrLanguage } from '../../store/usePdfWorkflowStore';
import { ko } from '../../i18n/ko';
import { cn } from '../../utils/cn';

const LANGUAGES: Array<{ value: OcrLanguage; label: string; hint: string }> = [
  { value: 'ko+en', label: '한국어 + 영어', hint: '추천' },
  { value: 'ko', label: '한국어', hint: '한글 문서' },
  { value: 'en', label: '영어', hint: 'English' },
  { value: 'ja', label: '일본어', hint: '日本語' },
];

export default function OcrStep() {
  const navigate = useNavigate();
  const {
    mode,
    files,
    ocrApiKey,
    ocrLanguage,
    ocrPages,
    setApiKey,
    setOcrLanguage,
    applyOcr,
    skipOcr,
  } = usePdfWorkflowStore();

  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [showKey, setShowKey] = useState(false);
  const keyInputRef = useRef<HTMLInputElement>(null);

  if (!mode) return <Navigate to="/" replace />;
  if (files.length === 0) return <Navigate to="/upload" replace />;

  const isImageMode = mode === 'image-to-pdf';

  const handleSkip = () => {
    skipOcr();
    navigate('/merge');
  };

  const handleRun = async () => {
    if (running) return;
    if (!ocrApiKey.trim()) {
      setError('Google Cloud Vision API 키를 입력하거나, "건너뛰고 다음으로"를 눌러 OCR 없이 진행해 주세요.');
      keyInputRef.current?.focus();
      return;
    }
    setError(null);
    setRunning(true);
    setProgress('OCR을 준비하는 중…');
    try {
      const { runOcrOnFiles } = await import('../../utils/ocr');
      const pages = await runOcrOnFiles({
        files: files.map((file) => ({
          id: file.id,
          file: file.file,
          kind: file.kind,
          width: file.width,
          height: file.height,
        })),
        mode,
        apiKey: ocrApiKey.trim(),
        language: ocrLanguage,
        onProgress: setProgress,
      });
      applyOcr(pages);
      navigate('/merge');
    } catch (caught) {
      setError(
        caught instanceof Error
          ? `OCR에 실패했습니다: ${caught.message}`
          : 'OCR에 실패했습니다. API 키와 네트워크 상태를 확인해 주세요.',
      );
    } finally {
      setRunning(false);
      setProgress('');
    }
  };

  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-8">
        {/* 제목 */}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">OCR 텍스트 인식</h1>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            선택 사항 · 건너뛰기 가능
          </span>
        </div>
        <p className="mt-1 text-[13px] text-slate-500 md:text-sm">
          스캔한 이미지나 PDF의 글자를 읽어 검색 가능한 텍스트로 바꿉니다. 원하지 않으면 그냥 건너뛰세요.
        </p>

        {/* 건너뛰기 안내 배너 */}
        <div className="mt-4 hidden items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-3.5 md:mt-6 md:flex md:px-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-blue-100">
            <SkipForward className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
              OCR을 건너뛰어도 변환은 그대로 진행됩니다.
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
              텍스트 인식이 필요 없다면 아래{' '}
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
              onChange={(event) => {
                setApiKey(event.target.value);
                if (error) setError(null);
              }}
              placeholder="AIzaSy… (Google Cloud Vision API 키)"
              autoComplete="off"
              spellCheck={false}
              className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-12 font-mono text-sm text-slate-800 shadow-sm transition-shadow placeholder:font-sans placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            />
            <button
              type="button"
              aria-label={showKey ? 'API 키 숨기기' : 'API 키 표시'}
              onClick={() => setShowKey((value) => !value)}
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            >
              {showKey ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 md:text-xs">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
            입력한 키는 브라우저 메모리에만 보관되어 탭을 닫으면 사라지며, 이 브라우저에서 Google Vision
            API로 직접 호출됩니다. 서버에는 저장되지 않습니다.
          </p>

          {/* 언어 선택 */}
          <div className="mt-5 md:mt-6">
            <p className="text-sm font-semibold text-slate-800">인식 언어</p>
            <div
              role="radiogroup"
              aria-label="인식 언어"
              className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {LANGUAGES.map((language) => {
                const active = ocrLanguage === language.value;
                return (
                  <button
                    key={language.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setOcrLanguage(language.value)}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-all',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-600/15'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <span className="text-[13px] font-semibold leading-tight">{language.label}</span>
                    <span className={cn('mt-0.5 text-[10px]', active ? 'text-blue-500' : 'text-slate-400')}>
                      {language.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Searchable PDF 안내 */}
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 md:mt-6 md:p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200">
              <FileSearch className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-slate-800 md:text-sm">
                {isImageMode ? 'Searchable PDF 생성' : '페이지별 텍스트(.txt) 함께 저장'}
              </p>
              <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
                {isImageMode
                  ? '원본 이미지 위에 투명 텍스트 레이어를 얹어, 검색과 복사가 가능한 Searchable PDF로 만듭니다.'
                  : 'PDF → 이미지 모드에서는 변환된 각 페이지 이미지와 함께 인식된 텍스트(.txt)를 ZIP에 담아 드립니다.'}
              </p>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Google Cloud Vision의 월 1,000페이지 무료 한도 안에서 사용자 본인 API 키로 과금됩니다.
              </p>
            </div>
          </div>

          {/* 이전 실행 결과 안내 */}
          {ocrPages.length > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-medium text-emerald-700 md:text-[13px]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
              이전에 {ocrPages.length}개 페이지를 인식했습니다. 다시 실행하면 결과가 갱신됩니다.
            </div>
          )}

          {/* 진행 상태 */}
          {running && (
            <div
              role="status"
              className="mt-4 flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-[13px] font-medium text-blue-700"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              <span className="min-w-0 truncate">{progress || '텍스트를 인식하는 중…'}</span>
            </div>
          )}

          {/* 오류 */}
          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p className="min-w-0 break-words">{error}</p>
            </div>
          )}

          {/* 데스크톱 버튼 */}
          <div className="mt-6 hidden items-center justify-between gap-3 border-t border-slate-100 pt-5 md:flex">
            <Button
              variant="secondary"
              size="lg"
              onClick={handleSkip}
              disabled={running}
              icon={<SkipForward className="h-4 w-4" aria-hidden />}
            >
              {ko.actions.skip}
            </Button>
            <Button
              size="lg"
              onClick={() => void handleRun()}
              loading={running}
              icon={<Sparkles className="h-4 w-4" aria-hidden />}
            >
              {running ? 'OCR 실행 중…' : ko.actions.runOcr}
            </Button>
          </div>
        </section>
      </div>

      {/* 모바일 하단 고정 CTA */}
      <MobileActionBar>
        <Button
          variant="secondary"
          size="lg"
          className="flex-1 px-3 text-[13px]"
          disabled={running}
          onClick={handleSkip}
        >
          <SkipForward className="h-4 w-4" aria-hidden />
          건너뛰기
        </Button>
        <Button
          size="lg"
          className="flex-[1.35] px-3 text-[13px]"
          loading={running}
          onClick={() => void handleRun()}
          icon={<Sparkles className="h-4 w-4" aria-hidden />}
        >
          {running ? '인식 중…' : 'OCR 실행'}
        </Button>
      </MobileActionBar>
    </>
  );
}
