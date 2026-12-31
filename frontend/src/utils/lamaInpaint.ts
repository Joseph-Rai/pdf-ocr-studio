/**
 * LaMa(양자화 int4/int8) ONNX 인페인팅 유틸 — 패치 크롭 방식 · CDN 지연 로딩 · WebGPU 우선 · WASM 자동 폴백.
 *
 * - 모델: `othytenk/lama-int4-int8` `lama_int4_int8_r4.onnx` (Apache-2.0 · **36,931,151 B** ·
 *   SHA-256 `4e3b78a2…9b4aaa1` · 커밋 고정 URL · `Carve/LaMa-ONNX` fp32 208MB 의 int4/int8 weight-only 양자화).
 *   앱 정적 번들 · 저장소에 넣지 않고 Hugging Face CDN 에서만 내려받는다.
 * - **전용 Web Worker (`workers/onnxWorker.ts`) 실행이 기본 경로** — 세션 초기화(30MB+ 모델 컴파일)와
 *   추론(1장 13~17초)이 메인 스레드를 막지 않아 "페이지 응답 없음" 팝업이 뜨지 않는다.
 *   Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드 구현으로 조용히 폴백한다(같은 계산식 · 같은 결과).
 * - `modelLoader.fetchModelWithProgress` 로 Cache API 영구 캐시 + 스트리밍 진행률 + SHA-256 검증 + 취소를
 *   그대로 사용하고, 추론은 Worker 단일 큐(= 기존 `ortMutex.runOrtExclusive` 직렬화와 같은 효과)로 실행한다.
 * - **필수 세션 옵션**: `extra: { session: { disable_quant_qdq: '1' } }` — 로드 시
 *   `DequantizeLinear → Reshape` 가중치 체인을 fp32 로 상수 폴딩해 fp32 모델과 같은 출력을 낸다.
 * - 입출력(모델 텐서 메타데이터 실측): `image` float32 `[1, 3, 512, 512]` RGB `0..1` /
 *   `mask` float32 `[1, 1, 512, 512]` (`1` = 지움, `0` = 유지) /
 *   `output` float32 `[1, 3, 512, 512]` RGB `[0, 255]`.
 * - **본문 화질 100% 보존 — 패치 크롭**:
 *   ⓪ 원본 해상도 기준 **손가락 안전 여백 팽창**(긴 변의 2.2% ≈ 2400px에서 53px) — 입력 마스크를 손가락 주변
 *   그림자 · 반투명 후광까지 덮도록 넓힌다(모델 마스크 · 최종 합성 마스크 모두 이 팽창 마스크를 쓴다) →
 *   ① `mask > 0` bounding box → ② 박스 주변 넉넉한 컨텍스트 여백(박스 크기의 1.0배 · 최소 96px · 정사각,
 *   문서 경계는 클램핑) → ③ 패치 크롭 → ④ `512×512` 리사이즈(마스크는 0/1 이진화 + 1칸 경계 여유)
 *   → ⑤ LaMa 추론 → ⑥ 결과를 패치 크기로 복원해
 *   **팽창 마스크 영역만** 원본 캔버스에 합성(경계 3px 바깥쪽 페더링) — 마스크 밖 픽셀은 원본 그대로 보존한다.
 * - 로드 실패 · 오프라인 · 추론 오류 시 기존 0KB `inpaintMask()`(국소 종이색 복원)로 자동 폴백한다.
 */

import { fetchModelWithProgress, type ModelProgress } from './modelLoader';
import { runOrtExclusive } from './ortMutex';
import { inpaintMask } from './fingerMask';
import {
  ONNX_MODEL_SPECS,
  ONNX_ORT_VERSION,
  ONNX_ORT_WASM_PATH,
  type OnnxProvider,
} from './onnxModels';
import {
  FINGER_SAFETY_MARGIN_RATIO,
  LAMA_INPUT_SIZE,
  buildLamaPatchMask,
  composeLamaOutput,
  countMaskPixels,
  dilateMaskBinary,
  findLamaPatchRect,
  fingerSafetyRadius,
  preprocessLamaPatch,
  type LamaPatchRect,
} from './onnxMath';
import {
  OnnxWorkerFallbackError,
  createWorkerSessionHandle,
  getWorkerModelProvider,
  isOnnxWorkerBackendActive,
  isWorkerModelReady,
  loadModelInWorker,
  noteWorkerProvider,
  rgbaBufferToCanvas,
  runLamaInWorker,
  subscribeWorkerModelProvider,
} from './onnxWorkerClient';
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const LAMA_MODEL_URL = ONNX_MODEL_SPECS.lama.url;
export const LAMA_MODEL_SHA256 = ONNX_MODEL_SPECS.lama.sha256;
export const LAMA_MODEL_SIZE_BYTES = ONNX_MODEL_SPECS.lama.sizeBytes;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const LAMA_ORT_VERSION = ONNX_ORT_VERSION;
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const LAMA_ORT_WASM_PATH = ONNX_ORT_WASM_PATH;

export { FINGER_SAFETY_MARGIN_RATIO, dilateMaskBinary, fingerSafetyRadius };

/** 실제 추론에 사용된 실행 백엔드 */
export type LamaProvider = OnnxProvider;

export interface LamaInpaintResult {
  /** 결과 캔버스 (실패 시 0KB 폴백 결과) */
  canvas: HTMLCanvasElement;
  /** LaMa 추론이 실제로 적용됐는지 (false = 0KB 종이색 복원 폴백) */
  usedLama: boolean;
  /** 추론에 사용된 백엔드 (폴백이면 null) */
  provider: LamaProvider | null;
  /** 지울 마스크 픽셀 수 (0이면 마스크 없음 — 원본 그대로 반환) */
  maskPixels: number;
  /** 패치 크롭 영역 [x0, y0, width, height] (마스크 없음/폴백이면 null) */
  patch: [number, number, number, number] | null;
  /** 세션 로드 소요 시간(ms) — 이미 준비돼 있으면 0 */
  loadMs: number;
  /** 패치 전처리 + 추론 + 합성 전체 시간(ms) */
  elapsedMs: number;
  /** 추론만의 소요 시간(ms) */
  inferenceMs: number;
  /** 0KB 폴백 사유 (usedLama=false 일 때만) */
  fallbackReason?: string;
}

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
let activeProvider: LamaProvider | null = null;
/** 한 번 WebGPU 가 실패한 뒤에는 다음 세션부터 WASM 으로 바로 시작한다. */
let webgpuFailed = false;
let webgpuSupportPromise: Promise<boolean> | null = null;
const providerListeners = new Set<(provider: LamaProvider) => void>();
/** 진행 중인 다운로드를 구독하는 콜백들 (StrictMode 재마운트 · 동시 호출에도 진행률 공유) */
const progressListeners = new Set<(progress: ModelProgress) => void>();

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('지우개 기능 준비가 취소되었습니다.', 'AbortError');
  }
  const error = new Error('지우개 기능 준비가 취소되었습니다.');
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

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

function configureOrt(ort: OrtModule | WebgpuOrtModule): void {
  ort.env.wasm.wasmPaths = LAMA_ORT_WASM_PATH;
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

function setActiveProvider(provider: LamaProvider): void {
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
export function getActiveLamaProvider(): LamaProvider | null {
  if (isOnnxWorkerBackendActive()) return getWorkerModelProvider('lama');
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeLamaProvider(listener: (provider: LamaProvider) => void): () => void {
  providerListeners.add(listener);
  const offWorker = subscribeWorkerModelProvider('lama', listener);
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
export function isLamaSessionReady(): boolean {
  if (isOnnxWorkerBackendActive()) return isWorkerModelReady('lama');
  return cachedSession !== null;
}

/** 모델 입출력 이름 메타데이터 확인 — `image` · `mask` → `output` 이어야 한다. */
function validateLamaSession(session: InferenceSession): void {
  const inputs = session.inputNames ?? [];
  const outputs = session.outputNames ?? [];
  if (!inputs.includes('image') || !inputs.includes('mask')) {
    throw new Error(`모델 입력 이름이 예상과 다릅니다. (${inputs.join(', ')})`);
  }
  if (!outputs.includes('output')) {
    throw new Error(`모델 출력 이름이 예상과 다릅니다. (${outputs.join(', ')})`);
  }
}

/** 양자화 모델 세션 옵션 — `disable_quant_qdq: '1'` 로 fp32 동등 추론을 켠다. */
type LamaSessionOptions = {
  executionProviders: Array<'webgpu' | 'wasm'>;
  logSeverityLevel: 0 | 1 | 2 | 3 | 4;
  extra: { session: { disable_quant_qdq: string } };
};

function lamaSessionOptions(executionProviders: Array<'webgpu' | 'wasm'>): LamaSessionOptions {
  return {
    executionProviders,
    // 모델 그래프 최적화 경고(미사용 initializer 제거 등)를 콘솔에 내보내지 않는다 (ERROR 이상만)
    logSeverityLevel: 3,
    extra: { session: { disable_quant_qdq: '1' } },
  };
}

/** 메인 스레드 폴백 — LaMa 세션 준비 (모듈 싱글톤 캐싱). */
async function loadLamaSessionLegacy(
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<InferenceSession> {
  if (signal?.aborted) throw createAbortError();
  if (onProgress) progressListeners.add(onProgress);

  try {
    if (cachedSession) {
      onProgress?.({
        percent: 100,
        loadedBytes: LAMA_MODEL_SIZE_BYTES,
        totalBytes: LAMA_MODEL_SIZE_BYTES,
        phase: 'ready',
      });
      return cachedSession;
    }
    if (inflightSession) return await inflightSession;

    const pending = (async () => {
      const buffer = await fetchModelWithProgress({
        url: LAMA_MODEL_URL,
        expectedSha256: LAMA_MODEL_SHA256,
        expectedTotalBytes: LAMA_MODEL_SIZE_BYTES,
        signal,
        onProgress: (progress) => emitProgress(progress),
      });
      if (signal?.aborted) throw createAbortError();

      const bytes = new Uint8Array(buffer);
      cachedModelBytes = bytes;

      let session: InferenceSession | null = null;
      let provider: LamaProvider = 'wasm';

      const tryWebgpu = !webgpuFailed && (await detectWebGpuSupport());
      if (tryWebgpu) {
        if (signal?.aborted) throw createAbortError();
        try {
          const webgpuOrt = await loadWebgpuOrt();
          if (signal?.aborted) throw createAbortError();
          session = (await webgpuOrt.InferenceSession.create(
            bytes,
            lamaSessionOptions(['webgpu', 'wasm']),
          )) as unknown as InferenceSession;
          validateLamaSession(session);
          provider = 'webgpu';
        } catch (error) {
          if (signal?.aborted || isAbortError(error)) throw error;
          // WebGPU 초기화 · 연산자 미지원 오류 → 즉시 WASM 단일 스레드로 자동 폴백
          webgpuFailed = true;
          session = null;
          console.warn('[lama] WebGPU 세션 준비 실패 → WASM으로 자동 폴백합니다.', error);
        }
      }

      if (!session) {
        if (signal?.aborted) throw createAbortError();
        const wasmOrt = await loadWasmOrt();
        if (signal?.aborted) throw createAbortError();
        session = await wasmOrt.InferenceSession.create(bytes, lamaSessionOptions(['wasm']));
        validateLamaSession(session);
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
 * LaMa 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) 기본은 전용 Web Worker 안에서 세션을 만든다(메인 스레드 블로킹 0 · ES module worker).
 *    Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드 구현으로 폴백한다.
 * 3) WebGPU 지원 환경이면 `['webgpu', 'wasm']` 세션 → 실패 시 즉시 WASM 단일 스레드로 자동 폴백.
 */
export async function loadLamaSession(
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<InferenceSession> {
  if (signal?.aborted) throw createAbortError();
  if (isOnnxWorkerBackendActive()) {
    try {
      const provider = await loadModelInWorker(
        'lama',
        onProgress,
        signal,
        '지우개 기능 준비가 취소되었습니다.',
      );
      setActiveProvider(provider);
      return createWorkerSessionHandle<InferenceSession>('lama');
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return loadLamaSessionLegacy(onProgress, signal);
}

/** WebGPU 세션이 추론에 실패했을 때 모델 바이트로 WASM 단일 스레드 세션을 다시 만든다. */
async function rebuildWasmSession(): Promise<InferenceSession> {
  if (!cachedModelBytes) {
    throw new Error('지우기 기능 준비 정보를 메모리에서 찾지 못했습니다.');
  }
  const wasmOrt = await loadWasmOrt();
  const session = await wasmOrt.InferenceSession.create(
    cachedModelBytes,
    lamaSessionOptions(['wasm']),
  );
  validateLamaSession(session);
  cachedSession = session;
  setActiveProvider('wasm');
  return session;
}

/* ─────────────────────────── 기본 경로: Worker 실행 ─────────────────────────── */

async function inpaintWithLamaViaWorker(
  source: HTMLCanvasElement,
  mask: Uint8Array,
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<LamaInpaintResult> {
  const startedAt = performance.now();
  const width = source.width;
  const height = source.height;

  const cloneSource = (): HTMLCanvasElement => {
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const ctx = copy.getContext('2d');
    if (ctx) ctx.drawImage(source, 0, 0);
    return copy;
  };

  const maskPixels = countMaskPixels(mask, width > 0 && height > 0 ? width * height : 0);
  if (maskPixels === 0) {
    return {
      canvas: cloneSource(),
      usedLama: false,
      provider: null,
      maskPixels: 0,
      patch: null,
      loadMs: 0,
      elapsedMs: performance.now() - startedAt,
      inferenceMs: 0,
    };
  }

  if (signal?.aborted) throw createAbortError();

  let loadMs = 0;
  let inferenceMs = 0;
  let patch: [number, number, number, number] | null = null;
  try {
    if (!isWorkerModelReady('lama')) {
      const loadStart = performance.now();
      // 세션 로드의 마지막 `ready` 는 바로 이어지는 `running` 으로 이어지므로 흘리지 않는다
      // (진행 배너가 준비 ↔ 지우는 중 사이에서 깜빡이지 않게).
      const provider = await loadModelInWorker(
        'lama',
        onProgress
          ? (progress) => {
              if (progress.phase !== 'ready') onProgress(progress);
            }
          : undefined,
        signal,
        '지우개 기능 준비가 취소되었습니다.',
      );
      loadMs = performance.now() - loadStart;
      setActiveProvider(provider);
    } else {
      onProgress?.({
        percent: 100,
        loadedBytes: LAMA_MODEL_SIZE_BYTES,
        totalBytes: LAMA_MODEL_SIZE_BYTES,
        phase: 'ready',
      });
    }
    if (signal?.aborted) throw createAbortError();

    const srcCtx = source.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
    const imageData = srcCtx.getImageData(0, 0, width, height);
    // 마스크 사본의 buffer 소유권을 Worker 로 넘긴다(Transferable) — 호출부의 mask 는 그대로 둔다.
    const maskCopy = mask.slice(0, width * height);

    onProgress?.({
      percent: 100,
      loadedBytes: LAMA_MODEL_SIZE_BYTES,
      totalBytes: LAMA_MODEL_SIZE_BYTES,
      phase: 'running',
    });

    const result = await runLamaInWorker(
      width,
      height,
      imageData.data.buffer as ArrayBuffer,
      maskCopy.buffer as ArrayBuffer,
      signal,
    );
    inferenceMs = result.inferenceMs;
    patch = result.patch;
    noteWorkerProvider('lama', result.provider);
    const outCanvas = rgbaBufferToCanvas(result.rgba, width, height);
    return {
      canvas: outCanvas,
      usedLama: true,
      provider: result.provider,
      maskPixels,
      patch,
      loadMs,
      elapsedMs: performance.now() - startedAt,
      inferenceMs,
    };
  } catch (error) {
    if (error instanceof OnnxWorkerFallbackError) throw error;
    if (signal?.aborted || isAbortError(error)) throw error;
    const reason = error instanceof Error && error.message ? error.message : String(error);
    console.warn('[lama] 고화질 복원을 사용할 수 없어 기본 종이색 복원으로 대체합니다.', error);
    const workMask = dilateMaskBinary(mask, width, height, fingerSafetyRadius(width, height));
    const fallback = inpaintMask(source, workMask);
    return {
      canvas: fallback,
      usedLama: false,
      provider: null,
      maskPixels,
      patch,
      loadMs,
      elapsedMs: performance.now() - startedAt,
      inferenceMs: 0,
      fallbackReason: reason,
    };
  }
}

/* ─────────────────────────── 폴백 경로: 메인 스레드 실행 ─────────────────────────── */

async function inpaintWithLamaLegacy(
  source: HTMLCanvasElement,
  mask: Uint8Array,
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<LamaInpaintResult> {
  const startedAt = performance.now();
  const width = source.width;
  const height = source.height;

  const cloneSource = (): HTMLCanvasElement => {
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const ctx = copy.getContext('2d');
    if (ctx) ctx.drawImage(source, 0, 0);
    return copy;
  };

  const maskPixels = countMaskPixels(mask, width > 0 && height > 0 ? width * height : 0);
  if (maskPixels === 0) {
    return {
      canvas: cloneSource(),
      usedLama: false,
      provider: null,
      maskPixels: 0,
      patch: null,
      loadMs: 0,
      elapsedMs: performance.now() - startedAt,
      inferenceMs: 0,
    };
  }

  if (signal?.aborted) throw createAbortError();

  // ⓪ 원본 해상도 기준 손가락 안전 여백 팽창(긴 변 2.2% — 2400px에서 약 53px).
  //    손가락 둘레의 그림자 · 반투명 후광까지 지움 영역으로 넓힌다.
  //    모델 입력 마스크와 최종 합성 마스크 모두 이 팽창 마스크를 쓰고, 팽창 밖 픽셀은 원본 그대로 보존한다.
  const safetyRadius = fingerSafetyRadius(width, height);
  const workMask = dilateMaskBinary(mask, width, height, safetyRadius);

  let loadMs = 0;
  let inferenceMs = 0;
  let patch: LamaPatchRect | null = null;
  try {
    let session = cachedSession;
    let provider = activeProvider ?? 'wasm';
    if (!session) {
      const loadStart = performance.now();
      session = await loadLamaSessionLegacy(onProgress, signal);
      loadMs = performance.now() - loadStart;
      provider = activeProvider ?? 'wasm';
    } else {
      onProgress?.({
        percent: 100,
        loadedBytes: LAMA_MODEL_SIZE_BYTES,
        totalBytes: LAMA_MODEL_SIZE_BYTES,
        phase: 'ready',
      });
    }
    if (signal?.aborted) throw createAbortError();

    const rect = findLamaPatchRect(width, height, workMask);
    if (!rect) throw new Error('지울 영역 주변을 계산하지 못했습니다.');
    patch = rect;

    const srcCtx = source.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
    const patchData = srcCtx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
    const patchMask = buildLamaPatchMask(workMask, width, rect);
    const { image, mask: inputMask } = preprocessLamaPatch(
      patchData,
      rect.width,
      rect.height,
      patchMask,
    );

    const size = LAMA_INPUT_SIZE;
    const runOnce = async (activeSession: InferenceSession, activeBackend: LamaProvider) => {
      const ort = activeBackend === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
      const imageTensor = new ort.Tensor('float32', image, [1, 3, size, size]);
      const maskTensor = new ort.Tensor('float32', inputMask, [1, 1, size, size]);
      const startedInference = performance.now();
      const outputs = await runOrtExclusive(() =>
        activeSession.run({ image: imageTensor, mask: maskTensor }),
      );
      const ms = performance.now() - startedInference;
      return { outputs, ms };
    };

    let activeSession = session;
    let outputs: Record<string, import('onnxruntime-web/wasm').OnnxValue>;
    try {
      const run = await runOnce(activeSession, provider);
      outputs = run.outputs;
      inferenceMs = run.ms;
    } catch (error) {
      if (provider === 'webgpu') {
        // WebGPU 추론 중 연산자 미지원 · 초기화 오류 → 즉시 WASM 으로 자동 폴백 후 재시도
        webgpuFailed = true;
        console.warn('[lama] WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
        activeSession = await rebuildWasmSession();
        provider = 'wasm';
        const run = await runOnce(activeSession, provider);
        outputs = run.outputs;
        inferenceMs = run.ms;
      } else {
        throw error;
      }
    }

    const outputName = activeSession.outputNames?.includes('output')
      ? 'output'
      : (activeSession.outputNames?.[0] ?? Object.keys(outputs)[0]);
    const outputTensor = outputs[outputName];
    if (!outputTensor) throw new Error('복원 결과를 읽지 못했습니다.');
    const dims = Array.from(outputTensor.dims ?? []);
    if (
      dims.length !== 4 ||
      Number(dims[1]) !== 3 ||
      Number(dims[2]) !== size ||
      Number(dims[3]) !== size
    ) {
      throw new Error(`복원 결과 크기가 예상과 다릅니다. (${dims.join('×')})`);
    }
    const outputData = outputTensor.data as Float32Array;
    if (!(outputData instanceof Float32Array) || outputData.length < 3 * size * size) {
      throw new Error('복원 결과 형식을 해석하지 못했습니다.');
    }
    // 출력은 RGB 0..255 — 0..1 같은 다른 스케일이면 잘못된 결과로 보고 폴백한다.
    let maxValue = 0;
    for (let i = 0; i < 3 * size * size; i += 1) {
      const v = outputData[i];
      if (v > maxValue) maxValue = v;
    }
    if (!(maxValue > 1.5)) {
      throw new Error('복원 결과 값 범위가 예상과 다릅니다.');
    }

    // 결과(512×512)를 패치 크기로 되돌리며 마스크 영역(+바깥쪽 페더링)만 원본에 합성한다.
    const outCanvas = cloneSource();
    const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
    if (!outCtx) throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
    const outImage = outCtx.getImageData(0, 0, width, height);
    composeLamaOutput(outImage.data, width, rect, patchMask, outputData);
    outCtx.putImageData(outImage, 0, 0);

    return {
      canvas: outCanvas,
      usedLama: true,
      provider,
      maskPixels,
      patch: [rect.x, rect.y, rect.width, rect.height],
      loadMs,
      elapsedMs: performance.now() - startedAt,
      inferenceMs,
    };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw error;
    const reason = error instanceof Error && error.message ? error.message : String(error);
    console.warn('[lama] 고화질 복원을 사용할 수 없어 기본 종이색 복원으로 대체합니다.', error);
    const fallback = inpaintMask(source, workMask);
    return {
      canvas: fallback,
      usedLama: false,
      provider: null,
      maskPixels,
      patch: patch ? [patch.x, patch.y, patch.width, patch.height] : null,
      loadMs,
      elapsedMs: performance.now() - startedAt,
      inferenceMs: 0,
      fallbackReason: reason,
    };
  }
}

/**
 * `inpaintWithLama` — 선택 마스크 영역(주변 손가락 안전 여백 포함)만 LaMa 로 복원한다.
 *
 * - 기본은 전용 Web Worker 에서 세션 초기화 · 추론을 실행한다(메인 스레드 블로킹 0).
 * - Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드 구현으로 조용히 폴백한다(같은 계산식 · 같은 결과).
 * - 입력 마스크는 원본 해상도 기준 안전 여백(`fingerSafetyRadius` — 긴 변 2.2%, 2400px에서 약 53px)만큼 먼저 팽창하고,
 *   모델 입력과 최종 합성에 그 팽창 마스크를 쓴다 — 팽창 밖 픽셀은 원본 그대로다.
 * - 마스크가 비어 있으면(0px) 추론 없이 원본 복사본을 그대로 돌려준다.
 * - 모델이 아직 없으면 `loadLamaSession(onProgress, signal)` 으로 지연 다운로드(진행률 콜백) 후 즉시 추론한다.
 * - 로드 실패 · 오프라인 · 추론 오류 시 기존 0KB `inpaintMask()` 로 자동 폴백한다(에러로 멈추지 않는다).
 * - 사용자가 취소(`signal.aborted`)한 경우는 AbortError 를 그대로 던진다.
 */
export async function inpaintWithLama(
  source: HTMLCanvasElement,
  mask: Uint8Array,
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<LamaInpaintResult> {
  if (isOnnxWorkerBackendActive()) {
    try {
      return await inpaintWithLamaViaWorker(source, mask, onProgress, signal);
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return inpaintWithLamaLegacy(source, mask, onProgress, signal);
}
