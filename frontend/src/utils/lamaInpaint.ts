/**
 * LaMa(양자화 int4/int8) ONNX 인페인팅 유틸 — 패치 크롭 방식 · CDN 지연 로딩 · WebGPU 우선 · WASM 자동 폴백.
 *
 * - 모델: `othytenk/lama-int4-int8` `lama_int4_int8_r4.onnx` (Apache-2.0 · **36,931,151 B** ·
 *   SHA-256 `4e3b78a2…9b4aaa1` · 커밋 고정 URL · `Carve/LaMa-ONNX` fp32 208MB 의 int4/int8 weight-only 양자화).
 *   앱 정적 번들 · 저장소에 넣지 않고 Hugging Face CDN 에서만 내려받는다.
 * - `modelLoader.fetchModelWithProgress` 로 Cache API 영구 캐시 + 스트리밍 진행률 + SHA-256 검증 + 취소를
 *   그대로 사용하고, 모든 추론은 `ortMutex.runOrtExclusive` 로 직렬화한다.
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
import type { InferenceSession } from 'onnxruntime-web/wasm';

export const LAMA_MODEL_URL =
  'https://huggingface.co/othytenk/lama-int4-int8/resolve/b52ebb642126086fe3da1524a3b1d7629ae4c6a9/lama_int4_int8_r4.onnx';
export const LAMA_MODEL_SHA256 =
  '4e3b78a253eb4abf21896811c928ffa91214b916e5d6ced24cecdd7999b4aaa1';
export const LAMA_MODEL_SIZE_BYTES = 36931151;

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const LAMA_ORT_VERSION = '1.31.1';
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const LAMA_ORT_WASM_PATH = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${LAMA_ORT_VERSION}/dist/`;

/** 모델 입출력 크기 (512×512 정사각) */
const LAMA_INPUT_SIZE = 512;
/** 패치 주변 컨텍스트 여백 — 마스크 박스 크기의 1.0배 (최소 96px) */
const PATCH_MARGIN_RATIO = 1.0;
const PATCH_MIN_MARGIN = 96;
/**
 * 손가락 안전 여백 비율(원본 이미지 긴 변 기준) — 2400px → 약 53px.
 * 손가락 둘레의 그림자 · 반투명 후광까지 지움 영역에 넣는다.
 */
export const FINGER_SAFETY_MARGIN_RATIO = 0.022;
/** 512 패치 그리드에서 마스크 경계를 1칸 더 넓힌다(다운샘플 손실 보정 — 모델 마스크가 합성 마스크를 덮게) */
const MASK_GRID_EDGE_DILATE = 1;
/** 원본 합성 경계의 바깥쪽 페더링 폭 px */
const FEATHER_RADIUS = 3;

/** 실제 추론에 사용된 실행 백엔드 */
export type LamaProvider = 'webgpu' | 'wasm';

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
  return activeProvider;
}

/** 백엔드 변경(예: WebGPU → WASM 자동 폴백) 구독 */
export function subscribeLamaProvider(listener: (provider: LamaProvider) => void): () => void {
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
export function isLamaSessionReady(): boolean {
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

/**
 * LaMa 세션을 준비한다 (모듈 싱글톤 캐싱 — 한 번 초기화되면 재사용).
 *
 * 1) Hugging Face CDN(커밋 고정 URL)에서 `fetchModelWithProgress` 로 다운로드
 *    (Cache API 영구 캐시 · 스트리밍 진행률 · SHA-256 검증 · AbortSignal 취소)
 * 2) WebGPU 지원 환경이면 `onnxruntime-web/webgpu` 로 세션 생성(`['webgpu', 'wasm']`).
 *    세션 생성이 실패하면 즉시 `onnxruntime-web/wasm` 단일 스레드(`['wasm']`)로 자동 폴백한다.
 * 3) 입출력 이름 메타데이터(`image`, `mask` → `output`)를 확인한 세션만 캐시한다.
 *
 * 진행 중에 여러 호출부가 붙어도(onProgress 리스너 공유) 다운로드는 한 번만 일어난다.
 */
export async function loadLamaSession(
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

/** WebGPU 세션이 추론에 실패했을 때 모델 바이트로 WASM 단일 스레드 세션을 다시 만든다. */
async function rebuildWasmSession(): Promise<InferenceSession> {
  if (!cachedModelBytes) {
    throw new Error('지우개 기능 준비 정보를 메모리에서 찾지 못했습니다.');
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

interface PatchRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 원본 이미지 해상도 기준 손가락 안전 여백 px — 긴 변 2400px → 약 53px */
export function fingerSafetyRadius(width: number, height: number): number {
  const longSide = Math.max(0, width, height);
  if (longSide === 0) return 0;
  return Math.max(1, Math.round(longSide * FINGER_SAFETY_MARGIN_RATIO));
}

/**
 * 원본 해상도 이진 마스크 팽창(정사각형 구조 요소 · 분리형) — 행/열의 1 구간을 좌우·위아래로 `radius` 만큼
 * 확장한다. 구간 확장 + 누적 합(O(W·H))이라 2400px 이미지에서도 수십 ms 안에 끝난다.
 * 반환은 새 0/1 배열(`Uint8Array`)이며 입력 마스크는 건드리지 않는다.
 */
export function dilateMaskBinary(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const out = new Uint8Array(w * h);
  const n = Math.min(out.length, mask.length);
  for (let i = 0; i < n; i += 1) out[i] = mask[i] ? 1 : 0;
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || w === 0 || h === 0) return out;

  // ① 가로 — 각 행의 1 구간 [s, e] → [s-r, e+r]
  const diff = new Int32Array(w + 1);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    diff.fill(0);
    let x = 0;
    while (x < w) {
      if (!out[row + x]) {
        x += 1;
        continue;
      }
      const s = x;
      while (x < w && out[row + x]) x += 1;
      const a = Math.max(0, s - r);
      const b = Math.min(w - 1, x - 1 + r);
      diff[a] += 1;
      diff[b + 1] -= 1;
    }
    let cover = 0;
    for (let xx = 0; xx < w; xx += 1) {
      cover += diff[xx];
      out[row + xx] = cover > 0 ? 1 : 0;
    }
  }
  // ② 세로 — 각 열의 1 구간 [s, e] → [s-r, e+r]
  const colDiff = new Int32Array(h + 1);
  for (let x = 0; x < w; x += 1) {
    colDiff.fill(0);
    let y = 0;
    while (y < h) {
      if (!out[y * w + x]) {
        y += 1;
        continue;
      }
      const s = y;
      while (y < h && out[y * w + x]) y += 1;
      const a = Math.max(0, s - r);
      const b = Math.min(h - 1, y - 1 + r);
      colDiff[a] += 1;
      colDiff[b + 1] -= 1;
    }
    let cover = 0;
    for (let yy = 0; yy < h; yy += 1) {
      cover += colDiff[yy];
      out[yy * w + x] = cover > 0 ? 1 : 0;
    }
  }
  return out;
}

/**
 * 마스크 bounding box 주변에 컨텍스트 여백을 붙인 정사각 패치 영역을 계산한다.
 * (문서 경계는 클램핑 — 패치가 캔버스 밖으로 나가지 않는다)
 */
function computePatchRect(
  width: number,
  height: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): PatchRect | null {
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  if (boxW <= 0 || boxH <= 0) return null;
  const core = Math.max(boxW, boxH);
  const margin = Math.max(PATCH_MIN_MARGIN, Math.round(core * PATCH_MARGIN_RATIO));
  const patchW = Math.min(width, Math.max(core + margin * 2, boxW));
  const patchH = Math.min(height, Math.max(core + margin * 2, boxH));
  if (patchW < 8 || patchH < 8) return null;
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;
  const x = Math.max(0, Math.min(width - patchW, Math.round(cx - patchW / 2)));
  const y = Math.max(0, Math.min(height - patchH, Math.round(cy - patchH / 2)));
  return { x, y, width: patchW, height: patchH };
}

/** 512×512 이진 마스크 팽창 (분리형 최댓값 필터) — 경계 soft edge 를 지움 영역으로 삼킨다. */
function dilateBinary(input: Uint8Array, size: number, radius: number): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return input;
  const horizontal = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      if (!input[row + x]) continue;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(size - 1, x + r);
      for (let xx = x0; xx <= x1; xx += 1) horizontal[row + xx] = 1;
    }
  }
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      if (!horizontal[row + x]) continue;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(size - 1, y + r);
      for (let yy = y0; yy <= y1; yy += 1) out[yy * size + x] = 1;
    }
  }
  return out;
}

/**
 * 패치(RGB) 를 `512×512` float32 NCHW RGB `0..1` 로, 마스크(0/1) 를 `512×512` 이진(0/1)으로
 * 리사이즈한다. half-pixel center bilinear — 마스크는 보간값이 0보다 크면 1(지움)로 이진화해
 * 반투명 가장자리 픽셀도 전부 지움 영역으로 포함한다.
 */
function preprocessPatch(
  patchData: Uint8ClampedArray,
  patchWidth: number,
  patchHeight: number,
  patchMask: Uint8Array,
): { image: Float32Array; mask: Float32Array } {
  const size = LAMA_INPUT_SIZE;
  const plane = size * size;
  const image = new Float32Array(3 * plane);
  const mask = new Float32Array(plane);

  const x0s = new Int32Array(size);
  const x1s = new Int32Array(size);
  const txs = new Float32Array(size);
  for (let x = 0; x < size; x += 1) {
    const sx = Math.max(0, Math.min(patchWidth - 1, ((x + 0.5) * patchWidth) / size - 0.5));
    const x0 = Math.floor(sx);
    x0s[x] = x0;
    x1s[x] = Math.min(patchWidth - 1, x0 + 1);
    txs[x] = sx - x0;
  }

  for (let y = 0; y < size; y += 1) {
    const sy = Math.max(0, Math.min(patchHeight - 1, ((y + 0.5) * patchHeight) / size - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(patchHeight - 1, y0 + 1);
    const ty = sy - y0;
    const w0 = 1 - ty;
    const row0 = y0 * patchWidth;
    const row1 = y1 * patchWidth;
    const outRow = y * size;
    for (let x = 0; x < size; x += 1) {
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const i00 = row0 + xa;
      const i10 = row0 + xb;
      const i01 = row1 + xa;
      const i11 = row1 + xb;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const p00 = i00 * 4;
      const p10 = i10 * 4;
      const p01 = i01 * 4;
      const p11 = i11 * 4;
      const o = outRow + x;
      image[o] =
        (patchData[p00] * w00 + patchData[p10] * w10 + patchData[p01] * w01 + patchData[p11] * w11) /
        255;
      image[plane + o] =
        (patchData[p00 + 1] * w00 +
          patchData[p10 + 1] * w10 +
          patchData[p01 + 1] * w01 +
          patchData[p11 + 1] * w11) /
        255;
      image[2 * plane + o] =
        (patchData[p00 + 2] * w00 +
          patchData[p10 + 2] * w10 +
          patchData[p01 + 2] * w01 +
          patchData[p11 + 2] * w11) /
        255;
      // 마스크 — 0/1 이진(보간값 > 0 이면 지움) · soft edge 까지 전부 지움 영역
      const m =
        patchMask[i00] * w00 + patchMask[i10] * w10 + patchMask[i01] * w01 + patchMask[i11] * w11;
      mask[o] = m > 0 ? 1 : 0;
    }
  }

  const dilated =
    MASK_GRID_EDGE_DILATE > 0 ? dilateBinary(toBinaryU8(mask), size, MASK_GRID_EDGE_DILATE) : null;
  if (dilated) {
    for (let i = 0; i < plane; i += 1) mask[i] = dilated[i] ? 1 : 0;
  }
  return { image, mask };
}

function toBinaryU8(values: Float32Array): Uint8Array {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i += 1) out[i] = values[i] > 0 ? 1 : 0;
  return out;
}

/**
 * `inpaintWithLama` — 선택 마스크 영역(주변 손가락 안전 여백 포함)만 LaMa 로 복원한다.
 *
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

  let maskPixels = 0;
  if (width > 0 && height > 0 && mask.length === width * height) {
    for (let i = 0; i < mask.length; i += 1) {
      if (mask[i]) maskPixels += 1;
    }
  }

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
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!workMask[row + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  let loadMs = 0;
  let inferenceMs = 0;
  let patch: PatchRect | null = null;
  try {
    let session = cachedSession;
    let provider = activeProvider ?? 'wasm';
    if (!session) {
      const loadStart = performance.now();
      session = await loadLamaSession(onProgress, signal);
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

    const rect = computePatchRect(width, height, minX, minY, maxX, maxY);
    if (!rect) throw new Error('지울 영역 주변을 계산하지 못했습니다.');
    patch = rect;

    const srcCtx = source.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) throw new Error('원본 이미지를 읽을 수 없습니다.');
    const patchData = srcCtx.getImageData(rect.x, rect.y, rect.width, rect.height).data;

    const patchMask = new Uint8Array(rect.width * rect.height);
    for (let y = 0; y < rect.height; y += 1) {
      const srcRow = (rect.y + y) * width + rect.x;
      const dstRow = y * rect.width;
      for (let x = 0; x < rect.width; x += 1) {
        patchMask[dstRow + x] = workMask[srcRow + x] > 0 ? 1 : 0;
      }
    }

    const { image, mask: inputMask } = preprocessPatch(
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
    const outImage = outCtx.getImageData(rect.x, rect.y, rect.width, rect.height);
    const outData = outImage.data;

    // 마스크 밖 페더링용 거리장(패치 좌표)
    const dist = new Int16Array(rect.width * rect.height).fill(-1);
    const queue = new Int32Array(rect.width * rect.height);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < patchMask.length; i += 1) {
      if (patchMask[i]) {
        dist[i] = 0;
        queue[tail] = i;
        tail += 1;
      }
    }
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      const d = dist[idx];
      if (d >= FEATHER_RADIUS) continue;
      const x = idx % rect.width;
      const y = (idx - x) / rect.width;
      const next = d + 1;
      if (x > 0 && dist[idx - 1] < 0) {
        dist[idx - 1] = next;
        queue[tail] = idx - 1;
        tail += 1;
      }
      if (x < rect.width - 1 && dist[idx + 1] < 0) {
        dist[idx + 1] = next;
        queue[tail] = idx + 1;
        tail += 1;
      }
      if (y > 0 && dist[idx - rect.width] < 0) {
        dist[idx - rect.width] = next;
        queue[tail] = idx - rect.width;
        tail += 1;
      }
      if (y < rect.height - 1 && dist[idx + rect.width] < 0) {
        dist[idx + rect.width] = next;
        queue[tail] = idx + rect.width;
        tail += 1;
      }
    }

    const plane = size * size;
    const pw = rect.width;
    const ph = rect.height;
    const x0s = new Int32Array(pw);
    const x1s = new Int32Array(pw);
    const txs = new Float32Array(pw);
    for (let x = 0; x < pw; x += 1) {
      const sx = Math.max(0, Math.min(size - 1, ((x + 0.5) * size) / pw - 0.5));
      const x0 = Math.floor(sx);
      x0s[x] = x0;
      x1s[x] = Math.min(size - 1, x0 + 1);
      txs[x] = sx - x0;
    }
    for (let y = 0; y < ph; y += 1) {
      const sy = Math.max(0, Math.min(size - 1, ((y + 0.5) * size) / ph - 0.5));
      const y0 = Math.floor(sy);
      const y1 = Math.min(size - 1, y0 + 1);
      const ty = sy - y0;
      const w0 = 1 - ty;
      const row0 = y0 * size;
      const row1 = y1 * size;
      const patchRow = y * pw;
      for (let x = 0; x < pw; x += 1) {
        const idx = patchRow + x;
        const d = dist[idx];
        if (d < 0) continue; // 마스크 밖(페더링 링 바깥) — 원본 그대로 보존
        const alpha = d === 0 ? 1 : 1 - d / (FEATHER_RADIUS + 1);
        const xa = x0s[x];
        const xb = x1s[x];
        const tx = txs[x];
        const wa = 1 - tx;
        const w00 = wa * w0;
        const w10 = tx * w0;
        const w01 = wa * ty;
        const w11 = tx * ty;
        const i00 = row0 + xa;
        const i10 = row0 + xb;
        const i01 = row1 + xa;
        const i11 = row1 + xb;
        const r =
          outputData[i00] * w00 +
          outputData[i10] * w10 +
          outputData[i01] * w01 +
          outputData[i11] * w11;
        const g =
          outputData[plane + i00] * w00 +
          outputData[plane + i10] * w10 +
          outputData[plane + i01] * w01 +
          outputData[plane + i11] * w11;
        const b =
          outputData[2 * plane + i00] * w00 +
          outputData[2 * plane + i10] * w10 +
          outputData[2 * plane + i01] * w01 +
          outputData[2 * plane + i11] * w11;
        const p = idx * 4;
        if (alpha >= 1) {
          outData[p] = Math.max(0, Math.min(255, Math.round(r)));
          outData[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
          outData[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
        } else {
          outData[p] = Math.max(
            0,
            Math.min(255, Math.round(outData[p] * (1 - alpha) + r * alpha)),
          );
          outData[p + 1] = Math.max(
            0,
            Math.min(255, Math.round(outData[p + 1] * (1 - alpha) + g * alpha)),
          );
          outData[p + 2] = Math.max(
            0,
            Math.min(255, Math.round(outData[p + 2] * (1 - alpha) + b * alpha)),
          );
        }
        outData[p + 3] = 255;
      }
    }
    outCtx.putImageData(outImage, rect.x, rect.y);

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
