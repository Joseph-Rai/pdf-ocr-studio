/**
 * AI 보정 준비 진행률의 화면 문구 — 캐시 히트(네트워크 0 · 초기화만)와 첫 다운로드를 구분한다.
 *
 * 화면에 나가는 문구이므로 기술 용어(ONNX · WASM · WebGPU · Worker · UVDoc · LaMa · 모델 등)를
 * 쓰지 않고 동작 이름(`지우기 도구` · `곡면 펴기` · `스캔 가이드`)만 쓴다.
 */

import type { ModelLoadPhase } from './modelLoader';
import type { OnnxModelId } from './onnxModels';

const THING_LABEL: Record<OnnxModelId, string> = {
  lama: '지우기 도구',
  uvdoc: '곡면 펴기',
  docaligner: '스캔 가이드',
};

/**
 * 진행 단계별 제목 문구.
 * - `checking`(준비 시작) · `downloading`/`verifying`/`caching`(첫 다운로드) · `initializing`(캐시에서 불러와 초기화)
 *   · `running`(실제 추론) · `ready`
 */
export function modelProgressLabel(model: OnnxModelId | undefined, phase: ModelLoadPhase): string {
  const thing = model ? THING_LABEL[model] : '보정 기능';
  switch (phase) {
    case 'checking':
      return `${thing} 준비 중…`;
    case 'downloading':
    case 'verifying':
    case 'caching':
      return '처음 준비 중…';
    case 'initializing':
      return `${thing} 불러오는 중…`;
    case 'running':
      return model === 'lama' ? '손가락을 지우는 중…' : model === 'uvdoc' ? '곡면을 펴는 중…' : `${thing} 확인 중…`;
    case 'ready':
    default:
      return `${thing} 준비 완료`;
  }
}
