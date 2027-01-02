/**
 * DocAligner(lcnet100) 경량 AI 문서 테두리 감지 유틸
 * (onnxruntime-web WebGPU 우선 · WASM 자동 폴백 · Hugging Face CDN 지연 로딩).
 *
 * - 모델 `docaligner-lcnet100.onnx` (kittypdf/DocAligner-ONNX · Apache-2.0 · 4,767,987 B ·
 *   SHA-256 `f4117b78…e79594e` 고정)은 앱 정적 번들 · 서버에 포함하지 않고 Hugging Face CDN
 *   (커밋 고정 URL)에서만 내려받는다. `.onnx`/`.wasm` 파일은 저장소에 넣지 않는다.
 * - **전용 Web Worker (`workers/onnxWorker.ts`) 실행이 기본 경로** — 세션 초기화(4.8MB 모델 컴파일)와
 *   150ms 주기 카메라 감지 추론이 메인 스레드를 막지 않는다. Worker 미지원 · 생성 실패 환경에서는 기존
 *   메인 스레드 구현으로 조용히 폴백한다(같은 계산식 · 같은 결과).
 * - `modelLoader.fetchModelWithProgress` 로 Cache API 영구 캐시 + `ReadableStream` 진행률 +
 *   SHA-256 무결성 검증 + `AbortSignal` 취소를 그대로 사용한다.
 * - 백엔드는 `uvdoc.ts` 와 같은 패턴: WebGPU 우선(`onnxruntime-web/webgpu`) →
 *   세션 생성 · 추론 실패 시 즉시 WASM 단일 스레드(`onnxruntime-web/wasm`)로 자동 폴백.
 *   `.wasm` 은 jsDelivr 버전 고정 CDN(`ort.env.wasm.wasmPaths`)에서만 받는다.
 *
 * 전처리 · 후처리는 DocAligner 공식 `heatmap_reg` 구현(capybara)을 실제 합성 테스트 이미지로
 * 직접 실행해 대조하며 맞췄다(합성 1200×1600 문서 4종 평균 모서리 오차 1.7~4.4px):
 *   - 입력 `[1, 3, 256, 256]` float32 NCHW · **BGR 0..1** · cv2 `INTER_LINEAR`(하프픽셀 중심)
 *     로 256×256 **스트레치** 리사이즈(레터박스 · center crop 없음 — 공식 `preprocess` 와 동일)
 *   - 출력 `heatmap [1, 4, 128, 128]` — 채널 순서 **`[tl, tr, br, bl]`** (실측 확인)
 *   - 채널별 0.2 미만은 0 → 8비트 → **Otsu 이진화** → 최대 면적 8-연결 요소 무게중심 →
 *     정규화 좌표 `((cx + 0.5) / 128, (cy + 0.5) / 128)` (공식 `postprocess` 와 동일)
 *   - 모서리 신뢰도 = 해당 채널 heatmap peak(0~1), 전체 신뢰도 = 4모서리 peak 최솟값
 *
 * 저조도(어두운 방) 대응 — **추론 입력 버퍼에만** 적용하고 촬영 사진 · 원본 이미지에는 손대지 않는다:
 *   - 256×256 BGR 버퍼의 휘도(Y) 평균을 재서 평균이 `DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD`(110) 미만이면
 *     휘도 2%·98% 퍼센타일 스트레치 + 평균에 따른 적응형 감마(0.5~0.7)로 종이/배경 경계를 살린 뒤 추론한다.
 *   - 밝은 프레임(평균 ≥ 110)은 전처리하지 않는다(0회귀 · 추가 비용 0).
 *   - 1차 추론이 null 이고 프레임이 다소 어둡기만 하면(110 ≤ 평균 < 150) 보정본으로 1회만 재시도한다.
 *     실시간 카메라 프리뷰 · 정지 촬영 · 보정 모달 모두 기본 `true`(폴백 재시도 유지)로 같은 기준을 쓴다 —
 *     프리뷰에서 초록 테두리가 뜬 프레임과 촬영 후 결과가 어긋나지 않게 하기 위해서다.
 *
 * 모델 세션이 준비되지 않았거나 추론이 실패하면 호출부(`detectDocumentCornersSmart`)가
 * 기존 0KB `detectDocumentCorners()` 로 자동 폴백한다.
 */

import { fetchModelWithProgress, type ModelProgress } from './modelLoader';
import { runOrtExclusive } from './ortMutex';
import {
  detectDocumentCorners,
  type CornerDetectionResult,
  type DocCorners,
} from './docScan';
import {
  ONNX_MODEL_SPECS,
  ONNX_ORT_VERSION,
  ONNX_ORT_WASM_PATH,
  type OnnxProvider,
} from './onnxModels';
import {
  DOCALIGNER_HEATMAP_SIZE,
  DOCALIGNER_HEATMAP_THRESHOLD,
  DOCALIGNER_INPUT_SIZE,
  DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD,
  DOCALIGNER_LOWLIGHT_GAMMA_MAX,
  DOCALIGNER_LOWLIGHT_GAMMA_MIN,
  DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD,
  DOCALIGNER_LOWLIGHT_MIN_RANGE,
  DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT,
  DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT,
  analyzeDocAlignerLuminance,
  boostDocAlignerLowLight,
  lowLightGammaForMean,
  postprocessDocAlignerHeatmap,
  preprocessDocAlignerPixels,
  type DocAlignerLuminanceStats,
} from './onnxMath';
import {
  OnnxWorkerFallbackError,
  createWorkerSessionHandle,
  getWorkerModelProvider,
  isOnnxWorkerBackendActive,
  isWorkerModelReady,
  loadModelInWorker,
  noteWorkerProvider,
  runDocAlignerInWorker,
  subscribeWorkerModelProvider,
} from './onnxWorkerClient';
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const DOCALIGNER_MODEL_URL = ONNX_MODEL_SPECS.docaligner.url;
export const DOCALIGNER_MODEL_SHA256 = ONNX_MODEL_SPECS.docaligner.sha256;
export const DOCALIGNER_MODEL_SIZE_BYTES = ONNX_MODEL_SPECS.docaligner.sizeBytes;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const DOCALIGNER_ORT_VERSION = ONNX_ORT_VERSION;
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const DOCALIGNER_ORT_WASM_PATH = ONNX_ORT_WASM_PATH;

export {
  DOCALIGNER_HEATMAP_SIZE,
  DOCALIGNER_HEATMAP_THRESHOLD,
  DOCALIGNER_INPUT_SIZE,
  DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD,
  DOCALIGNER_LOWLIGHT_GAMMA_MAX,
  DOCALIGNER_LOWLIGHT_GAMMA_MIN,
  DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD,
  DOCALIGNER_LOWLIGHT_MIN_RANGE,
  DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT,
  DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT,
  analyzeDocAlignerLuminance,
  boostDocAlignerLowLight,
  lowLightGammaForMean,
  postprocessDocAlignerHeatmap,
  type DocAlignerLuminanceStats,
};

const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

/** 실제 추론에 사용된 실행 백엔드 */
export type DocAlignerProvider = OnnxProvider;

export interface DocAlignerDetectionResult extends CornerDetectionResult {
  /** 모서리별 신뢰도(해당 heatmap 채널 peak 0~1) */
  cornerConfidences: Record<keyof DocCorners, number>;
  /** 모서리별 heatmap peak 값 (0~1) */
  peaks: Record<keyof DocCorners, number>;
  /** 입력 전처리([1,3,256,256] BGR) 소요 시간(ms) */
  preprocessMs: number;
  /** 추론만의 소요 시간(ms) */
  inferenceMs: number;
  /** heatmap 후처리(peak · Otsu · 무게중심) 소요 시간(ms) */
  postprocessMs: number;
  /** 이 추론에 사용된 백엔드 (`'webgpu'` 또는 WASM 자동 폴백 `'wasm'`) */
  provider: DocAlignerProvider;
  sourceWidth: number;
  sourceHeight: number;
  /** 프레임 평균 휘도 (0~255, 256×256 추론 입력 기준) */
  frameLuminance: number;
  /** 저조도 보정본으로 추론했는지 (원본 이미지에는 적용하지 않음) */
  lowLightBoosted: boolean;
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
let activeProvider: DocAlignerProvider | null = null;
/** 한 번 WebGPU 가 실패한 뒤에는 다음 세션부터 WASM 으로 바로 시작한다. */
let webgpuFailed = false;
let webgpuSupportPromise: Promise<boolean> | null = null;
/** 진행 중인 다운로드를 구독하는 콜백들 (StrictMode 재마운트 · 동시 호출에도 진행률 공유) */
const progressListeners = new Set<(progress: ModelProgress) => void>();
const providerListeners = new Set<(provider: DocAlignerProvider) => void>();

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('테두리 인식 준비가 취소되었습니다.', 'AbortError');
  }
  const error = new Error('테두리 인식 준비가 취소되었습니다.');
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
  ort.env.wasm.wasmPaths = DOCALIGNER_ORT_WASM_PATH;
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

function setActiveProvider(provider: DocAlignerProvider): void {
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
export function getActiveDocAlignerProvider(): DocAlignerProvider | null {
  if (isOnnxWorkerBackendActive()) return getWorkerModelProvider('docaligner');
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeDocAlignerProvider(
  listener: (provider: DocAlignerProvider) => void,
): () => void {
  providerListeners.add(listener);
  const offWorker = subscribeWorkerModelProvider('docaligner', listener);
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
export function isDocAlignerSessionReady(): boolean {
  if (isOnnxWorkerBackendActive()) return isWorkerModelReady('docaligner');
  return cachedSession !== null;
}

/** 메인 스레드 폴백 — DocAligner(lcnet100) 세션 준비 (모듈 싱글톤 캐싱). */
async function loadDocAlignerSessionLegacy(
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<InferenceSession> {
  if (signal?.aborted) throw createAbortError();
  if (onProgress) progressListeners.add(onProgress);

  try {
    if (cachedSession) {
      onProgress?.({
        percent: 100,
        loadedBytes: DOCALIGNER_MODEL_SIZE_BYTES,
        totalBytes: DOCALIGNER_MODEL_SIZE_BYTES,
        phase: 'ready',
      });
      return cachedSession;
    }
    if (inflightSession) {
      return await inflightSession;
    }

    const pending = (async () => {
      const buffer = await fetchModelWithProgress({
        url: DOCALIGNER_MODEL_URL,
        expectedSha256: DOCALIGNER_MODEL_SHA256,
        expectedTotalBytes: DOCALIGNER_MODEL_SIZE_BYTES,
        signal,
        onProgress: (progress) => emitProgress(progress),
      });
      if (signal?.aborted) throw createAbortError();

      const bytes = new Uint8Array(buffer);
      cachedModelBytes = bytes;

      let session: InferenceSession | null = null;
      let provider: DocAlignerProvider = 'wasm';

      const tryWebgpu = !webgpuFailed && (await detectWebGpuSupport());
      if (tryWebgpu) {
        if (signal?.aborted) throw createAbortError();
        try {
          const webgpuOrt = await loadWebgpuOrt();
          if (signal?.aborted) throw createAbortError();
          session = (await webgpuOrt.InferenceSession.create(bytes, {
            executionProviders: ['webgpu', 'wasm'],
            // 모델 그래프 최적화 경고를 콘솔에 내보내지 않는다 (ERROR 이상만)
            logSeverityLevel: 3,
          })) as unknown as InferenceSession;
          provider = 'webgpu';
        } catch (error) {
          if (signal?.aborted) throw createAbortError();
          // WebGPU 초기화 · 연산자 미지원 오류 → 즉시 WASM 단일 스레드로 자동 폴백
          webgpuFailed = true;
          session = null;
          console.warn('[docAligner] WebGPU 세션 준비 실패 → WASM으로 자동 폴백합니다.', error);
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
 * DocAligner(lcnet100) 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) 기본은 전용 Web Worker 안에서 세션을 만든다(메인 스레드 블로킹 0 · ES module worker).
 *    Worker 미지원 · 생성 실패 환경에서는 기존 메인 스레드 구현으로 폴백한다.
 * 3) WebGPU 지원 환경이면 `['webgpu', 'wasm']` 세션 → 실패 시 즉시 WASM 단일 스레드로 자동 폴백.
 */
export async function loadDocAlignerSession(
  onProgress?: (progress: ModelProgress) => void,
  signal?: AbortSignal,
): Promise<InferenceSession> {
  if (signal?.aborted) throw createAbortError();
  if (isOnnxWorkerBackendActive()) {
    try {
      const provider = await loadModelInWorker(
        'docaligner',
        onProgress,
        signal,
        '테두리 인식 준비가 취소되었습니다.',
      );
      setActiveProvider(provider);
      return createWorkerSessionHandle<InferenceSession>('docaligner');
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return loadDocAlignerSessionLegacy(onProgress, signal);
}

/** WebGPU 세션이 추론에 실패했을 때 모델 바이트로 WASM 단일 스레드 세션을 다시 만든다. */
async function rebuildWasmSession(): Promise<InferenceSession> {
  if (!cachedModelBytes) {
    throw new Error('테두리 인식 준비 정보를 메모리에서 찾지 못했습니다.');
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

/** 현재 provider 에 맞는 ORT 모듈로 입력 텐서를 만들어 추론한다. */
async function runDocAlignerInference(
  session: InferenceSession,
  input: Float32Array,
  provider: DocAlignerProvider,
): Promise<Record<string, import('onnxruntime-web/wasm').OnnxValue>> {
  const ort = provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
  const inputName = session.inputNames?.[0] ?? 'img';
  const inputTensor = new ort.Tensor('float32', input, [
    1,
    3,
    DOCALIGNER_INPUT_SIZE,
    DOCALIGNER_INPUT_SIZE,
  ]);
  // 전역 ORT 직렬화 락 — 카메라 감지 루프와 스캔 보정 큐가 동시에 같은 세션을 호출해도
  // 추론이 겹치지 않게 한다(단일 스레드 WASM · proxy:false 환경에서의 세션 충돌 방지).
  return runOrtExclusive(() => session.run({ [inputName]: inputTensor }));
}

function sourceToImageData(source: ImageData | HTMLCanvasElement): ImageData {
  if (typeof ImageData !== 'undefined' && source instanceof ImageData) return source;
  const canvas = source as HTMLCanvasElement;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('이미지를 읽을 수 없습니다.');
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * 원본 ImageData → `[1, 3, 256, 256]` float32 NCHW, **BGR 0..1**.
 * cv2 `INTER_LINEAR` 과 같은 하프픽셀 중심 매핑(`(dst + 0.5) * src / dst - 0.5`)으로
 * 종횡비 그대로 256×256 으로 스트레치한다(레터박스 없음 — DocAligner 공식 전처리와 동일).
 */
export function preprocessDocAlignerInput(imageData: ImageData): Float32Array {
  return preprocessDocAlignerPixels(imageData.data, imageData.width, imageData.height);
}

/** `detectCornersWithDocAligner` · `detectDocumentCornersSmart` 공용 옵션 */
export interface DocAlignerDetectOptions {
  /**
   * 1차 추론이 null 일 때 다소 어두운 프레임(110 ≤ 평균 < 150)을 보정본으로 한 번 더 추론할지 여부.
   * 기본 `true` — 실시간 카메라 프리뷰 · 정지 촬영 · 보정 모달 재검출 모두 기본값 그대로 쓴다.
   */
  allowLowLightRetry?: boolean;
}

/* ─────────────────────────── 기본 경로: Worker 실행 ─────────────────────────── */

async function detectCornersWithDocAlignerViaWorker(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<DocAlignerDetectionResult | null> {
  const allowLowLightRetry = options?.allowLowLightRetry !== false;
  if (!isWorkerModelReady('docaligner')) return null;
  const imageData = sourceToImageData(source);
  if (imageData.width < 8 || imageData.height < 8) return null;
  // 사본의 buffer 만 넘긴다(transfer) — 호출부의 ImageData 는 0KB 폴백에 그대로 쓸 수 있다.
  const copy = imageData.data.slice();
  const { result } = await runDocAlignerInWorker(
    imageData.width,
    imageData.height,
    copy.buffer as ArrayBuffer,
    allowLowLightRetry,
  );
  if (!result) return null;
  noteWorkerProvider('docaligner', result.provider);
  setActiveProvider(result.provider);
  return result;
}

/* ─────────────────────────── 폴백 경로: 메인 스레드 실행 ─────────────────────────── */

/**
 * DocAligner 세션으로 문서 4모서리를 감지한다(메인 스레드 폴백).
 * 세션이 준비되지 않았으면 `null` 을 돌려준다(호출부에서 0KB 폴백).
 * 추론 중 WebGPU 오류가 나면 즉시 WASM 세션으로 재생성해 한 번 더 시도한다.
 */
async function detectCornersWithDocAlignerLegacy(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<DocAlignerDetectionResult | null> {
  const allowLowLightRetry = options?.allowLowLightRetry !== false;
  const session = cachedSession;
  if (!session) return null;
  const imageData = sourceToImageData(source);
  if (imageData.width < 8 || imageData.height < 8) return null;

  const startedAt = performance.now();
  const input = preprocessDocAlignerPixels(imageData.data, imageData.width, imageData.height);
  const frameStats = analyzeDocAlignerLuminance(input);
  // 저조도 프레임만 추론 입력 버퍼를 보정한다(원본 ImageData · 촬영 사진은 그대로).
  let lowLightBoosted = false;
  if (frameStats.mean < DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD) {
    boostDocAlignerLowLight(input, frameStats);
    lowLightBoosted = true;
  }
  const preprocessMs = performance.now() - startedAt;

  let activeSession: InferenceSession = session;
  let provider: DocAlignerProvider = activeProvider ?? 'wasm';
  let outputs: Record<string, import('onnxruntime-web/wasm').OnnxValue>;
  const inferenceStart = performance.now();
  try {
    outputs = await runDocAlignerInference(activeSession, input, provider);
  } catch (error) {
    if (provider === 'webgpu') {
      // WebGPU 추론 중 초기화 · 연산자 오류 → 즉시 WASM 으로 자동 폴백 후 재시도
      webgpuFailed = true;
      console.warn('[docAligner] WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
      activeSession = await rebuildWasmSession();
      provider = 'wasm';
      outputs = await runDocAlignerInference(activeSession, input, provider);
    } else {
      throw error;
    }
  }
  let inferenceMs = performance.now() - inferenceStart;

  const postStart = performance.now();
  const parseOutputs = (currentSession: InferenceSession) => {
    const outputName = currentSession.outputNames?.[0] ?? Object.keys(outputs)[0];
    const tensor = outputs[outputName];
    if (!tensor) throw new Error('테두리 인식 결과를 읽지 못했습니다.');
    const dims = Array.from(tensor.dims ?? []);
    const heatmap = tensor.data as Float32Array;
    const gh = dims.length >= 4 ? Number(dims[2]) : 0;
    const gw = dims.length >= 4 ? Number(dims[3]) : 0;
    if (
      dims.length < 4 ||
      Number(dims[1]) !== 4 ||
      gh < 8 ||
      gw < 8 ||
      !(heatmap instanceof Float32Array) ||
      heatmap.length < 4 * gh * gw
    ) {
      throw new Error('테두리 인식 결과를 해석하지 못했습니다.');
    }
    return postprocessDocAlignerHeatmap(heatmap, gh, gw, imageData.width, imageData.height);
  };
  let parsed = parseOutputs(activeSession);

  // 1차 추론이 실패(null)했고 프레임이 다소 어둡기만 하면(110~150) 보정본으로 1회만 재시도한다.
  // (밝은 프레임의 실패는 재시도하지 않아 정상 환경 속도에 영향이 없다)
  if (
    allowLowLightRetry &&
    !parsed &&
    !lowLightBoosted &&
    frameStats.mean < DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD
  ) {
    boostDocAlignerLowLight(input, frameStats);
    lowLightBoosted = true;
    const retryStart = performance.now();
    try {
      outputs = await runDocAlignerInference(activeSession, input, provider);
      inferenceMs += performance.now() - retryStart;
      parsed = parseOutputs(activeSession);
    } catch (error) {
      if (provider === 'webgpu') {
        webgpuFailed = true;
        console.warn('[docAligner] WebGPU 재시도 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
        activeSession = await rebuildWasmSession();
        provider = 'wasm';
        outputs = await runDocAlignerInference(activeSession, input, provider);
        parsed = parseOutputs(activeSession);
      } else {
        throw error;
      }
    }
  }
  const postprocessMs = performance.now() - postStart;
  if (!parsed) return null;
  return {
    ...parsed,
    preprocessMs,
    inferenceMs,
    postprocessMs,
    provider,
    frameLuminance: Math.round(frameStats.mean * 10) / 10,
    lowLightBoosted,
  };
}

/**
 * DocAligner 세션으로 문서 4모서리를 감지한다.
 * 기본은 전용 Web Worker 에서 실행하고, Worker 미지원 · 생성 실패 환경에서는 메인 스레드 구현으로 폴백한다.
 * 세션이 준비되지 않았으면 `null` 을 돌려준다(호출부에서 0KB 폴백).
 */
export async function detectCornersWithDocAligner(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<DocAlignerDetectionResult | null> {
  if (isOnnxWorkerBackendActive()) {
    try {
      return await detectCornersWithDocAlignerViaWorker(source, options);
    } catch (error) {
      if (!(error instanceof OnnxWorkerFallbackError)) throw error;
      // Worker 경로를 쓸 수 없음 → 아래 메인 스레드 구현으로 폴백
    }
  }
  return detectCornersWithDocAlignerLegacy(source, options);
}

/**
 * DocAligner 세션이 준비돼 있으면 AI 감지를, 아니면(또는 추론 오류 · 미검출 시) 기존 0KB
 * `detectDocumentCorners()` 를 사용한다. `detectDocumentCorners()` 안에는 밝은 종이 마스크 →
 * 범용 에지 · 사각형 2차 폴백(종이가 아닌 사각형)이 들어 있다.
 * — 밝은 종이 문서는 DocAligner 가 먼저 잡고, AI 가 놓친 사각형(어두운 모니터 · 유색 상자 · 액자 등)도
 *   아래 0KB 경로가 이어서 찾는다.
 */
export async function detectDocumentCornersSmart(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<CornerDetectionResult | null> {
  const imageData = sourceToImageData(source);
  if (isDocAlignerSessionReady()) {
    try {
      const ai = await detectCornersWithDocAligner(imageData, options);
      if (ai) return ai;
    } catch {
      // 추론 오류는 조용히 0KB 폴백으로 넘어간다.
    }
  }
  return detectDocumentCorners(imageData);
}

/** 테스트 · 진단용: 네 모서리 키 순서 */
export const DOCALIGNER_CORNER_ORDER = CORNER_KEYS;
