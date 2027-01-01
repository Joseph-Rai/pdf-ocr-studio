import type { OcrPageResult } from '../store/usePdfWorkflowStore';
import type { OcrInputFile, OcrLine } from './ocr';
import type { QueuedRunTask } from './taskQueue';
import { fetchModelWithProgress } from './modelLoader';
import {
  LOCAL_OCR_LANG_BYTES,
  LOCAL_OCR_LANG_CACHE,
  localOcrLangComboKey,
  localOcrLangDataUrl,
  type LocalOcrLangCode,
} from './localOcrLanguages';

/**
 * 무료(브라우저 로컬) 텍스트 인식 — API 키 없이 기기 안에서 처리한다.
 *
 * - 인식 엔진은 동적 `import()` 로만 불러와(지연 로딩) 무료 인식을 쓰지 않는 사용자는 초기 번들 비용이 0 이다.
 * - 대상 언어 데이터(약 1.4~3MB)는 처음 한 번만 CDN 에서 내려받아 `Cache API(pdf-ocr-lang-v1)` 에 보관한다.
 *   → 앱 셸 PWA precache 에는 들어가지 않으며, IndexedDB · localStorage 는 쓰지 않는다.
 *   → 동시에 여러 워커를 만들 때도 다운로드는 단일 비행(`ensureLangData`) 약속 하나로 합쳐 한 번만 받는다.
 * - 대상 언어는 한 번에 최대 2개까지 함께 고를 수 있다(`kor+eng`). 워커 하나가 그 조합을 함께 인식하고,
 *   조합이 같으면 배치 동안 워커를 재사용한다 — 조합이 달라지면 기존 워커를 정리하고 새로 만든다.
 *   언어마다 데이터는 따로 내려받아(언어별 단일 비행) Cache API 에 보관한다.
 * - 기기에 맞는 병렬 워커 풀(`getLocalOcrConcurrency`): 모바일(터치 기기) · 저메모리 기기는 최대 2개,
 *   데스크톱은 최대 4개(코어 수 - 1). 실행할 장 수를 넘지 않으며, 1장이면 워커도 1개만 만든다.
 * - 워커는 같은 언어 조합의 배치 동안 재사용하고, 조합을 바꾸거나 화면을 떠날 때(`disposeLocalOcrWorker`) 모두 정리한다.
 * - 결과는 Google Vision 결과와 같은 `OcrPageResult` 모양(`text` + 단어별 `lines[].bbox`)으로 돌려준다.
 */

export type LocalOcrPhase = 'downloading' | 'preparing' | 'recognizing';

export interface LocalOcrProgress {
  phase: LocalOcrPhase;
  /** 0~100 (downloading · recognizing 단계에서 의미 있음) */
  percent: number;
}

export type LocalOcrProgressHandler = (progress: LocalOcrProgress) => void;

/** 페이지 1장 인식 최대 대기 시간 — 저사양 기기에서도 충분하도록 넉넉히 둔다. */
export const LOCAL_OCR_TASK_TIMEOUT_MS = 180_000;

/** 모바일(터치 기기) · 저메모리 기기에서 동시에 돌리는 최대 워커 수 */
export const LOCAL_OCR_MOBILE_MAX_WORKERS = 2;
/** 데스크톱에서 동시에 돌리는 최대 워커 수 */
export const LOCAL_OCR_DESKTOP_MAX_WORKERS = 4;
/** 저메모리 기기 판정 기준(GB) — `navigator.deviceMemory` 가 이 값 이하이면 모바일과 같이 제한한다. */
export const LOCAL_OCR_LOW_MEMORY_GB = 4;

/** 무료 인식 실패(네트워크 · 언어 데이터 · 엔진 초기화 등)를 구분하는 오류 */
export class LocalOcrError extends Error {
  readonly detail?: string;

  constructor(detail?: string) {
    super('local-ocr-failed');
    this.name = 'LocalOcrError';
    this.detail = detail;
  }
}

interface LocalWorkerLike {
  recognize: (
    image: File | Blob,
    options?: Record<string, unknown>,
    output?: Record<string, unknown>,
  ) => Promise<{ data: unknown }>;
  /** 인식 엔진 파라미터 설정(페이지 분할 모드 등) — 지원하지 않는 워커일 수도 있어 선택 메서드로 둔다 */
  setParameters?: (params: Record<string, string>) => Promise<unknown>;
  terminate: () => Promise<unknown>;
}

/**
 * Tesseract 페이지 분할 모드 — PSM 3(AUTO): 2단·표·여러 블록이 섞인 문서를 자동 레이아웃 분석으로 나눠 읽는다.
 * 한 줄로 이어 붙인 단일 블록(PSM 6)과 달리 단 사이 여백을 보고 단을 분리한다.
 */
export const LOCAL_OCR_PAGE_SEG_MODE = '3';

type CreateWorkerFn = (
  /** 언어 하나(`'kor'`) 또는 여러 언어 배열(`['kor', 'eng']`) */
  langs?: string | string[],
  oem?: number,
  options?: Record<string, unknown>,
) => Promise<LocalWorkerLike>;

export interface TesseractBboxLike {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TesseractWordLike {
  text?: string;
  bbox?: TesseractBboxLike;
}

export interface TesseractLineLike {
  words?: TesseractWordLike[];
}

export interface TesseractParagraphLike {
  lines?: TesseractLineLike[];
}

export interface TesseractBlockLike {
  paragraphs?: TesseractParagraphLike[];
}

export interface TesseractPageLike {
  text?: string;
  blocks?: TesseractBlockLike[] | null;
}

interface NavigatorWithDeviceMemory extends Navigator {
  /** Chrome 계열이 알려 주는 대략적인 기기 메모리(GB). 없는 브라우저도 있다. */
  deviceMemory?: number;
}

function matchesCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * 이 기기에서 무료(로컬) 텍스트 인식을 몇 장까지 동시에 처리할지 정한다.
 *
 * - 항상 실행할 장 수(`totalTasks`)를 넘지 않는다 — 1장이면 워커도 1개만 쓴다.
 * - 모바일(터치 기기 · 모바일 UA)이거나 메모리가 적은 기기(`deviceMemory <= 4`)는 최대 2개(코어 수 - 1, 최소 1).
 * - 그 밖의 데스크톱은 최대 4개(코어 수 - 1, 최소 2).
 * - 브라우저가 하드웨어 정보를 알려 주지 않으면 코어 4개로 가정한다.
 */
export function getLocalOcrConcurrency(totalTasks: number): number {
  const requested =
    typeof totalTasks === 'number' && Number.isFinite(totalTasks) ? Math.floor(totalTasks) : 1;
  const tasks = Math.max(1, requested);
  if (tasks === 1) return 1;

  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithDeviceMemory) : undefined;
  const userAgent = nav?.userAgent ?? '';
  const isMobile = matchesCoarsePointer() || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
  const memory = nav?.deviceMemory;
  const lowMemory = typeof memory === 'number' && Number.isFinite(memory) && memory <= LOCAL_OCR_LOW_MEMORY_GB;
  const rawCores = nav?.hardwareConcurrency;
  const cores = typeof rawCores === 'number' && rawCores > 0 ? Math.floor(rawCores) : 4;

  const desired =
    isMobile || lowMemory
      ? Math.min(LOCAL_OCR_MOBILE_MAX_WORKERS, Math.max(1, cores - 1))
      : Math.min(LOCAL_OCR_DESKTOP_MAX_WORKERS, Math.max(2, cores - 1));
  return Math.max(1, Math.min(tasks, desired));
}

/** 풀에 속한 워커 1개 — 지금 어느 태스크가 쓰고 있는지 · 진행 콜백이 누구 것인지 함께 들고 다닌다. */
interface PoolWorker {
  worker: LocalWorkerLike;
  /** 이 워커가 인식하는 언어 조합 키(`eng+kor`) */
  comboKey: string;
  /** 이 워커가 인식하는 언어들 */
  langs: LocalOcrLangCode[];
  /** 이 워커가 지금 처리 중인 태스크의 진행 콜백 — 워커별 logger 가 자기 태스크에만 진행률을 보낸다. */
  onProgress: LocalOcrProgressHandler | null;
  busy: boolean;
  alive: boolean;
}

/** 언어 데이터 다운로드 단일 비행 약속 — 동시에 여러 워커를 만들어도 내려받기는 이 약속 하나로 합쳐진다. */
interface LangDataFlight {
  lang: LocalOcrLangCode;
  promise: Promise<void>;
  controller: AbortController;
  listeners: Set<LocalOcrProgressHandler>;
}

let pool: PoolWorker[] = [];
/** 지금 풀의 워커들이 인식하는 언어 조합 키 — 조합이 달라지면 풀을 비우고 새로 만든다. */
let poolComboKey: string | null = null;
/** 언어별 다운로드 단일 비행 약속 — 두 언어를 함께 골라도 언어마다 한 번씩만 내려받는다. */
const langDataFlights = new Map<LocalOcrLangCode, LangDataFlight>();
/** `disposeLocalOcrWorker()` 마다 올라간다 — 늦게 끝난 워커 생성이 풀을 되살리지 않게 한다. */
let generation = 0;

function createAbortError(): Error {
  const message = 'Local text recognition was canceled.';
  if (typeof DOMException !== 'undefined') return new DOMException(message, 'AbortError');
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
  );
}

function raceAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  onAbort?: () => void,
): Promise<T> {
  if (signal.aborted) {
    onAbort?.();
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const handleAbort = () => {
      onAbort?.();
      reject(createAbortError());
    };
    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      },
    );
  });
}

function mapLoggerStatus(
  handler: LocalOcrProgressHandler | null,
  message: { status?: string; progress?: number },
): void {
  if (!handler) return;
  const status = String(message.status ?? '');
  const ratio = Number(message.progress);
  const percent = Number.isFinite(ratio) ? Math.max(0, Math.min(100, Math.round(ratio * 100))) : 0;
  if (status === 'recognizing text') {
    handler({ phase: 'recognizing', percent });
  } else {
    handler({ phase: 'preparing', percent });
  }
}

/**
 * 진행 중인 로컬 인식 워커를 모두 종료하고 상태를 비운다.
 * 언어를 바꾸거나 텍스트 인식 화면을 떠날 때 호출한다.
 */
export async function disposeLocalOcrWorker(): Promise<void> {
  generation += 1;
  const entries = pool;
  pool = [];
  poolComboKey = null;
  for (const entry of entries) {
    entry.alive = false;
    entry.busy = false;
    entry.onProgress = null;
  }
  const flights = [...langDataFlights.values()];
  langDataFlights.clear();
  for (const flight of flights) {
    flight.listeners.clear();
    flight.controller.abort();
  }
  await Promise.all(
    entries.map(async (entry) => {
      try {
        await entry.worker.terminate();
      } catch {
        // 이미 종료된 워커 정리 실패는 무시한다.
      }
    }),
  );
}

/**
 * 해당 언어 데이터가 이미 이 기기에 저장돼 있는지(또는 방금 만든 워커가 있는지).
 * 처음 받아야 하는 언어일 때만 다운로드 안내를 보여 주기 위해 쓴다.
 */
export async function isLocalOcrLangReady(lang: LocalOcrLangCode): Promise<boolean> {
  if (pool.some((entry) => entry.alive && entry.langs.includes(lang))) return true;
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(LOCAL_OCR_LANG_CACHE);
    return Boolean(await cache.match(localOcrLangDataUrl(lang)));
  } catch {
    return false;
  }
}

function broadcastLangProgress(flight: LangDataFlight, progress: LocalOcrProgress): void {
  for (const listener of flight.listeners) {
    try {
      listener(progress);
    } catch {
      // 화면 쪽 콜백 오류가 다운로드를 막지 않게 한다.
    }
  }
}

/**
 * 언어 데이터를 Cache API(`pdf-ocr-lang-v1`)에 한 번만 내려받는 단일 비행(single-flight) 약속.
 * 같은 언어를 기다리는 모든 워커가 이 약속 하나를 함께 기다리므로, 워커가 여러 개여도
 * 다운로드는 한 번뿐이다. 한 태스크가 취소돼도 다른 태스크의 다운로드는 이어진다.
 */
function ensureLangData(
  lang: LocalOcrLangCode,
  onProgress: LocalOcrProgressHandler | undefined,
  signal: AbortSignal | undefined,
): Promise<void> {
  let flight = langDataFlights.get(lang) ?? null;
  if (!flight) {
    const controller = new AbortController();
    const listeners = new Set<LocalOcrProgressHandler>();
    const gen = generation;
    const entry: LangDataFlight = { lang, controller, listeners, promise: Promise.resolve() };
    let sawDownload = false;
    entry.promise = (async () => {
      await fetchModelWithProgress({
        url: localOcrLangDataUrl(lang),
        cacheName: LOCAL_OCR_LANG_CACHE,
        expectedTotalBytes: LOCAL_OCR_LANG_BYTES[lang],
        signal: controller.signal,
        onProgress: (progress) => {
          if (generation !== gen) return;
          if (progress.phase === 'downloading') {
            sawDownload = true;
            broadcastLangProgress(entry, {
              phase: 'downloading',
              percent: Math.min(99, progress.percent),
            });
          } else if (sawDownload) {
            broadcastLangProgress(entry, { phase: 'downloading', percent: 100 });
          }
        },
      });
    })();
    // 소비자가 없어도 거부가 처리되지 않은 채 남지 않게 한다(각 소비자는 raceAbort 로 따로 받는다).
    entry.promise.catch(() => undefined);
    void entry.promise.then(
      () => {
        if (langDataFlights.get(lang) === entry) langDataFlights.delete(lang);
      },
      () => {
        if (langDataFlights.get(lang) === entry) langDataFlights.delete(lang);
      },
    );
    langDataFlights.set(lang, entry);
    flight = entry;
  }

  const activeFlight = flight;
  const handler = onProgress ?? null;
  if (handler) activeFlight.listeners.add(handler);
  const cleanup = () => {
    if (handler) activeFlight.listeners.delete(handler);
  };
  return raceAbort(activeFlight.promise, signal ?? new AbortController().signal, cleanup).finally(
    cleanup,
  );
}

/**
 * 선택한 모든 언어의 데이터를 미리 확인 · 내려받는다(언어별 단일 비행).
 * 두 언어를 함께 고른 경우 언어마다의 내려받기 진행률을 평균 내 하나의 진행률로 알린다.
 */
function ensureLangDataForLangs(
  langs: readonly LocalOcrLangCode[],
  onProgress: LocalOcrProgressHandler | undefined,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (langs.length === 1) return ensureLangData(langs[0], onProgress, signal);
  // 이미 저장돼 있는 언어는 100% 로 두고, 내려받는 언어만 실제 진행률로 바꾼다.
  const perLang = new Map<LocalOcrLangCode, number>(langs.map((code) => [code, 100]));
  let sawDownload = false;
  const emit = () => {
    if (!onProgress) return;
    const total = langs.reduce((sum, code) => sum + (perLang.get(code) ?? 100), 0);
    onProgress({ phase: 'downloading', percent: Math.min(99, Math.round(total / langs.length)) });
  };
  return Promise.all(
    langs.map((code) =>
      ensureLangData(
        code,
        (progress) => {
          if (progress.phase !== 'downloading') return;
          sawDownload = true;
          perLang.set(code, progress.percent);
          emit();
        },
        signal,
      ),
    ),
  ).then(() => {
    if (sawDownload) onProgress?.({ phase: 'downloading', percent: 100 });
  });
}

/** 새 워커를 만든다. 만들어지는 즉시 이 태스크(busy)에 배정된다. */
async function spawnPoolWorker(
  langs: readonly LocalOcrLangCode[],
  onProgress: LocalOcrProgressHandler | undefined,
  signal: AbortSignal | undefined,
): Promise<PoolWorker> {
  const gen = generation;
  const abortSignal = signal ?? new AbortController().signal;
  const workerLangs = [...langs];
  const comboKey = localOcrLangComboKey(workerLangs);
  onProgress?.({ phase: 'preparing', percent: 0 });
  const module = (await import('tesseract.js')) as unknown as { createWorker: CreateWorkerFn };
  if (abortSignal.aborted || generation !== gen) throw createAbortError();

  const entry: PoolWorker = {
    worker: null as unknown as LocalWorkerLike,
    comboKey,
    langs: workerLangs,
    onProgress: onProgress ?? null,
    busy: true,
    alive: true,
  };
  // 언어를 여러 개 고르면 엔진이 언어마다 제 경로(`@tesseract.js-data/{언어}/4.0.0_best_int`, `localOcrLangBaseUrl` 과 같은 주소)에서
  // 받아 가므로 `langPath` 를 직접 지정하지 않는다 — 지정하면 한 언어 경로만 가리키게 된다.
  const worker = await module.createWorker(
    workerLangs.length === 1 ? workerLangs[0] : workerLangs,
    1,
    {
      gzip: true,
      // 캐시는 위에서 Cache API 로 직접 관리한다 — IndexedDB 캐시를 쓰지 않는다.
      cacheMethod: 'none',
      logger: (message: { status?: string; progress?: number }) => {
        // 워커마다 자기 logger 를 갖고 있어, 병렬로 돌아도 각 태스크의 진행률이 섞이지 않는다.
        if (!entry.alive || generation !== gen) return;
        mapLoggerStatus(entry.onProgress, message);
      },
      errorHandler: () => undefined,
    },
  );

  if (abortSignal.aborted || generation !== gen) {
    await worker.terminate().catch(() => undefined);
    throw createAbortError();
  }
  // 다단 문서(2단·표) 자동 레이아웃 분석을 위해 PSM.AUTO(3)를 명시한다.
  // 설정을 지원하지 않거나 실패해도 기본 모드로 인식은 이어 간다.
  try {
    if (typeof worker.setParameters === 'function') {
      await worker.setParameters({ tessedit_pageseg_mode: LOCAL_OCR_PAGE_SEG_MODE });
    }
  } catch {
    // 페이지 분할 모드 설정 실패는 인식 자체를 막지 않는다.
  }
  entry.worker = worker;
  poolComboKey = comboKey;
  pool.push(entry);
  return entry;
}

/**
 * 태스크 1건에 워커를 빌려준다.
 * 1) 같은 언어 조합의 놀고 있는 워커가 있으면 바로 재사용하고,
 * 2) 없으면 선택한 언어들의 데이터를 (언어마다 한 번만) 확인한 뒤 새 워커를 만든다.
 * 동시에 실행되는 태스크 수는 `TaskQueue.concurrency` 가 제한하므로 워커도 그 수를 넘지 않는다.
 */
async function acquireWorker(
  langs: readonly LocalOcrLangCode[],
  signal: AbortSignal,
  onProgress: LocalOcrProgressHandler | undefined,
): Promise<PoolWorker> {
  if (signal.aborted) throw createAbortError();
  const comboKey = localOcrLangComboKey(langs);
  // 다른 언어 조합의 워커가 남아 있으면 모두 정리한다.
  if (poolComboKey !== null && poolComboKey !== comboKey) await disposeLocalOcrWorker();
  if (signal.aborted) throw createAbortError();

  const idle = pool.find((entry) => entry.alive && !entry.busy && entry.comboKey === comboKey);
  if (idle) {
    idle.busy = true;
    idle.onProgress = onProgress ?? null;
    return idle;
  }

  await ensureLangDataForLangs(langs, onProgress, signal);
  if (signal.aborted) throw createAbortError();

  // 언어 데이터를 기다리는 동안 다른 태스크가 반납한 워커가 있으면 그 워커를 쓴다.
  const recycled = pool.find((entry) => entry.alive && !entry.busy && entry.comboKey === comboKey);
  if (recycled) {
    recycled.busy = true;
    recycled.onProgress = onProgress ?? null;
    return recycled;
  }
  return spawnPoolWorker(langs, onProgress, signal);
}

/** 정상 완료한 워커를 다음 태스크가 쓸 수 있게 풀에 반납한다. */
function releaseWorker(entry: PoolWorker): void {
  entry.busy = false;
  entry.onProgress = null;
}

/** 취소 · 시간 초과 · 인식 실패로 상태를 믿을 수 없게 된 워커는 풀에서 빼고 종료한다. */
async function discardWorker(entry: PoolWorker): Promise<void> {
  entry.alive = false;
  entry.busy = false;
  entry.onProgress = null;
  pool = pool.filter((item) => item !== entry);
  try {
    await entry.worker.terminate();
  } catch {
    // 이미 종료된 워커 정리 실패는 무시한다.
  }
}

/** 줄 상자 높이가 단어 높이 중앙값의 이 배를 넘으면 잡티·기울기로 부푼 줄로 본다 */
const LINE_HEIGHT_OUTLIER_RATIO = 1.35;
/** 보정한 줄 상자 높이 = 단어 높이 중앙값 × 이 배(실제 글자 높이에 가깝게) */
const LINE_HEIGHT_FIT_RATIO = 1.15;
/** 단어가 1개뿐인 줄이 페이지 전체 단어 높이 중앙값의 이 배를 넘으면 잡티로 본다 */
const SINGLE_WORD_OUTLIER_RATIO = 1.8;
/** 줄 안 단어 높이가 중앙값의 이 배보다 낮으면 비정상적으로 납작한 단어로 본다 */
const WORD_FLAT_RATIO = 0.8;

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

interface ValidWordBox {
  y: number;
  bottom: number;
  height: number;
  centerY: number;
}

/** 단어 상자가 유효한지(빈 글자·0 이하 크기·비유한수 제외) 검사한다 */
function readValidWordBox(word: TesseractWordLike): ValidWordBox | null {
  const text = (word.text ?? '').trim();
  const bbox = word.bbox;
  if (!text || !bbox) return null;
  const width = bbox.x1 - bbox.x0;
  const height = bbox.y1 - bbox.y0;
  if (![bbox.x0, bbox.y0, bbox.x1, bbox.y1].every(Number.isFinite)) return null;
  if (!(width > 0) || !(height > 0)) return null;
  return { y: bbox.y0, bottom: bbox.y1, height, centerY: (bbox.y0 + bbox.y1) / 2 };
}

/**
 * 단어 상자의 세로 가운데를 `centerY` 에 그대로 고정한 채 높이만 `height` 로 바꾼다.
 * 페이지 위·아래(`[0, pageHeight]`)를 넘지 않도록 넘치는 높이는 중심을 기준으로
 * 위·아래 대칭으로 덜어 낸다 — 줄어들어도 세로 가운데가 흔들리지 않는다.
 */
function applyWordHeightCentered(
  word: TesseractWordLike,
  centerY: number,
  height: number,
  pageHeight: number,
): void {
  const bbox = word.bbox;
  if (!bbox) return;
  const center = Math.max(0, Math.min(pageHeight, centerY));
  // 가운데가 페이지 안쪽이면 위·아래 대칭으로만 줄여 가운데를 정확히 유지한다
  const maxSymmetricHeight = Math.min(center, pageHeight - center) * 2;
  let targetHeight = Math.min(Math.max(height, 0), pageHeight);
  if (maxSymmetricHeight > 0) targetHeight = Math.min(targetHeight, maxSymmetricHeight);
  if (!(targetHeight > 0)) return;
  // 가운데가 페이지 밖이었던 극단적인 경우에만 페이지 안으로 밀어 넣는다
  const top = Math.min(Math.max(center - targetHeight / 2, 0), pageHeight - targetHeight);
  bbox.y0 = top;
  bbox.y1 = top + targetHeight;
}

/**
 * 로컬(Tesseract) OCR 결과의 줄 박스 높이를 보정한다.
 *
 * Tesseract 단어 상자는 잡티·기울기 때문에 한 줄 안에서도 높이가 들쭉날쭉해서, 줄을 묶은 박스
 * (합집합)가 실제 글자보다 부풀은 경우가 많다. 그래서 편집기·PDF 에서 글자 크기와 박스 높이가
 * 안 맞는다. 여기서 줄 단위로:
 * - 줄 상자 높이가 단어 높이 중앙값의 1.35배를 넘으면, 높이를 중앙값×1.15 로 줄이고
 *   세로 가운데는 단어들의 세로 중심 중앙값(`medianWordCenterY`)에 고정한다(위·아래 대칭 축소).
 * - 줄 안에 중앙값×0.8 보다 유난히 납작한 단어가 있으면 최소 중앙값 높이로 올린다.
 * - 단어가 1개뿐인 줄은 페이지 전체 단어 높이 중앙값과 비교해 1.8배를 넘는 잡티가 아닌 한
 *   원본을 그대로 둔다. (큰 제목 줄은 그 줄의 단어 자체가 커서 중앙값도 커지므로 그대로 유지된다)
 *
 * 입력 `page` 의 단어 `bbox` 를 제자리에서 고친다. 빈 글자·무효 상자는 건드리지 않는다.
 */
export function normalizeTesseractLineBoxes(page: TesseractPageLike, pageHeight: number): void {
  if (!page || !Number.isFinite(pageHeight) || pageHeight <= 0) return;

  // 1) 페이지 전체 유효 단어 높이 중앙값 — 단어가 1개뿐인 줄의 이상치 판단에 쓴다
  const pageWordHeights: number[] = [];
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const box = readValidWordBox(word);
          if (box) pageWordHeights.push(box.height);
        }
      }
    }
  }
  if (pageWordHeights.length === 0) return;
  const pageMedianWordH = medianNumber(pageWordHeights);

  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const entries: { word: TesseractWordLike; box: ValidWordBox }[] = [];
        for (const word of line.words ?? []) {
          const box = readValidWordBox(word);
          if (box) entries.push({ word, box });
        }
        if (entries.length === 0) continue;

        if (entries.length === 1) {
          const { word, box } = entries[0];
          // 한 단어뿐인 줄: 페이지 중앙값의 1.8배를 넘는 잡티만 줄인다(있으면 원본 보존)
          if (pageMedianWordH > 0 && box.height > pageMedianWordH * SINGLE_WORD_OUTLIER_RATIO) {
            applyWordHeightCentered(word, box.centerY, pageMedianWordH * LINE_HEIGHT_FIT_RATIO, pageHeight);
          }
          continue;
        }

        const medianWordH = medianNumber(entries.map((entry) => entry.box.height));
        const medianWordCenterY = medianNumber(entries.map((entry) => entry.box.centerY));
        if (!(medianWordH > 0) || !Number.isFinite(medianWordCenterY)) continue;

        let top = Infinity;
        let bottom = -Infinity;
        for (const entry of entries) {
          top = Math.min(top, entry.box.y);
          bottom = Math.max(bottom, entry.box.bottom);
        }
        const unionHeight = bottom - top;

        if (unionHeight > medianWordH * LINE_HEIGHT_OUTLIER_RATIO) {
          // 잡티·기울기로 부푼 줄 — 세로 가운데는 단어 중심 중앙값에 두고 위·아래 대칭으로 줄인다
          const targetHeight = medianWordH * LINE_HEIGHT_FIT_RATIO;
          for (const entry of entries) {
            applyWordHeightCentered(entry.word, medianWordCenterY, targetHeight, pageHeight);
          }
        } else {
          // 유난히 납작한 단어만 최소 줄 중앙값 높이로 올린다(그 단어의 세로 중심은 유지)
          for (const entry of entries) {
            if (entry.box.height < medianWordH * WORD_FLAT_RATIO) {
              applyWordHeightCentered(entry.word, entry.box.centerY, medianWordH, pageHeight);
            }
          }
        }
      }
    }
  }
}

function parseTesseractPage(data: unknown, item: OcrInputFile): OcrPageResult {
  const page = (data ?? {}) as TesseractPageLike;
  const lines: OcrLine[] = [];
  let maxX = 0;
  let maxY = 0;

  // 먼저 원본 단어 상자로 페이지 크기를 정한다(페이지 높이는 줄 박스 보정의 클램프 기준)
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const bbox = word.bbox;
          if (!(word.text ?? '').trim() || !bbox) continue;
          maxX = Math.max(maxX, bbox.x1);
          maxY = Math.max(maxY, bbox.y1);
        }
      }
    }
  }
  const pageWidth = item.width && item.width > 0 ? item.width : Math.round(maxX);
  const pageHeight = item.height && item.height > 0 ? item.height : Math.round(maxY);

  // 테서랙트 단어 상자는 잡티·기울기로 높이가 들쭉날쭉하다 — 줄 박스 높이를 글자에 맞춰 보정한다
  normalizeTesseractLineBoxes(page, pageHeight);

  let lineMaxX = 0;
  let lineMaxY = 0;
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? '').trim();
          const bbox = word.bbox;
          if (!text || !bbox) continue;
          const width = Math.max(0, bbox.x1 - bbox.x0);
          const height = Math.max(0, bbox.y1 - bbox.y0);
          if (width < 1 || height < 1) continue;
          lines.push({
            text,
            bbox: { x: bbox.x0, y: bbox.y0, width, height },
          });
          lineMaxX = Math.max(lineMaxX, bbox.x1);
          lineMaxY = Math.max(lineMaxY, bbox.y1);
        }
      }
    }
  }

  const text = String(page.text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  return {
    fileId: item.id,
    fileName: item.file.name,
    pageIndex: 1,
    text,
    lines,
    width: pageWidth > 0 ? pageWidth : Math.round(lineMaxX),
    height: pageHeight > 0 ? pageHeight : Math.round(lineMaxY),
  };
}

export interface LocalOcrQueuedTask extends QueuedRunTask<OcrPageResult> {
  fileId: string;
  fileName: string;
  /** 1-based 표시 순서 */
  order?: number;
}

/**
 * 이미지 1장에 대한 무료(로컬) 텍스트 인식 태스크를 만든다.
 * Google Vision 태스크와 같은 큐(`TaskQueue`)에 넣어 상태 · 재시도 흐름을 그대로 쓴다.
 * 태스크는 풀에서 워커를 하나 빌려 인식하고, 성공하면 그대로 반납해 다음 장이 재사용한다.
 */
export function createLocalOcrTask(
  item: OcrInputFile,
  langs: readonly LocalOcrLangCode[],
  onProgress?: LocalOcrProgressHandler,
): LocalOcrQueuedTask {
  return {
    key: item.id,
    fileId: item.id,
    fileName: item.file.name,
    timeoutMs: LOCAL_OCR_TASK_TIMEOUT_MS,
    execute: async (signal: AbortSignal): Promise<OcrPageResult> => {
      if (signal.aborted) throw createAbortError();
      let lease: PoolWorker | null = null;
      try {
        lease = await acquireWorker(langs, signal, onProgress);
        if (signal.aborted) {
          releaseWorker(lease);
          lease = null;
          throw createAbortError();
        }
        const recognition = lease.worker.recognize(item.file, {}, { text: true, blocks: true });
        // 취소 · 실패로 먼저 빠져나온 뒤의 거부가 처리되지 않은 채 남지 않게 한다.
        recognition.catch(() => undefined);
        let response: { data: unknown };
        try {
          response = await raceAbort(recognition, signal);
        } catch (error) {
          // 취소 · 시간 초과 · 인식 오류가 난 워커는 다음 장에 재사용하지 않고 버린다.
          // 다른 워커에서 돌고 있는 태스크들은 이 워커와 무관하므로 그대로 이어진다.
          const failed = lease;
          lease = null;
          await discardWorker(failed);
          throw error;
        }
        // 성공한 워커는 바로 반납해 다음 장이 (새로 만들지 않고) 재사용한다.
        releaseWorker(lease);
        lease = null;
        const result = parseTesseractPage(response.data, item);
        onProgress?.({ phase: 'recognizing', percent: 100 });
        return result;
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw error instanceof LocalOcrError
          ? error
          : new LocalOcrError(error instanceof Error ? error.message : String(error));
      } finally {
        if (lease) await discardWorker(lease);
      }
    },
  };
}
