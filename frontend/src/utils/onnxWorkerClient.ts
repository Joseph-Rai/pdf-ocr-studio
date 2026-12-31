/**
 * ONNX Web Worker 클라이언트 — Promise 기반 RPC (`requestId` 매칭) · 진행률 구독 · `AbortSignal` 취소 ·
 * 타임아웃 안전장치 · Worker 미지원/실패 시 메인 스레드 폴백 신호.
 *
 * - `workers/onnxWorker.ts` (Vite ES module worker) 를 지연 생성한다 — 첫 요청 전에는 Worker 도 켜지 않는다.
 * - 응답은 `id` 로 짝지어 resolve/reject 하고, 진행률(`progress`)은 해당 요청의 `onProgress` 로 흘린다.
 * - Worker 생성 실패 · 스크립트 로드 오류 · 응답 타임아웃이면 대기 중인 요청을 모두
 *   `OnnxWorkerFallbackError` 로 거절하고 `legacy` 모드로 전환한다 → 호출부(`lamaInpaint` · `uvdoc` ·
 *   `docAligner`)가 기존 메인 스레드 구현으로 조용히 폴백한다(회귀 방지).
 * - 모델 세션 준비 상태(`ready` · `provider`)는 이 클라이언트가 Worker 의 RAM 세션과 1:1 로 미러링한다
 *   (`isDocAlignerSessionReady()` 같은 동기 확인 함수가 그대로 동작하도록).
 */

import type { ModelProgress } from './modelLoader';
import type { OnnxModelId, OnnxProvider } from './onnxModels';
import type {
  OnnxWorkerRequest,
  OnnxWorkerResponse,
  WorkerDocAlignerRunResult,
  WorkerLamaRunResult,
  WorkerLoadResult,
  WorkerUvdocRunResult,
} from './onnxWorkerProtocol';

/** Worker 경로를 쓸 수 없음 → 호출부가 기존 메인 스레드 구현으로 폴백해야 한다는 신호 */
export class OnnxWorkerFallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnnxWorkerFallbackError';
  }
}

type WorkerMode = 'unknown' | 'worker' | 'legacy';

let mode: WorkerMode = typeof Worker === 'undefined' ? 'legacy' : 'unknown';
let worker: Worker | null = null;
let nextRequestId = 1;

interface PendingEntry {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: ModelProgress) => void;
  timer: ReturnType<typeof setTimeout> | null;
  cleanupAbort?: () => void;
}

const pending = new Map<number, PendingEntry>();
/** Worker RAM 세션 미러 — model → 실제 실행 백엔드 (존재하면 준비 완료) */
const readyProviders = new Map<OnnxModelId, OnnxProvider>();
const providerListeners = new Map<OnnxModelId, Set<(provider: OnnxProvider) => void>>();

const LOAD_TIMEOUT_MS = 15 * 60 * 1000;
const LAMA_RUN_TIMEOUT_MS = 20 * 60 * 1000;
const UVDOC_RUN_TIMEOUT_MS = 5 * 60 * 1000;
const DOCALIGNER_RUN_TIMEOUT_MS = 2 * 60 * 1000;

/**
 * Worker 백엔드를 쓸 수 있는 상태인지 — `false` 면 호출부는 기존 메인 스레드 구현을 그대로 실행한다.
 * (`Worker` 자체가 없는 환경이면 처음부터 `false`)
 */
export function isOnnxWorkerBackendActive(): boolean {
  return mode !== 'legacy';
}

export function isWorkerModelReady(model: OnnxModelId): boolean {
  return readyProviders.has(model);
}

export function getWorkerModelProvider(model: OnnxModelId): OnnxProvider | null {
  return readyProviders.get(model) ?? null;
}

export function subscribeWorkerModelProvider(
  model: OnnxModelId,
  listener: (provider: OnnxProvider) => void,
): () => void {
  let set = providerListeners.get(model);
  if (!set) {
    set = new Set();
    providerListeners.set(model, set);
  }
  set.add(listener);
  return () => set?.delete(listener);
}

function notifyProvider(model: OnnxModelId, provider: OnnxProvider): void {
  const set = providerListeners.get(model);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(provider);
    } catch {
      // 구독자 오류가 Worker 요청을 막지 않게 한다.
    }
  }
}

function setReadyProvider(model: OnnxModelId, provider: OnnxProvider): void {
  const previous = readyProviders.get(model);
  readyProviders.set(model, provider);
  if (previous !== provider) notifyProvider(model, provider);
}

/** 실행 결과가 실제 백엔드(WebGPU → WASM 폴백 등)를 알려 줄 때 미러를 맞춘다. */
export function noteWorkerProvider(model: OnnxModelId, provider: OnnxProvider): void {
  if (!readyProviders.has(model)) return;
  if (readyProviders.get(model) !== provider) setReadyProvider(model, provider);
}

const SESSION_HANDLES: Record<OnnxModelId, object> = {
  lama: Object.freeze({ __onnxWorkerSession: 'lama' }),
  uvdoc: Object.freeze({ __onnxWorkerSession: 'uvdoc' }),
  docaligner: Object.freeze({ __onnxWorkerSession: 'docaligner' }),
};

/**
 * 기존 `load*Session()` 이 `InferenceSession` 을 돌려주던 자리를 대신하는 불투명 핸들.
 * 호출부는 이 객체를 그대로 보관했다가 `dewarpWithUvdoc(source, session)` 등에 넘기기만 한다 —
 * 실제 세션은 Worker RAM 안에 있고, 실행 요청은 모델 id 로 Worker 에 전달된다.
 */
export function createWorkerSessionHandle<T>(model: OnnxModelId): T {
  return SESSION_HANDLES[model] as unknown as T;
}

/** Worker 가 Transferable 로 돌려준 RGBA 버퍼 → 새 캔버스 (메인 스레드에서 putImageData 한 번). */
export function rgbaBufferToCanvas(
  buffer: ArrayBuffer,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
  const pixels = new Uint8ClampedArray(buffer);
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas;
}

function createAbortError(message: string): Error {
  try {
    return new DOMException(message, 'AbortError');
  } catch {
    const error = new Error(message);
    error.name = 'AbortError';
    return error;
  }
}

function deserializeError(error: { name: string; message: string }): Error {
  if (error.name === 'AbortError') {
    return createAbortError(error.message || '작업이 취소되었습니다.');
  }
  const out = new Error(error.message || '작업 중 문제가 발생했습니다.');
  out.name = error.name || 'Error';
  return out;
}

/** Worker 를 메인 스레드 폴백 모드로 내리고 대기 중인 요청을 모두 거절한다. */
function fallbackToLegacy(reason: string): void {
  mode = 'legacy';
  const instance = worker;
  worker = null;
  readyProviders.clear();
  if (instance) {
    try {
      instance.terminate();
    } catch {
      // 이미 종료된 Worker
    }
  }
  const error = new OnnxWorkerFallbackError(reason);
  for (const [id, entry] of pending) {
    pending.delete(id);
    if (entry.timer !== null) clearTimeout(entry.timer);
    entry.cleanupAbort?.();
    entry.reject(error);
  }
}

function ensureWorker(): Worker {
  if (worker) return worker;
  if (mode === 'legacy' || typeof Worker === 'undefined') {
    mode = 'legacy';
    throw new OnnxWorkerFallbackError('이 환경에서는 백그라운드 실행을 사용할 수 없습니다.');
  }
  let instance: Worker;
  try {
    // Vite: `new URL(..., import.meta.url)` + `{ type: 'module' }` → ES module worker 로 번들된다.
    instance = new Worker(new URL('../workers/onnxWorker.ts', import.meta.url), {
      type: 'module',
      name: 'onnx-worker',
    });
  } catch {
    mode = 'legacy';
    throw new OnnxWorkerFallbackError('백그라운드 실행을 시작하지 못했습니다.');
  }
  instance.onmessage = (event: MessageEvent<OnnxWorkerResponse>) => {
    handleMessage(event.data);
  };
  instance.onerror = () => {
    fallbackToLegacy('백그라운드 실행에 문제가 생겨 기본 방식으로 전환합니다.');
  };
  instance.onmessageerror = () => {
    fallbackToLegacy('백그라운드 실행 메시지를 읽지 못해 기본 방식으로 전환합니다.');
  };
  worker = instance;
  mode = 'worker';
  return instance;
}

function handleMessage(message: OnnxWorkerResponse): void {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'progress') {
    const entry = pending.get(message.id);
    if (!entry?.onProgress) return;
    try {
      entry.onProgress(message.progress);
    } catch {
      // 구독자 오류가 응답 처리를 막지 않게 한다.
    }
    return;
  }
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (entry.timer !== null) clearTimeout(entry.timer);
  entry.cleanupAbort?.();
  if (message.ok) {
    entry.resolve(message.value);
  } else {
    entry.reject(deserializeError(message.error));
  }
}

type WorkerRequestPayload =
  | { type: 'load'; model: OnnxModelId }
  | { type: 'run-lama'; width: number; height: number; rgba: ArrayBuffer; mask: ArrayBuffer }
  | { type: 'run-uvdoc'; width: number; height: number; rgba: ArrayBuffer }
  | {
      type: 'run-docaligner';
      width: number;
      height: number;
      rgba: ArrayBuffer;
      allowLowLightRetry: boolean;
    };

interface RequestOptions {
  onProgress?: (progress: ModelProgress) => void;
  signal?: AbortSignal;
  timeoutMs: number;
  abortMessage?: string;
}

function request<T>(
  payload: WorkerRequestPayload,
  transfer: Transferable[],
  options: RequestOptions,
): Promise<T> {
  if (mode === 'legacy') {
    return Promise.reject(
      new OnnxWorkerFallbackError('이 환경에서는 백그라운드 실행을 사용할 수 없습니다.'),
    );
  }
  let instance: Worker;
  try {
    instance = ensureWorker();
  } catch (error) {
    return Promise.reject(
      error instanceof OnnxWorkerFallbackError
        ? error
        : new OnnxWorkerFallbackError('백그라운드 실행을 시작하지 못했습니다.'),
    );
  }
  if (options.signal?.aborted) {
    return Promise.reject(createAbortError(options.abortMessage ?? '작업이 취소되었습니다.'));
  }

  const id = nextRequestId;
  nextRequestId += 1;

  return new Promise<T>((resolve, reject) => {
    const entry: PendingEntry = {
      resolve: (value) => resolve(value as T),
      reject,
      onProgress: options.onProgress,
      timer: null,
    };

    const settleCleanup = () => {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.cleanupAbort?.();
      entry.cleanupAbort = undefined;
    };

    entry.timer = setTimeout(() => {
      if (!pending.has(id)) return;
      pending.delete(id);
      settleCleanup();
      // 응답 없는 Worker 는 이후 작업도 막히므로 종료하고 메인 스레드 폴백으로 전환한다.
      fallbackToLegacy('백그라운드 실행 응답 시간이 초과되어 기본 방식으로 전환합니다.');
    }, options.timeoutMs);

    if (options.signal) {
      const signal = options.signal;
      const onAbort = () => {
        const current = pending.get(id);
        if (!current) return;
        pending.delete(id);
        settleCleanup();
        try {
          const cancel: OnnxWorkerRequest = { type: 'cancel', id };
          instance.postMessage(cancel);
        } catch {
          // Worker 가 이미 종료됨
        }
        reject(createAbortError(options.abortMessage ?? '작업이 취소되었습니다.'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      entry.cleanupAbort = () => signal.removeEventListener('abort', onAbort);
    }

    pending.set(id, entry);
    const message = { ...payload, id } as OnnxWorkerRequest;
    try {
      instance.postMessage(message, transfer);
    } catch (error) {
      pending.delete(id);
      settleCleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/* ─────────────────────────── 공개 API ─────────────────────────── */

/** 모델 세션 준비 — 진행률 · 취소 · 완료 시 실제 백엔드 반환 */
export async function loadModelInWorker(
  model: OnnxModelId,
  onProgress: ((progress: ModelProgress) => void) | undefined,
  signal: AbortSignal | undefined,
  abortMessage: string,
): Promise<OnnxProvider> {
  const result = await request<WorkerLoadResult>(
    { type: 'load', model },
    [],
    {
      onProgress: onProgress ? (progress) => onProgress({ ...progress, model }) : undefined,
      signal,
      timeoutMs: LOAD_TIMEOUT_MS,
      abortMessage,
    },
  );
  setReadyProvider(model, result.provider);
  return result.provider;
}

/** LaMa 패치 인페인팅 — RGBA · 마스크 ownership 이 Worker 로 넘어가고 결과 RGBA 가 돌아온다 */
export function runLamaInWorker(
  width: number,
  height: number,
  rgba: ArrayBuffer,
  mask: ArrayBuffer,
  signal?: AbortSignal,
): Promise<WorkerLamaRunResult> {
  return request<WorkerLamaRunResult>(
    { type: 'run-lama', width, height, rgba, mask },
    [rgba, mask],
    { signal, timeoutMs: LAMA_RUN_TIMEOUT_MS, abortMessage: '지우개 기능 준비가 취소되었습니다.' },
  );
}

/** UVDoc 곡면 펴기 — RGBA ownership 이 Worker 로 넘어가고 펴진 RGBA 가 돌아온다 */
export function runUvdocInWorker(
  width: number,
  height: number,
  rgba: ArrayBuffer,
  signal?: AbortSignal,
): Promise<WorkerUvdocRunResult> {
  return request<WorkerUvdocRunResult>(
    { type: 'run-uvdoc', width, height, rgba },
    [rgba],
    { signal, timeoutMs: UVDOC_RUN_TIMEOUT_MS, abortMessage: '곡면 펴기 준비가 취소되었습니다.' },
  );
}

/** DocAligner 4모서리 감지 */
export function runDocAlignerInWorker(
  width: number,
  height: number,
  rgba: ArrayBuffer,
  allowLowLightRetry: boolean,
  signal?: AbortSignal,
): Promise<WorkerDocAlignerRunResult> {
  return request<WorkerDocAlignerRunResult>(
    { type: 'run-docaligner', width, height, rgba, allowLowLightRetry },
    [rgba],
    {
      signal,
      timeoutMs: DOCALIGNER_RUN_TIMEOUT_MS,
      abortMessage: '테두리 인식 준비가 취소되었습니다.',
    },
  );
}

/** Worker 종료 (개발 모드 HMR 정리 · 검증용) */
export function terminateOnnxWorker(): void {
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // 이미 종료됨
    }
  }
  worker = null;
  pending.clear();
  readyProviders.clear();
  mode = typeof Worker === 'undefined' ? 'legacy' : 'unknown';
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    terminateOnnxWorker();
  });
}
