/**
 * UVDoc 온디바이스 곡면 펴기 유틸 (onnxruntime-web WebGPU 우선 · WASM 자동 폴백 · CDN 지연 로딩).
 *
 * - 모델(`kittypdf/UVDoc-ONNX` · `uvdoc-grid-v1.onnx`, Apache-2.0, 31,682,817 B)은 앱 정적 번들 · 서버에
 *   포함하지 않고 Hugging Face CDN(커밋 고정 URL)에서만 내려받는다.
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
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const UVDOC_MODEL_URL =
  'https://huggingface.co/kittypdf/UVDoc-ONNX/resolve/42582ad9999324065899ab53787012784a5d4f26/uvdoc-grid-v1.onnx';
export const UVDOC_MODEL_SHA256 =
  'a3b1cbf9ca5216c39cd53cb63af8fbe91414e74d0f0adb1a6f1ba38f56979ae6';
export const UVDOC_MODEL_SIZE_BYTES = 31682817;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const UVDOC_ORT_VERSION = '1.31.1';
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const UVDOC_ORT_WASM_PATH = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${UVDOC_ORT_VERSION}/dist/`;

/** UVDoc 모델 입력 크기 (H, W) */
const INPUT_HEIGHT = 712;
const INPUT_WIDTH = 488;
/** 출력 캔버스 최대 변 (업스케일 방지 상한) */
const MAX_OUTPUT_SIDE = 2400;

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
export type UvdocProvider = 'webgpu' | 'wasm';

type OrtModule = typeof import('onnxruntime-web/wasm');
type WebgpuOrtModule = typeof import('onnxruntime-web/webgpu');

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
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeUvdocProvider(listener: (provider: UvdocProvider) => void): () => void {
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
export function isUvdocSessionReady(): boolean {
  return cachedSession !== null;
}

/**
 * UVDoc 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) WebGPU 지원 환경이면 `onnxruntime-web/webgpu` 로 세션 생성(`executionProviders: ['webgpu', 'wasm']`).
 *    세션 생성이 실패하면 즉시 `onnxruntime-web/wasm` 단일 스레드(`['wasm']`)로 자동 폴백한다.
 *
 * 진행 중에 여러 호출부가 붙어도(onProgress 리스너 공유) 다운로드는 한 번만 일어난다.
 */
export async function loadUvdocSession(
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
          session = await webgpuOrt.InferenceSession.create(bytes, {
            executionProviders: ['webgpu', 'wasm'],
            // 모델 그래프 최적화 경고(미사용 initializer 제거 등)를 콘솔에 내보내지 않는다 (ERROR 이상만)
            logSeverityLevel: 3,
          }) as unknown as InferenceSession;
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

/** 현재 provider 에 맞는 ORT 모듈로 입력 텐서를 만들어 추론한다. */
async function runUvdocInference(
  session: InferenceSession,
  input: Float32Array,
  provider: UvdocProvider,
): Promise<Record<string, import('onnxruntime-web/wasm').OnnxValue>> {
  const ort = provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
  const inputName = session.inputNames?.[0] ?? 'image';
  const inputTensor = new ort.Tensor('float32', input, [1, 3, INPUT_HEIGHT, INPUT_WIDTH]);
  // 전역 ORT 직렬화 락 — DocAligner(카메라 · 보정 큐)와 같은 onnxruntime-web 런타임을 공유한다.
  return runOrtExclusive(() => session.run({ [inputName]: inputTensor }));
}

/**
 * 원본 캔버스 → `[1, 3, 712, 488]` float32 NCHW, BGR 0..1.
 * `align_corners=true` bilinear 리사이즈 (픽셀 0 ↔ 0, 마지막 픽셀 ↔ 마지막 픽셀).
 */
function preprocessToBgrInput(source: HTMLCanvasElement): Float32Array {
  const sw = source.width;
  const sh = source.height;
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('원본 이미지를 읽을 수 없습니다.');
  const src = ctx.getImageData(0, 0, sw, sh).data;
  const plane = INPUT_WIDTH * INPUT_HEIGHT;
  const out = new Float32Array(plane * 3);

  const x0s = new Int32Array(INPUT_WIDTH);
  const x1s = new Int32Array(INPUT_WIDTH);
  const txs = new Float32Array(INPUT_WIDTH);
  for (let x = 0; x < INPUT_WIDTH; x += 1) {
    const sx = (x * (sw - 1)) / (INPUT_WIDTH - 1);
    const x0 = Math.min(sw - 1, Math.floor(sx));
    x0s[x] = x0;
    x1s[x] = Math.min(sw - 1, x0 + 1);
    txs[x] = sx - x0;
  }

  for (let y = 0; y < INPUT_HEIGHT; y += 1) {
    const sy = (y * (sh - 1)) / (INPUT_HEIGHT - 1);
    const y0 = Math.min(sh - 1, Math.floor(sy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = sy - y0;
    const w0 = 1 - ty;
    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const rowOut = y * INPUT_WIDTH;
    for (let x = 0; x < INPUT_WIDTH; x += 1) {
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
      const r = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      const g = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      const b = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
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
 * UVDoc 그리드 출력으로 원본 캔버스를 곡면 보정한다.
 *
 * 출력 캔버스 크기는 그리드가 매핑하는 페이지 bbox(원본 픽셀 기준)의 가로/세로로 정한다.
 * (원본 프레임 크기 그대로 쓰면 페이지가 업스케일되어 흐려지고 여백만 늘어난다)
 * 그리드(45×31) → 출력 캔버스 픽셀별 `align_corners=true` bilinear 업샘플 → 원본 이미지
 * bilinear 리샘플링(가장자리 replicate)을 한 루프에서 수행한다.
 */
export async function dewarpWithUvdoc(
  sourceCanvas: HTMLCanvasElement,
  session: InferenceSession,
  options: UvdocDewarpOptions = {},
): Promise<UvdocDewarpResult> {
  const startedAt = performance.now();
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (sw < 2 || sh < 2) throw new Error('원본 이미지 크기가 너무 작습니다.');

  const preprocessStart = performance.now();
  const input = preprocessToBgrInput(sourceCanvas);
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

  // 1) 그리드가 매핑하는 페이지 bbox (원본 픽셀 좌표)
  const gridChannelSize = gh * gw;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < gridChannelSize; i += 1) {
    const gx = grid[i];
    const gy = grid[gridChannelSize + i];
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    const px = ((gx + 1) * 0.5) * (sw - 1);
    const py = ((gy + 1) * 0.5) * (sh - 1);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    minX = 0;
    maxX = sw - 1;
    minY = 0;
    maxY = sh - 1;
  }
  minX = Math.max(0, Math.min(sw - 1, minX));
  maxX = Math.max(0, Math.min(sw - 1, maxX));
  minY = Math.max(0, Math.min(sh - 1, minY));
  maxY = Math.max(0, Math.min(sh - 1, maxY));
  if (maxX - minX < 4 || maxY - minY < 4) {
    minX = 0;
    maxX = sw - 1;
    minY = 0;
    maxY = sh - 1;
  }

  let outW = Math.max(16, Math.round(maxX - minX));
  let outH = Math.max(16, Math.round(maxY - minY));
  const longest = Math.max(outW, outH);
  if (longest > MAX_OUTPUT_SIDE) {
    const scale = MAX_OUTPUT_SIDE / longest;
    outW = Math.max(16, Math.round(outW * scale));
    outH = Math.max(16, Math.round(outH * scale));
  }

  // 2) 그리드 업샘플(align_corners=true bilinear) + 원본 이미지 리샘플
  const resampleStart = performance.now();
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
  const src = srcCtx.getImageData(0, 0, sw, sh).data;

  const dest = document.createElement('canvas');
  dest.width = outW;
  dest.height = outH;
  const destCtx = dest.getContext('2d');
  if (!destCtx) throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
  const outImage = destCtx.createImageData(outW, outH);
  const out = outImage.data;

  const gwMinus1 = gw - 1;
  const ghMinus1 = gh - 1;
  const gxStep = gwMinus1 / (outW - 1);
  const gyStep = ghMinus1 / (outH - 1);
  const swMinus1 = sw - 1;
  const shMinus1 = sh - 1;

  let p = 0;
  for (let v = 0; v < outH; v += 1) {
    const gyGrid = Math.max(0, Math.min(ghMinus1, v * gyStep));
    const gy0 = Math.floor(gyGrid);
    const gy1 = Math.min(ghMinus1, gy0 + 1);
    const ty = gyGrid - gy0;
    const gyW0 = 1 - ty;
    const r0 = gy0 * gw;
    const r1 = gy1 * gw;
    for (let u = 0; u < outW; u += 1) {
      const gxGrid = Math.max(0, Math.min(gwMinus1, u * gxStep));
      const gx0 = Math.floor(gxGrid);
      const gx1 = Math.min(gwMinus1, gx0 + 1);
      const tx = gxGrid - gx0;
      const gxW0 = 1 - tx;

      const w00 = gxW0 * gyW0;
      const w10 = tx * gyW0;
      const w01 = gxW0 * ty;
      const w11 = tx * ty;

      const i00 = r0 + gx0;
      const i10 = r0 + gx1;
      const i01 = r1 + gx0;
      const i11 = r1 + gx1;

      // 정규화(-1..1) 그리드 좌표 (ch0 = x, ch1 = y)
      const gx =
        grid[i00] * w00 + grid[i10] * w10 + grid[i01] * w01 + grid[i11] * w11;
      const gy =
        grid[gridChannelSize + i00] * w00 +
        grid[gridChannelSize + i10] * w10 +
        grid[gridChannelSize + i01] * w01 +
        grid[gridChannelSize + i11] * w11;

      // 원본 픽셀 좌표 + 가장자리 replicate
      let px = ((gx + 1) * 0.5) * swMinus1;
      let py = ((gy + 1) * 0.5) * shMinus1;
      if (px < 0) px = 0;
      else if (px > swMinus1) px = swMinus1;
      if (py < 0) py = 0;
      else if (py > shMinus1) py = shMinus1;

      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = px - x0;
      const fy = py - y0;
      const sxW0 = 1 - fx;
      const syW0 = 1 - fy;
      const s00 = (y0 * sw + x0) * 4;
      const s10 = (y0 * sw + x1) * 4;
      const s01 = (y1 * sw + x0) * 4;
      const s11 = (y1 * sw + x1) * 4;
      const sw00 = sxW0 * syW0;
      const sw10 = fx * syW0;
      const sw01 = sxW0 * fy;
      const sw11 = fx * fy;
      out[p] = src[s00] * sw00 + src[s10] * sw10 + src[s01] * sw01 + src[s11] * sw11;
      out[p + 1] =
        src[s00 + 1] * sw00 + src[s10 + 1] * sw10 + src[s01 + 1] * sw01 + src[s11 + 1] * sw11;
      out[p + 2] =
        src[s00 + 2] * sw00 + src[s10 + 2] * sw10 + src[s01 + 2] * sw01 + src[s11 + 2] * sw11;
      out[p + 3] = 255;
      p += 4;
    }
  }
  destCtx.putImageData(outImage, 0, 0);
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
