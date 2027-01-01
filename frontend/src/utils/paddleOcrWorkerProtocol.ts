/**
 * 무료 AI 로컬 텍스트 인식(PP-OCRv5) 전용 Worker 메시지 프로토콜.
 *
 * - `init`: 검출 · 인식 모델 바이트(Transferable)와 문자 사전을 넘겨 세션을 준비한다.
 * - `recognize`: 원본 이미지 RGBA(Transferable)를 넘기고 줄별 텍스트 · 좌표 · 신뢰도를 돌려받는다.
 * - 진행률(`progress`)은 같은 `id` 로 `det`(검출) → `rec`(줄별 인식) 단계 퍼센트를 흘린다.
 */

import type { OnnxProvider } from './onnxModels';
import type { TextLineBox } from './paddleOcrCore';

export interface PaddleInitRequest {
  type: 'init';
  id: number;
  /** 검출 모델 ONNX 바이트 (transfer) */
  det: ArrayBuffer;
  /** 인식 모델 ONNX 바이트 (transfer) */
  rec: ArrayBuffer;
  /** 문자 사전 — 한 줄에 한 글자 */
  dict: string[];
  /** 데스크톱 Chromium 에서만 true — 실패하면 Worker 가 WASM 으로 폴백한다 */
  useWebgpu: boolean;
}

export interface PaddleRecognizeRequest {
  type: 'recognize';
  id: number;
  width: number;
  height: number;
  /** width*height*4 RGBA (transfer) */
  rgba: ArrayBuffer;
  /** 한국어식 문장부호 공백 후처리 사용 여부 */
  hangulRules: boolean;
}

export interface PaddleCancelRequest {
  type: 'cancel';
  id: number;
}

export type PaddleWorkerRequest =
  | PaddleInitRequest
  | PaddleRecognizeRequest
  | PaddleCancelRequest;

export interface PaddleProgressMessage {
  type: 'progress';
  id: number;
  stage: 'det' | 'rec';
  percent: number;
}

export interface PaddleResultOk<T = unknown> {
  type: 'result';
  id: number;
  ok: true;
  value: T;
}

export interface PaddleResultError {
  type: 'result';
  id: number;
  ok: false;
  error: { name: string; message: string };
}

export type PaddleWorkerResponse = PaddleProgressMessage | PaddleResultOk | PaddleResultError;

export interface PaddleInitResult {
  provider: OnnxProvider;
  initMs: number;
}

export interface PaddleRecognizeTimings {
  preprocessMs: number;
  detMs: number;
  recMs: number;
  postprocessMs: number;
  totalMs: number;
}

export interface PaddleRecognizeResult {
  lines: TextLineBox[];
  width: number;
  height: number;
  provider: OnnxProvider;
  /** 검출된 원본 줄 상자 수(신뢰도로 버린 줄 포함) */
  detected: number;
  timings: PaddleRecognizeTimings;
}
