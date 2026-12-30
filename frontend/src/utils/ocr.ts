import type { OcrLanguage, OcrPageResult } from '../store/usePdfWorkflowStore';
import { TaskHttpError, type QueuedPostTask } from './taskQueue';

export interface OcrLine {
  text: string;
  /** Vision API 원본 이미지(픽셀) 기준 Bounding Box */
  bbox: { x: number; y: number; width: number; height: number };
}

export interface OcrInputFile {
  id: string;
  file: File;
  width?: number;
  height?: number;
}

/**
 * 선택한 언어별 `imageContext.languageHints` 값.
 * `auto` 는 키가 없다 — 요청 본문에 `imageContext` 자체를 넣지 않아 Vision 이 언어를 스스로 판별한다.
 */
const LANGUAGE_HINTS: Record<Exclude<OcrLanguage, 'auto'>, string[]> = {
  'ko+en': ['ko', 'en'],
  ko: ['ko'],
  en: ['en'],
  ja: ['ja'],
};

/** `auto` 면 빈 객체(→ 요청에 `imageContext` 미포함), 아니면 힌트만 담은 `imageContext` 를 돌려준다. */
function languageContext(language: OcrLanguage): { imageContext?: { languageHints: string[] } } {
  if (language === 'auto') return {};
  return { imageContext: { languageHints: LANGUAGE_HINTS[language] } };
}

export const VISION_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
/** 텍스트 인식 요청 1건의 제한 시간 (30초) */
export const OCR_REQUEST_TIMEOUT_MS = 30_000;
/** 동시에 처리할 최대 텍스트 인식 요청 수 (슬라이딩 윈도우) */
export const OCR_MAX_CONCURRENCY = 5;

interface VisionVertex {
  x?: number;
  y?: number;
}

interface VisionWord {
  boundingBox?: { vertices?: VisionVertex[] };
  symbols?: Array<{ text?: string }>;
}

interface VisionResponse {
  responses?: Array<{
    fullTextAnnotation?: {
      text?: string;
      pages?: Array<{
        blocks?: Array<{
          paragraphs?: Array<{ words?: VisionWord[] }>;
        }>;
      }>;
    };
    error?: { code?: number; message?: string; status?: string };
  }>;
}

type VisionSingleResponse = NonNullable<VisionResponse['responses']>[number];

function parseVisionResponse(response: VisionSingleResponse | undefined) {
  const annotation = response?.fullTextAnnotation;
  const text = annotation?.text ?? '';
  const lines: OcrLine[] = [];

  for (const page of annotation?.pages ?? []) {
    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const word of paragraph.words ?? []) {
          const vertices = word.boundingBox?.vertices ?? [];
          if (vertices.length === 0) continue;
          const wordText = (word.symbols ?? []).map((symbol) => symbol.text ?? '').join('');
          if (!wordText.trim()) continue;
          const xs = vertices.map((v) => v.x ?? 0);
          const ys = vertices.map((v) => v.y ?? 0);
          const x = Math.min(...xs);
          const y = Math.min(...ys);
          lines.push({
            text: wordText,
            bbox: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y },
          });
        }
      }
    }
  }
  return { text, lines };
}

/** google.rpc.Code → HTTP 상태(비슷한 의미) 매핑. Vision 이 HTTP 200 안에 개별 이미지 오류를 담아 줄 때 사용한다. */
const RPC_CODE_TO_HTTP: Record<number, number> = {
  3: 400, // INVALID_ARGUMENT
  4: 504, // DEADLINE_EXCEEDED
  7: 403, // PERMISSION_DENIED
  8: 429, // RESOURCE_EXHAUSTED
  13: 500, // INTERNAL
  14: 503, // UNAVAILABLE
  16: 401, // UNAUTHENTICATED
};

function visionResponseError(response: VisionSingleResponse | undefined): TaskHttpError | null {
  const error = response?.error;
  if (!error || (!error.message && !error.status && error.code === undefined)) return null;
  const message = error.message ?? 'Google Vision API가 이미지 인식에 실패했습니다.';
  const httpStatus = typeof error.code === 'number' ? RPC_CODE_TO_HTTP[error.code] : undefined;
  const head = [httpStatus !== undefined ? `HTTP ${httpStatus}` : 'HTTP 200', error.status]
    .filter(Boolean)
    .join(' · ');
  return new TaskHttpError({
    httpStatus,
    apiStatus: error.status,
    message,
    rawMessage: `${head} — ${message}`,
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 텍스트 인식 POST 요청 1건을 변수화한 태스크 객체.
 * `key` = 파일 ID, `url` · `request`(fetch 설정) · `parseResponse` 를 그대로 TaskQueue 에 넣어
 * 슬라이딩 윈도우로 실행하고, 재시도 시에는 이 객체를 그대로 다시 투입한다.
 */
export interface OcrQueuedTask extends QueuedPostTask<OcrPageResult> {
  fileId: string;
  fileName: string;
  /** 1-based 표시 순서 */
  order?: number;
}

/**
 * 첨부 이미지 1장에 대한 텍스트 인식 POST 요청을 태스크 객체로 만든다.
 * API 키는 이 브라우저와 Google 사이에만 오가며 서버 · 저장소에 남기지 않는다.
 */
export async function createOcrTask(
  item: OcrInputFile,
  apiKey: string,
  language: OcrLanguage,
  signal?: AbortSignal,
): Promise<OcrQueuedTask> {
  if (signal?.aborted) {
    throw new DOMException('텍스트 인식이 취소되었습니다.', 'AbortError');
  }
  const base64 = await blobToBase64(item.file);
  if (signal?.aborted) {
    throw new DOMException('텍스트 인식이 취소되었습니다.', 'AbortError');
  }

  const request: Omit<RequestInit, 'signal'> = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          image: { content: base64 },
          features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
          ...languageContext(language),
        },
      ],
    }),
  };

  return {
    key: item.id,
    fileId: item.id,
    fileName: item.file.name,
    url: `${VISION_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
    request,
    timeoutMs: OCR_REQUEST_TIMEOUT_MS,
    parseResponse: (json) => {
      const data = json as VisionResponse;
      const first = data.responses?.[0];
      const responseError = visionResponseError(first);
      if (responseError) throw responseError;
      const recognized = parseVisionResponse(first);
      return {
        fileId: item.id,
        fileName: item.file.name,
        pageIndex: 1,
        text: recognized.text,
        lines: recognized.lines,
        width: item.width ?? 0,
        height: item.height ?? 0,
      };
    },
  };
}
