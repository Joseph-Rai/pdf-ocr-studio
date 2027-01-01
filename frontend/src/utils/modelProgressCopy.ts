/**
 * AI 보정 준비 진행률의 화면 문구 — 캐시 히트(네트워크 0 · 초기화만)와 첫 다운로드를 구분한다.
 *
 * 화면에 나가는 문구이므로 기술 용어(ONNX · WASM · WebGPU · Worker · UVDoc · LaMa · 모델 등)를
 * 쓰지 않고 동작 이름(`지우기 도구` · `곡면 펴기` · `스캔 가이드`)만 쓴다.
 */

import i18n from '../i18n';
import type { ModelLoadPhase } from './modelLoader';
import type { OnnxModelId } from './onnxModels';

const THING_KEY: Record<OnnxModelId, string> = {
  lama: 'model.thing.lama',
  uvdoc: 'model.thing.uvdoc',
  docaligner: 'model.thing.docaligner',
};

/**
 * 진행 단계별 제목 문구.
 * - `checking`(준비 시작) · `downloading`/`verifying`/`caching`(첫 다운로드) · `initializing`(캐시에서 불러와 초기화)
 *   · `running`(실제 추론) · `ready`
 */
export function modelProgressLabel(model: OnnxModelId | undefined, phase: ModelLoadPhase): string {
  const thing = i18n.t(model ? THING_KEY[model] : 'model.thing.generic');
  switch (phase) {
    case 'checking':
      return i18n.t('model.labelPreparing', { 0: thing });
    case 'downloading':
    case 'verifying':
    case 'caching':
      return i18n.t('model.labelFirstPreparing');
    case 'initializing':
      return i18n.t('model.labelLoading', { 0: thing });
    case 'running':
      return model === 'lama'
        ? i18n.t('model.labelErasingFinger')
        : model === 'uvdoc'
          ? i18n.t('model.labelFlattening')
          : i18n.t('model.labelChecking', { 0: thing });
    case 'ready':
    default:
      return i18n.t('model.labelReady', { 0: thing });
  }
}
