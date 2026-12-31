/**
 * 전용 Web Worker — 온디바이스 AI 세션 초기화 · 추론 (`LaMa` · `UVDoc` · `DocAligner`).
 *
 * 기존에는 `onnxruntime-web` 세션 컴파일(`InferenceSession.create`, 30MB+ 모델)과 WASM 단일 스레드
 * 추론(`session.run`, LaMa 는 1장 13~17초)이 **메인 스레드**에서 동기로 돌아 Chrome 의
 * "페이지 응답 없음(Page Unresponsive)" 팝업이 떴다(특히 저사양 모바일 · 첫 보정 시작 시점).
 *
 * 이 Worker 가 ORT 로드 · Cache API 확인 · CDN 다운로드 · 세션 컴파일 · 추론 · 픽셀 전처리/후처리를
 * **모두** 맡는다. 메인 스레드는 RGBA 버퍼를 Transferable 로 넘기고 결과를 받아 캔버스에 붙이기만
 * 하므로 추론 · 초기화 동안에도 UI 가 멈추지 않는다.
 *
 * - 메시지는 하나의 promise 체인으로 **직렬** 실행된다(단일 큐) — 기존 `ortMutex.ts` 의 직렬화 효과가
 *   Worker 안에서 자연스럽게 유지된다. `cancel` 메시지는 큐를 거치지 않고 즉시 해당 다운로드를 중단한다.
 * - 진행률 phase: `downloading`(첫 CDN 다운로드 · 캐시 미스) → `verifying` → `caching` →
 *   `initializing`(캐시 히트이거나 다운로드 후 RAM 세션 컴파일/초기화) → `running`(실제 추론) → `ready`.
 * - 결과 픽셀은 `ArrayBuffer` Transferable 로 돌려준다(복사 0).
 */

import { fetchModelWithProgress, type ModelProgress } from '../utils/modelLoader';
import {
  ONNX_MODEL_SPECS,
  ONNX_ORT_WASM_PATH,
  type OnnxModelId,
  type OnnxProvider,
} from '../utils/onnxModels';
import {
  DOCALIGNER_INPUT_SIZE,
  DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD,
  DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD,
  LAMA_INPUT_SIZE,
  analyzeDocAlignerLuminance,
  boostDocAlignerLowLight,
  composeLamaOutput,
  countMaskPixels,
  dilateMaskBinary,
  extractPatchRgba,
  findLamaPatchRect,
  fingerSafetyRadius,
  buildLamaPatchMask,
  postprocessDocAlignerHeatmap,
  preprocessDocAlignerPixels,
  preprocessLamaPatch,
  preprocessUvdocInput,
  resampleUvdocOutput,
} from '../utils/onnxMath';
import type {
  DocAlignerWorkerDetection,
  OnnxWorkerRequest,
  OnnxWorkerResponse,
} from '../utils/onnxWorkerProtocol';
import type { InferenceSession, OnnxValue } from 'onnxruntime-web/wasm';

type WasmOrt = typeof import('onnxruntime-web/wasm');
type WebgpuOrt = typeof import('onnxruntime-web/webgpu');

interface WorkerScope {
  postMessage(message: OnnxWorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<OnnxWorkerRequest>) => void) | null;
}

const scope = self as unknown as WorkerScope;

/* ─────────────────────────── ORT 로딩 · 설정 ─────────────────────────── */

let wasmOrtPromise: Promise<WasmOrt> | null = null;
let webgpuOrtPromise: Promise<WebgpuOrt> | null = null;
let webgpuSupportPromise: Promise<boolean> | null = null;

function configureOrt(ort: WasmOrt | WebgpuOrt): void {
  ort.env.wasm.wasmPaths = ONNX_ORT_WASM_PATH;
  // COOP/COEP 없이도 동작하는 단일 스레드 (threaded WASM 은 crossOriginIsolated 필요)
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
}

async function loadWasmOrt(): Promise<WasmOrt> {
  if (!wasmOrtPromise) {
    wasmOrtPromise = import('onnxruntime-web/wasm')
      .then((mod) => {
        const ort = ((mod as { default?: WasmOrt }).default ?? mod) as WasmOrt;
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

async function loadWebgpuOrt(): Promise<WebgpuOrt> {
  if (!webgpuOrtPromise) {
    webgpuOrtPromise = import('onnxruntime-web/webgpu')
      .then((mod) => {
        const ort = ((mod as { default?: WebgpuOrt }).default ?? mod) as WebgpuOrt;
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

async function detectWebGpuSupport(): Promise<boolean> {
  if (webgpuSupportPromise) return webgpuSupportPromise;
  webgpuSupportPromise = (async () => {
    try {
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

/* ─────────────────────────── 세션 보관 ─────────────────────────── */

interface SessionEntry {
  provider: OnnxProvider;
  session: InferenceSession;
  /** WebGPU → WASM 폴백 재생성에 쓰는 모델 바이트 (메모리 전용) */
  bytes: Uint8Array;
}

const sessions = new Map<OnnxModelId, SessionEntry>();
/** 한 번 WebGPU 가 실패한 모델은 다음 세션부터 WASM 으로 바로 시작한다. */
const webgpuBlocked = new Set<OnnxModelId>();

type SessionOptions = {
  executionProviders: Array<'webgpu' | 'wasm'>;
  logSeverityLevel: 0 | 1 | 2 | 3 | 4;
  extra?: { session: { disable_quant_qdq: string } };
};

function sessionOptions(model: OnnxModelId, eps: Array<'webgpu' | 'wasm'>): SessionOptions {
  if (model === 'lama') {
    // 양자화 int4/int8 모델 — `disable_quant_qdq: '1'` 로 fp32 동등 추론을 켠다(필수!)
    return {
      executionProviders: eps,
      logSeverityLevel: 3,
      extra: { session: { disable_quant_qdq: '1' } },
    };
  }
  return { executionProviders: eps, logSeverityLevel: 3 };
}

function validateSession(model: OnnxModelId, session: InferenceSession): void {
  if (model !== 'lama') return;
  const inputs = session.inputNames ?? [];
  const outputs = session.outputNames ?? [];
  if (!inputs.includes('image') || !inputs.includes('mask')) {
    throw new Error(`모델 입력 이름이 예상과 다릅니다. (${inputs.join(', ')})`);
  }
  if (!outputs.includes('output')) {
    throw new Error(`모델 출력 이름이 예상과 다릅니다. (${outputs.join(', ')})`);
  }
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

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

function modelSize(model: OnnxModelId): number {
  return ONNX_MODEL_SPECS[model].sizeBytes;
}

/* ─────────────────────────── 진행률 · 응답 ─────────────────────────── */

function postProgress(id: number, progress: ModelProgress): void {
  scope.postMessage({ type: 'progress', id, progress });
}

function postOk(id: number, value: unknown, transfer: Transferable[] = []): void {
  scope.postMessage({ type: 'result', id, ok: true, value }, transfer);
}

function postError(id: number, error: unknown): void {
  const name = (error as { name?: string } | null)?.name ?? 'Error';
  const message =
    error instanceof Error && error.message ? error.message : String(error ?? '알 수 없는 오류');
  scope.postMessage({ type: 'result', id, ok: false, error: { name, message } });
}

/* ─────────────────────────── 세션 준비 (다운로드 → 초기화) ─────────────────────────── */

async function createSessionEntry(
  model: OnnxModelId,
  bytes: Uint8Array,
  signal: AbortSignal | undefined,
): Promise<SessionEntry> {
  let session: InferenceSession | null = null;
  let provider: OnnxProvider = 'wasm';

  const tryWebgpu = !webgpuBlocked.has(model) && (await detectWebGpuSupport());
  if (tryWebgpu) {
    if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
    try {
      const webgpuOrt = await loadWebgpuOrt();
      if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
      session = (await webgpuOrt.InferenceSession.create(
        bytes,
        sessionOptions(model, ['webgpu', 'wasm']) as Parameters<
          typeof webgpuOrt.InferenceSession.create
        >[1],
      )) as unknown as InferenceSession;
      validateSession(model, session);
      provider = 'webgpu';
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw error;
      // WebGPU 초기화 · 연산자 미지원 오류 → 즉시 WASM 단일 스레드로 자동 폴백
      webgpuBlocked.add(model);
      session = null;
      console.warn(`[onnxWorker] ${model} WebGPU 세션 준비 실패 → WASM으로 자동 폴백합니다.`, error);
    }
  }

  if (!session) {
    if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
    const wasmOrt = await loadWasmOrt();
    if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
    session = await wasmOrt.InferenceSession.create(
      bytes,
      sessionOptions(model, ['wasm']) as Parameters<typeof wasmOrt.InferenceSession.create>[1],
    );
    validateSession(model, session);
    provider = 'wasm';
  }
  if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
  return { provider, session, bytes };
}

/** WebGPU 세션이 추론에 실패했을 때 모델 바이트로 WASM 단일 스레드 세션을 다시 만든다. */
async function rebuildWasmEntry(model: OnnxModelId, entry: SessionEntry): Promise<SessionEntry> {
  webgpuBlocked.add(model);
  const wasmOrt = await loadWasmOrt();
  const session = await wasmOrt.InferenceSession.create(
    entry.bytes,
    sessionOptions(model, ['wasm']) as Parameters<typeof wasmOrt.InferenceSession.create>[1],
  );
  validateSession(model, session);
  const next: SessionEntry = { provider: 'wasm', session, bytes: entry.bytes };
  sessions.set(model, next);
  return next;
}

function readyProgress(model: OnnxModelId): ModelProgress {
  const size = modelSize(model);
  return { percent: 100, loadedBytes: size, totalBytes: size, phase: 'ready', model };
}

/**
 * 모델 세션을 준비한다 — 이미 RAM 에 있으면 즉시 반환.
 * Cache API 히트면 네트워크 0 으로 `initializing`(RAM 세션 컴파일)부터, 캐시 미스면
 * `downloading` 부터 진행률을 보낸다.
 */
async function ensureSession(
  model: OnnxModelId,
  requestId: number,
  signal: AbortSignal | undefined,
  reportProgress: boolean,
): Promise<{ entry: SessionEntry; cacheHit: boolean }> {
  const existing = sessions.get(model);
  if (existing) {
    if (reportProgress) postProgress(requestId, readyProgress(model));
    return { entry: existing, cacheHit: true };
  }

  const spec = ONNX_MODEL_SPECS[model];
  const emit = (progress: ModelProgress) => {
    if (reportProgress) postProgress(requestId, { ...progress, model });
  };
  let sawNetwork = false;

  // ① Cache API 확인 → 있으면 즉시 반환, 없으면 CDN 스트리밍 다운로드 + SHA-256 + 캐시 저장
  const buffer = await fetchModelWithProgress({
    url: spec.url,
    expectedSha256: spec.sha256,
    expectedTotalBytes: spec.sizeBytes,
    signal,
    onProgress: (progress) => {
      if (progress.phase === 'ready') return; // fetch 완료 → 아래에서 initializing 으로 전환
      if (progress.phase === 'downloading') sawNetwork = true;
      emit(progress);
    },
  });
  if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');

  const bytes = new Uint8Array(buffer);

  // ② RAM 세션 컴파일/초기화 (캐시 히트라면 여기부터 시작한다)
  emit({
    percent: 100,
    loadedBytes: bytes.byteLength,
    totalBytes: spec.sizeBytes,
    phase: 'initializing',
  });
  const entry = await createSessionEntry(model, bytes, signal);

  // 세션 자체는 유효하므로 취소됐어도 보관해 둔다(다음 요청은 캐시 히트).
  sessions.set(model, entry);
  if (signal?.aborted) throw createAbortError('작업이 취소되었습니다.');
  emit({
    percent: 100,
    loadedBytes: bytes.byteLength,
    totalBytes: spec.sizeBytes,
    phase: 'ready',
  });
  return { entry, cacheHit: !sawNetwork };
}

/* ─────────────────────────── LaMa (손가락 지우기) ─────────────────────────── */

async function handleLamaRun(id: number, width: number, height: number, rgbaBuffer: ArrayBuffer, maskBuffer: ArrayBuffer): Promise<void> {
  const rgba = new Uint8ClampedArray(rgbaBuffer);
  const mask = new Uint8Array(maskBuffer);
  const maskPixels = countMaskPixels(mask, width * height);
  if (width <= 0 || height <= 0 || maskPixels === 0) {
    postOk(
      id,
      {
        rgba: rgba.buffer,
        provider: sessions.get('lama')?.provider ?? 'wasm',
        maskPixels: 0,
        patch: null,
        inferenceMs: 0,
      },
      [rgba.buffer],
    );
    return;
  }

  const { entry } = await ensureSession('lama', id, undefined, false);
  // ⓪ 원본 해상도 기준 손가락 안전 여백 팽창(긴 변 2.2% — 2400px에서 약 53px)
  const safetyRadius = fingerSafetyRadius(width, height);
  const workMask = dilateMaskBinary(mask, width, height, safetyRadius);
  const rect = findLamaPatchRect(width, height, workMask);
  if (!rect) throw new Error('지울 영역 주변을 계산하지 못했습니다.');

  const patchData = extractPatchRgba(rgba, width, rect);
  const patchMask = buildLamaPatchMask(workMask, width, rect);
  const { image, mask: inputMask } = preprocessLamaPatch(
    patchData,
    rect.width,
    rect.height,
    patchMask,
  );

  const size = LAMA_INPUT_SIZE;
  const runOnce = async (active: SessionEntry) => {
    const ort = active.provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
    const imageTensor = new ort.Tensor('float32', image, [1, 3, size, size]);
    const maskTensor = new ort.Tensor('float32', inputMask, [1, 1, size, size]);
    const startedInference = performance.now();
    const outputs = await active.session.run({ image: imageTensor, mask: maskTensor });
    return { outputs, ms: performance.now() - startedInference };
  };

  postProgress(id, {
    percent: 100,
    loadedBytes: modelSize('lama'),
    totalBytes: modelSize('lama'),
    phase: 'running',
  });

  let active = entry;
  let outputs: Record<string, OnnxValue>;
  let inferenceMs = 0;
  try {
    const run = await runOnce(active);
    outputs = run.outputs;
    inferenceMs = run.ms;
  } catch (error) {
    if (active.provider === 'webgpu') {
      // WebGPU 추론 중 연산자 미지원 · 초기화 오류 → 즉시 WASM 으로 자동 폴백 후 재시도
      console.warn('[onnxWorker] lama WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
      active = await rebuildWasmEntry('lama', active);
      const run = await runOnce(active);
      outputs = run.outputs;
      inferenceMs = run.ms;
    } else {
      throw error;
    }
  }

  const outputName = active.session.outputNames?.includes('output')
    ? 'output'
    : (active.session.outputNames?.[0] ?? Object.keys(outputs)[0]);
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
  composeLamaOutput(rgba, width, rect, patchMask, outputData);

  postOk(
    id,
    {
      rgba: rgba.buffer,
      provider: active.provider,
      maskPixels,
      patch: [rect.x, rect.y, rect.width, rect.height],
      inferenceMs,
    },
    [rgba.buffer],
  );
}

/* ─────────────────────────── UVDoc (곡면 펴기) ─────────────────────────── */

async function handleUvdocRun(id: number, width: number, height: number, rgbaBuffer: ArrayBuffer): Promise<void> {
  const rgba = new Uint8ClampedArray(rgbaBuffer);
  const sw = width;
  const sh = height;
  if (sw < 2 || sh < 2) throw new Error('원본 이미지 크기가 너무 작습니다.');

  let { entry } = await ensureSession('uvdoc', id, undefined, false);

  const preprocessStart = performance.now();
  const input = preprocessUvdocInput(rgba, sw, sh);
  const preprocessMs = performance.now() - preprocessStart;

  const runOnce = async (active: SessionEntry) => {
    const ort = active.provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
    const inputName = active.session.inputNames?.[0] ?? 'image';
    const inputTensor = new ort.Tensor('float32', input, [1, 3, 712, 488]);
    const t0 = performance.now();
    const outputs = await active.session.run({ [inputName]: inputTensor });
    return { outputs, ms: performance.now() - t0 };
  };

  postProgress(id, {
    percent: 100,
    loadedBytes: modelSize('uvdoc'),
    totalBytes: modelSize('uvdoc'),
    phase: 'running',
  });

  let active = entry;
  let outputs: Record<string, OnnxValue>;
  let inferenceMs = 0;
  try {
    const run = await runOnce(active);
    outputs = run.outputs;
    inferenceMs = run.ms;
  } catch (error) {
    if (active.provider === 'webgpu') {
      console.warn('[onnxWorker] uvdoc WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
      active = await rebuildWasmEntry('uvdoc', active);
      entry = active;
      const run = await runOnce(active);
      outputs = run.outputs;
      inferenceMs = run.ms;
    } else {
      throw error;
    }
  }

  const outputName = active.session.outputNames?.[0] ?? Object.keys(outputs)[0];
  const gridTensor = outputs[outputName];
  if (!gridTensor) throw new Error('곡면 펴기 결과를 읽지 못했습니다.');
  const dims = Array.from(gridTensor.dims ?? []);
  const grid = gridTensor.data as Float32Array;
  const gh = dims.length >= 4 ? Number(dims[2]) : 0;
  const gw = dims.length >= 4 ? Number(dims[3]) : 0;
  if (gh < 2 || gw < 2 || !(grid instanceof Float32Array) || grid.length < 2 * gh * gw) {
    throw new Error('곡면 펴기 결과를 해석하지 못했습니다.');
  }

  const resampleStart = performance.now();
  const out = resampleUvdocOutput(grid, gh, gw, rgba, sw, sh);
  const resampleMs = performance.now() - resampleStart;

  postOk(
    id,
    {
      rgba: out.rgba.buffer,
      width: out.width,
      height: out.height,
      provider: active.provider,
      preprocessMs,
      inferenceMs,
      resampleMs,
    },
    [out.rgba.buffer],
  );
}

/* ─────────────────────────── DocAligner (4모서리 감지) ─────────────────────────── */

async function handleDocAlignerRun(
  id: number,
  width: number,
  height: number,
  rgbaBuffer: ArrayBuffer,
  allowLowLightRetry: boolean,
): Promise<void> {
  if (width < 8 || height < 8) {
    postOk(id, { result: null });
    return;
  }
  const rgba = new Uint8ClampedArray(rgbaBuffer);
  let { entry } = await ensureSession('docaligner', id, undefined, false);

  const startedAt = performance.now();
  const input = preprocessDocAlignerPixels(rgba, width, height);
  const frameStats = analyzeDocAlignerLuminance(input);
  // 저조도 프레임만 추론 입력 버퍼를 보정한다(원본 픽셀 · 촬영 사진은 그대로).
  let lowLightBoosted = false;
  if (frameStats.mean < DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD) {
    boostDocAlignerLowLight(input, frameStats);
    lowLightBoosted = true;
  }
  const preprocessMs = performance.now() - startedAt;

  const runOnce = async (active: SessionEntry) => {
    const ort = active.provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();
    const inputName = active.session.inputNames?.[0] ?? 'img';
    const inputTensor = new ort.Tensor('float32', input, [
      1,
      3,
      DOCALIGNER_INPUT_SIZE,
      DOCALIGNER_INPUT_SIZE,
    ]);
    const t0 = performance.now();
    const outputs = await active.session.run({ [inputName]: inputTensor });
    return { outputs, ms: performance.now() - t0 };
  };

  postProgress(id, {
    percent: 100,
    loadedBytes: modelSize('docaligner'),
    totalBytes: modelSize('docaligner'),
    phase: 'running',
  });

  let active = entry;
  let outputs: Record<string, OnnxValue>;
  let inferenceMs = 0;
  try {
    const run = await runOnce(active);
    outputs = run.outputs;
    inferenceMs = run.ms;
  } catch (error) {
    if (active.provider === 'webgpu') {
      console.warn('[onnxWorker] docaligner WebGPU 추론 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
      active = await rebuildWasmEntry('docaligner', active);
      entry = active;
      const run = await runOnce(active);
      outputs = run.outputs;
      inferenceMs = run.ms;
    } else {
      throw error;
    }
  }

  const postStart = performance.now();
  const parseOutputs = (current: SessionEntry): DocAlignerWorkerDetection | null => {
    const outputName = current.session.outputNames?.[0] ?? Object.keys(outputs)[0];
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
    const parsed = postprocessDocAlignerHeatmap(heatmap, gh, gw, width, height);
    if (!parsed) return null;
    return {
      ...parsed,
      preprocessMs,
      inferenceMs,
      postprocessMs: 0,
      provider: current.provider,
      frameLuminance: Math.round(frameStats.mean * 10) / 10,
      lowLightBoosted,
    };
  };
  let parsed = parseOutputs(active);

  // 1차 추론이 실패(null)했고 프레임이 다소 어둡기만 하면(110~150) 보정본으로 1회만 재시도한다.
  if (
    allowLowLightRetry &&
    !parsed &&
    !lowLightBoosted &&
    frameStats.mean < DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD
  ) {
    boostDocAlignerLowLight(input, frameStats);
    lowLightBoosted = true;
    try {
      const retry = await runOnce(active);
      outputs = retry.outputs;
      inferenceMs += retry.ms;
      parsed = parseOutputs(active);
    } catch (error) {
      if (active.provider === 'webgpu') {
        console.warn('[onnxWorker] docaligner WebGPU 재시도 실패 → WASM으로 자동 폴백해 다시 실행합니다.', error);
        active = await rebuildWasmEntry('docaligner', active);
        entry = active;
        const retry = await runOnce(active);
        outputs = retry.outputs;
        parsed = parseOutputs(active);
      } else {
        throw error;
      }
    }
  }
  const postprocessMs = performance.now() - postStart;
  if (!parsed) {
    postOk(id, { result: null });
    return;
  }
  postOk(id, {
    result: { ...parsed, postprocessMs, provider: active.provider },
  });
}

/* ─────────────────────────── 요청 큐 (직렬 실행) ─────────────────────────── */

let queue: Promise<void> = Promise.resolve();
/** 진행 중인 load 요청의 취소 컨트롤러 (cancel 메시지가 큐를 거치지 않고 즉시 abort) */
const loadControllers = new Map<number, AbortController>();
/** 큐에 들어가기 전에 취소된 요청 id */
const cancelledIds = new Set<number>();

async function handleLoad(id: number, model: OnnxModelId): Promise<void> {
  const controller = new AbortController();
  loadControllers.set(id, controller);
  try {
    const { entry, cacheHit } = await ensureSession(model, id, controller.signal, true);
    postOk(id, { model, provider: entry.provider, cacheHit });
  } finally {
    loadControllers.delete(id);
  }
}

function enqueueRequest(request: OnnxWorkerRequest): void {
  if (request.type === 'cancel') {
    const controller = loadControllers.get(request.id);
    if (controller) controller.abort();
    else cancelledIds.add(request.id);
    return;
  }
  const req = request;
  queue = queue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      postError(req.id, createAbortError('작업이 취소되었습니다.'));
      return;
    }
    try {
      switch (req.type) {
        case 'load':
          await handleLoad(req.id, req.model);
          break;
        case 'run-lama':
          await handleLamaRun(req.id, req.width, req.height, req.rgba, req.mask);
          break;
        case 'run-uvdoc':
          await handleUvdocRun(req.id, req.width, req.height, req.rgba);
          break;
        case 'run-docaligner':
          await handleDocAlignerRun(req.id, req.width, req.height, req.rgba, req.allowLowLightRetry);
          break;
      }
    } catch (error) {
      if (!isAbortError(error)) {
        console.warn(`[onnxWorker] ${req.type} 실패`, error);
      }
      postError(req.id, error);
    }
  });
}

scope.onmessage = (event: MessageEvent<OnnxWorkerRequest>) => {
  const request = event.data;
  if (!request || typeof request !== 'object' || typeof request.id !== 'number') return;
  enqueueRequest(request);
};
