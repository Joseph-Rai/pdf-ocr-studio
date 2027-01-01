import { PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { OcrPageResult } from '../store/usePdfWorkflowStore';
import { toArrayBuffer } from './download';

export interface ImageToPdfOptions {
  paper: 'a4' | 'letter' | 'original';
  orientation: 'portrait' | 'landscape' | 'auto';
  margin: 'none' | 'narrow' | 'normal';
}

export interface BuildPdfInput {
  /** 합칠 이미지 (화면에 보이는 순서 그대로) */
  items: Array<{ id: string; file: File }>;
  options: ImageToPdfOptions;
  /** OCR 로 인식한 텍스트(있으면 투명 텍스트 레이어로 얹는다) */
  ocrPages?: OcrPageResult[];
  /** 한글 텍스트 레이어용 폰트 바이트 (OCR 사용 시에만 지연 로딩해 넘긴다) */
  fontBytes?: ArrayBuffer;
}

export interface BuildPdfOutput {
  blob: Blob;
  pageCount: number;
  bytes: number;
}

const PAPER_SIZES = {
  a4: [595.28, 841.89],
  letter: [612, 792],
} as const;

const MARGINS = {
  none: 0,
  narrow: 18,
  normal: 36,
} as const;

/** 96 DPI 이미지 픽셀을 PDF 포인트(72 DPI)로 바꾸는 비율 */
const PX_TO_PT = 72 / 96;

/** OCR 시에만 지연 로딩하는 한글 서브셋 폰트 URL */
export async function loadOcrFont(): Promise<ArrayBuffer> {
  const { default: fontUrl } = await import('../assets/fonts/NotoSansKR-subset.ttf?url');
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error('한글 텍스트 레이어용 폰트를 불러오지 못했습니다.');
  return response.arrayBuffer();
}

/** 브라우저에서 여러 이미지를 순서대로 하나의 PDF 로 만든다. (pdf-lib, 서버 업로드 없음) */
export async function buildPdfFromImages(input: BuildPdfInput): Promise<BuildPdfOutput> {
  const { items, options, ocrPages = [], fontBytes } = input;
  const pdf = await PDFDocument.create();
  pdf.setTitle('Oxstone PDF OCR');
  pdf.setProducer('Oxstone PDF OCR (browser, pdf-lib)');
  pdf.setCreator('Oxstone PDF OCR');
  pdf.setCreationDate(new Date());

  let ocrFont: PDFFont | null = null;
  if (fontBytes && ocrPages.length > 0) {
    pdf.registerFontkit(fontkit);
    ocrFont = await pdf.embedFont(fontBytes, { subset: true });
  }

  for (const item of items) {
    const image = await embedImage(pdf, item.file);
    const imgW = image.width;
    const imgH = image.height;
    const margin = MARGINS[options.margin];

    let pageW: number;
    let pageH: number;
    if (options.paper === 'original') {
      // 원본 비율: 페이지 크기가 이미지 크기(96 DPI 기준)를 그대로 따른다.
      pageW = imgW * PX_TO_PT;
      pageH = imgH * PX_TO_PT;
    } else {
      const [shortSide, longSide] = PAPER_SIZES[options.paper];
      const landscape =
        options.orientation === 'landscape' || (options.orientation === 'auto' && imgW > imgH);
      pageW = landscape ? longSide : shortSide;
      pageH = landscape ? shortSide : longSide;
    }

    const page = pdf.addPage([pageW, pageH]);
    const boxW = Math.max(pageW - margin * 2, 1);
    const boxH = Math.max(pageH - margin * 2, 1);
    const scale = Math.min(boxW / imgW, boxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = margin + (boxW - drawW) / 2;
    const drawY = margin + (boxH - drawH) / 2;

    page.drawImage(image, { x: drawX, y: drawY, width: drawW, height: drawH });

    if (ocrFont) {
      const ocr = ocrPages.find((entry) => entry.fileId === item.id);
      if (ocr) {
        drawInvisibleTextLayer(page, ocrFont, ocr, { drawX, drawY, drawW, drawH, imgW, imgH });
      }
    }
  }

  const saved = await pdf.save();
  return {
    blob: new Blob([toArrayBuffer(saved)], { type: 'application/pdf' }),
    pageCount: pdf.getPageCount(),
    bytes: saved.byteLength,
  };
}

async function embedImage(pdf: PDFDocument, file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.type.toLowerCase();
  if (type === 'image/png') return pdf.embedPng(bytes);
  if (type === 'image/jpeg' || type === 'image/jpg') return pdf.embedJpg(bytes);
  // WEBP · GIF · BMP 등은 캔버스로 PNG 변환 후 임베드한다.
  const pngBytes = await convertImageToPng(file);
  return pdf.embedPng(pngBytes);
}

async function convertImageToPng(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`이미지를 불러올 수 없습니다: ${file.name}`));
      element.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이미지를 변환할 캔버스를 만들 수 없습니다.');
    ctx.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (created) => (created ? resolve(created) : reject(new Error('이미지를 PNG로 변환하지 못했습니다.'))),
        'image/png',
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface DrawBox {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  imgW: number;
  imgH: number;
}

/**
 * Vision API 의 단어별 Bounding Box 를 PDF 좌표로 옮겨 투명(opacity 0) 텍스트를 얹는다.
 * 화면에는 원본 이미지만 보이고, PDF 뷰어의 검색 · 복사에서 텍스트가 잡힌다.
 */
function drawInvisibleTextLayer(page: PDFPage, font: PDFFont, ocr: OcrPageResult, box: DrawBox): void {
  const sx = box.drawW / box.imgW;
  const sy = box.drawH / box.imgH;
  const supported = new Set(font.getCharacterSet());

  for (const line of ocr.lines) {
    const text = sanitizeForFont(line.text.trim(), supported);
    if (!text) continue;
    const { x, y, width, height } = line.bbox;
    const boxPx = height * sy;
    if (boxPx < 1.5) continue;

    // 편집기에서 A−·A+ 로 글씨를 키우거나 줄이면 박스 높이(`bbox.height`) 자체가 바뀌고,
    // 편집기 글씨도 그 높이 하나로 정해진다 — 여기서도 같은 높이만으로 투명 텍스트 크기를 정한다.
    // (`line.fontScale` 은 표시용 비율일 뿐이라 또 곱하지 않는다 — 곱하면 제곱으로 폭주한다)
    let fontSize = boxPx * 0.86;
    try {
      const naturalWidth = font.widthOfTextAtSize(text, fontSize);
      const targetWidth = width * sx;
      if (naturalWidth > targetWidth && naturalWidth > 0) {
        fontSize = Math.max(1, fontSize * (targetWidth / naturalWidth));
      }
      const tx = box.drawX + x * sx;
      const top = box.drawY + box.drawH - y * sy;
      const ty = top - boxPx * 0.9;
      page.drawText(text, { x: tx, y: ty, size: fontSize, font, opacity: 0 });
    } catch {
      // 인코딩할 수 없는 글자는 건너뛰고 나머지 텍스트 레이어를 계속 만든다.
    }
  }
}

function sanitizeForFont(text: string, supported: Set<number>): string {
  let out = '';
  for (const char of text) {
    const codePoint = char.codePointAt(0);
    if (codePoint !== undefined && supported.has(codePoint)) out += char;
  }
  return out;
}
