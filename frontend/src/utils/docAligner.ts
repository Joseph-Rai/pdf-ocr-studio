/**
 * DocAligner(lcnet100) 경량 AI 문서 테두리 감지 유틸
 * (onnxruntime-web WebGPU 우선 · WASM 자동 폴백 · Hugging Face CDN 지연 로딩).
 *
 * - 모델 `docaligner-lcnet100.onnx` (kittypdf/DocAligner-ONNX · Apache-2.0 · 4,767,987 B ·
 *   SHA-256 `f4117b78…e79594e` 고정)은 앱 정적 번들 · 서버에 포함하지 않고 Hugging Face CDN
 *   (커밋 고정 URL)에서만 내려받는다. `.onnx`/`.wasm` 파일은 저장소에 넣지 않는다.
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
  type Point,
} from './docScan';
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const DOCALIGNER_MODEL_URL =
  'https://huggingface.co/kittypdf/DocAligner-ONNX/resolve/b5bcc39f281246b5a62ee671bb262b82f7f00328/docaligner-lcnet100.onnx';
export const DOCALIGNER_MODEL_SHA256 =
  'f4117b786e3a18470f3865c93f3c2bd69d9b998edd60f385574a5c665e79594e';
export const DOCALIGNER_MODEL_SIZE_BYTES = 4767987;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const DOCALIGNER_ORT_VERSION = '1.31.1';
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const DOCALIGNER_ORT_WASM_PATH = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${DOCALIGNER_ORT_VERSION}/dist/`;

/** 모델 입력 크기 (정사각 256×256 스트레치) */
export const DOCALIGNER_INPUT_SIZE = 256;
/** 출력 heatmap 한 변 (128×128 = 입력의 1/2 해상도) */
export const DOCALIGNER_HEATMAP_SIZE = 128;
/** heatmap peak 임계값 — 공식 기본값 0.3 보다 낮춰 저조도에서 약한 모서리 응답을 살린다(문서 없는 배경 실측 peak < 0.03) */
export const DOCALIGNER_HEATMAP_THRESHOLD = 0.2;

/** 이 평균 휘도(0~255) 미만이면 저조도로 보고 추론 입력에만 밝기 · 대비 보정을 적용한다 */
export const DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD = 110;
/** 1차 추론 실패(null) 시 보정본으로 한 번 더 시도하는 상한 평균 휘도(이보다 밝으면 재시도하지 않는다) */
export const DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD = 150;
/** 적응형 감마 범위 — 어두울수록 낮은 값(밝게) */
export const DOCALIGNER_LOWLIGHT_GAMMA_MIN = 0.5;
export const DOCALIGNER_LOWLIGHT_GAMMA_MAX = 0.7;
/** 퍼센타일 스트레치 하한 · 상한 (%) */
export const DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT = 2;
export const DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT = 98;
/** 스트레치 구간이 이보다 좁으면(단색에 가까운 프레임) 이 폭으로 벌려 노이즈 폭주를 막는다 */
export const DOCALIGNER_LOWLIGHT_MIN_RANGE = 0.08;

export interface DocAlignerLuminanceStats {
  /** 평균 휘도 (0~255) */
  mean: number;
  /** 2% · 98% 휘도 퍼센타일 (0~255) */
  p2: number;
  p98: number;
}

const CORNER_KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

/** 실제 추론에 사용된 실행 백엔드 */
export type DocAlignerProvider = 'webgpu' | 'wasm';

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
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeDocAlignerProvider(listener: (provider: DocAlignerProvider) => void): () => void {
  providerListeners.add(listener);
  return () => providerListeners.delete(listener);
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

/** 모델 세션이 이미 메모리에 준비되어 있는지 */
export function isDocAlignerSessionReady(): boolean {
  return cachedSession !== null;
}

/**
 * DocAligner(lcnet100) 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) WebGPU 지원 환경이면 `onnxruntime-web/webgpu` 로 세션 생성(`executionProviders: ['webgpu', 'wasm']`).
 *    세션 생성이 실패하면 즉시 `onnxruntime-web/wasm` 단일 스레드(`['wasm']`)로 자동 폴백한다.
 *
 * 진행 중에 여러 호출부가 붙어도(onProgress 리스너 공유) 다운로드는 한 번만 일어난다.
 */
export async function loadDocAlignerSession(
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
  const inputTensor = new ort.Tensor(
    'float32',
    input,
    [1, 3, DOCALIGNER_INPUT_SIZE, DOCALIGNER_INPUT_SIZE],
  );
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
  const sw = imageData.width;
  const sh = imageData.height;
  const data = imageData.data;
  const dst = DOCALIGNER_INPUT_SIZE;
  const plane = dst * dst;
  const out = new Float32Array(plane * 3);

  const x0s = new Int32Array(dst);
  const x1s = new Int32Array(dst);
  const txs = new Float32Array(dst);
  for (let x = 0; x < dst; x += 1) {
    const sx = ((x + 0.5) * sw) / dst - 0.5;
    if (sx <= 0) {
      x0s[x] = 0;
      x1s[x] = 0;
      txs[x] = 0;
    } else if (sx >= sw - 1) {
      x0s[x] = sw - 1;
      x1s[x] = sw - 1;
      txs[x] = 0;
    } else {
      const x0 = Math.floor(sx);
      x0s[x] = x0;
      x1s[x] = Math.min(sw - 1, x0 + 1);
      txs[x] = sx - x0;
    }
  }

  for (let y = 0; y < dst; y += 1) {
    const sy = ((y + 0.5) * sh) / dst - 0.5;
    let y0: number;
    let y1: number;
    let ty: number;
    if (sy <= 0) {
      y0 = 0;
      y1 = 0;
      ty = 0;
    } else if (sy >= sh - 1) {
      y0 = sh - 1;
      y1 = sh - 1;
      ty = 0;
    } else {
      y0 = Math.floor(sy);
      y1 = Math.min(sh - 1, y0 + 1);
      ty = sy - y0;
    }
    const w0 = 1 - ty;
    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const rowOut = y * dst;
    for (let x = 0; x < dst; x += 1) {
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const i00 = (row0 + xa) * 4;
      const i10 = (row0 + xb) * 4;
      const i01 = (row1 + xa) * 4;
      const i11 = (row1 + xb) * 4;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const r =
        data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
      const g =
        data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
      const b =
        data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
      const p = rowOut + x;
      // BGR 순서 · 0..1 정규화
      out[p] = b / 255;
      out[plane + p] = g / 255;
      out[2 * plane + p] = r / 255;
    }
  }
  return out;
}

/**
 * `[1, 3, 256, 256]` BGR 0..1 버퍼에서 휘도(Y) 평균과 2% · 98% 퍼센타일을 256빈 히스토그램으로 빠르게 구한다.
 * (65,536픽셀 순회 한 번 — 원본 ImageData 에는 아무것도 쓰지 않는다)
 */
export function analyzeDocAlignerLuminance(input: Float32Array): DocAlignerLuminanceStats {
  const plane = DOCALIGNER_INPUT_SIZE * DOCALIGNER_INPUT_SIZE;
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < plane; i += 1) {
    const b = input[i];
    const g = input[plane + i];
    const r = input[2 * plane + i];
    let y = Math.round((0.114 * b + 0.587 * g + 0.299 * r) * 255);
    if (y < 0) y = 0;
    else if (y > 255) y = 255;
    hist[y] += 1;
    sum += y;
  }
  const lowCount = Math.floor(plane * (DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT / 100));
  const highCount = Math.ceil(plane * (DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT / 100));
  let acc = 0;
  let p2 = 0;
  let p98 = 255;
  let gotLow = false;
  let gotHigh = false;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (!gotLow && acc > lowCount) {
      p2 = v;
      gotLow = true;
    }
    if (!gotHigh && acc >= highCount) {
      p98 = v;
      gotHigh = true;
    }
    if (gotLow && gotHigh) break;
  }
  if (p98 < p2) p98 = p2;
  return { mean: sum / plane, p2, p98 };
}

/** 평균 휘도에 따른 적응형 감마 (어두울수록 작아 밝게) */
export function lowLightGammaForMean(mean: number): number {
  const t = Math.max(0, Math.min(1, (mean - 20) / 90));
  return DOCALIGNER_LOWLIGHT_GAMMA_MIN + (DOCALIGNER_LOWLIGHT_GAMMA_MAX - DOCALIGNER_LOWLIGHT_GAMMA_MIN) * t;
}

/**
 * 저조도 보정 — 준비된 256×256 BGR 버퍼를 **제자리에서** 변환한다(원본 ImageData 아님).
 * ① 휘도 2%~98% 퍼센타일 스트레치(채널 비율 유지) → ② 적응형 감마(mean 기반 0.5~0.7)로 밝게.
 */
export function boostDocAlignerLowLight(input: Float32Array, stats: DocAlignerLuminanceStats): void {
  const plane = DOCALIGNER_INPUT_SIZE * DOCALIGNER_INPUT_SIZE;
  let lo = stats.p2 / 255;
  let hi = stats.p98 / 255;
  if (hi - lo < DOCALIGNER_LOWLIGHT_MIN_RANGE) {
    hi = Math.min(1, lo + DOCALIGNER_LOWLIGHT_MIN_RANGE);
    if (hi - lo < DOCALIGNER_LOWLIGHT_MIN_RANGE) lo = Math.max(0, hi - DOCALIGNER_LOWLIGHT_MIN_RANGE);
  }
  const inv = 1 / (hi - lo);
  const gamma = lowLightGammaForMean(stats.mean);
  // 0~1 구간 1024단계 룩업 테이블 (BGR 3채널 × 65,536픽셀 pow 호출 제거)
  const lut = new Float32Array(1025);
  for (let i = 0; i <= 1024; i += 1) {
    let v = (i / 1024 - lo) * inv;
    if (v < 0) v = 0;
    else if (v > 1) v = 1;
    lut[i] = Math.pow(v, gamma);
  }
  const total = plane * 3;
  for (let i = 0; i < total; i += 1) {
    let idx = Math.round(input[i] * 1024);
    if (idx < 0) idx = 0;
    else if (idx > 1024) idx = 1024;
    input[i] = lut[idx];
  }
}

/** 0..255 히스토그램의 Otsu 임계값 (cv2.THRESH_OTSU 와 같은 between-class variance 최대화) */
function otsuThresholdFromUint8Histogram(hist: Uint32Array, total: number): number {
  let sum = 0;
  for (let v = 0; v < 256; v += 1) sum += v * hist[v];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return best;
}

interface HeatCornerPoint {
  peak: number;
  x: number;
  y: number;
}

/**
 * heatmap 한 채널에서 모서리 하나를 뽑는다 (DocAligner 공식 postprocess 와 동일).
 * 임계값 미만은 0 → 8비트 → Otsu 이진화 → 최대 면적 8-연결 요소의 무게중심 → 정규화 좌표.
 */
function extractCornerFromHeatmapChannel(
  heatmap: Float32Array,
  offset: number,
  gh: number,
  gw: number,
  threshold: number,
): HeatCornerPoint | null {
  const total = gh * gw;
  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    const v = heatmap[offset + i];
    if (v > peak) peak = v;
  }
  if (peak < threshold) return null;

  const q = new Uint8Array(total);
  const hist = new Uint32Array(256);
  let above = 0;
  for (let i = 0; i < total; i += 1) {
    const v = heatmap[offset + i];
    if (v < threshold) continue;
    let qv = Math.round(v * 255);
    if (qv > 255) qv = 255;
    if (qv < 1) qv = 1;
    q[i] = qv;
    hist[qv] += 1;
    above += 1;
  }
  if (above === 0) return null;
  hist[0] = total - above;
  const t = otsuThresholdFromUint8Histogram(hist, total);

  // Otsu 이진화(q > t) → 8-연결 요소 중 최대 면적의 무게중심
  const labels = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let bestArea = 0;
  let bestSumX = 0;
  let bestSumY = 0;
  let nextId = 0;
  for (let start = 0; start < total; start += 1) {
    if (q[start] <= t || labels[start] !== -1) continue;
    const id = nextId;
    nextId += 1;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    labels[start] = id;
    let area = 0;
    let sumX = 0;
    let sumY = 0;
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      area += 1;
      const x = idx % gw;
      const y = (idx - x) / gw;
      sumX += x;
      sumY += y;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= gw) continue;
          const n = ny * gw + nx;
          if (q[n] > t && labels[n] === -1) {
            labels[n] = id;
            queue[tail] = n;
            tail += 1;
          }
        }
      }
    }
    if (area > bestArea) {
      bestArea = area;
      bestSumX = sumX;
      bestSumY = sumY;
    }
  }
  if (bestArea === 0) return null;
  return {
    peak,
    // 픽셀 중심(+0.5)을 128×128 정규화 좌표로 — 256 입력 → 원본 정규화 좌표와 같다.
    x: (bestSumX / bestArea + 0.5) / gw,
    y: (bestSumY / bestArea + 0.5) / gh,
  };
}

function shoelaceArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function isConvexQuad(corners: DocCorners): boolean {
  const pts = [corners.tl, corners.tr, corners.br, corners.bl];
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

/**
 * heatmap `[1, 4, 128, 128]` → 정규화 4모서리 · 신뢰도.
 * 네 채널(tl, tr, br, bl) 중 하나라도 peak < `DOCALIGNER_HEATMAP_THRESHOLD`(0.2) 이거나 사각형 기하가 깨지면 null.
 */
export function postprocessDocAlignerHeatmap(
  heatmap: Float32Array,
  gh: number,
  gw: number,
  sourceWidth: number,
  sourceHeight: number,
): Omit<
  DocAlignerDetectionResult,
  'preprocessMs' | 'inferenceMs' | 'postprocessMs' | 'provider' | 'frameLuminance' | 'lowLightBoosted'
> | null {
  const channelSize = gh * gw;
  if (heatmap.length < 4 * channelSize) return null;
  const points: HeatCornerPoint[] = [];
  for (let c = 0; c < 4; c += 1) {
    const point = extractCornerFromHeatmapChannel(
      heatmap,
      c * channelSize,
      gh,
      gw,
      DOCALIGNER_HEATMAP_THRESHOLD,
    );
    if (!point) return null;
    points.push(point);
  }
  const corners: DocCorners = {
    tl: { x: points[0].x, y: points[0].y },
    tr: { x: points[1].x, y: points[1].y },
    br: { x: points[2].x, y: points[2].y },
    bl: { x: points[3].x, y: points[3].y },
  };
  const all = [corners.tl, corners.tr, corners.br, corners.bl];
  if (all.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  if (all.some((p) => p.x < -0.02 || p.x > 1.02 || p.y < -0.02 || p.y > 1.02)) return null;
  const areaRatio = shoelaceArea(all);
  if (areaRatio < 0.015 || areaRatio > 0.998) return null;
  if (!isConvexQuad(corners)) return null;
  // tl/tr/br/bl 순서가 뒤집힌 경우(위·아래 또는 좌·우 반전)는 버린다.
  if (!(corners.tl.y + corners.tr.y < corners.bl.y + corners.br.y)) return null;
  if (!(corners.tl.x + corners.bl.x < corners.tr.x + corners.br.x)) return null;

  const cornerConfidences = {
    tl: points[0].peak,
    tr: points[1].peak,
    br: points[2].peak,
    bl: points[3].peak,
  };
  const confidence = Math.max(
    0,
    Math.min(1, Math.min(points[0].peak, points[1].peak, points[2].peak, points[3].peak)),
  );
  return {
    corners,
    confidence,
    detected: true,
    areaRatio,
    cornerConfidences,
    peaks: { ...cornerConfidences },
    sourceWidth,
    sourceHeight,
  };
}

/** `detectCornersWithDocAligner` · `detectDocumentCornersSmart` 공용 옵션 */
export interface DocAlignerDetectOptions {
  /**
   * 1차 추론이 null 일 때 다소 어두운 프레임(110 ≤ 평균 < 150)을 보정본으로 한 번 더 추론할지 여부.
   * 기본 `true` — 실시간 카메라 프리뷰 · 정지 촬영 · 보정 모달 재검출 모두 기본값 그대로 쓴다.
   */
  allowLowLightRetry?: boolean;
}

/**
 * DocAligner 세션으로 문서 4모서리를 감지한다.
 * 세션이 준비되지 않았으면 `null` 을 돌려준다(호출부에서 0KB 폴백).
 * 추론 중 WebGPU 오류가 나면 즉시 WASM 세션으로 재생성해 한 번 더 시도한다.
 */
export async function detectCornersWithDocAligner(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<DocAlignerDetectionResult | null> {
  const allowLowLightRetry = options?.allowLowLightRetry !== false;
  const session = cachedSession;
  if (!session) return null;
  const imageData = sourceToImageData(source);
  if (imageData.width < 8 || imageData.height < 8) return null;

  const startedAt = performance.now();
  const input = preprocessDocAlignerInput(imageData);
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
 * DocAligner 세션이 준비돼 있으면 AI 감지를, 아니면(또는 추론 오류 시) 기존 0KB
 * `detectDocumentCorners()` 를 사용한다. 모델이 준비된 상태에서 문서가 없다고 판단하면
 * 그 결과(null)를 신뢰한다(0KB 오탐 방지).
 */
export async function detectDocumentCornersSmart(
  source: ImageData | HTMLCanvasElement,
  options?: DocAlignerDetectOptions,
): Promise<CornerDetectionResult | null> {
  const imageData = sourceToImageData(source);
  if (isDocAlignerSessionReady()) {
    try {
      return await detectCornersWithDocAligner(imageData, options);
    } catch {
      // 추론 오류는 조용히 0KB 방식으로 폴백한다.
    }
  }
  return detectDocumentCorners(imageData);
}

/** 테스트 · 진단용: 네 모서리 키 순서 */
export const DOCALIGNER_CORNER_ORDER = CORNER_KEYS;
