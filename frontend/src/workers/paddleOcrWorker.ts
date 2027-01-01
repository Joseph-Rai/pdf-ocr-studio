/**
 * 무료 AI 로컬 텍스트 인식(PP-OCRv5) 전용 Web Worker.
 *
 * 한 Worker 가 검출(det) · 인식(rec) ONNX 세션을 하나씩 들고, 넘겨받은 원본 이미지 RGBA 에서
 *  ① 검출 전처리 → PP-OCRv5 mobile det 추론 → DBNet 후처리(회전 사각형)
 *  ② 읽기 순서 정렬 → 줄별 원본 픽셀 크롭 → 인식 전처리 → PP-OCRv5 mobile rec 추론 → CTC 디코딩
 * 을 모두 수행한다. 메인 스레드는 RGBA 버퍼를 Transferable 로 넘기고 결과만 받으므로 추론 동안에도 UI 가 멈추지 않는다.
 *
 * - 실행 백엔드: 데스크톱 Chromium 에서 하드웨어 WebGPU 가 있으면 WebGPU 우선(실패하면 즉시 WASM 으로 폴백),
 *   모바일 · Safari 등은 WASM 단일 스레드 고정(탭 크래시 방지).
 * - 모델은 앱 정적 번들 · 저장소 · 서버에 포함하지 않는다 — 메인 스레드가 Cache API(`pdf-ocr-paddle-v1`)에서
 *   준비해 Transferable 로 넘겨준 바이트로만 세션을 만든다.
 */

import { ONNX_ORT_WASM_PATH, type OnnxProvider } from '../utils/onnxModels';
import {
  CTC_DROP_SCORE,
  buildDetInput,
  buildRecInput,
  cropQuad,
  dbPostprocess,
  decodeCtc,
  polishOcrText,
  quadToBBox,
  sortLinesReadingOrder,
  type DetQuad,
  type RgbaImage,
  type TextLineBox,
} from '../utils/paddleOcrCore';
import type {
  PaddleInitRequest,
  PaddleInitResult,
  PaddleRecognizeRequest,
  PaddleRecognizeResult,
  PaddleWorkerRequest,
  PaddleWorkerResponse,
} from '../utils/paddleOcrWorkerProtocol';
import type { InferenceSession, OnnxValue } from 'onnxruntime-web/wasm';

type WasmOrt = typeof import('onnxruntime-web/wasm');
type WebgpuOrt = typeof import('onnxruntime-web/webgpu');

interface WorkerScope {
  postMessage(message: PaddleWorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<PaddleWorkerRequest>) => void) | null;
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

/** 하드웨어 WebGPU 어댑터가 있을 때만 true — 소프트웨어 폴백 어댑터는 쓰지 않는다. */
async function detectWebGpuSupport(): Promise<boolean> {
  if (webgpuSupportPromise) return webgpuSupportPromise;
  webgpuSupportPromise = (async () => {
    try {
      const gpu = (
        navigator as Navigator & {
          gpu?: { requestAdapter?: () => Promise<{ isFallbackAdapter?: boolean } | null> };
        }
      ).gpu;
      if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
      const adapter = await gpu.requestAdapter();
      if (!adapter) return false;
      return !adapter.isFallbackAdapter;
    } catch {
      return false;
    }
  })();
  return webgpuSupportPromise;
}

/* ─────────────────────────── 세션 관리 ─────────────────────────── */

interface Sessions {
  det: InferenceSession;
  rec: InferenceSession;
  provider: OnnxProvider;
  detInput: string;
  recInput: string;
  detOutput: string;
  recOutput: string;
}

let sessions: Sessions | null = null;
let dict: string[] = [];
let detBytes: Uint8Array | null = null;
let recBytes: Uint8Array | null = null;
let webgpuBlocked = false;

type SessionCreateOptions = {
  executionProviders: Array<'webgpu' | 'wasm'>;
  logSeverityLevel: 0 | 1 | 2 | 3 | 4;
};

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

function firstNames(session: InferenceSession): { input: string; output: string } {
  const input = session.inputNames?.[0] ?? 'x';
  const output = session.outputNames?.[0] ?? 'fetch_name_0';
  return { input, output };
}

async function createWasmSessions(): Promise<Sessions> {
  if (!detBytes || !recBytes) throw new Error('인식 모델이 준비되지 않았습니다.');
  const wasmOrt = await loadWasmOrt();
  const options: SessionCreateOptions = { executionProviders: ['wasm'], logSeverityLevel: 3 };
  const det = await wasmOrt.InferenceSession.create(
    detBytes,
    options as Parameters<typeof wasmOrt.InferenceSession.create>[1],
  );
  const rec = await wasmOrt.InferenceSession.create(
    recBytes,
    options as Parameters<typeof wasmOrt.InferenceSession.create>[1],
  );
  const detNames = firstNames(det);
  const recNames = firstNames(rec);
  return {
    det,
    rec,
    provider: 'wasm',
    detInput: detNames.input,
    recInput: recNames.input,
    detOutput: detNames.output,
    recOutput: recNames.output,
  };
}

async function createSessions(useWebgpu: boolean): Promise<Sessions> {
  if (!detBytes || !recBytes) throw new Error('인식 모델이 준비되지 않았습니다.');
  if (useWebgpu && !webgpuBlocked && (await detectWebGpuSupport())) {
    try {
      const webgpuOrt = await loadWebgpuOrt();
      const options: SessionCreateOptions = {
        executionProviders: ['webgpu', 'wasm'],
        logSeverityLevel: 3,
      };
      const det = (await webgpuOrt.InferenceSession.create(
        detBytes,
        options as Parameters<typeof webgpuOrt.InferenceSession.create>[1],
      )) as unknown as InferenceSession;
      const rec = (await webgpuOrt.InferenceSession.create(
        recBytes,
        options as Parameters<typeof webgpuOrt.InferenceSession.create>[1],
      )) as unknown as InferenceSession;
      const detNames = firstNames(det);
      const recNames = firstNames(rec);
      return {
        det,
        rec,
        provider: 'webgpu',
        detInput: detNames.input,
        recInput: recNames.input,
        detOutput: detNames.output,
        recOutput: recNames.output,
      };
    } catch (error) {
      // WebGPU 세션 준비 실패 → 이 Worker 는 WASM 고정으로 폴백
      webgpuBlocked = true;
      console.warn('[paddleOcrWorker] WebGPU 세션 준비 실패 → WASM으로 폴백합니다.', error);
    }
  }
  return createWasmSessions();
}

function postProgress(id: number, stage: 'det' | 'rec', percent: number): void {
  scope.postMessage({ type: 'progress', id, stage, percent });
}

function postOk<T>(id: number, value: T): void {
  scope.postMessage({ type: 'result', id, ok: true, value });
}

function postError(id: number, error: unknown): void {
  const name = (error as { name?: string } | null)?.name ?? 'Error';
  const message =
    error instanceof Error && error.message ? error.message : String(error ?? '알 수 없는 오류');
  scope.postMessage({ type: 'result', id, ok: false, error: { name, message } });
}

/* ─────────────────────────── 요청 처리 ─────────────────────────── */

const cancelledIds = new Set<number>();

async function handleInit(req: PaddleInitRequest): Promise<PaddleInitResult> {
  const started = performance.now();
  dict = req.dict;
  detBytes = new Uint8Array(req.det);
  recBytes = new Uint8Array(req.rec);
  webgpuBlocked = false;
  sessions = await createSessions(req.useWebgpu);
  return { provider: sessions.provider, initMs: Math.round(performance.now() - started) };
}

async function runPipeline(
  active: Sessions,
  id: number,
  image: RgbaImage,
  hangulRules: boolean,
): Promise<PaddleRecognizeResult> {
  const started = performance.now();
  const ort = active.provider === 'webgpu' ? await loadWebgpuOrt() : await loadWasmOrt();

  // ① 검출 전처리 → 추론
  const preStart = performance.now();
  const detInput = buildDetInput(image);
  const preprocessMs = performance.now() - preStart;
  const detTensor = new ort.Tensor('float32', detInput.data, [
    1,
    3,
    detInput.height,
    detInput.width,
  ]);
  const detStart = performance.now();
  const detOutputs = (await active.det.run({ [active.detInput]: detTensor })) as Record<
    string,
    OnnxValue
  >;
  const detMs = performance.now() - detStart;
  const detTensorOut = detOutputs[active.detOutput] ?? detOutputs[Object.keys(detOutputs)[0]];
  if (!detTensorOut) throw new Error('텍스트 위치 결과를 읽지 못했습니다.');
  const detDims = Array.from(detTensorOut.dims ?? []);
  const mapH = detDims.length >= 4 ? Number(detDims[2]) : 0;
  const mapW = detDims.length >= 4 ? Number(detDims[3]) : 0;
  const detData = detTensorOut.data as Float32Array;
  if (!(detData instanceof Float32Array) || mapH < 8 || mapW < 8) {
    throw new Error('텍스트 위치 결과 형식을 해석하지 못했습니다.');
  }
  const postStart = performance.now();
  const quads = dbPostprocess(detData, mapW, mapH, image.width, image.height);
  const postprocessMs = performance.now() - postStart;
  postProgress(id, 'det', 15);

  // ② 읽기 순서 정렬 — 검출 상자를 줄 단위로 먼저 정렬한 뒤 그 순서대로 인식한다
  const entries = sortLinesReadingOrder(
    quads.map((quad: DetQuad) => ({ quad, bbox: quadToBBox(quad) })),
  );
  const lines: TextLineBox[] = [];
  const recStart = performance.now();
  for (let index = 0; index < entries.length; index += 1) {
    if (cancelledIds.has(id)) throw createAbortError('작업이 취소되었습니다.');
    const entry = entries[index];
    const crop = cropQuad(image, entry.quad);
    if (crop) {
      const input = buildRecInput(crop);
      const recTensor = new ort.Tensor('float32', input.data, [1, 3, input.height, input.width]);
      const recOutputs = (await active.rec.run({ [active.recInput]: recTensor })) as Record<
        string,
        OnnxValue
      >;
      const recTensorOut =
        recOutputs[active.recOutput] ?? recOutputs[Object.keys(recOutputs)[0]];
      if (recTensorOut) {
        const dims = Array.from(recTensorOut.dims ?? []);
        const data = recTensorOut.data as Float32Array;
        let timesteps = 0;
        let classes = 0;
        if (dims.length === 3) {
          timesteps = Number(dims[1]);
          classes = Number(dims[2]);
        } else if (dims.length === 2) {
          timesteps = Number(dims[0]);
          classes = Number(dims[1]);
        }
        if (
          data instanceof Float32Array &&
          timesteps > 0 &&
          classes > 0 &&
          data.length >= timesteps * classes
        ) {
          const decoded = decodeCtc(data, timesteps, classes, dict);
          const text = polishOcrText(decoded.text, hangulRules);
          if (text && decoded.confidence >= CTC_DROP_SCORE) {
            lines.push({
              text,
              bbox: entry.bbox,
              confidence: Math.round(decoded.confidence * 1000) / 1000,
            });
          }
        }
      }
    }
    postProgress(id, 'rec', 15 + Math.round((85 * (index + 1)) / Math.max(entries.length, 1)));
  }
  const recMs = performance.now() - recStart;
  const totalMs = performance.now() - started;
  return {
    lines,
    width: image.width,
    height: image.height,
    provider: active.provider,
    detected: quads.length,
    timings: {
      preprocessMs: Math.round(preprocessMs),
      detMs: Math.round(detMs),
      recMs: Math.round(recMs),
      postprocessMs: Math.round(postprocessMs),
      totalMs: Math.round(totalMs),
    },
  };
}

async function handleRecognize(req: PaddleRecognizeRequest): Promise<PaddleRecognizeResult> {
  if (!sessions) throw new Error('인식 도구가 아직 준비되지 않았습니다.');
  const image: RgbaImage = {
    rgba: new Uint8ClampedArray(req.rgba),
    width: req.width,
    height: req.height,
  };
  const active = sessions;
  try {
    return await runPipeline(active, req.id, image, req.hangulRules);
  } catch (error) {
    // WebGPU 추론 중 연산자 미지원 · 초기화 오류 → WASM 세션으로 다시 만들고 한 번만 재시도
    if (active.provider === 'webgpu' && !isAbortError(error)) {
      console.warn(
        '[paddleOcrWorker] WebGPU 추론 실패 → WASM으로 폴백해 다시 실행합니다.',
        error,
      );
      webgpuBlocked = true;
      sessions = await createWasmSessions();
      return runPipeline(sessions, req.id, image, req.hangulRules);
    }
    throw error;
  }
}

/* ─────────────────────────── 요청 큐 (직렬 실행) ─────────────────────────── */

let queue: Promise<void> = Promise.resolve();

function enqueueRequest(request: PaddleWorkerRequest): void {
  if (request.type === 'cancel') {
    cancelledIds.add(request.id);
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
      if (req.type === 'init') {
        const result = await handleInit(req);
        postOk(req.id, result);
      } else if (req.type === 'recognize') {
        const result = await handleRecognize(req);
        postOk(req.id, result);
      }
    } catch (error) {
      if (!isAbortError(error)) {
        console.warn(`[paddleOcrWorker] ${req.type} 실패`, error);
      }
      postError(req.id, error);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
}

scope.onmessage = (event: MessageEvent<PaddleWorkerRequest>) => {
  const request = event.data;
  if (!request || typeof request !== 'object' || typeof request.id !== 'number') return;
  enqueueRequest(request);
};
