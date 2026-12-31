/**
 * UVDoc 온디바이스 곡면 펴기 유틸 (onnxruntime-web WebGPU 우선 · WASM 자동 폴백 · CDN 지연 로딩).
 *
 * - 모델(`kittypdf/UVDoc-ONNX` · `uvdoc-grid-v1.onnx`, Apache-2.0, 31,682,817 B)은 앱 정적 번들 · 서버에
 *   포함하지 않고 Hugging Face CDN(커밋 고정 URL)에서만 내려받는다.
 * - **전용 Web Worker (`workers/onnxWorker.ts`) 실행이 기본 경로** — 세션 초기화(31MB 모델 컴파일)와
 *   추론 · 그리드 리샘플이 메인 스레드를 막지 않는다. Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드
 *   구현으로 조용히 폴백한다(같은 계산식 · 같은 결과).
 * - `modelLoader.fetchModelWithProgress` 로 Cache API 영구 캐시 + `ReadableStream` 진행률 +
 *   SHA-256 무결성 검증 + `AbortSignal` 취소를 그대로 사용한다.
 * - 백엔드는 WebGPU 우선(`onnxruntime-web/webgpu` 동적 import · `executionProviders: ['webgpu', 'wasm']`).
 *   WebGPU 미지원 환경이거나 세션 생성 · 추론에서 연산자 미지원/초기화 오류가 나면 즉시
 *   `onnxruntime-web/wasm` 단일 스레드(`executionProviders: ['wasm']`)로 자동 폴백하고,
 *   실제 사용된 백엔드를 `activeProvider`(`'webgpu' | 'wasm'`)에 기록한다.
 * - `.wasm` 파일은 jsDelivr 버전 고정 CDN 경로(`ort.env.wasm.wasmPaths`)에서 받아 정적 빌드에
 *   거대 `.wasm` 을 끼워 넣지 않는다. (COOP/COEP 없는 배포에서도 동작하도록 단일 스레드 `numThreads = 1`)
 *
 * 검증된 입출력 규격 (HuggingFace UVDocImageProcessor 기준, Python onnxruntime 실측과 동일):
 *   - 입력: `[1, 3, 712, 488]` float32 NCHW, **BGR `0..1`**, `align_corners=true` bilinear 리사이즈
 *   - 출력: `[1, 2, 45, 31]` float32 정규화 좌표 그리드 (ch0=x, ch1=y, `[-1, 1]`, `align_corners=true`)
 *   - 출력 캔버스: 원본 프레임 크기가 아니라 **그리드가 매핑하는 페이지 bbox 범위**로 계산
 *     (업스케일 방지 · 선명도 유지, 최대 변 2400px 캡). 기본(`normalizeA4: true`)은 이 결과를
 *     **표준 A4 비율**로 정규화한다(여백 없이 꽉 채우기 full-bleed fill — 세로 1697×2400 ·
 *     가로 2400×1697, `docScan.ts` `normalizeToA4`). 뒤에 4점 크롭(`warpPerspective`)을 이어 붙이는
 *     `UVDoc → 4모서리 크롭` 파이프라인은 `normalizeA4: false` 로 불러 이중 A4 정규화 · 이중 리샘플을 막는다.
 *   - 그리드를 출력 캔버스 크기로 `align_corners=true` bilinear 업샘플 → 원본 고해상도 이미지
 *     bilinear 리샘플링(가장자리 replicate).
 */

import { fetchModelWithProgress, type ModelProgress } from './modelLoader';
import { runOrtExclusive } from './ortMutex';
import { normalizeToA4 } from './docScan';
import {
  ONNX_MODEL_SPECS,
  ONNX_ORT_VERSION,
  ONNX_ORT_WASM_PATH,
  type OnnxProvider,
} from './onnxModels';
import { preprocessUvdocInput, resampleUvdocOutput } from './onnxMath';
import {
  OnnxWorkerFallbackError,
  createWorkerSessionHandle,
  getWorkerModelProvider,
  isOnnxWorkerBackendActive,
  isWorkerModelReady,
  loadModelInWorker,
  noteWorkerProvider,
  rgbaBufferToCanvas,
  runUvdocInWorker,
  subscribeWorkerModelProvider,
} from './onnxWorkerClient';
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const UVDOC_MODEL_URL = ONNX_MODEL_SPECS.uvdoc.url;
export const UVDOC_MODEL_SHA256 = ONNX_MODEL_SPECS.uvdoc.sha256;
export const UVDOC_MODEL_SIZE_BYTES = ONNX_MODEL_SPECS.uvdoc.sizeBytes;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const UVDOC_ORT_VERSION = ONNX_ORT_VERSION;
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const UVDOC_ORT_WASM_PATH = ONNX_ORT_WASM_PATH;

export interface LoadUvdocSessionOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ModelProgress) => void;
}

export interface UvdocDewarpOptions {
  /**
   * 결과 캔버스를 표준 A4 비율 캔버스로 정규화할지 (기본 `true` — 기존 호환).
   * 뒤에 4점 크롭(`warpPerspective`)을 이어 붙일 때는 `false` 로 불러 이중 A4 정규화 · 이중 리샘플을 막는다.
   */
  normalizeA4?: boolean;
}

export interface UvdocDewarpResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** 전처리 + 추론 + 그리드 업샘플/리샘플 전체 소요 시간(ms) */
  elapsedMs: number;
  /** 추론만의 소요 시간(ms) */
  inferenceMs: number;
  /** 입력 전처리([1,3,712,488] BGR) 소요 시간(ms) */
  preprocessMs: number;
  /** 그리드 업샘플 + 원본 리샘플 소요 시간(ms) */
  resampleMs: number;
  /** 이 추론에 실제 사용된 백엔드 (`'webgpu'` 또는 WASM 자동 폴백 `'wasm'`) */
  provider: UvdocProvider;
}

/** 실제 추론에 사용된 실행 백엔드 */
export type UvdocProvider = OnnxProvider;

type OrtModule = typeof import('onnxruntime-web/wasm');
type WebgpuOrtModule = typeof import('onnxruntime-web/webgpu');

/* ─────────────── 메인 스레드 폴백 경로(Worker 미지원 환경) 전용 상태 ─────────────── */

let wasmOrtPromise: Promise<OrtModule> | null = null;
let webgpuOrtPromise: Promise<WebgpuOrtModule> | null = null;
let cachedSession: InferenceSession | null = null;
let inflightSession: Promise<InferenceSession> | null = null;
/** 세션 재생성(WebGPU → WASM 폴백)에 필요한 모델 바이트 (메모리 전용) */
let cachedModelBytes: Uint8Array | null = null;
/** 현재 캐시된 세션의 실제 백엔드 */
let activeProvider: UvdocProvider | null = null;
/** 한 번 WebGPU 가 실패한 뒤에는 다음 세션부터 WASM 으로 바로 시작한다. */
let webgpuFailed = false;
let webgpuSupportPromise: Promise<boolean> | null = null;
const providerListeners = new Set<(provider: UvdocProvider) => void>();
/** 진행 중인 다운로드를 구독하는 콜백들 (StrictMode 재마운트 · 동시 호출에도 진행률 공유) */
const progressListeners = new Set<(progress: ModelProgress) => void>();

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('곡면 펴기 준비가 취소되었습니다.', 'AbortError');
  }
  const error = new Error('곡면 펴기 준비가 취소되었습니다.');
  error.name = 'AbortError';
  return error;
}

function emitProgress(progress: ModelProgress): void {
  for (const listener of progressListeners) {
    try {
      listener(progress);
    } catch {
      // 구독자 오류가 다운로드를 막지 않게 한다.
    }
  }
}

function configureOrt(ort: OrtModule | WebgpuOrtModule): void {
  ort.env.wasm.wasmPaths = UVDOC_ORT_WASM_PATH;
  // COOP/COEP 없이도 동작하는 단일 스레드 (threaded WASM 은 crossOriginIsolated 필요)
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
}

/** `onnxruntime-web/wasm` 을 동적 import 로 지연 로딩하고 CDN WASM 경로를 고정한다. */
async function loadWasmOrt(): Promise<OrtModule> {
  if (!wasmOrtPromise) {
    wasmOrtPromise = import('onnxruntime-web/wasm')
      .then((mod) => {
        const ort = ((mod as { default?: OrtModule }).default ?? mod) as OrtModule;
        configureOrt(ort);
        return ort;
      })
      .catch((error: unknown) => {
        wasmOrtPromise = null;
        throw error;
      });
  }
  return wasmOrtPromise;
}

/** `onnxruntime-web/webgpu` 를 동적 import 로 지연 로딩한다 (WebGPU 미지원이면 호출되지 않는다). */
async function loadWebgpuOrt(): Promise<WebgpuOrtModule> {
  if (!webgpuOrtPromise) {
    webgpuOrtPromise = import('onnxruntime-web/webgpu')
      .then((mod) => {
        const ort = ((mod as { default?: WebgpuOrtModule }).default ?? mod) as WebgpuOrtModule;
        configureOrt(ort);
        return ort;
      })
      .catch((error: unknown) => {
        webgpuOrtPromise = null;
        throw error;
      });
  }
  return webgpuOrtPromise;
}

function setActiveProvider(provider: UvdocProvider): void {
  activeProvider = provider;
  for (const listener of providerListeners) {
    try {
      listener(provider);
    } catch {
      // 구독자 오류가 추론을 막지 않게 한다.
    }
  }
}

/** 실제 사용된(또는 사용 중인) 실행 백엔드를 돌려준다. 아직 세션 전이면 null */
export function getActiveUvdocProvider(): UvdocProvider | null {
  if (isOnnxWorkerBackendActive()) return getWorkerModelProvider('uvdoc');
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeUvdocProvider(listener: (provider: UvdocProvider) => void): () => void {
  providerListeners.add(listener);
  const offWorker = subscribeWorkerModelProvider('uvdoc', listener);
  return () => {
    providerListeners.delete(listener);
    offWorker();
  };
}

/** 브라우저가 WebGPU 어댑터를 제공하는지 확인한다(실패 시 Wasm). */
async function detectWebGpuSupport(): Promise<boolean> {
  if (webgpuSupportPromise) return webgpuSupportPromise;
  webgpuSupportPromise = (async () => {
    try {
      if (typeof navigator === 'undefined') return false;
      const gpu = (
        navigator as Navigator & {
          gpu?: { requestAdapter?: () => Promise<unknown> };
        }
      ).gpu;
      if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
      const adapter = await gpu.requestAdapter();
      return Boolean(adapter);
    } catch {
      return false;
    }
  })();
  return webgpuSupportPromise;
}

/** 모델 세션이 이미 메모리에 준비되어 있는지 (Worker 경로는 Worker RAM 세션 미러) */
export function isUvdocSessionReady(): boolean {
  if (isOnnxWorkerBackendActive()) return isWorkerModelReady('uvdoc');
  return cachedSession !== null;
}

/** 메인 스레드 폴백 — UVDoc 세션 준비 (모듈 싱글톤 캐싱). */
async function loadUvdocSessionLegacy(
  options: LoadUvdocSessionOptions = {},
): Promise<InferenceSession> {
  const { signal, onProgress } = options;
  if (signal?.aborted) throw createAbortError();
  if (onProgress) progressListeners.add(onProgress);

  try {
    if (cachedSession) {
      onProgress?.({
        percent: 100,
        loadedBytes: UVDOC_MODEL_SIZE_BYTES,
        totalBytes: UVDOC_MODEL_SIZE_BYTES,
        phase: 'ready',
      });
      return cachedSession;
    }
    if (inflightSession) return await inflightSession;

    const pending = (async () => {
      const buffer = await fetchModelWithProgress({
        url: UVDOC_MODEL_URL,
        expectedSha256: UVDOC_MODEL_SHA256,
        expectedTotalBytes: UVDOC_MODEL_SIZE_BYTES,
        signal,
        onProgress: (progress) => emitProgress(progress),
      });
      if (signal?.aborted) throw createAbortError();

      const bytes = new Uint8Array(buffer);
      cachedModelBytes = bytes;

      let session: InferenceSession | null = null;
      let provider: UvdocProvider = 'wasm';

      const tryWebgpu = !webgpuFailed && (await detectWebGpuSupport());
      if (tryWebgpu) {
        if (signal?.aborted) throw createAbortError();
        try {
          const webgpuOrt = await loadWebgpuOrt();
          if (signal?.aborted) throw createAbortError();
          session = (await webgpuOrt.InferenceSession.create(bytes, {
            executionProviders: ['webgpu', 'wasm'],
            // 모델 그래프 최적화 경고(미사용 initializer 제거 등)를 콘솔에 내보내지 않는다 (ERROR 이상만)
            logSeverityLevel: 3,
          })) as unknown as InferenceSession;
          provider = 'webgpu';
        } catch (error) {
          if (signal?.aborted) throw createAbortError();
          // WebGPU 초기화 · 연산자 미지원 오류 → 즉시 WASM 단일 스레드로 자동 폴백
          webgpuFailed = true;
          session = null;
          console.warn('[uvdoc] WebGPU 세션 준비 실패 → WASM으로 자동 폴백합니다.', error);
        }
      }

      if (!session) {
        if (signal?.aborted) throw createAbortError();
        const wasmOrt = await loadWasmOrt();
        if (signal?.aborted) throw createAbortError();
        session = await wasmOrt.InferenceSession.create(bytes, {
          executionProviders: ['wasm'],
          logSeverityLevel: 3,
        });
        provider = 'wasm';
      }
      if (signal?.aborted) throw createAbortError();

      cachedSession = session;
      setActiveProvider(provider);
      return session;
    })();

    inflightSession = pending;
    try {
      return await pending;
    } finally {
      if (inflightSession === pending) inflightSession = null;
    }
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
  }
}

/**
 * UVDoc 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) 기본은 전용 Web Worker 안에서 세션을 만든다(메인 스레드 블로킹 0 · ES module worker).
 *    Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드 구현으로 폴백한다.
 * 3) WebGPU 지원 환경이면 `['webgpu', 'wasm']` 세션 → 실패 시 즉시 WASM 단일 스레드로 자동 폴백.
 */
export async function loadUvdocSession(
  options: LoadUvdocSessionOptions = {},
): Promise<InferenceSession> {
  const { signal, onProgress } = options;
  if (signal?.aborted) throw createAbortError();
  if (isOnnxWorkerBackendActive()) {
    try {
      const provider = await loadModelInWorker(
        'uvdoc',
        onProgress,
        signal,
        '곡면 펴기 준비가 취소되었습니다.',
      );
      setActiveProvider(provider);
      return createWorkerSessionHandle<InferenceSession>('uvdoc');
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return loadUvdocSessionLegacy(options);
}

/** WebGPU 세션이 추론에 실패했을 때 모델 바이트로 WASM 단일 스레드 세션을 다시 만든다. */
async function rebuildWasmSession(): Promise<InferenceSession> {
  if (!cachedModelBytes) {
    throw new Error('곡면 펴기 준비 정보를 메모리에서 찾지 못했습니다.');
  }
  const wasmOrt = await loadWasmOrt();
  const session = await wasmOrt.InferenceSession.create(cachedModelBytes, {
    executionProviders: ['wasm'],
    logSeverityLevel: 3,
  });
  cachedSession = session;
  setActiveProvider('wasm');
  return session;
}

/* ─────────────────────────── 기본 경로: Worker 실행 ─────────────────────────── */

async function dewarpWithUvdocViaWorker(
  sourceCanvas: HTMLCanvasElement,
  options: UvdocDewarpOptions = {},
): Promise<UvdocDewarpResult> {
  const startedAt = performance.now();
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (sw < 2 || sh < 2) throw new Error('원본 이미지 크기가 너무 작습니다.');

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
  const srcImage = srcCtx.getImageData(0, 0, sw, sh);

  const result = await runUvdocInWorker(sw, sh, srcImage.data.buffer as ArrayBuffer);
  noteWorkerProvider('uvdoc', result.provider);
  setActiveProvider(result.provider);

  const dest = rgbaBufferToCanvas(result.rgba, result.width, result.height);
  // 기본은 기하 보정 결과를 표준 A4 비율(세로 210:297 · 가로 297:210)로 정규화한다 — 촬영 비율과 무관하게
  // 모든 페이지가 같은 A4 비율로 떨어진다(흰 여백 없이 A4 캔버스 전체를 꽉 채우는 full-bleed fill).
  // `normalizeA4: false` 면 정규화하지 않고 펴진 캔버스를 그대로 돌려준다(뒤이은 4점 크롭이 A4 까지 정규화).
  let resultCanvas: HTMLCanvasElement;
  if (options.normalizeA4 === false) {
    resultCanvas = dest;
  } else {
    resultCanvas = normalizeToA4(dest);
    // 정규화 캔버스로 옮겼으니 원래 보정 캔버스의 백킹 스토어는 바로 비운다.
    dest.width = 0;
    dest.height = 0;
  }

  return {
    canvas: resultCanvas,
    width: resultCanvas.width,
    height: resultCanvas.height,
    elapsedMs: performance.now() - startedAt,
    inferenceMs: result.inferenceMs,
    preprocessMs: result.preprocessMs,
    resampleMs: result.resampleMs,
    provider: result.provider,
  };
}

/* ─────────────────────────── 폴백 경로: 메인 스레드 실행 ─────────────────────────── */

/** 현재 provider 에 맞는 ORT 모듈로 입력 텐서를 만들어 추론한다. */
async function runUvdocInference(
  session: InferenceSession,
  input: Float32Array,
  provider: UvdocProvider,
): Promise<Record<string, import('onnxruntime-web/wasm').OnnxValue>> {
  const ort = provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
  const inputName = session.inputNames?.[0] ?? 'image';
  const inputTensor = new ort.Tensor('float32', input, [1, 3, 712, 488]);
  // 전역 ORT 직렬화 락 — DocAligner(카메라 · 보정 큐)와 같은 onnxruntime-web 런타임을 공유한다.
  return runOrtExclusive(() => session.run({ [inputName]: inputTensor }));
}

/** 메인 스레드 폴백 — UVDoc 그리드 출력으로 원본 캔버스를 곡면 보정한다. */
async function dewarpWithUvdocLegacy(
  sourceCanvas: HTMLCanvasElement,
  session: InferenceSession,
  options: UvdocDewarpOptions = {},
): Promise<UvdocDewarpResult> {
  const startedAt = performance.now();
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (sw < 2 || sh < 2) throw new Error('원본 이미지 크기가 너무 작습니다.');

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
  const src = srcCtx.getImageData(0, 0, sw, sh).data;

  const preprocessStart = performance.now();
  const input = preprocessUvdocInput(src, sw, sh);
  const preprocessMs = performance.now() - preprocessStart;

  let activeSession: InferenceSession = session;
  let provider: UvdocProvider = activeProvider ?? 'wasm';
  let outputs: Record<string, import('onnxruntime-web/wasm').OnnxValue>;

  const inferenceStart = performance.now();
  try {
    outputs = await runUvdocInference(activeSession, input, provider);
  } catch (error) {
    if (provider === 'webgpu') {
      // WebGPU 추론 중 연산자 미지원 · 초기화 오류 → 즉시 WASM 으로 자동 폴백 후 재시도
      webgpuFailed = true;
      console.warn('[uvdoc] WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
      activeSession = await rebuildWasmSession();
      provider = 'wasm';
      outputs = await runUvdocInference(activeSession, input, provider);
    } else {
      throw error;
    }
  }
  const inferenceMs = performance.now() - inferenceStart;

  const outputName = activeSession.outputNames?.[0] ?? Object.keys(outputs)[0];
  const gridTensor = outputs[outputName];
  if (!gridTensor) throw new Error('곡면 펴기 결과를 읽지 못했습니다.');
  const dims = Array.from(gridTensor.dims ?? []);
  const grid = gridTensor.data as Float32Array;
  const gh = dims.length >= 4 ? Number(dims[2]) : 0;
  const gw = dims.length >= 4 ? Number(dims[3]) : 0;
  if (gh < 2 || gw < 2 || !(grid instanceof Float32Array) || grid.length < 2 * gh * gw) {
    throw new Error('곡면 펴기 결과를 해석하지 못했습니다.');
  }

  // 그리드 업샘플 + 원본 리샘플 → 펴진 RGBA 픽셀
  const resampleStart = performance.now();
  const out = resampleUvdocOutput(grid, gh, gw, src, sw, sh);
  const dest = document.createElement('canvas');
  dest.width = out.width;
  dest.height = out.height;
  const destCtx = dest.getContext('2d');
  if (!destCtx) throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
  destCtx.putImageData(new ImageData(out.rgba, out.width, out.height), 0, 0);
  let resultCanvas: HTMLCanvasElement;
  if (options.normalizeA4 === false) {
    resultCanvas = dest;
  } else {
    resultCanvas = normalizeToA4(dest);
    // 정규화 캔버스로 옮겼으니 원래 보정 캔버스의 백킹 스토어는 바로 비운다.
    dest.width = 0;
    dest.height = 0;
  }
  const resampleMs = performance.now() - resampleStart;
  const elapsedMs = performance.now() - startedAt;

  return {
    canvas: resultCanvas,
    width: resultCanvas.width,
    height: resultCanvas.height,
    elapsedMs,
    inferenceMs,
    preprocessMs,
    resampleMs,
    provider,
  };
}

/**
 * UVDoc 그리드 출력으로 원본 캔버스를 곡면 보정한다.
 * 기본은 전용 Web Worker 에서 실행하고, Worker 미지원 · 생성 실패 환경에서는 메인 스레드 구현으로 폴백한다.
 */
export async function dewarpWithUvdoc(
  sourceCanvas: HTMLCanvasElement,
  session: InferenceSession,
  options: UvdocDewarpOptions = {},
): Promise<UvdocDewarpResult> {
  if (isOnnxWorkerBackendActive()) {
    try {
      return await dewarpWithUvdocViaWorker(sourceCanvas, options);
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return dewarpWithUvdocLegacy(sourceCanvas, session, options);
}
