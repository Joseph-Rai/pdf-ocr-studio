/**
 * 온디바이스 AI 모델 메타데이터 · 공용 타입 (DOM · onnxruntime 의존 0).
 *
 * 같은 값을 두 곳에서 쓴다.
 *  - 메인 스레드 폴백 구현 (`lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts`)
 *  - 전용 Web Worker (`workers/onnxWorker.ts`) — 기본 실행 경로
 *
 * 모델은 앱 정적 번들 · 저장소 · 서버에 넣지 않고 커밋 고정 CDN URL 에서만 내려받는다.
 */

export type OnnxModelId = 'lama' | 'uvdoc' | 'docaligner';

/** onnxruntime-web 실행 백엔드 */
export type OnnxProvider = 'webgpu' | 'wasm';

/** `onnxruntime-web` 패키지 버전 고정 (package.json 과 동일 · jsDelivr CDN 경로에 사용) */
export const ONNX_ORT_VERSION = '1.31.1';
/** 정적 빌드에 `.wasm` 을 포함하지 않고 jsDelivr 버전 고정 CDN 에서만 받는다. */
export const ONNX_ORT_WASM_PATH = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ONNX_ORT_VERSION}/dist/`;

export interface OnnxModelSpec {
  id: OnnxModelId;
  url: string;
  sha256: string;
  sizeBytes: number;
}

export const ONNX_MODEL_SPECS: Record<OnnxModelId, OnnxModelSpec> = {
  /** LaMa(양자화 int4/int8) — 손가락 지우기 패치 인페인팅 (Apache-2.0 · 36,931,151 B) */
  lama: {
    id: 'lama',
    url: 'https://huggingface.co/othytenk/lama-int4-int8/resolve/b52ebb642126086fe3da1524a3b1d7629ae4c6a9/lama_int4_int8_r4.onnx',
    sha256: '4e3b78a253eb4abf21896811c928ffa91214b916e5d6ced24cecdd7999b4aaa1',
    sizeBytes: 36931151,
  },
  /** UVDoc — 곡면 펴기 (Apache-2.0 · 31,682,817 B) */
  uvdoc: {
    id: 'uvdoc',
    url: 'https://huggingface.co/kittypdf/UVDoc-ONNX/resolve/42582ad9999324065899ab53787012784a5d4f26/uvdoc-grid-v1.onnx',
    sha256: 'a3b1cbf9ca5216c39cd53cb63af8fbe91414e74d0f0adb1a6f1ba38f56979ae6',
    sizeBytes: 31682817,
  },
  /** DocAligner lcnet100 — 문서 4모서리 감지 (Apache-2.0 · 4,767,987 B) */
  docaligner: {
    id: 'docaligner',
    url: 'https://huggingface.co/kittypdf/DocAligner-ONNX/resolve/b5bcc39f281246b5a62ee671bb262b82f7f00328/docaligner-lcnet100.onnx',
    sha256: 'f4117b786e3a18470f3865c93f3c2bd69d9b998edd60f385574a5c665e79594e',
    sizeBytes: 4767987,
  },
};
