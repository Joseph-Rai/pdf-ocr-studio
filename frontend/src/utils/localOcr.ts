import type { OcrPageResult } from '../store/usePdfWorkflowStore';
import type { OcrInputFile, OcrLine } from './ocr';
import type { QueuedRunTask } from './taskQueue';
import { fetchModelWithProgress } from './modelLoader';
import type { OnnxProvider } from './onnxModels';
import {
  PADDLE_DET_MODEL,
  PADDLE_OCR_CACHE,
  PADDLE_REC_MODELS,
  loadPaddleDict,
  type PaddleModelSpec,
  type PaddleOcrGroup,
} from './paddleOcrModels';
import { localOcrLangGroup, type LocalOcrLangCode } from './localOcrLanguages';
import type {
  PaddleInitResult,
  PaddleRecognizeResult,
  PaddleWorkerResponse,
} from './paddleOcrWorkerProtocol';

/**
 * 무료 AI 로컬 텍스트 인식 — API 키 없이 기기 안에서 처리한다 (PP-OCRv5 ONNX · 온디바이스).
 *
 * - 검출(det) + 인식(rec) 모델은 처음 한 번만 Hugging Face 에서 내려받아 `Cache API(pdf-ocr-paddle-v1)` 에 보관한다.
 *   → 앱 셸 PWA precache 에는 들어가지 않으며 IndexedDB · localStorage 는 쓰지 않는다.
 *   → 워커가 여러 개여도 다운로드는 단일 비행(single-flight) 약속 하나로 합쳐 한 번만 받는다.
 * - 한 번에 언어 하나를 고르고, 언어가 속한 모델 그룹의 인식 모델을 쓴다.
 * - 동시 실행 수는 항상 1(순차 처리) — 진행 큐(`TaskQueue`)가 한 장씩 꺼내 **단일 warm Worker · ONNX 세션**을
 *   배치 동안 계속 재사용한다(모바일 · PC 모두 탭 OOM 방지 · 세션 재사용 최적화).
 * - 언어를 바꾸거나 화면을 떠날 때(`disposeLocalOcrWorker`) 워커를 정리한다.
 * - 결과는 Google Vision 결과와 같은 `OcrPageResult` 모양(`text` + 줄별 `lines[].bbox`)으로 돌려준다.
 */

export type LocalOcrPhase = 'downloading' | 'preparing' | 'recognizing';

export interface LocalOcrProgress {
  phase: LocalOcrPhase;
  /** 0~100 (downloading · recognizing 단계에서 의미 있음) */
  percent: number;
  /** downloading 단계의 실제 내려받은 바이트 · 전체 바이트 */
  loadedBytes?: number;
  totalBytes?: number;
}

export type LocalOcrProgressHandler = (progress: LocalOcrProgress) => void;

/** 페이지 1장 인식 최대 대기 시간 — 저사양 기기의 WASM 인식까지 넉넉히 둔다. */
export const LOCAL_OCR_TASK_TIMEOUT_MS = 300_000;

/** 무료 인식 실패(네트워크 · 모델 다운로드 · 초기화 등)를 구분하는 오류 */
export class LocalOcrError extends Error {
  readonly detail?: string;

  constructor(detail?: string) {
    super('local-ocr-failed');
    this.name = 'LocalOcrError';
    this.detail = detail;
  }
}

/**
 * 무료 AI(로컬) 텍스트 인식의 동시 실행 수 — 항상 1(순차 처리).
 *
 * 우석님 지시(#29738): 진행 큐(`TaskQueue`) 구조는 그대로 두고, 큐에서 **한 장씩 꺼내** 단일 warm ONNX 세션을
 * 재사용한다. 모바일 · PC 모두 탭 OOM(메모리 부족)을 막고, 모델 세션을 한 벌만 유지해 재다운로드 · 재초기화를 없앤다.
 * (Google API 방식은 기존 5병렬 `OCR_MAX_CONCURRENCY` 그대로다)
 */
export function getLocalOcrConcurrency(_totalTasks: number): number {
  return 1;
}

/**
 * 데스크톱 Chromium + WebGPU 가 있을 때만 WebGPU 를 먼저 시도한다.
 * 모바일 · Safari(및 Firefox)는 WASM 단일 스레드 고정 — 탭 크래시를 막는다.
 */
function shouldUseWebGpu(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const chromiumDesktop = /Chrome\//.test(ua) && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (!chromiumDesktop) return false;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter?: unknown } }).gpu;
  return Boolean(gpu && typeof gpu.requestAdapter === 'function');
}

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

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined, onAbort?: () => void): Promise<T> {
  if (!signal) return promise;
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

/* ─────────────────────────── 모델 다운로드 (단일 비행) ─────────────────────────── */

interface ModelFlightSnapshot {
  loaded: number;
  total: number;
  sawDownload: boolean;
}

interface ModelFlight {
  loaded: number;
  total: number;
  sawDownload: boolean;
  listeners: Set<(snapshot: ModelFlightSnapshot) => void>;
  controller: AbortController;
  promise: Promise<ArrayBuffer>;
}

const modelFlights = new Map<string, ModelFlight>();
/** `disposeLocalOcrWorker()` 마다 올라간다 — 늦게 끝난 다운로드가 상태를 되살리지 않게 한다. */
let generation = 0;

function broadcastModel(flight: ModelFlight): void {
  const snapshot: ModelFlightSnapshot = {
    loaded: flight.loaded,
    total: flight.total,
    sawDownload: flight.sawDownload,
  };
  for (const listener of flight.listeners) {
    try {
      listener(snapshot);
    } catch {
      // 화면 쪽 콜백 오류가 다운로드를 막지 않게 한다.
    }
  }
}

/**
 * 모델 파일 하나를 Cache API(`pdf-ocr-paddle-v1`)에서 준비한다 — 없으면 한 번만 내려받는다.
 * 같은 파일을 기다리는 모든 워커 · 태스크가 이 약속 하나를 함께 기다린다(단일 비행).
 */
function ensureModelBytes(
  spec: PaddleModelSpec,
  onSnapshot: (snapshot: ModelFlightSnapshot) => void,
  signal: AbortSignal | undefined,
): Promise<ArrayBuffer> {
  let flight = modelFlights.get(spec.url) ?? null;
  if (!flight) {
    const controller = new AbortController();
    const listeners = new Set<(snapshot: ModelFlightSnapshot) => void>();
    const entry: ModelFlight = {
      loaded: 0,
      total: spec.sizeBytes,
      sawDownload: false,
      listeners,
      controller,
      promise: Promise.resolve(new ArrayBuffer(0)),
    };
    entry.promise = (async () => {
      const buffer = await fetchModelWithProgress({
        url: spec.url,
        expectedSha256: spec.sha256,
        expectedTotalBytes: spec.sizeBytes,
        cacheName: PADDLE_OCR_CACHE,
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.phase === 'downloading') {
            entry.sawDownload = true;
            entry.loaded = progress.loadedBytes;
            entry.total = progress.totalBytes > 0 ? progress.totalBytes : spec.sizeBytes;
            broadcastModel(entry);
          } else if (entry.sawDownload && progress.phase !== 'ready') {
            entry.loaded = Math.max(entry.loaded, progress.loadedBytes || 0);
            broadcastModel(entry);
          }
        },
      });
      entry.loaded = spec.sizeBytes;
      entry.total = spec.sizeBytes;
      broadcastModel(entry);
      return buffer;
    })();
    entry.promise.catch(() => undefined);
    const settle = () => {
      if (modelFlights.get(spec.url) === entry) modelFlights.delete(spec.url);
      entry.listeners.clear();
    };
    void entry.promise.then(settle, settle);
    modelFlights.set(spec.url, entry);
    flight = entry;
  }

  const active = flight;
  const listener = (snapshot: ModelFlightSnapshot) => {
    try {
      onSnapshot(snapshot);
    } catch {
      // 무시
    }
  };
  active.listeners.add(listener);
  // 이미 내려받기 중이었던 파일이면 지금 진행 상태를 바로 알려 준다.
  if (active.sawDownload) {
    try {
      listener({ loaded: active.loaded, total: active.total, sawDownload: true });
    } catch {
      // 무시
    }
  }
  const cleanup = () => active.listeners.delete(listener);
  return raceAbort(active.promise, signal, cleanup).finally(cleanup);
}

interface PaddleAssets {
  group: PaddleOcrGroup;
  det: ArrayBuffer;
  rec: ArrayBuffer;
  dict: string[];
}

interface AssetFlight {
  group: PaddleOcrGroup;
  listeners: Set<LocalOcrProgressHandler>;
  controller: AbortController;
  sawDownload: boolean;
  detLoaded: number;
  detTotal: number;
  recLoaded: number;
  recTotal: number;
  promise: Promise<PaddleAssets>;
}

const assetFlights = new Map<PaddleOcrGroup, AssetFlight>();

function broadcastAssets(flight: AssetFlight, progress: LocalOcrProgress): void {
  for (const listener of flight.listeners) {
    try {
      listener(progress);
    } catch {
      // 화면 쪽 콜백 오류가 다운로드를 막지 않게 한다.
    }
  }
}

function emitCombinedDownload(flight: AssetFlight): void {
  if (!flight.sawDownload) return;
  const loaded = flight.detLoaded + flight.recLoaded;
  const total = Math.max(flight.detTotal + flight.recTotal, 1);
  broadcastAssets(flight, {
    phase: 'downloading',
    percent: Math.min(99, Math.round((loaded / total) * 100)),
    loadedBytes: loaded,
    totalBytes: total,
  });
}

/**
 * 선택한 언어 그룹의 모델(검출 공용 + 인식 그룹별)과 문자 사전을 준비한다.
 * 다운로드 진행률은 두 모델의 실제 바이트를 합산해 `{ percent, loadedBytes, totalBytes }` 로 알린다.
 */
function ensureAssets(
  group: PaddleOcrGroup,
  onProgress: LocalOcrProgressHandler | undefined,
  signal: AbortSignal | undefined,
): Promise<PaddleAssets> {
  let flight = assetFlights.get(group) ?? null;
  if (!flight) {
    const detSpec = PADDLE_DET_MODEL;
    const recSpec = PADDLE_REC_MODELS[group];
    const controller = new AbortController();
    const entry: AssetFlight = {
      group,
      listeners: new Set(),
      controller,
      sawDownload: false,
      detLoaded: 0,
      detTotal: detSpec.sizeBytes,
      recLoaded: 0,
      recTotal: recSpec.sizeBytes,
      promise: Promise.resolve({ group, det: new ArrayBuffer(0), rec: new ArrayBuffer(0), dict: [] }),
    };
    const detListener = (snapshot: ModelFlightSnapshot) => {
      if (snapshot.sawDownload) entry.sawDownload = true;
      entry.detLoaded = snapshot.loaded;
      entry.detTotal = snapshot.total || detSpec.sizeBytes;
      emitCombinedDownload(entry);
    };
    const recListener = (snapshot: ModelFlightSnapshot) => {
      if (snapshot.sawDownload) entry.sawDownload = true;
      entry.recLoaded = snapshot.loaded;
      entry.recTotal = snapshot.total || recSpec.sizeBytes;
      emitCombinedDownload(entry);
    };
    entry.promise = (async () => {
      const dictPromise = loadPaddleDict(group);
      const [det, rec] = await Promise.all([
        ensureModelBytes(detSpec, detListener, controller.signal),
        ensureModelBytes(recSpec, recListener, controller.signal),
      ]);
      const dict = await dictPromise;
      return { group, det, rec, dict };
    })();
    entry.promise.catch(() => undefined);
    const settle = () => {
      if (assetFlights.get(group) === entry) assetFlights.delete(group);
      entry.listeners.clear();
    };
    void entry.promise.then(settle, settle);
    assetFlights.set(group, entry);
    flight = entry;
  }

  const active = flight;
  const handler = onProgress ?? null;
  if (handler) active.listeners.add(handler);
  const cleanup = () => {
    if (handler) active.listeners.delete(handler);
  };
  return raceAbort(active.promise, signal, cleanup).finally(cleanup);
}

/* ─────────────────────────── Worker 풀 ─────────────────────────── */

const INIT_TIMEOUT_MS = 240_000;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onProgress?: (message: { stage: 'det' | 'rec'; percent: number }) => void;
  cleanup?: () => void;
}

interface OcrPoolWorker {
  worker: Worker;
  group: PaddleOcrGroup;
  lang: LocalOcrLangCode;
  pending: Map<number, PendingCall>;
  nextId: number;
  busy: boolean;
  alive: boolean;
  onProgress: LocalOcrProgressHandler | null;
  provider: OnnxProvider | null;
  timer: ReturnType<typeof setTimeout> | null;
}

let pool: OcrPoolWorker[] = [];
let poolGroup: PaddleOcrGroup | null = null;

function deserializeWorkerError(error: { name?: string; message?: string }): Error {
  const message = error?.message || '텍스트 인식 중 문제가 발생했습니다.';
  if (error?.name === 'AbortError') {
    try {
      return new DOMException(message, 'AbortError');
    } catch {
      const out = new Error(message);
      out.name = 'AbortError';
      return out;
    }
  }
  const out = new Error(message);
  out.name = error?.name || 'Error';
  return out;
}

function rejectPending(entry: OcrPoolWorker, error: Error): void {
  for (const [id, call] of entry.pending) {
    entry.pending.delete(id);
    call.cleanup?.();
    call.reject(error);
  }
  if (entry.timer !== null) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
}

function handleWorkerMessage(entry: OcrPoolWorker, message: PaddleWorkerResponse): void {
  if (!message || typeof message !== 'object') return;
  const call = entry.pending.get(message.id);
  if (!call) return;
  if (message.type === 'progress') {
    try {
      call.onProgress?.({ stage: message.stage, percent: message.percent });
    } catch {
      // 구독자 오류가 응답 처리를 막지 않게 한다.
    }
    return;
  }
  entry.pending.delete(message.id);
  call.cleanup?.();
  if (message.ok) call.resolve(message.value);
  else call.reject(deserializeWorkerError(message.error));
}

function callWorker<T>(
  entry: OcrPoolWorker,
  payload: Record<string, unknown>,
  transfer: Transferable[],
  options: {
    signal?: AbortSignal;
    timeoutMs?: number;
    onProgress?: (message: { stage: 'det' | 'rec'; percent: number }) => void;
  } = {},
): Promise<T> {
  if (!entry.alive) {
    return Promise.reject(new LocalOcrError('인식 도우미가 이미 종료되었습니다.'));
  }
  if (options.signal?.aborted) return Promise.reject(createAbortError());
  const id = entry.nextId;
  entry.nextId += 1;
  return new Promise<T>((resolve, reject) => {
    const call: PendingCall = {
      resolve: (value) => resolve(value as T),
      reject,
      onProgress: options.onProgress,
    };
    const cleanup = () => {
      if (options.signal) options.signal.removeEventListener('abort', onAbort);
      if (timer !== null) clearTimeout(timer);
    };
    const onAbort = () => {
      const current = entry.pending.get(id);
      if (!current) return;
      entry.pending.delete(id);
      cleanup();
      try {
        entry.worker.postMessage({ type: 'cancel', id });
      } catch {
        // 이미 종료된 Worker
      }
      reject(createAbortError());
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (options.timeoutMs && Number.isFinite(options.timeoutMs)) {
      timer = setTimeout(() => {
        const current = entry.pending.get(id);
        if (!current) return;
        entry.pending.delete(id);
        cleanup();
        reject(new LocalOcrError('텍스트 인식 시간이 초과되었습니다.'));
      }, options.timeoutMs);
    }
    if (options.signal) options.signal.addEventListener('abort', onAbort, { once: true });
    call.cleanup = cleanup;
    entry.pending.set(id, call);
    try {
      entry.worker.postMessage({ ...payload, id }, transfer);
    } catch (error) {
      entry.pending.delete(id);
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function markWorkerDead(entry: OcrPoolWorker): void {
  entry.alive = false;
  entry.busy = false;
  entry.onProgress = null;
  pool = pool.filter((item) => item !== entry);
  try {
    entry.worker.terminate();
  } catch {
    // 이미 종료된 Worker
  }
  rejectPending(entry, new LocalOcrError('인식 도우미가 예기치 않게 종료되었습니다.'));
}

/**
 * 진행 중인 로컬 인식 워커를 모두 종료하고 상태를 비운다.
 * 언어를 바꾸거나 텍스트 인식 화면을 떠날 때 호출한다. (Cache API 에 받아 둔 모델은 남는다)
 */
export async function disposeLocalOcrWorker(): Promise<void> {
  generation += 1;
  const entries = pool;
  pool = [];
  poolGroup = null;
  for (const entry of entries) {
    entry.alive = false;
    entry.busy = false;
    entry.onProgress = null;
    rejectPending(entry, createAbortError());
    try {
      entry.worker.terminate();
    } catch {
      // 이미 종료된 Worker
    }
  }
  const flights = [...modelFlights.values()];
  modelFlights.clear();
  for (const flight of flights) {
    flight.listeners.clear();
    flight.controller.abort();
  }
  const assetFlightsList = [...assetFlights.values()];
  assetFlights.clear();
  for (const flight of assetFlightsList) {
    flight.listeners.clear();
    flight.controller.abort();
  }
}

/**
 * 이 언어의 인식 모델(검출 + 그룹별 인식)이 이미 이 기기에 저장돼 있는지 확인한다.
 */
export async function isLocalOcrLangReady(lang: LocalOcrLangCode): Promise<boolean> {
  const group = localOcrLangGroup(lang);
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(PADDLE_OCR_CACHE);
    const det = await cache.match(PADDLE_DET_MODEL.url);
    if (!det) return false;
    const rec = await cache.match(PADDLE_REC_MODELS[group].url);
    return Boolean(rec);
  } catch {
    return false;
  }
}

/** 새 OCR Worker 를 만든다 — 모델 준비(다운로드 또는 캐시) → Worker 생성 → 세션 초기화. */
async function spawnPoolWorker(
  lang: LocalOcrLangCode,
  onProgress: LocalOcrProgressHandler | undefined,
  signal: AbortSignal | undefined,
): Promise<OcrPoolWorker> {
  const gen = generation;
  const group = localOcrLangGroup(lang);
  const abortSignal = signal ?? new AbortController().signal;
  onProgress?.({ phase: 'preparing', percent: 0 });

  const assets = await ensureAssets(group, onProgress, signal);
  if (abortSignal.aborted || generation !== gen) throw createAbortError();

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/paddleOcrWorker.ts', import.meta.url), {
      type: 'module',
      name: 'paddle-ocr-worker',
    });
  } catch (error) {
    throw new LocalOcrError(error instanceof Error ? error.message : String(error));
  }

  const entry: OcrPoolWorker = {
    worker,
    group,
    lang,
    pending: new Map(),
    nextId: 1,
    busy: true,
    alive: true,
    onProgress: onProgress ?? null,
    provider: null,
    timer: null,
  };
  worker.onmessage = (event: MessageEvent<PaddleWorkerResponse>) => {
    handleWorkerMessage(entry, event.data);
  };
  worker.onerror = () => {
    markWorkerDead(entry);
  };
  worker.onmessageerror = () => {
    markWorkerDead(entry);
  };

  const detCopy = assets.det.slice(0);
  const recCopy = assets.rec.slice(0);
  try {
    const init = await callWorker<PaddleInitResult>(
      entry,
      {
        type: 'init',
        det: detCopy,
        rec: recCopy,
        dict: assets.dict,
        useWebgpu: shouldUseWebGpu(),
      },
      [detCopy, recCopy],
      { signal, timeoutMs: INIT_TIMEOUT_MS },
    );
    entry.provider = init.provider;
  } catch (error) {
    markWorkerDead(entry);
    if (isAbortError(error)) throw error;
    throw error instanceof LocalOcrError
      ? error
      : new LocalOcrError(error instanceof Error ? error.message : String(error));
  }
  if (abortSignal.aborted || generation !== gen) {
    markWorkerDead(entry);
    throw createAbortError();
  }
  onProgress?.({ phase: 'preparing', percent: 100 });
  poolGroup = group;
  pool.push(entry);
  return entry;
}

/**
 * 태스크 1건에 워커를 빌려준다.
 * 1) 같은 언어 그룹의 놀고 있는 워커가 있으면 바로 재사용하고,
 * 2) 없으면 모델을 준비한 뒤 새 워커를 만든다.
 */
async function acquireWorker(
  lang: LocalOcrLangCode,
  signal: AbortSignal,
  onProgress: LocalOcrProgressHandler | undefined,
): Promise<OcrPoolWorker> {
  if (signal.aborted) throw createAbortError();
  const group = localOcrLangGroup(lang);
  // 다른 언어 그룹의 워커가 남아 있으면 모두 정리한다.
  if (poolGroup !== null && poolGroup !== group) await disposeLocalOcrWorker();
  if (signal.aborted) throw createAbortError();

  const idle = pool.find((entry) => entry.alive && !entry.busy && entry.group === group);
  if (idle) {
    idle.busy = true;
    idle.lang = lang;
    idle.onProgress = onProgress ?? null;
    return idle;
  }
  return spawnPoolWorker(lang, onProgress, signal);
}

function releaseWorker(entry: OcrPoolWorker): void {
  entry.busy = false;
  entry.onProgress = null;
}

/* ─────────────────────────── 이미지 디코딩 ─────────────────────────── */

async function decodeImageToRgba(
  file: File,
): Promise<{ rgbaBuffer: ArrayBuffer; width: number; height: number }> {
  let source: ImageBitmap | HTMLImageElement;
  let width = 0;
  let height = 0;
  let revokeUrl: string | null = null;
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    source = bitmap;
    width = bitmap.width;
    height = bitmap.height;
  } else {
    const url = URL.createObjectURL(file);
    revokeUrl = url;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
      element.src = url;
    });
    source = img;
    width = img.naturalWidth;
    height = img.naturalHeight;
  }
  try {
    if (width < 1 || height < 1) throw new Error('이미지 크기를 읽지 못했습니다.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('이미지를 처리할 캔버스를 만들 수 없습니다.');
    ctx.drawImage(source, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height);
    const rgbaBuffer = data.data.buffer as ArrayBuffer;
    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) source.close();
    return { rgbaBuffer, width, height };
  } finally {
    if (revokeUrl) URL.revokeObjectURL(revokeUrl);
  }
}

/* ─────────────────────────── 태스크 ─────────────────────────── */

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
  lang: LocalOcrLangCode,
  onProgress?: LocalOcrProgressHandler,
): LocalOcrQueuedTask {
  return {
    key: item.id,
    fileId: item.id,
    fileName: item.file.name,
    timeoutMs: LOCAL_OCR_TASK_TIMEOUT_MS,
    execute: async (signal: AbortSignal): Promise<OcrPageResult> => {
      if (signal.aborted) throw createAbortError();
      let lease: OcrPoolWorker | null = null;
      try {
        const decodePromise = decodeImageToRgba(item.file);
        decodePromise.catch(() => undefined);
        lease = await acquireWorker(lang, signal, onProgress);
        if (signal.aborted) {
          releaseWorker(lease);
          lease = null;
          throw createAbortError();
        }
        const image = await decodePromise;
        const hangulRules = localOcrLangGroup(lang) === 'ko';
        const response = await callWorker<PaddleRecognizeResult>(
          lease,
          {
            type: 'recognize',
            width: image.width,
            height: image.height,
            rgba: image.rgbaBuffer,
            hangulRules,
          },
          [image.rgbaBuffer],
          {
            signal,
            onProgress: (message) => {
              onProgress?.({
                phase: 'recognizing',
                percent: Math.max(0, Math.min(100, Math.round(message.percent))),
              });
            },
          },
        );
        releaseWorker(lease);
        lease = null;
        // 진단용 — 화면에는 나오지 않고 개발자 콘솔(debug 레벨)에서만 보인다
        console.debug('[paddle-ocr]', {
          file: item.file.name,
          provider: response.provider,
          detected: response.detected,
          lines: response.lines.length,
          timings: response.timings,
        });
        const lines: OcrLine[] = response.lines.map((line) => ({
          text: line.text,
          bbox: line.bbox,
        }));
        const text = response.lines.map((line) => line.text).join('\n');
        onProgress?.({ phase: 'recognizing', percent: 100 });
        return {
          fileId: item.id,
          fileName: item.file.name,
          pageIndex: 1,
          text,
          lines,
          width: response.width,
          height: response.height,
        };
      } catch (error) {
        if (lease) {
          const failed = lease;
          lease = null;
          markWorkerDead(failed);
        }
        if (isAbortError(error)) throw error;
        throw error instanceof LocalOcrError
          ? error
          : new LocalOcrError(error instanceof Error ? error.message : String(error));
      }
    },
  };
}
