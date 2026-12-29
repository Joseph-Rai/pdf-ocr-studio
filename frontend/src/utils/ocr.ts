import type { OcrLanguage, OcrPageResult, WorkflowMode } from '../store/usePdfWorkflowStore';
import { renderPdfFileToImages } from './pdfToImages';

export interface OcrLine {
  text: string;
  /** Vision API 원본 이미지(픽셀) 기준 Bounding Box */
  bbox: { x: number; y: number; width: number; height: number };
}

export interface OcrInputFile {
  id: string;
  file: File;
  kind: 'image' | 'pdf';
  width?: number;
  height?: number;
}

const LANGUAGE_HINTS: Record<OcrLanguage, string[]> = {
  'ko+en': ['ko', 'en'],
  ko: ['ko'],
  en: ['en'],
  ja: ['ja'],
};

const VISION_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';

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
    error?: { message?: string };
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

/**
 * 브라우저에서 Google Cloud Vision API 로 이미지를 직접 호출해 텍스트를 인식한다.
 * API 키와 파일 내용은 이 브라우저와 Google 사이에만 오간다(서버 경유 없음).
 */
export async function recognizeImageBase64(
  base64: string,
  apiKey: string,
  language: OcrLanguage,
): Promise<{ text: string; lines: OcrLine[] }> {
  const response = await fetch(`${VISION_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          image: { content: base64 },
          features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
          imageContext: { languageHints: LANGUAGE_HINTS[language] },
        },
      ],
    }),
  });

  if (!response.ok) {
    let message = `Google Vision API 요청에 실패했습니다. (HTTP ${response.status})`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch {
      // 응답 본문이 JSON 이 아니면 기본 메시지를 사용한다.
    }
    throw new Error(message);
  }

  const json = (await response.json()) as VisionResponse;
  const first = json.responses?.[0];
  if (first?.error?.message) throw new Error(first.error.message);
  return parseVisionResponse(first);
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

export interface RunOcrOptions {
  files: OcrInputFile[];
  mode: WorkflowMode;
  apiKey: string;
  language: OcrLanguage;
  onProgress?: (message: string) => void;
}

/** 첨부된 파일 전체에 대해 OCR 을 실행한다. (이미지 → 이미지별 1건, PDF → 페이지별 1건) */
export async function runOcrOnFiles(options: RunOcrOptions): Promise<OcrPageResult[]> {
  const { files, mode, apiKey, language, onProgress } = options;
  const results: OcrPageResult[] = [];

  if (mode === 'image-to-pdf') {
    for (let i = 0; i < files.length; i += 1) {
      const item = files[i];
      onProgress?.(`이미지 ${i + 1}/${files.length} 인식 중…`);
      const base64 = await blobToBase64(item.file);
      const recognized = await recognizeImageBase64(base64, apiKey, language);
      results.push({
        fileId: item.id,
        fileName: item.file.name,
        pageIndex: 1,
        text: recognized.text,
        lines: recognized.lines,
        width: item.width ?? 0,
        height: item.height ?? 0,
      });
    }
    return results;
  }

  // PDF → Image 모드: 각 PDF 페이지를 이미지로 렌더링한 뒤 인식한다.
  for (const pdf of files) {
    onProgress?.(`${pdf.file.name} 페이지 준비 중…`);
    const pages = await renderPdfFileToImages(pdf.file, { format: 'png', scale: 1 });
    for (const page of pages) {
      onProgress?.(`${pdf.file.name} · ${page.pageIndex}/${pages.length} 페이지 인식 중…`);
      try {
        const base64 = await blobToBase64(page.blob);
        const recognized = await recognizeImageBase64(base64, apiKey, language);
        results.push({
          fileId: pdf.id,
          fileName: pdf.file.name,
          pageIndex: page.pageIndex,
          text: recognized.text,
          lines: recognized.lines,
          width: page.width,
          height: page.height,
        });
      } finally {
        URL.revokeObjectURL(page.url);
      }
    }
  }
  return results;
}
