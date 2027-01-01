import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Info,
  Layers,
  RotateCcw,
  SkipForward,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import MobileActionBar from '../ui/MobileActionBar';
import StickyActionBar from './StickyActionBar';
import OcrSettingsBar, { OcrRunBar } from './ocr/OcrSettingsBar';
import OcrTextModal from './ocr/OcrTextModal';
import OcrToolPrepareToast from './ocr/OcrToolPrepareToast';
import OcrTaskGrid, { OcrFilterBar, type OcrFilter, type OcrTaskView } from './ocr/OcrTaskGrid';
import OcrEngineCards from './ocr/OcrEngineCards';
import LocalOcrPanel from './ocr/LocalOcrPanel';
import LanguagePickerSheet from './ocr/LanguagePickerSheet';
import {
  usePdfWorkflowStore,
  type OcrEngine,
  type OcrPageResult,
  type WorkflowFile,
} from '../../store/usePdfWorkflowStore';
import { useGoogleAuthStore } from '../../store/useGoogleAuthStore';
import { cn } from '../../utils/cn';
import { trackEvent } from '../../utils/analytics';
import { classifyOcrError } from '../../utils/ocrError';
import { createOcrTask, OCR_MAX_CONCURRENCY, type OcrLine, type OcrQueuedTask } from '../../utils/ocr';
import {
  createLocalOcrTask,
  disposeLocalOcrWorker,
  getLocalOcrConcurrency,
  type LocalOcrProgress,
  type LocalOcrQueuedTask,
} from '../../utils/localOcr';
import {
  addLocalOcrLangs,
  localOcrLangComboKey,
  localOcrLangsLabel,
  toggleLocalOcrLang,
  type LocalOcrLangCode,
} from '../../utils/localOcrLanguages';
import { TaskQueue } from '../../utils/taskQueue';

/**
 * 상태 복원용 초기 태스크 목록 — store 의 `ocrPages` 에 인식 결과가 남아 있는 파일은 `success` 로,
 * 아직 인식하지 못한 파일은 `idle` 로 되살린다. (라우트를 옮겼다 돌아와도 초록 체크 · `T` 버튼 · 완료 안내가 유지된다)
 * 인식 결과가 하나도 없으면 빈 배열을 돌려 `active` 이전 상태(깨끗한 썸네일 바둑판)로 둔다.
 */
function hydrateTasksFromOcrPages(
  files: WorkflowFile[],
  ocrPages: OcrPageResult[],
): OcrTaskView[] {
  if (ocrPages.length === 0) return [];
  const recognizedIds = new Set(ocrPages.map((page) => page.fileId));
  return files.map((file, index) => ({
    fileId: file.id,
    fileName: file.file.name,
    order: index + 1,
    status: recognizedIds.has(file.id) ? 'success' : 'idle',
    attempt: recognizedIds.has(file.id) ? 1 : 0,
  }));
}

export default function OcrStep() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    mode,
    files,
    ocrApiKey,
    ocrEngine,
    ocrLangs,
    ocrLangCards,
    ocrPages,
    setApiKey,
    setOcrEngine,
    setOcrLangs,
    setOcrLangCards,
    setOcrRunning,
    applyOcr,
    updateOcrText,
    updateOcrLines,
    skipOcr,
  } = usePdfWorkflowStore();

  const [error, setError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  // store(`ocrPages`)에 남아 있는 인식 결과로 태스크 상태를 되살린다 — /ocr → 다른 단계 → /ocr 로 돌아와도 유지된다.
  const [tasks, setTasks] = useState<OcrTaskView[]>(() => hydrateTasksFromOcrPages(files, ocrPages));
  const [filter, setFilter] = useState<OcrFilter>('all');
  const [retryPickerOpen, setRetryPickerOpen] = useState(false);
  const [retrySelected, setRetrySelected] = useState<Set<string>>(() => new Set());
  /** 실패 항목 선택 모드에 들어가기 전의 상태 필터 — 취소하면 이 필터로 되돌린다 */
  const filterBeforeRetryRef = useRef<OcrFilter>('all');
  const [showBackToTop, setShowBackToTop] = useState(false);
  /** `T` 버튼으로 인식된 텍스트 모달을 열어 둔 파일 ID */
  const [textModalFileId, setTextModalFileId] = useState<string | null>(null);
  /**
   * 결과 화면(인식 완료 후)에서 `방식 변경` 으로 연 방식 · 설정 편집 상태.
   * 인식 결과(태스크 · ocrPages)는 그대로 둔 채 방식 카드와 설정 패널을 보여 준다 —
   * `취소` 하면 고르기 전(키 · 방식 · 언어)으로 되돌아가고, `텍스트 인식` 을 누르면 새 설정으로 다시 인식한다.
   */
  const [enginePickerOpen, setEnginePickerOpen] = useState(false);
  /** 편집을 열기 전의 API 키 · 방식 · 언어 스냅샷 — `취소` 시 되돌린다. */
  const engineSnapshotRef = useRef<{
    apiKey: string;
    engine: OcrEngine;
    langs: LocalOcrLangCode[];
    cards: LocalOcrLangCode[];
  } | null>(null);
  /** 무료 인식 진행 상태(언어 데이터 준비 · 인식 %) */
  const [localProgress, setLocalProgress] = useState<LocalOcrProgress | null>(null);
  /** 체크카드 선택이 막혔을 때의 가벼운 안내 (`max` · `min`) */
  const [langNotice, setLangNotice] = useState<'max' | 'min' | null>(null);
  const langNoticeTimerRef = useRef<number | null>(null);
  /** `+ 언어 추가` 하단 시트 열림 여부 */
  const [langSheetOpen, setLangSheetOpen] = useState(false);
  /** 실행 중 `중단` 을 눌러 멈춘 뒤의 안내 — 완료된 페이지 보존 · 다른 방식으로 재실행을 알린다. */
  const [stoppedNotice, setStoppedNotice] = useState(false);
  /** 실행 세대 — 중단 직후 준비 중이던 이전 실행이 뒤늦게 큐를 시작하지 않게 막는다. */
  const runSeqRef = useRef(0);

  const keyInputRef = useRef<HTMLInputElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollToPanelRef = useRef(false);
  const queueRef = useRef<TaskQueue<OcrPageResult, OcrQueuedTask | LocalOcrQueuedTask> | null>(null);
  // 기존 인식 결과로 시드한다 — 부분 재시도 · 새 파일 추가 후 인식에서도 이전에 인식한 페이지가 지워지지 않는다.
  const resultsRef = useRef<Map<string, OcrPageResult>>(
    new Map(ocrPages.map((page) => [page.fileId, page])),
  );
  const disposedRef = useRef(false);
  /** 재시도 선택 바둑판이 열린 뒤 이미 목록에 반영된 실패 항목 ID (새로 실패한 항목만 자동 선택하기 위함) */
  const knownFailedRef = useRef<Set<string>>(new Set());
  /** 무료 인식 — 진행 중인 태스크별 최신 진행률 (병렬 워커들의 진행률을 한 줄 진행 표시로 합친다) */
  const localTaskProgressRef = useRef<Map<string, LocalOcrProgress>>(new Map());
  /** 무료 인식 — 이번 배치의 대상 수와 이미 끝난(성공 · 실패) 항목 수 */
  const localBatchRef = useRef<{ total: number; done: number }>({ total: 0, done: 0 });
  /** 무료 인식 — 이번 배치에서 이미 완료로 센 태스크 key (재시도 때 중복 계산을 막는다) */
  const localDoneKeysRef = useRef<Set<string>>(new Set());

  // 페이지 이탈 · 언마운트 시 진행 중인 요청을 중단하고 로컬 인식 워커를 정리한다.
  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      queueRef.current?.cancel();
      queueRef.current = null;
      if (langNoticeTimerRef.current !== null) {
        window.clearTimeout(langNoticeTimerRef.current);
        langNoticeTimerRef.current = null;
      }
      void disposeLocalOcrWorker();
    };
  }, []);

  // 대상 언어 조합이 바뀌면 이전 조합의 워커를 정리한다(다음 실행에서 새 조합으로 다시 준비).
  const langCombo = localOcrLangComboKey(ocrLangs);
  const previousLangComboRef = useRef<string>(langCombo);
  useEffect(() => {
    if (previousLangComboRef.current === langCombo) return;
    previousLangComboRef.current = langCombo;
    void disposeLocalOcrWorker();
  }, [langCombo]);

  // 무료 인식에서 다른 방식으로 바꾸면 풀에 남아 있는 워커를 모두 정리한다(메모리 반환).
  const previousEngineRef = useRef<OcrEngine | null>(ocrEngine);
  useEffect(() => {
    if (previousEngineRef.current === 'free' && ocrEngine !== 'free') void disposeLocalOcrWorker();
    previousEngineRef.current = ocrEngine;
  }, [ocrEngine]);

  // 대량 목록에서 아래로 스크롤했을 때만 `↑ 맨 위로` 플로팅 버튼을 작게 노출한다.
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 600);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const counts = useMemo(() => {
    const next = { total: tasks.length, running: 0, queued: 0, success: 0, error: 0, idle: 0 };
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
  const ocrPageByFile = useMemo(
    () => new Map(ocrPages.map((page) => [page.fileId, page])),
    [ocrPages],
  );
  // 마운트된 동안 파일 목록이 바뀌면(추가 · 삭제 · 순서 변경) 태스크 목록을 파일 순서에 맞춘다.
  // 이미 실행한 태스크의 상태는 그대로 두고, 새로 들어온 파일만 ocrPages 여부로 성공/대기 상태를 정한다.
  useEffect(() => {
    setTasks((prev) => {
      if (prev.length === 0) return prev;
      const previousById = new Map(prev.map((task) => [task.fileId, task]));
      let changed = prev.length !== files.length;
      const next = files.map((file, index) => {
        const existing = previousById.get(file.id);
        if (existing) {
          if (existing.order === index + 1 && existing.fileName === file.file.name) return existing;
          changed = true;
          return { ...existing, order: index + 1, fileName: file.file.name };
        }
        changed = true;
        const recognized = ocrPageByFile.has(file.id);
        return {
          fileId: file.id,
          fileName: file.file.name,
          order: index + 1,
          status: recognized ? 'success' : 'idle',
          attempt: recognized ? 1 : 0,
        } as OcrTaskView;
      });
      return changed ? next : prev;
    });
  }, [files, ocrPageByFile]);
  const failedTasks = useMemo(() => tasks.filter((task) => task.status === 'error'), [tasks]);
  const visibleTasks = useMemo(
    () => (filter === 'all' ? tasks : tasks.filter((task) => task.status === filter)),
    [tasks, filter],
  );
  /** 인식 전(idle) 바둑판 — 아직 실행하지 않았거나 다시 돌아온 화면에서는 파일 썸네일을 그대로 보여 준다(T 배지 없음). */
  const idleTasks = useMemo<OcrTaskView[]>(
    () =>
      files.map((file, index) => ({
        fileId: file.id,
        fileName: file.file.name,
        order: index + 1,
        status: 'idle',
        attempt: 0,
      })),
    [files],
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

  // 선택 모드가 열린 뒤 실패 항목이 하나도 남지 않으면(모두 재시도로 빠짐 등) 선택 모드를 닫는다.
  useEffect(() => {
    if (!retryPickerOpen || failedTasks.length > 0) return;
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
    setFilter((prev) => (prev === 'error' ? 'all' : prev));
  }, [retryPickerOpen, failedTasks.length]);

  const active = tasks.length > 0;
  const busy = counts.running > 0 || counts.queued > 0;
  /** 끝난 항목(성공 + 실패) 수 — 실행 중 버튼의 `인식 중… N / M` 진행 표시에 쓴다. */
  const doneCount = counts.success + counts.error;
  /** 바둑판에 넣을 타일 — 실행 전에는 깨끗한 썸네일(idle), 실행 후에는 실제 태스크 상태 */
  const gridTasks = active ? visibleTasks : idleTasks;
  /** 방식 카드 · 설정 패널을 보여 줄지 — 실행 전에는 항상, 결과 화면에서는 `방식 변경` 중일 때만 */
  const showSetup = !active || enginePickerOpen;
  /** `텍스트 인식` 실행 버튼을 보여 줄지 — 인식 방식(무료 · Google API)을 고른 뒤에만 보여 준다 */
  const runReady = ocrEngine !== null;
  const langLabel = localOcrLangsLabel(ocrLangs, t);
  /** 무료 인식을 이 기기에서 몇 장까지 동시에 돌릴 수 있는지(장 수 상한 포함) — 배지 문구에 쓴다 */
  const freeConcurrency = getLocalOcrConcurrency(Math.max(files.length, counts.total));
  // 텍스트 인식 큐 실행 상태를 전역 스토어에 반영한다(새로고침 · 이탈 경고 활성 조건).
  useEffect(() => {
    setOcrRunning(busy);
  }, [busy, setOcrRunning]);
  useEffect(() => () => setOcrRunning(false), [setOcrRunning]);
  // 실행이 끝나면 무료 인식 진행 표시를 지운다.
  useEffect(() => {
    if (!busy) setLocalProgress(null);
  }, [busy]);
  // 방식 카드를 눌렀을 때 카드 아래 설정 패널로 부드럽게 내려간다(실행 전 화면).
  useEffect(() => {
    if (!scrollToPanelRef.current) return;
    scrollToPanelRef.current = false;
    if (active || !ocrEngine) return;
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [ocrEngine, active]);
  const localProgressText = useMemo(() => {
    if (!localProgress) return null;
    if (localProgress.phase === 'downloading') {
      return t('ocr.local.progress.downloading', { 0: localProgress.percent });
    }
    if (localProgress.phase === 'preparing') return t('ocr.local.progress.preparing');
    return t('ocr.local.progress.recognizing', { 0: localProgress.percent });
  }, [localProgress, t]);
  /**
   * 병렬로 도는 무료 인식 태스크들의 진행률을 하나의 진행 표시로 합친다.
   * (끝난 항목 수 + 진행 중인 항목들의 평균 진행률) / 전체 대상 수 → 워커가 여러 개여도 한 줄이 튀지 않는다.
   */
  const publishLocalProgress = () => {
    if (disposedRef.current) return;
    const activeProgress = [...localTaskProgressRef.current.values()];
    if (activeProgress.length === 0) return;
    const downloading = activeProgress.filter((progress) => progress.phase === 'downloading');
    if (downloading.length > 0) {
      setLocalProgress({
        phase: 'downloading',
        percent: Math.max(...downloading.map((progress) => progress.percent)),
      });
      return;
    }
    const recognizing = activeProgress.filter((progress) => progress.phase === 'recognizing');
    const { total, done } = localBatchRef.current;
    if (recognizing.length > 0 && total > 0) {
      const inFlight = recognizing.reduce(
        (sum, progress) => sum + Math.max(0, Math.min(100, progress.percent)) / 100,
        0,
      );
      const percent = Math.max(0, Math.min(100, Math.round(((done + inFlight) / total) * 100)));
      setLocalProgress({ phase: 'recognizing', percent });
      return;
    }
    setLocalProgress({ phase: 'preparing', percent: 0 });
  };
  const hasFailures = counts.error > 0;
  const allSuccess =
    active && !busy && counts.error === 0 && counts.idle === 0 && counts.success === counts.total;
  /** 복원된 화면에서 일부만 인식된 상태(성공 + 미실행) — 성공한 장으로 다음 단계로 갈 수 있다. */
  const hasPartialSuccess = active && !busy && !allSuccess && !hasFailures && counts.success > 0;
  /** 뒤늦게 추가되어 아직 인식하지 않은 파일 ID — 이 장들만 골라 인식할 수 있다. */
  const idleFileIds = tasks.filter((task) => task.status === 'idle').map((task) => task.fileId);
  const hasIdle = active && !busy && idleFileIds.length > 0;
  const selectedRetryCount = failedTasks.filter((task) => retrySelected.has(task.fileId)).length;
  const allRetriesSelected = failedTasks.length > 0 && selectedRetryCount === failedTasks.length;

  if (!mode) return <Navigate to="/" replace />;
  if (files.length === 0) return <Navigate to="/upload" replace />;
  // PDF → Image 는 텍스트 인식 단계를 쓰지 않는다. 직접 진입하면 파일 첨부 화면으로 보낸다.
  if (mode === 'pdf-to-image') return <Navigate to="/upload" replace />;

  /** 지금까지 성공한 페이지를 파일 순서대로 모아 store(`ocrPages`)에 반영한다. */
  const syncSuccessPages = () => {
    const pages = files
      .map((file) => resultsRef.current.get(file.id))
      .filter((page): page is OcrPageResult => Boolean(page));
    if (pages.length > 0) applyOcr(pages);
  };

  const handleSkip = () => {
    if (busy) return;
    skipOcr();
    navigate('/merge');
  };

  /**
   * 텍스트 인식 실행. `onlyFileIds` 를 주면 그 파일들만 인식한다(뒤늦게 추가된 미인식 장).
   * 기존 `resultsRef`(이전 성공 결과)는 그대로 두어, 부분 인식이 이전에 인식한 페이지를 지우지 않는다.
   */
  const handleRun = async (onlyFileIds?: string[]) => {
    if (busy) return;
    if (!ocrEngine) {
      setError(t('ocr.engine.selectFirst'));
      cardsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (ocrEngine === 'google' && !ocrApiKey.trim()) {
      // 키가 없으면 이동하지 않고 키 입력칸으로 시선을 모은다.
      setError(t('ocr.error.noKey'));
      keyInputRef.current?.focus();
      keyInputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const runSeq = ++runSeqRef.current;
    setError(null);
    setStoppedNotice(false);
    // 방식 · 설정 편집 중이었다면 스냅샷을 버리고 편집 패널을 닫은 뒤 실행한다.
    engineSnapshotRef.current = null;
    setEnginePickerOpen(false);
    setLocalProgress(null);

    const targetSet = onlyFileIds ? new Set(onlyFileIds) : null;
    const runEntries = files
      .map((file, index) => ({ file, index }))
      .filter(({ file }) => !targetSet || targetSet.has(file.id));
    if (runEntries.length === 0) return;
    localTaskProgressRef.current.clear();
    localDoneKeysRef.current.clear();
    localBatchRef.current = { total: runEntries.length, done: 0 };

    queueRef.current?.cancel();
    queueRef.current = null;
    setFilter('all');
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
    // 대상 파일만 queued 로 바꾸고, 기존 성공 · 대기 항목과 store 의 결과(resultsRef)는 유지한다.
    setTasks((prev) => {
      const previousById = new Map(prev.map((task) => [task.fileId, task]));
      return files.map((file, index) => {
        const existing = previousById.get(file.id);
        const isTarget = !targetSet || targetSet.has(file.id);
        if (!isTarget && existing) {
          return { ...existing, order: index + 1, fileName: file.file.name };
        }
        return {
          fileId: file.id,
          fileName: file.file.name,
          order: index + 1,
          status: 'queued',
          attempt: targetSet ? (existing?.attempt ?? 0) : 0,
        };
      });
    });

    const apiKey = ocrApiKey.trim();
    const queuedTasks: Array<OcrQueuedTask | LocalOcrQueuedTask> = [];

    if (ocrEngine === 'free') {
      // 무료(브라우저 로컬) 인식 — API 키 · 서버 요청 없이 기기 안에서 처리한다.
      for (const { file, index } of runEntries) {
        const task = createLocalOcrTask(
          { id: file.id, file: file.file, width: file.width, height: file.height },
          ocrLangs,
          (progress) => {
            if (disposedRef.current) return;
            // 진행률을 이 태스크 항목에만 기록한다 — 병렬 워커가 서로의 진행률을 덮어쓰지 않는다.
            localTaskProgressRef.current.set(file.id, progress);
            publishLocalProgress();
          },
        );
        task.order = index + 1;
        queuedTasks.push(task);
      }
    } else {
      // 저장 방식이 Google Drive이고 연동돼 있으며, 저장된 키와 다르면 인식을 시작할 때 조용히 최신 키로 반영한다.
      const google = useGoogleAuthStore.getState();
      if (google.keyStorageMode === 'drive' && google.accessToken && google.lastSyncedKey !== apiKey) {
        void google.saveApiKey(apiKey);
      }
      // 모든 POST 요청을 `{ key, url, request, parseResponse }` 태스크 객체로 변수화한다.
      const prepared = await Promise.all(
        runEntries.map(async ({ file, index }) => {
          try {
            const task = await createOcrTask(
              { id: file.id, file: file.file, width: file.width, height: file.height },
              apiKey,
            );
            task.order = index + 1;
            return { task };
          } catch (caught) {
            return { fileId: file.id, caught };
          }
        }),
      );
      if (disposedRef.current || runSeq !== runSeqRef.current) return;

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
    }
    if (queuedTasks.length === 0) return;

    trackEvent('ocr_run', { page_count: queuedTasks.length, engine: ocrEngine });

    // 무료 인식은 기기에 맞춘 병렬 워커 풀로 처리한다(모바일 최대 2 · 데스크톱 최대 4, 장 수를 넘지 않는다).
    const concurrency =
      ocrEngine === 'free' ? getLocalOcrConcurrency(runEntries.length) : OCR_MAX_CONCURRENCY;
    const queue = new TaskQueue<OcrPageResult, OcrQueuedTask | LocalOcrQueuedTask>({
      concurrency,
      onTaskUpdate: (key, update) => {
        if (disposedRef.current) return;
        if (ocrEngine === 'free') {
          const doneKeys = localDoneKeysRef.current;
          if (update.status === 'success' || update.status === 'error') {
            localTaskProgressRef.current.delete(key);
            if (!doneKeys.has(key)) {
              doneKeys.add(key);
              localBatchRef.current.done += 1;
            }
            publishLocalProgress();
          } else if (update.status === 'queued' && doneKeys.delete(key)) {
            // 실패 항목 재시도 — 진행 중으로 돌아왔으므로 완료 수에서 다시 뺀다.
            localBatchRef.current.done = Math.max(0, localBatchRef.current.done - 1);
          }
        }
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

  /**
   * 실행 중 `중단` — 진행 중 · 대기 중인 작업과 로컬 워커를 즉시 멈춘다.
   * 스캔한 이미지와 이미 성공한 페이지(결과 · 태스크 상태)는 그대로 두고, 멈춘 항목만 `idle` 로 되돌린다.
   * 멈추면 상단 `방식 변경` 이 다시 보여 다른 방식(예: Google API)으로 바로 다시 실행할 수 있다.
   */
  const handleStop = () => {
    if (!busy) return;
    runSeqRef.current += 1;
    const queue = queueRef.current;
    queueRef.current = null;
    queue?.cancel();
    void disposeLocalOcrWorker();
    localTaskProgressRef.current.clear();
    localDoneKeysRef.current.clear();
    localBatchRef.current = { total: 0, done: 0 };
    setLocalProgress(null);
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
    setTasks((prev) =>
      prev.map((task) =>
        task.status === 'running' || task.status === 'queued'
          ? { ...task, status: 'idle' }
          : task,
      ),
    );
    setFilter((prev) => (prev === 'running' || prev === 'queued' ? 'all' : prev));
    setStoppedNotice(true);
    trackEvent('ocr_stop', { engine: ocrEngine ?? 'free', completed: counts.success });
  };

  /** 무료 또는 Google API 카드 선택 — 실행 전에는 고른 카드의 설정 패널로 내려간다. */
  const handleSelectEngine = (next: OcrEngine) => {
    if (busy) return;
    setError(null);
    if (next === ocrEngine) {
      if (!active) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!active) scrollToPanelRef.current = true;
    setOcrEngine(next);
  };

  /** 결과 화면의 `방식 변경` — 인식 결과는 그대로 두고 방식 카드 · 설정 패널을 연다. */
  const openEnginePicker = () => {
    if (busy || !ocrEngine) return;
    engineSnapshotRef.current = {
      apiKey: ocrApiKey,
      engine: ocrEngine,
      langs: [...ocrLangs],
      cards: [...ocrLangCards],
    };
    setError(null);
    useGoogleAuthStore.getState().clearError();
    setEnginePickerOpen(true);
  };

  /** 방식 · 설정 편집 취소 — 편집 중에 바꾼 내용을 되돌리고 기존 결과를 유지한 채 닫는다. */
  const cancelEnginePicker = () => {
    const snapshot = engineSnapshotRef.current;
    if (snapshot) {
      setApiKey(snapshot.apiKey);
      setOcrEngine(snapshot.engine);
      setOcrLangs(snapshot.langs);
      setOcrLangCards(snapshot.cards);
    }
    engineSnapshotRef.current = null;
    setError(null);
    useGoogleAuthStore.getState().clearError();
    setEnginePickerOpen(false);
  };

  /** 체크카드 선택이 막혔을 때의 가벼운 안내 — 잠시 뒤 스스로 사라진다. */
  const showLangNotice = (reason: 'max' | 'min' | null) => {
    if (langNoticeTimerRef.current !== null) {
      window.clearTimeout(langNoticeTimerRef.current);
      langNoticeTimerRef.current = null;
    }
    setLangNotice(reason);
    if (reason) {
      langNoticeTimerRef.current = window.setTimeout(() => {
        langNoticeTimerRef.current = null;
        setLangNotice(null);
      }, 3200);
    }
  };

  /** 체크카드 탭 — 선택/해제(최대 2개 · 최소 1개). 막히면 카드를 바꾸지 않고 안내만 띄운다. */
  const handleToggleLang = (code: LocalOcrLangCode) => {
    const result = toggleLocalOcrLang(ocrLangs, code);
    if (result.blocked) {
      showLangNotice(result.blocked);
      return;
    }
    showLangNotice(null);
    setOcrLangs(result.langs);
  };

  /** `+ 언어 추가` 시트에서 확인 — 카드 목록에 더하고, 빈 자리가 있으면 선택까지 채운다. */
  const handleAddLangs = (codes: LocalOcrLangCode[]) => {
    const result = addLocalOcrLangs(ocrLangCards, ocrLangs, codes);
    setOcrLangCards(result.cards);
    setOcrLangs(result.langs);
    setLangSheetOpen(false);
    showLangNotice(result.blocked);
  };

  /**
   * 실패 항목 선택 재시도 모드 — 메인 바둑판 자체를 `실패` 필터로 전환해 실패한 항목만 보여 주고
   * 모든 실패 항목을 기본 선택한다. (실행 중에도 열 수 있다)
   */
  const openRetryPicker = () => {
    const failedIds = failedTasks.map((task) => task.fileId);
    if (failedIds.length === 0) return;
    knownFailedRef.current = new Set(failedIds);
    setRetrySelected(new Set(failedIds));
    setRetryPickerOpen(true);
    filterBeforeRetryRef.current = filter;
    setFilter('error');
  };

  /** 선택 모드 취소 — 선택을 비우고 보기 필터를 열기 전으로 되돌린다. */
  const closeRetryPicker = () => {
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
    setFilter(filterBeforeRetryRef.current);
  };

  /** 상태 필터 칩 변경 — 선택 모드에서 실패 외 필터를 고르면 선택 모드를 닫는다. */
  const handleFilterChange = (next: OcrFilter) => {
    if (retryPickerOpen && next !== 'error') {
      setRetryPickerOpen(false);
      setRetrySelected(new Set());
      knownFailedRef.current = new Set();
    }
    setFilter(next);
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
      setError(t('ocr.error.retryUnavailable'));
      return;
    }
    const started = queue.retryFailed(keys);
    if (started.length === 0) {
      setError(t('ocr.error.retryUnavailable'));
      return;
    }
    setRetryPickerOpen(false);
    setRetrySelected(new Set());
    knownFailedRef.current = new Set();
    // 재시도한 타일이 그 자리에서 스피너로 바뀌는 게 보이도록 전체 보기로 복귀한다.
    setFilter('all');
  };

  /** 성공한 항목만 유지한 채 다음 단계(변환 설정)로 이동한다. */
  const handleProceed = () => {
    if (busy) return;
    if (counts.success === 0) skipOcr();
    navigate('/merge');
  };

  /** `T` 버튼으로 연 모달에 보여 줄 성공 타일과 그 인식 텍스트 */
  const textModalTask = textModalFileId
    ? tasks.find((item) => item.fileId === textModalFileId && item.status === 'success')
    : undefined;
  const textModalFile = textModalTask ? fileById.get(textModalTask.fileId) : undefined;
  const textModalPage = textModalTask
    ? (ocrPageByFile.get(textModalTask.fileId) ?? resultsRef.current.get(textModalTask.fileId))
    : undefined;
  const textModalText = textModalPage?.text ?? '';

  /**
   * 모달에서 직접 고친 텍스트를 저장 — store(`ocrPages`)와 이 화면의 결과 캐시(resultsRef)를 함께 맞춘다.
   * `nextLines` 를 함께 받으면(이미지 위 박스 편집) 각 줄의 원본 위치를 그대로 유지한 lines 로 반영한다.
   */
  const handleSaveOcrText = (fileId: string, nextText: string, nextLines?: OcrLine[]) => {
    if (nextLines) updateOcrLines(fileId, nextText, nextLines);
    else updateOcrText(fileId, nextText);
    const updated = usePdfWorkflowStore.getState().ocrPages.find((page) => page.fileId === fileId);
    if (updated) resultsRef.current.set(fileId, updated);
    trackEvent('ocr_text_edit');
  };

  return (
    <>
      <div
        className={cn(
          'mx-auto w-full px-4 pb-28 pt-5 md:px-6 md:pb-16',
          active ? 'max-w-5xl md:pt-6' : 'max-w-4xl md:pt-8',
        )}
      >
        {/* 제목 */}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">{t('ocr.title')}</h1>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            {t('ocr.badge')}
          </span>
        </div>
        <p className={cn('mt-1 text-[13px] text-slate-500 md:text-sm', active && 'hidden md:block')}>
          {t('ocr.subtitle')}
        </p>

        {/* 상단 고정 액션 바 — 스크롤 중에도 버튼 · 진행 요약 · 상태 필터가 항상 상단에 남는다 */}
        <StickyActionBar testId="ocr-sticky-bar" className="mt-3 md:mt-4">
          {enginePickerOpen ? (
            <div data-testid="ocr-engine-edit-bar" className="flex items-center gap-2">
              <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-slate-600 md:text-[13px]">
                <Layers className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
                <span className="truncate">{t('ocr.engine.change')}</span>
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="ocr-engine-edit-cancel-top"
                  onClick={cancelEnginePicker}
                  icon={<X className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                >
                  {t('action.cancel')}
                </Button>
                <span className="hidden shrink-0 md:contents">
                  <Button
                    size="sm"
                    data-testid="ocr-engine-edit-run-top"
                    onClick={() => void handleRun()}
                    icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                  >
                    {t('action.runOcr')}
                  </Button>
                </span>
              </div>
            </div>
          ) : !active ? (
            <OcrRunBar
              filesCount={files.length}
              busy={busy}
              showRun={runReady}
              onPrev={() => navigate('/upload')}
              onSkip={handleSkip}
              onRun={() => void handleRun()}
            />
          ) : (
            <div data-testid="ocr-progress" className="space-y-1.5">
              {/* 무료(기기 안) 인식 중에만 보이는 화면 이탈 주의 배너 — 인식이 끝나거나 취소되면(busy=false) 저절로 사라진다.
                  Google API 실행 중에는 브라우저를 벗어나도 서버에서 계속 처리되므로 표시하지 않는다. */}
              {busy && ocrEngine === 'free' && (
                <div
                  data-testid="ocr-local-stay-notice"
                  role="status"
                  aria-live="polite"
                  className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900"
                >
                  <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
                  <p className="min-w-0 break-keep text-[11.5px] font-semibold leading-relaxed md:text-[12px]">
                    {t('ocr.local.stayOnScreenNotice')}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p
                  data-testid="ocr-progress-summary"
                  role="status"
                  aria-live="polite"
                  className="mr-auto text-[11.5px] font-bold leading-snug text-slate-800 md:text-[13px]"
                >
                  {t('ocr.progress.summary', {
                    0: counts.total,
                    1: counts.running,
                    2: counts.queued,
                    3: counts.success,
                    4: counts.error,
                  })}
                </p>
                <span
                  data-testid="ocr-concurrency-badge"
                  className="hidden items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 sm:inline-flex"
                >
                  <Layers className="h-3 w-3" aria-hidden />{' '}
                  {ocrEngine === 'free'
                    ? freeConcurrency > 1
                      ? t('ocr.progress.concurrency', { 0: freeConcurrency })
                      : t('ocr.local.serial')
                    : t('ocr.progress.concurrency', { 0: OCR_MAX_CONCURRENCY })}
                </span>
                <span
                  data-testid="ocr-engine-chip"
                  className={cn(
                    'inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                    ocrEngine === 'free'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-blue-50 text-blue-700',
                  )}
                >
                  {ocrEngine === 'free'
                    ? `${t('ocr.engine.chipFree')} · ${langLabel}`
                    : t('ocr.engine.chipGoogle')}
                </span>
                {!busy && (
                  <button
                    type="button"
                    data-testid="ocr-engine-change"
                    onClick={openEnginePicker}
                    className="text-[11px] font-semibold text-slate-500 underline underline-offset-2 hover:text-slate-700"
                  >
                    {t('ocr.engine.change')}
                  </button>
                )}
                {busy && (
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="ocr-stop-button"
                    onClick={handleStop}
                    icon={<Square className="h-3 w-3" fill="currentColor" aria-hidden />}
                    className="ml-auto h-8 shrink-0 border-red-200 px-2.5 text-[11.5px] text-red-700 hover:border-red-300 hover:bg-red-50 active:bg-red-100 md:h-9 md:px-3 md:text-[13px]"
                  >
                    {t('ocr.action.stop')}
                  </Button>
                )}
              </div>
              {busy && ocrEngine === 'free' && localProgressText && (
                <p
                  data-testid="ocr-local-progress"
                  role="status"
                  aria-live="polite"
                  className="text-[11px] font-bold text-emerald-700 md:text-[12px]"
                >
                  {localProgressText}
                </p>
              )}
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
              <OcrFilterBar filter={filter} filterCounts={filterCounts} onFilterChange={handleFilterChange} />

              {/* 주요 액션 버튼 — 주 버튼(건너뛰기 · 인식 중 · 다음 단계)은 모바일에서 하단 바가 맡고, 여기는 데스크톱(md 이상)과 실패 재시도만 둔다 */}
              <div className="flex flex-wrap items-center gap-1.5">
                {busy && (
                  <span className="hidden md:contents">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled
                      icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {t('action.skip')}
                    </Button>
                    <Button
                      size="sm"
                      loading
                      icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {t('ocr.progress.running', { 0: doneCount, 1: counts.total })}
                    </Button>
                  </span>
                )}
                {!busy && allSuccess && (
                  <Button
                    size="sm"
                    data-testid="ocr-next-button"
                    onClick={handleProceed}
                    icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
                    className="hidden md:inline-flex"
                  >
                    {t('action.next')}
                  </Button>
                )}
                {hasPartialSuccess && (
                  <span className="hidden md:contents">
                    <Button
                      variant="secondary"
                      size="sm"
                      data-testid="ocr-proceed-partial-idle"
                      onClick={handleProceed}
                    >
                      {t('ocr.proceed.successCount', { 0: counts.success })}
                    </Button>
                  </span>
                )}
                {hasIdle && (
                  <Button
                    size="sm"
                    data-testid="ocr-run-idle-button"
                    onClick={() => void handleRun(idleFileIds)}
                    icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                  >
                    {t('ocr.proceed.idle', { 0: idleFileIds.length })}
                  </Button>
                )}
                {hasFailures && !retryPickerOpen && (
                  <>
                    {!busy && (
                      <span className="hidden md:contents">
                        <Button
                          variant="secondary"
                          size="sm"
                          data-testid="ocr-proceed-partial"
                          onClick={handleProceed}
                        >
                          {counts.success > 0
                            ? t('ocr.proceed.successCount', { 0: counts.success })
                            : t('ocr.proceed.withoutOcr')}
                        </Button>
                      </span>
                    )}
                    {/* 실행 중(busy)에도 실패 항목이 있으면 즉시 재시도 선택을 열 수 있다 */}
                    <Button
                      size="sm"
                      data-testid="ocr-open-retry"
                      onClick={openRetryPicker}
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {t('ocr.retry.open', { 0: counts.error })}
                    </Button>
                  </>
                )}
                {retryPickerOpen && (
                  <div
                    data-testid="ocr-retry-bar"
                    className="flex w-full flex-wrap items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-2"
                  >
                    <p className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-semibold text-blue-800">
                      <RotateCcw className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
                      <span data-testid="retry-selection-count" className="break-keep">
                        {t('ocr.retryPicker.count', {
                          0: failedTasks.length,
                          1: selectedRetryCount,
                        })}
                      </span>
                    </p>
                    <button
                      type="button"
                      data-testid="retry-toggle-all"
                      onClick={toggleAllRetries}
                      className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
                    >
                      {allRetriesSelected
                        ? t('ocr.retryPicker.clearAll')
                        : t('ocr.retryPicker.selectAll')}
                    </button>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-testid="ocr-retry-cancel-top"
                      onClick={closeRetryPicker}
                      icon={<X className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {t('action.cancel')}
                    </Button>
                    <Button
                      size="sm"
                      data-testid="ocr-retry-start-top"
                      onClick={handleRetrySelected}
                      disabled={selectedRetryCount === 0}
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                    >
                      {t('ocr.retry.start', { 0: selectedRetryCount })}
                    </Button>
                  </div>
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

        {/* 실행 중 중단 안내 — 완료된 페이지는 유지되고 다른 방식으로 다시 실행할 수 있다 */}
        {stoppedNotice && !busy && (
          <div
            data-testid="ocr-stopped-notice"
            role="status"
            aria-live="polite"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[12.5px] font-medium text-blue-800 md:text-[13px]"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
            <p className="min-w-0 break-keep">{t('ocr.stoppedNotice')}</p>
          </div>
        )}

        {/* 텍스트 인식 방식 선택 — 큰 카드 2장(무료 · Google API) */}
        {showSetup && (
          <div ref={cardsRef} className="scroll-mt-28">
            <OcrEngineCards engine={ocrEngine} disabled={busy} onSelect={handleSelectEngine} />
          </div>
        )}

        {/* Google API(고품질) 설정 — 기존 API 키 · Google Drive 저장 방식 패널 그대로 */}
        {showSetup && ocrEngine === 'google' && (
          <div ref={panelRef} className="mt-4 md:mt-5">
            <OcrSettingsBar
              ocrApiKey={ocrApiKey}
              onApiKeyChange={(value) => {
                setApiKey(value);
                if (error) setError(null);
              }}
              keyInputRef={keyInputRef}
              showKey={showKey}
              onToggleShowKey={() => setShowKey((value) => !value)}
              previousPageCount={ocrPages.length}
              onKeyReady={() =>
                keyInputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
              }
            />
          </div>
        )}

        {/* 무료(기본 품질) 설정 — 앱 UI 언어와 별개인 대상 언어 선택기 */}
        {showSetup && ocrEngine === 'free' && (
          <div ref={panelRef} className="mt-4 md:mt-5">
            <LocalOcrPanel
              langs={ocrLangs}
              cards={ocrLangCards}
              onToggleLang={handleToggleLang}
              onOpenPicker={() => {
                showLangNotice(null);
                setLangSheetOpen(true);
              }}
              notice={langNotice}
            />
          </div>
        )}

        {!enginePickerOpen && (
          <>
            {/* 실행 전에는 원본 썸네일만(idle · T 배지 없음), 실행 중에는 타일 위 T 스피너 커버, 완료되면 T 버튼.
                실패 항목 선택 모드에서는 메인 바둑판 자체가 실패 항목만 걸러 보여 주고 각 타일을 선택/해제한다. */}
            <OcrTaskGrid
              visibleTasks={gridTasks}
              filter={active ? filter : 'all'}
              fileById={fileById}
              retrySelecting={retryPickerOpen}
              retrySelected={retrySelected}
              onErrorTileClick={(fileId) => {
                if (retryPickerOpen) toggleRetrySelection(fileId);
                else openRetryPicker();
              }}
              onShowAll={() => handleFilterChange('all')}
              onOpenText={active ? (fileId) => setTextModalFileId(fileId) : undefined}
            />

            {/* 전체 성공 안내 */}
            {allSuccess && (
              <div
                data-testid="ocr-complete-banner"
                role="status"
                className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] font-medium text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                <p>
                  {t('ocr.completeBanner', { 0: counts.total })}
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
          aria-label={t('ocr.backToTop')}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-9 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-3 text-[11.5px] font-bold text-slate-600 shadow-lg shadow-slate-900/10 backdrop-blur transition-colors hover:border-blue-200 hover:text-blue-600 md:bottom-6 md:right-6"
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden /> {t('ocr.backToTop')}
        </button>
      )}

      {/* 모바일 하단 고정 바 — 왼쪽 `←` 이전(작게) · 오른쪽 주 액션(크게, flex-1 h-12) */}
      <MobileActionBar testId="ocr-mobile-bar">
        {enginePickerOpen ? (
          <>
            <Button
              variant="secondary"
              size="lg"
              data-testid="ocr-engine-edit-cancel-mobile"
              className="flex-1"
              onClick={cancelEnginePicker}
            >
              {t('action.cancel')}
            </Button>
            <Button
              size="lg"
              data-testid="ocr-engine-edit-run-mobile"
              loading={busy}
              onClick={() => void handleRun()}
              icon={<Sparkles className="h-5 w-5" aria-hidden />}
              className="flex-1"
            >
              {t('action.runOcr')}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="lg"
              aria-label={t('action.prevStep')}
              data-testid="ocr-prev-button-mobile"
              className="w-12 shrink-0 p-0"
              disabled={busy}
              onClick={() => navigate('/upload')}
            >
              <ArrowLeft className="h-[22px] w-[22px] shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
            </Button>
            {!active ? (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  data-testid="ocr-skip-button-mobile"
                  disabled={busy}
                  onClick={handleSkip}
                  icon={<SkipForward className="h-5 w-5 shrink-0" aria-hidden />}
                  className={cn('shrink-0 px-3.5', !runReady && 'min-w-0 flex-1')}
                >
                  {t('action.skip')}
                </Button>
                {runReady && (
                  <Button
                    size="lg"
                    data-testid="ocr-run-button-mobile"
                    loading={busy}
                    onClick={() => void handleRun()}
                    icon={<Sparkles className="h-5 w-5 shrink-0" aria-hidden />}
                    className="min-w-0 flex-1"
                  >
                    {t('action.runOcr')}
                  </Button>
                )}
              </>
            ) : busy ? (
              <>
                <Button
                  size="lg"
                  data-testid="ocr-busy-button-mobile"
                  loading
                  disabled
                  className="min-w-0 flex-1 tabular-nums"
                >
                  {t('ocr.progress.running', { 0: doneCount, 1: counts.total })}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  data-testid="ocr-stop-button-mobile"
                  onClick={handleStop}
                  icon={<Square className="h-4 w-4" fill="currentColor" aria-hidden />}
                  className="shrink-0 border-red-200 px-4 text-red-700 hover:border-red-300 hover:bg-red-50 active:bg-red-100"
                >
                  {t('ocr.action.stop')}
                </Button>
              </>
            ) : hasIdle ? (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  data-testid="ocr-proceed-partial-idle-mobile"
                  onClick={handleProceed}
                  className="shrink-0 px-3.5"
                >
                  {t('action.next')}
                </Button>
                <Button
                  size="lg"
                  data-testid="ocr-run-idle-button-mobile"
                  onClick={() => void handleRun(idleFileIds)}
                  icon={<Sparkles className="h-5 w-5 shrink-0" aria-hidden />}
                  className="min-w-0 flex-1"
                >
                  {t('ocr.proceed.idleMobile', { 0: idleFileIds.length })}
                </Button>
              </>
            ) : (
              <Button
                size="lg"
                data-testid="ocr-next-button-mobile"
                onClick={handleProceed}
                className="min-w-0 flex-1"
              >
                {t('action.next')}
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
              </Button>
            )}
          </>
        )}
      </MobileActionBar>

      {/* `+ 언어 추가` → 아래에서 올라오는 전체 언어 선택 시트 */}
      {langSheetOpen && (
        <LanguagePickerSheet
          added={ocrLangCards}
          onAdd={handleAddLangs}
          onClose={() => setLangSheetOpen(false)}
        />
      )}

      {/* 인식 완료 타일의 `T` 버튼 → 인식된 텍스트 미리보기·편집 모달 */}
      {textModalTask && (
        <OcrTextModal
          key={textModalTask.fileId}
          order={textModalTask.order}
          fileName={textModalTask.fileName}
          text={textModalText}
          lines={textModalPage?.lines ?? []}
          imageUrl={textModalFile?.previewUrl}
          imageWidth={textModalPage?.width || textModalFile?.width || 0}
          imageHeight={textModalPage?.height || textModalFile?.height || 0}
          onSave={(nextText, nextLines) =>
            handleSaveOcrText(textModalTask.fileId, nextText, nextLines)
          }
          onClose={() => setTextModalFileId(null)}
        />
      )}

      {/* 처음 쓰는 언어의 인식 데이터를 내려받는 동안만 상단 토스트 배너 — 캐시돼 있으면 뜨지 않는다 */}
      {busy && ocrEngine === 'free' && localProgress?.phase === 'downloading' && (
        <OcrToolPrepareToast percent={localProgress.percent} langsLabel={langLabel} />
      )}
    </>
  );
}
