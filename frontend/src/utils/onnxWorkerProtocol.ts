/**
 * ONNX Web Worker 메시지 프로토콜 (메인 스레드 ↔ `workers/onnxWorker.ts`).
 *
 * - 요청은 `id` 로 짝지어지고, 무거운 작업은 모두 Worker 안에서 **직렬** 실행된다(단일 큐).
 * - 대용량 픽셀 버퍼(RGBA · 마스크 · 추론 출력)는 **Transferable(ArrayBuffer)** 로 주고받아
 *   복사 오버헤드 없이 소유권만 넘긴다.
 * - 진행률은 요청과 같은 `id` 의 `progress` 메시지로 흘러간다(phase: downloading → initializing → running → ready).
 */

import type { ModelProgress } from './modelLoader';
import type { OnnxModelId, OnnxProvider } from './onnxModels';
import type { DocAlignerHeatmapResult } from './onnxMath';

/** 모델 세션 로드 요청 — Cache API 확인 · CDN 다운로드 · RAM 세션 컴파일 */
export interface WorkerLoadRequest {
  type: 'load';
  id: number;
  model: OnnxModelId;
}

/** 진행 중인 요청 취소(다운로드 AbortSignal 연결) */
export interface WorkerCancelRequest {
  type: 'cancel';
  id: number;
}

/** LaMa 패치 인페인팅 — 전체 RGBA + 마스크를 넘기고 결과 RGBA 를 돌려받는다 */
export interface WorkerLamaRunRequest {
  type: 'run-lama';
  id: number;
  width: number;
  height: number;
  /** width*height*4 RGBA (transfer) */
  rgba: ArrayBuffer;
  /** width*height 0/1 마스크 (transfer) */
  mask: ArrayBuffer;
}

/** UVDoc 곡면 펴기 — 전체 RGBA 를 넘기고 펴진 RGBA(정규화 전)를 돌려받는다 */
export interface WorkerUvdocRunRequest {
  type: 'run-uvdoc';
  id: number;
  width: number;
  height: number;
  rgba: ArrayBuffer;
}

/** DocAligner 4모서리 감지 — RGBA 를 넘기고 정규화 모서리 · 신뢰도를 돌려받는다 */
export interface WorkerDocAlignerRunRequest {
  type: 'run-docaligner';
  id: number;
  width: number;
  height: number;
  rgba: ArrayBuffer;
  allowLowLightRetry: boolean;
}

export type OnnxWorkerRequest =
  | WorkerLoadRequest
  | WorkerCancelRequest
  | WorkerLamaRunRequest
  | WorkerUvdocRunRequest
  | WorkerDocAlignerRunRequest;

export interface WorkerProgressMessage {
  type: 'progress';
  id: number;
  progress: ModelProgress;
}

export interface WorkerResultOk<T = unknown> {
  type: 'result';
  id: number;
  ok: true;
  value: T;
}

export interface WorkerResultError {
  type: 'result';
  id: number;
  ok: false;
  error: { name: string; message: string };
}

export type OnnxWorkerResponse = WorkerProgressMessage | WorkerResultOk | WorkerResultError;

/** 모델 세션 로드 결과 */
export interface WorkerLoadResult {
  model: OnnxModelId;
  provider: OnnxProvider;
  /** Cache API 히트(네트워크 0)로 곧바로 초기화했는지 — 진단 · 검증용 */
  cacheHit: boolean;
}

/** LaMa 실행 결과 */
export interface WorkerLamaRunResult {
  /** width*height*4 RGBA (transfer) — 마스크 영역만 복원 · 나머지는 원본 그대로 */
  rgba: ArrayBuffer;
  provider: OnnxProvider;
  maskPixels: number;
  patch: [number, number, number, number] | null;
  inferenceMs: number;
}

/** UVDoc 실행 결과 (정규화 전 펴진 캔버스 픽셀) */
export interface WorkerUvdocRunResult {
  rgba: ArrayBuffer;
  width: number;
  height: number;
  provider: OnnxProvider;
  preprocessMs: number;
  inferenceMs: number;
  resampleMs: number;
}

/** DocAligner 실행 결과 */
export interface DocAlignerWorkerDetection extends DocAlignerHeatmapResult {
  preprocessMs: number;
  inferenceMs: number;
  postprocessMs: number;
  provider: OnnxProvider;
  frameLuminance: number;
  lowLightBoosted: boolean;
}

export interface WorkerDocAlignerRunResult {
  result: DocAlignerWorkerDetection | null;
}
