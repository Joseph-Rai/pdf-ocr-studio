import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  FileText,
  KeyRound,
  Layers,
  Lock,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import StickyActionBar from './StickyActionBar';
import TextRecognitionSpinner from './TextRecognitionSpinner';
import { usePdfWorkflowStore, type OcrLanguage, type OcrPageResult } from '../../store/usePdfWorkflowStore';
import { ko } from '../../i18n/ko';
import { cn } from '../../utils/cn';
import { classifyOcrError, type OcrErrorInfo } from '../../utils/ocrError';
import {
  createOcrTask,
  OCR_MAX_CONCURRENCY,
  type OcrQueuedTask,
} from '../../utils/ocr';
import { TaskQueue, type TaskStatus } from '../../utils/taskQueue';

const LANGUAGES: Array<{ value: OcrLanguage; label: string; hint: string }> = [
  { value: 'ko+en', label: '한국어 + 영어', hint: '추천' },
  { value: 'ko', label: '한국어', hint: '한글 문서' },
  { value: 'en', label: '영어', hint: 'English' },
  { value: 'ja', label: '일본어', hint: '日本語' },
];

const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  queued: '대기 중',
  running: '인식 중',
  success: '인식 완료',
  error: '실패',
};

type OcrFilter = 'all' | TaskStatus;

const FILTERS: Array<{ key: OcrFilter; label: string; activeClass: string }> = [
  { key: 'all', label: '전체', activeClass: 'border-blue-600 bg-blue-600 text-white' },
  { key: 'running', label: '진행 중', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { key: 'queued', label: '대기', activeClass: 'border-slate-500 bg-slate-500 text-white' },
  { key: 'success', label: '완료', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { key: 'error', label: '실패', activeClass: 'border-red-600 bg-red-600 text-white' },
];

const FILTER_LABEL: Record<OcrFilter, string> = {
  all: '전체',
  running: '진행 중',
  queued: '대기',
  success: '완료',
  error: '실패',
};

/** 타일 커버에 짧게 보여 주는 오류 문구 (예: `429 · 요청 한도 초과`, `네트워크 오류`) */
function shortErrorText(info: OcrErrorInfo): string {
  return info.httpStatus !== undefined ? `${info.httpStatus} · ${info.label}` : info.label;
}

/** 타일 커버 title 속성에 넣는 원문 진단 (PC에서 마우스를 올렸을 때만 보인다) */
function errorTitle(info: OcrErrorInfo): string {
  return `${shortErrorText(info)}\n${info.message}\n해결: ${info.hint}`;
}

interface OcrTaskView {
  fileId: string;
  fileName: string;
  /** 1-based 표시 순서 */
  order: number;
  status: TaskStatus;
  /** 실행 회차 (최초 1) */
  attempt: number;
  error?: OcrErrorInfo;
}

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
  const [showKey, setShowKey] = useState(false);
  const [tasks, setTasks] = useState<OcrTaskView[]>([]);
  const [filter, setFilter] = useState<OcrFilter>('all');
  const [retryPickerOpen, setRetryPickerOpen] = useState(false);
  const [retrySelected, setRetrySelected] = useState<Set<string>>(() => new Set());
  const [showBackToTop, setShowBackToTop] = useState(false);

  const keyInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<TaskQueue<OcrPageResult, OcrQueuedTask> | null>(null);
  const resultsRef = useRef<Map<string, OcrPageResult>>(new Map());
  const disposedRef = useRef(false);
  /** 재시도 선택 바둑판이 열린 뒤 이미 목록에 반영된 실패 항목 ID (새로 실패한 항목만 자동 선택하기 위함) */
  const knownFailedRef = useRef<Set<string>>(new Set());

  // 페이지 이탈 · 언마운트 시 진행 중인 요청을 중단한다.
  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      queueRef.current?.cancel();
      queueRef.current = null;
    };
  }, []);

  // 대량 목록에서 아래로 스크롤했을 때만 `↑ 맨 위로` 플로팅 버튼을 작게 노출한다.
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 600);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const counts = useMemo(() => {
    const next = { total: tasks.length, running: 0, queued: 0, success: 0, error: 0 };
    for (const task of tasks) next[task.status] += 1;
    return next;
  }, [tasks]);

  const filterCounts: Record<OcrFilter, number> = {
    all: counts.total,
    running: counts.running,
    queued: counts.queued,
    success: counts.success,
    error: counts.error,
  };

  const fileById = useMemo(() => new Map(files.map((file) => [file.id, file])), [files]);
  const failedTasks = useMemo(() => tasks.filter((task) => task.status === 'error'), [tasks]);
  const visibleTasks = useMemo(
    () => (filter === 'all' ? tasks : tasks.filter((task) => task.status === filter)),
    [tasks, filter],
  );

  // 선택 재시도 바둑판이 열려 있는 동안 새로 실패한 항목은 자동으로 선택에 추가한다.
  // 이미 사용자가 체크/해제한 기존 항목의 선택 상태는 건드리지 않는다.
  useEffect(() => {
    if (!retryPickerOpen) {
      knownFailedRef.current = new Set();
      return;
    }
    const currentIds = failedTasks.map((task) => task.fileId);
    const known = knownFailedRef.current;
    const newlyFailed = currentIds.filter((id) => !known.has(id));
    if (newlyFailed.length > 0) {
      setRetrySelected((prev) => {
        const next = new Set(prev);
        for (const id of newlyFailed) next.add(id);
        return next;
      });
    }
    knownFailedRef.current = new Set(currentIds);
  }, [failedTasks, retryPickerOpen]);

  const active = tasks.length > 0;
  const busy = counts.running > 0 || counts.queued > 0;
  const hasFailures = counts.error > 0;
  const allSuccess = active && !busy && counts.error === 0 && counts.success === counts.total;
  const selectedRetryCount = failedTasks.filter((task) => retrySelected.has(task.fileId)).length;
  const allRetriesSelected = failedTasks.length > 0 && selectedRetryCount === failedTasks.length;
  const languageLabel =
    LANGUAGES.find((language) => language.value === ocrLanguage)?.label ?? ocrLanguage;

  if (!mode) return <Navigate to="/" replace />;
  if (files.length === 0) return <Navigate to="/upload" replace />;
  // PDF → Image 는 텍스트 인식 단계를 쓰지 않는다. 직접 진입하면 변환 설정으로 보낸다.
  if (mode === 'pdf-to-image') return <Navigate to="/merge" replace />;

  /** 지금까지 성공한 페이지를 파일 순서대로 모아 store(`ocrPages`)에 반영한다. */
  const syncSuccessPages = () => {
    const pages = files
      .map((file) => resultsRef.current.get(file.id))
      .filter((page): page is OcrPageResult => Boolean(page));
    if (pages.length > 0) applyOcr(pages);
  };

  const resetTaskState = () => {
    queueRef.current?.cancel();
    queueRef.current = null;
    resultsRef.current = new Map();
    setTasks([]);
    setFilter('all');
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
  };

  const handleSkip = () => {
    if (busy) return;
    skipOcr();
    navigate('/merge');
  };

  const handleRun = async () => {
    if (busy) return;
    if (!ocrApiKey.trim()) {
      setError(
        'Google Cloud Vision API 키를 입력하거나, "건너뛰고 다음으로"를 눌러 텍스트 인식 없이 진행해 주세요.',
      );
      keyInputRef.current?.focus();
      return;
    }
    setError(null);
    resetTaskState();
    // 새 실행을 시작하면 이전 텍스트 인식 결과는 비운다.
    skipOcr();
    setTasks(
      files.map((file, index) => ({
        fileId: file.id,
        fileName: file.file.name,
        order: index + 1,
        status: 'queued',
        attempt: 0,
      })),
    );

    const apiKey = ocrApiKey.trim();
    // 모든 POST 요청을 `{ key, url, request, parseResponse }` 태스크 객체로 변수화한다.
    const prepared = await Promise.all(
      files.map(async (file, index) => {
        try {
          const task = await createOcrTask(
            { id: file.id, file: file.file, width: file.width, height: file.height },
            apiKey,
            ocrLanguage,
          );
          task.order = index + 1;
          return { task };
        } catch (caught) {
          return { fileId: file.id, caught };
        }
      }),
    );
    if (disposedRef.current) return;

    const queuedTasks: OcrQueuedTask[] = [];
    for (const item of prepared) {
      if ('task' in item && item.task) {
        queuedTasks.push(item.task);
      } else if ('fileId' in item && item.fileId) {
        const info = classifyOcrError('caught' in item ? item.caught : null);
        setTasks((prev) =>
          prev.map((task) =>
            task.fileId === item.fileId
              ? { ...task, status: 'error', error: info }
              : task,
          ),
        );
      }
    }
    if (queuedTasks.length === 0) return;

    const queue = new TaskQueue<OcrPageResult, OcrQueuedTask>({
      concurrency: OCR_MAX_CONCURRENCY,
      onTaskUpdate: (key, update) => {
        if (disposedRef.current) return;
        if (update.status === 'success' && update.result) {
          resultsRef.current.set(key, update.result);
          syncSuccessPages();
        }
        setTasks((prev) =>
          prev.map((task) =>
            task.fileId === key
              ? {
                  ...task,
                  status: update.status,
                  attempt: update.attempt ?? task.attempt,
                  error:
                    update.status === 'error'
                      ? classifyOcrError(update.error)
                      : update.status === 'success'
                        ? undefined
                        : task.error,
                }
              : task,
          ),
        );
      },
    });
    queueRef.current = queue;
    queue.enqueue(queuedTasks);
  };

  /** 실패 항목 재시도: 실패한 항목만 모은 선택 바둑판을 열고 기본 전체 선택한다. (실행 중에도 열 수 있다) */
  const openRetryPicker = () => {
    const failedIds = failedTasks.map((task) => task.fileId);
    if (failedIds.length === 0) return;
    knownFailedRef.current = new Set(failedIds);
    setRetrySelected(new Set(failedIds));
    setRetryPickerOpen(true);
  };

  const toggleRetrySelection = (fileId: string) => {
    setRetrySelected((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const toggleAllRetries = () => {
    setRetrySelected((prev) => {
      const allSelected =
        failedTasks.length > 0 && failedTasks.every((task) => prev.has(task.fileId));
      return allSelected ? new Set() : new Set(failedTasks.map((task) => task.fileId));
    });
  };

  /**
   * 선택한 실패 태스크만 원본 태스크 객체 그대로, 지금 돌고 있는 같은 TaskQueue 에 즉시 재투입한다.
   * 다른 항목이 진행 중이어도 실행을 멈추지 않으며 빈 슬롯으로 바로 들어간다(최대 5개 병렬 유지).
   */
  const handleRetrySelected = () => {
    const keys = failedTasks
      .filter((task) => retrySelected.has(task.fileId))
      .map((task) => task.fileId);
    if (keys.length === 0) return;
    const queue = queueRef.current;
    if (!queue || queue.isCanceled) {
      setError('다시 시도할 수 없습니다. 텍스트 인식을 새로 실행해 주세요.');
      return;
    }
    queue.retryFailed(keys);
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
  };

  /** 성공한 항목만 유지한 채 다음 단계(변환 설정)로 이동한다. */
  const handleProceed = () => {
    if (busy) return;
    if (counts.success === 0) skipOcr();
    navigate('/merge');
  };

  const handleResetTasks = () => {
    resetTaskState();
    skipOcr();
    setError(null);
  };

  return (
    <>
      <div
        className={cn(
          'mx-auto w-full px-4 pb-28 pt-5 md:px-6 md:pb-16',
          active ? 'max-w-5xl md:pt-6' : 'max-w-3xl md:pt-8',
        )}
      >
        {/* 제목 */}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">텍스트 인식</h1>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            선택 사항 · 건너뛰기 가능
          </span>
        </div>
        <p
          className={cn(
            'mt-1 text-[13px] text-slate-500 md:text-sm',
            active && 'hidden md:block',
          )}
        >
          스캔한 이미지나 PDF의 글자를 읽어 검색 가능한 텍스트로 바꿉니다. 원하지 않으면 그냥 건너뛰세요.
        </p>

        {/* 상단 고정 액션 바 — 스크롤 중에도 버튼·진행 요약·상태 필터가 항상 상단에 남는다 */}
        <StickyActionBar testId="ocr-sticky-bar" className="mt-3 md:mt-4">
          {!active ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-slate-600 md:text-[13px]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
                <span className="truncate">
                  {files.length}장 · 인식 언어 {languageLabel}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="이전"
                  data-testid="ocr-prev-button"
                  className="w-9 px-0"
                  onClick={() => navigate('/upload')}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="ocr-skip-button"
                  onClick={handleSkip}
                  disabled={busy}
                  icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
                >
                  {ko.actions.skip}
                </Button>
                <Button
                  size="sm"
                  data-testid="ocr-run-button"
                  onClick={() => void handleRun()}
                  loading={busy}
                  icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                >
                  {ko.actions.runOcr}
                </Button>
              </div>
            </div>
          ) : (
            <div data-testid="ocr-progress" className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p
                  data-testid="ocr-progress-summary"
                  role="status"
                  aria-live="polite"
                  className="mr-auto text-[11.5px] font-bold leading-snug text-slate-800 md:text-[13px]"
                >
                  전체 {counts.total} · 진행 중 {counts.running} · 대기 {counts.queued} · 완료{' '}
                  {counts.success} · 실패 {counts.error}
                </p>
                <span
                  data-testid="ocr-concurrency-badge"
                  className="hidden items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 sm:inline-flex"
                >
                  <Layers className="h-3 w-3" aria-hidden /> 최대 {OCR_MAX_CONCURRENCY}개 병렬
                </span>
                {!busy && (
                  <button
                    type="button"
                    data-testid="ocr-reset-tasks"
                    onClick={handleResetTasks}
                    className="text-[11px] font-semibold text-slate-500 underline underline-offset-2 hover:text-slate-700"
                  >
                    설정 변경
                  </button>
                )}
              </div>
              <div
                className="flex h-1.5 overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={counts.total}
                aria-valuenow={counts.success + counts.error}
              >
                {counts.success > 0 && (
                  <span
                    data-testid="progress-success"
                    style={{ width: `${(counts.success / counts.total) * 100}%` }}
                    className="h-full bg-emerald-500 transition-all duration-300"
                  />
                )}
                {counts.error > 0 && (
                  <span
                    data-testid="progress-error"
                    style={{ width: `${(counts.error / counts.total) * 100}%` }}
                    className="h-full bg-red-500 transition-all duration-300"
                  />
                )}
                {counts.running > 0 && (
                  <span
                    data-testid="progress-running"
                    style={{ width: `${(counts.running / counts.total) * 100}%` }}
                    className="h-full animate-pulse bg-emerald-300 transition-all duration-300"
                  />
                )}
              </div>

              {/* 상태 필터 칩 — 1,000장 중 실패·진행 중 항목만 바로 추려 본다 */}
              <div
                data-testid="ocr-filter-bar"
                className="no-scrollbar -mx-0.5 flex items-center gap-1 overflow-x-auto px-0.5"
              >
                {FILTERS.map((item) => {
                  const selectedFilter = filter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`ocr-filter-${item.key}`}
                      data-count={filterCounts[item.key]}
                      data-active={selectedFilter ? 'true' : 'false'}
                      aria-pressed={selectedFilter}
                      onClick={() => setFilter(item.key)}
                      className={cn(
                        'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors',
                        selectedFilter
                          ? item.activeClass
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      {item.label}
                      <span
                        className={cn(
                          'tabular-nums',
                          selectedFilter ? 'text-white/85' : 'text-slate-400',
                        )}
                      >
                        {filterCounts[item.key]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 주요 액션 버튼 */}
              <div className="flex flex-wrap items-center gap-1.5">
                {busy && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled
                      icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {ko.actions.skip}
                    </Button>
                    <Button
                      size="sm"
                      loading
                      icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                    >
                      텍스트 인식 실행 중…
                    </Button>
                  </>
                )}
                {!busy && allSuccess && (
                  <Button
                    size="sm"
                    data-testid="ocr-next-button"
                    onClick={handleProceed}
                    icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
                  >
                    다음 단계
                  </Button>
                )}
                {hasFailures && !retryPickerOpen && (
                  <>
                    {!busy && (
                      <Button
                        variant="secondary"
                        size="sm"
                        data-testid="ocr-proceed-partial"
                        onClick={handleProceed}
                      >
                        {counts.success > 0
                          ? `성공한 ${counts.success}장으로 다음 단계`
                          : '텍스트 인식 없이 다음 단계'}
                      </Button>
                    )}
                    {/* 실행 중(busy)에도 실패 항목이 있으면 즉시 재시도 선택을 열 수 있다 */}
                    <Button
                      size="sm"
                      data-testid="ocr-open-retry"
                      onClick={openRetryPicker}
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                    >
                      실패 항목 재시도 ({counts.error})
                    </Button>
                  </>
                )}
                {hasFailures && retryPickerOpen && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-testid="ocr-retry-cancel-top"
                      onClick={() => setRetryPickerOpen(false)}
                      icon={<X className="h-3.5 w-3.5" aria-hidden />}
                    >
                      취소
                    </Button>
                    <Button
                      size="sm"
                      data-testid="ocr-retry-start-top"
                      onClick={handleRetrySelected}
                      disabled={selectedRetryCount === 0}
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                    >
                      선택한 {selectedRetryCount}개 다시 시작
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </StickyActionBar>

        {/* 오류 */}
        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p className="min-w-0 break-words">{error}</p>
          </div>
        )}

        {!active && (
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
                  <span className="font-semibold text-blue-700">‘{ko.actions.skip}’</span> 버튼으로 바로
                  다음 단계로 이동하세요.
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
                    const activeLanguage = ocrLanguage === language.value;
                    return (
                      <button
                        key={language.value}
                        type="button"
                        role="radio"
                        aria-checked={activeLanguage}
                        onClick={() => setOcrLanguage(language.value)}
                        className={cn(
                          'flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-all',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                          activeLanguage
                            ? 'border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-600/15'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                        )}
                      >
                        <span className="text-[13px] font-semibold leading-tight">{language.label}</span>
                        <span className={cn('mt-0.5 text-[10px]', activeLanguage ? 'text-blue-500' : 'text-slate-400')}>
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
                  <p className="text-[13px] font-semibold text-slate-800 md:text-sm">Searchable PDF 생성</p>
                  <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:text-[13px]">
                    원본 이미지 위에 투명 텍스트 레이어를 얹어, 검색과 복사가 가능한 Searchable PDF로 만듭니다.
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Google Cloud Vision의 월 1,000페이지 무료 한도 안에서 사용자 본인 API 키로 과금됩니다. 최대 {OCR_MAX_CONCURRENCY}개씩
                    병렬로 요청합니다.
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
            </section>
          </>
        )}

        {active && (
          <>
            {/* 실패 항목 선택 재시도 바둑판 — 메인 바둑판 위쪽에서 바로 열린다 */}
            {retryPickerOpen && failedTasks.length > 0 && (
              <section
                data-testid="ocr-retry-picker"
                className="mt-3 rounded-2xl border-2 border-blue-200 bg-white p-3 shadow-sm shadow-blue-100/60 md:p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 mr-auto">
                    <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900 md:text-sm">
                      <RotateCcw className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                      다시 시도할 실패 항목 선택
                    </h2>
                    <p className="mt-0.5 break-keep text-[11.5px] text-slate-500 md:text-[13px]">
                      기본으로 실패한 항목이 모두 선택되어 있습니다. 선택한 항목은 지금 실행 중인 큐에 바로
                      다시 들어갑니다.{' '}
                      <span data-testid="retry-selection-count" className="font-semibold text-blue-700">
                        {failedTasks.length}개 중 {selectedRetryCount}개 선택됨
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="retry-toggle-all"
                      onClick={toggleAllRetries}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
                    >
                      {allRetriesSelected ? '전체 해제' : '전체 선택'}
                    </button>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-testid="retry-picker-cancel"
                      onClick={() => setRetryPickerOpen(false)}
                      icon={<X className="h-3.5 w-3.5" aria-hidden />}
                    >
                      취소
                    </Button>
                    <Button
                      size="sm"
                      data-testid="retry-start"
                      onClick={handleRetrySelected}
                      disabled={selectedRetryCount === 0}
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                    >
                      선택한 {selectedRetryCount}개 다시 시작
                    </Button>
                  </div>
                </div>

                <ul
                  data-testid="retry-grid"
                  className="mt-3 grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 md:gap-3"
                >
                  {failedTasks.map((task) => {
                    const file = fileById.get(task.fileId);
                    const checked = retrySelected.has(task.fileId);
                    return (
                      <li key={task.fileId} className="tile-cv">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          aria-label={`${task.order}번 ${task.fileName} 다시 시도 ${checked ? '선택 해제' : '선택'}`}
                          data-testid="retry-tile"
                          data-file-id={task.fileId}
                          data-selected={checked ? 'true' : 'false'}
                          onClick={() => toggleRetrySelection(task.fileId)}
                          className={cn(
                            'block w-full overflow-hidden rounded-xl border-2 bg-white text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                            checked
                              ? 'border-blue-500 ring-2 ring-blue-500/20'
                              : 'border-slate-200 opacity-60 hover:opacity-100',
                          )}
                        >
                          <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[4/3]">
                            {file?.previewUrl && (
                              <img
                                src={file.previewUrl}
                                alt={task.fileName}
                                loading="lazy"
                                decoding="async"
                                draggable={false}
                                className="absolute inset-0 h-full w-full object-cover"
                              />
                            )}
                            <div
                              className="absolute inset-0 bg-slate-900/20"
                              title={task.error ? errorTitle(task.error) : undefined}
                            />
                            <span className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow ring-2 ring-white">
                              {task.order}
                            </span>
                            <span
                              data-testid="retry-check"
                              className={cn(
                                'absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-sm transition-colors',
                                checked
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-white/90 bg-white/80 text-transparent',
                              )}
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                            </span>
                            {task.error && (
                              <span className="absolute inset-x-1.5 bottom-1.5 flex items-center">
                                <span className="max-w-full truncate rounded-md bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                                  {shortErrorText(task.error)}
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="px-2 py-1.5">
                            <p
                              className="truncate text-[11px] font-semibold text-slate-800"
                              title={task.fileName}
                            >
                              {task.order}. {task.fileName}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* 라이브 바둑판 그리드 (상태 필터 적용) */}
            <ul
              data-testid="ocr-live-grid"
              data-filter={filter}
              className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:mt-4 md:grid-cols-4 md:gap-3"
            >
              {visibleTasks.map((task) => {
                const file = fileById.get(task.fileId);
                const isError = task.status === 'error';
                return (
                  <li
                    key={task.fileId}
                    className="tile-cv"
                    data-testid="ocr-live-tile"
                    data-status={task.status}
                    data-file-id={task.fileId}
                    data-order={task.order}
                  >
                    <button
                      type="button"
                      disabled={!isError}
                      aria-label={
                        isError && task.error
                          ? `${task.order}번 ${task.fileName} — ${shortErrorText(task.error)}. 눌러서 다시 시도할 항목 선택`
                          : `${task.order}번 ${task.fileName} — ${TASK_STATUS_LABEL[task.status]}`
                      }
                      onClick={() => {
                        if (!isError) return;
                        if (retryPickerOpen) toggleRetrySelection(task.fileId);
                        else openRetryPicker();
                      }}
                      className={cn(
                        'group relative block w-full overflow-hidden rounded-xl border-2 bg-white text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                        isError ? 'cursor-pointer' : 'cursor-default',
                        task.status === 'error'
                          ? 'border-red-300'
                          : task.status === 'running'
                            ? 'border-emerald-300'
                            : task.status === 'success'
                              ? 'border-emerald-200'
                              : 'border-slate-200',
                      )}
                    >
                      <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[4/3]">
                        {file?.previewUrl ? (
                          <img
                            src={file.previewUrl}
                            alt={task.fileName}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                        ) : (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <FileText className="h-7 w-7 text-slate-400" aria-hidden />
                          </span>
                        )}

                        {/* 대기 중: 연한 반투명 커버 + 무채색 T 원형 */}
                        {task.status === 'queued' && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-200/75 backdrop-blur-[1px]">
                            <TextRecognitionSpinner status="queued" size="md" />
                            <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 shadow-sm">
                              대기 중
                            </span>
                          </div>
                        )}

                        {/* 진행 중: 반투명 커버 + 녹색 회전 T 스피너 */}
                        {task.status === 'running' && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-900/45 backdrop-blur-[1px]">
                            <TextRecognitionSpinner status="running" size="md" />
                            <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">
                              인식 중…
                            </span>
                          </div>
                        )}

                        {/* 실패: 붉은 틴트 커버 + 빨간 T 원형 + 짧은 오류 라벨(HTTP 상태 포함) 배지 */}
                        {task.status === 'error' && task.error && (
                          <div
                            data-testid="ocr-error-cover"
                            title={errorTitle(task.error)}
                            className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-red-500/25 px-2 backdrop-blur-[1px]"
                          >
                            <TextRecognitionSpinner status="error" size="md" />
                            <span
                              data-testid="ocr-error-label"
                              className="max-w-full truncate rounded-full bg-red-600 px-2 py-0.5 text-[10.5px] font-bold text-white shadow-sm"
                            >
                              {shortErrorText(task.error)}
                            </span>
                          </div>
                        )}

                        {/* 순서 배지 */}
                        <span
                          className={cn(
                            'absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white shadow ring-2 ring-white',
                            task.status === 'error' ? 'bg-red-600' : 'bg-blue-600/95',
                          )}
                        >
                          {task.order}
                        </span>

                        {/* 성공: 커버 벗겨짐 + 우상단 작은 녹색 체크 배지 */}
                        {task.status === 'success' && (
                          <span
                            data-testid="ocr-success-badge"
                            className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow ring-2 ring-white"
                          >
                            <Check className="h-3 w-3" strokeWidth={3.5} aria-hidden />
                          </span>
                        )}

                        {/* 재시도 회차 (2회 이상 시도한 경우) */}
                        {task.attempt > 1 && task.status !== 'queued' && (
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                            {task.attempt}회차
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 px-1.5 py-1">
                        <span className="shrink-0 text-[10px] font-bold text-slate-400">{task.order}</span>
                        <span
                          className="min-w-0 truncate text-[10.5px] font-medium text-slate-600"
                          title={task.fileName}
                        >
                          {task.fileName}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* 상태 필터 결과 없음 */}
            {visibleTasks.length === 0 && (
              <div
                data-testid="ocr-filter-empty"
                className="mt-3 rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center text-[13px] text-slate-500"
              >
                ‘{FILTER_LABEL[filter]}’ 상태인 항목이 없습니다.{' '}
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="font-semibold text-blue-600 underline underline-offset-2"
                >
                  전체 보기
                </button>
              </div>
            )}

            {/* 전체 성공 안내 */}
            {allSuccess && (
              <div
                data-testid="ocr-complete-banner"
                role="status"
                className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] font-medium text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                <p>
                  전체 {counts.total}장 텍스트 인식을 완료했습니다. 이미지를 확인한 뒤 ‘다음 단계’로
                  진행하세요.
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* 스크롤 시에만 작게 노출되는 맨 위로 버튼 */}
      {showBackToTop && (
        <button
          type="button"
          data-testid="back-to-top"
          aria-label="맨 위로"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-5 right-4 z-30 inline-flex h-9 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-3 text-[11.5px] font-bold text-slate-600 shadow-lg shadow-slate-900/10 backdrop-blur transition-colors hover:border-blue-200 hover:text-blue-600 md:bottom-6 md:right-6"
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden /> 맨 위로
        </button>
      )}
    </>
  );
}
