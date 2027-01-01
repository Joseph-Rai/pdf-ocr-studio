/**
 * 무료 AI 로컬 텍스트 인식(PP-OCRv5) 모델 메타데이터.
 *
 * - 모든 모델은 Apache-2.0 라이선스의 공개 ONNX 를 커밋 고정(rev) Hugging Face 주소에서 내려받는다.
 *   (앱 번들 · 서버에 모델 파일을 넣지 않는다)
 * - 검출(det)은 모든 언어가 공유하고, 인식(rec)은 언어 그룹마다 하나씩 필요하다.
 * - 내려받은 파일은 Cache API(`pdf-ocr-paddle-v1`)에 보관하며, SHA-256 으로 무결성을 확인한다.
 * - 문자 사전(dict)은 모델의 출력 클래스 순서를 그대로 옮긴 것이므로 앱 코드에 포함한다
 *   (`paddleDicts/*.ts` — 필요한 그룹만 지연 로딩).
 */

/** 무료 AI 인식이 나누는 언어 그룹 — 그룹마다 인식 모델 하나를 쓴다. */
export type PaddleOcrGroup = 'ko' | 'en' | 'latin' | 'cjk' | 'eslav' | 'vi';

export interface PaddleModelSpec {
  url: string;
  sha256: string;
  sizeBytes: number;
}

/** Cache API 저장소 이름 — 무료 AI 인식 모델 전용(스캔 보정 모델 `pdf-ocr-models-v1` 과 분리) */
export const PADDLE_OCR_CACHE = 'pdf-ocr-paddle-v1';

/** 텍스트 검출 — PP-OCRv5 mobile det (Apache-2.0 · PaddlePaddle/PP-OCRv5_mobile_det_onnx) */
export const PADDLE_DET_MODEL: PaddleModelSpec = {
  url: 'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d/inference.onnx',
  sha256: 'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',
  sizeBytes: 4826518,
};

/** 텍스트 인식 — 그룹별 PP-OCRv5 mobile rec */
export const PADDLE_REC_MODELS: Record<PaddleOcrGroup, PaddleModelSpec> = {
  /** 한국어 + 영어 (PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx · 13.4MB) */
  ko: {
    url: 'https://huggingface.co/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/resolve/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.onnx',
    sha256: '92f0b7785e64fc9090106a241cf4c1eb97472824558272751b88a2a4476d3a08',
    sizeBytes: 13418787,
  },
  /** 영어 전용 (PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx · 7.8MB) */
  en: {
    url: 'https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx/resolve/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b/inference.onnx',
    sha256: 'b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f',
    sizeBytes: 7848423,
  },
  /** 라틴 문자 32개 언어 + 영어 (PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx · 8.0MB) */
  latin: {
    url: 'https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx/resolve/89d3a50e2c27e2e7cceeab0e944c25c807d5db4f/inference.onnx',
    sha256: '7888113072263cb471b93f66dd5e2ad70548dc526fa1ace760d0d973dd121498',
    sizeBytes: 8042023,
  },
  /** 중국어(간체·번체) + 일본어 + 영어 + 병음 (PaddlePaddle/PP-OCRv5_mobile_rec_onnx · 16.5MB) */
  cjk: {
    url: 'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/resolve/ed152b8b495f84de93cda5709d768548a9127622/inference.onnx',
    sha256: 'da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092',
    sizeBytes: 16534782,
  },
  /** 러시아어 · 불가리아어 · 우크라이나어 · 벨라루스어 + 영어 (PaddlePaddle/eslav_PP-OCRv5_mobile_rec_onnx · 7.9MB) */
  eslav: {
    url: 'https://huggingface.co/PaddlePaddle/eslav_PP-OCRv5_mobile_rec_onnx/resolve/9a32171fc5718746875e1a261818884517975013/inference.onnx',
    sha256: 'b3018ef2b09a0250b6e0c8e871c927098363e5fd4df890cc68e8358eb0aaf1bd',
    sizeBytes: 7887627,
  },
  /** 베트남어 + 영어 — latin_PP-OCRv5_mobile_rec 을 베트남어 성조까지 읽도록 미세조정한 Apache-2.0 ONNX
   *  (dekthedev/PP-OCRv5-mobile-rec-vi-synth-RK3588 · 8.1MB) */
  vi: {
    url: 'https://huggingface.co/dekthedev/PP-OCRv5-mobile-rec-vi-synth-RK3588/resolve/6bf8e49a3e20eefc3b1f719b49038d22cba57706/ppocrv5_vi_rec.onnx',
    sha256: '7b024adc9b764447ed81704bf845c84ceb493bdf69b2f0053af2d29c184b84a3',
    sizeBytes: 8068048,
  },
};

/** 검출 + 인식 모델을 합친 대략적인 첫 다운로드 크기(바이트) — 안내 문구 · 검증용 */
export function paddleOcrDownloadBytes(group: PaddleOcrGroup): number {
  return PADDLE_DET_MODEL.sizeBytes + PADDLE_REC_MODELS[group].sizeBytes;
}

/**
 * 그룹의 문자 사전을 지연 로딩한다 — 한 줄에 한 글자(마지막에 모델이 쓰는 공백 클래스는 포함하지 않음).
 * 모델 출력 클래스: 0 = 공백(blank), 1..N = 사전 글자, N+1 = 스페이스.
 */
export async function loadPaddleDict(group: PaddleOcrGroup): Promise<string[]> {
  let text: string;
  switch (group) {
    case 'ko':
      text = (await import('./paddleDicts/ko')).default;
      break;
    case 'en':
      text = (await import('./paddleDicts/en')).default;
      break;
    case 'latin':
      text = (await import('./paddleDicts/latin')).default;
      break;
    case 'cjk':
      text = (await import('./paddleDicts/cjk')).default;
      break;
    case 'eslav':
      text = (await import('./paddleDicts/eslav')).default;
      break;
    case 'vi':
      text = (await import('./paddleDicts/vi')).default;
      break;
  }
  return text.split('\n');
}
