import type { OcrLine } from './ocr';

/**
 * 인식된 텍스트를 이용자가 직접 고쳤을 때 Searchable PDF 의 투명 텍스트 레이어(`ocr.lines`)를
 * 다시 만드는 유틸.
 *
 * - Vision API 결과의 `lines` 는 **단어 단위** Bounding Box 다(`ocr.ts parseVisionResponse`).
 * - 편집 전 원문(`originalText`)의 줄들을 단어 상자에 앞에서부터 차례로 묶어 **줄 단위** 영역으로 만든다.
 * - 줄 수가 그대로면(오타 수정 등) 편집한 줄을 같은 순서의 원본 줄 영역에 1:1 로 얹어 **원래 위치를 그대로 보존**한다.
 * - 줄 수가 바뀌면 앞의 줄들은 같은 순서의 원본 줄 영역을 유지하고, 늘어난 줄은 마지막 줄 아래(본문 영역 안)에
 *   이어 붙이며, 줄어든 줄은 빈 영역으로 남긴다(위치가 달라질 수 있으니 화면에서 안내한다).
 * - PDF 좌표는 픽셀(원본 이미지 기준)이라 bbox 값을 그대로 쓴다.
 */

export interface OcrTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_LINE_HEIGHT_GUARD = 1;

function isValidBox(box: OcrLine['bbox']): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0
  );
}

function unionBoxes(boxes: OcrLine['bbox'][]): OcrTextBox | null {
  const valid = boxes.filter(isValidBox);
  if (valid.length === 0) return null;
  const left = Math.min(...valid.map((b) => b.x));
  const top = Math.min(...valid.map((b) => b.y));
  const right = Math.max(...valid.map((b) => b.x + b.width));
  const bottom = Math.max(...valid.map((b) => b.y + b.height));
  return { x: left, y: top, width: Math.max(right - left, MIN_LINE_HEIGHT_GUARD), height: Math.max(bottom - top, MIN_LINE_HEIGHT_GUARD) };
}

function stripWhitespace(value: string): string {
  return value.replace(/\s+/g, '');
}

/** 편집된 텍스트에서 실제 내용이 있는 줄만 순서대로 돌려준다(빈 줄은 제외). */
export function splitEditedLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** 화면 안내용 — 내용이 있는 줄 수. */
export function countTextLines(text: string): number {
  return splitEditedLines(text).length;
}

interface RowBox {
  box: OcrTextBox;
  /** 이미지 편집기에서 조절한 글씨 배율 — 단어 상자에 붙어 있으면 그대로 이어받는다 */
  fontScale?: number;
}

function firstFontScale(words: OcrLine[]): number | undefined {
  for (const word of words) {
    if (typeof word.fontScale === 'number' && Number.isFinite(word.fontScale) && word.fontScale > 0) {
      return word.fontScale;
    }
  }
  return undefined;
}

/**
 * 원문 줄 수와 원본 단어 상자(`lines`)를 차례로 소비해 줄 단위 Bounding Box 목록을 만든다.
 * 문자가 맞지 않아 단어가 남으면 남은 단어들을 한 덩어리(마지막 줄)로 붙인다.
 */
function groupOriginalLineBoxes(originalText: string, originalLines: OcrLine[]): RowBox[] {
  const words = originalLines.filter((line) => line.text.trim().length > 0);
  if (words.length === 0) return [];
  const textLines = splitEditedLines(originalText);
  if (textLines.length === 0) {
    const all = unionBoxes(words.map((word) => word.bbox));
    return all ? [{ box: all, fontScale: firstFontScale(words) }] : [];
  }
  const rows: RowBox[] = [];
  let wordIndex = 0;
  for (const line of textLines) {
    const targetChars = stripWhitespace(line).length;
    if (targetChars === 0) continue;
    const start = wordIndex;
    let consumedChars = 0;
    while (wordIndex < words.length && consumedChars < targetChars) {
      consumedChars += stripWhitespace(words[wordIndex].text).length;
      wordIndex += 1;
    }
    if (wordIndex === start) continue;
    const slice = words.slice(start, wordIndex);
    const box = unionBoxes(slice.map((word) => word.bbox));
    if (box) rows.push({ box, fontScale: firstFontScale(slice) });
  }
  if (wordIndex < words.length) {
    const restWords = words.slice(wordIndex);
    const rest = unionBoxes(restWords.map((word) => word.bbox));
    if (rest) rows.push({ box: rest, fontScale: firstFontScale(restWords) });
  }
  return rows;
}

/**
 * 인식 원문과 단어별 상자(`lines`)를 앞에서부터 묶어 **줄 단위 상자**(`text` + 원본 `bbox`)로 돌려준다.
 * `rebuildEditedOcrLines(원문, 상자, 원문, ...)` 와 같은 묶음 규칙을 쓰므로, 이미지 위 편집기에서
 * 보여 주는 박스가 저장 후 PDF 텍스트 레이어의 줄 영역과 1:1 로 같다.
 */
export function buildLineBoxes(
  originalText: string,
  originalLines: OcrLine[],
  width: number,
  height: number,
): OcrLine[] {
  return rebuildEditedOcrLines(originalText, originalLines, originalText, width, height);
}

/**
 * 이미지 위 편집기에서 고친 줄 텍스트를 원본 줄 `bbox` 그대로 유지한 `lines` 로 만든다.
 * 비운 줄은 빼고, 남은 줄은 각자 원래 박스 위치를 그대로 쓴다 — 줄 위치가 밀리지 않는다.
 */
export function buildEditedLineBoxes(boxes: OcrLine[], values: string[]): OcrLine[] {
  const lines: OcrLine[] = [];
  for (let index = 0; index < boxes.length; index += 1) {
    const text = (values[index] ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    lines.push({ text, bbox: { ...boxes[index].bbox } });
  }
  return lines;
}

/** 원본 상자들이 없을 때(또는 크기가 0일 때) 쓰는 본문 영역 — 페이지 가장자리 6% 여백. */
function fallbackContentBox(width: number, height: number): OcrTextBox {
  const pageW = width > 0 ? width : 1000;
  const pageH = height > 0 ? height : 1414;
  const marginX = pageW * 0.06;
  const marginY = pageH * 0.06;
  return {
    x: marginX,
    y: marginY,
    width: Math.max(pageW - marginX * 2, 1),
    height: Math.max(pageH - marginY * 2, 1),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/**
 * 편집한 텍스트로 Searchable PDF 용 투명 텍스트 레이어(`lines`)를 다시 만든다.
 * 줄 수가 같으면 원본 줄 영역(bbox)을 그대로 보존한다.
 */
export function rebuildEditedOcrLines(
  originalText: string,
  originalLines: OcrLine[],
  editedText: string,
  width: number,
  height: number,
): OcrLine[] {
  const editedLines = splitEditedLines(editedText);
  if (editedLines.length === 0) return [];

  const rowGroups = groupOriginalLineBoxes(originalText, originalLines);
  const rowBoxes = rowGroups.map((group) => group.box);
  const pageWidth = width > 0 ? width : 1000;
  const pageHeight = height > 0 ? height : 1414;

  // 원본 줄 영역이 하나도 없으면 페이지 본문 영역에 균등 배치한다.
  if (rowBoxes.length === 0) {
    const content = fallbackContentBox(pageWidth, pageHeight);
    const rowHeight = content.height / editedLines.length;
    return editedLines.map((line, index) => ({
      text: line,
      bbox: {
        x: content.x,
        y: content.y + index * rowHeight,
        width: content.width,
        height: Math.max(Math.min(rowHeight * 0.86, 96), MIN_LINE_HEIGHT_GUARD),
      },
    }));
  }

  const result: OcrLine[] = [];
  const sharedCount = Math.min(editedLines.length, rowBoxes.length);
  for (let index = 0; index < sharedCount; index += 1) {
    const line: OcrLine = { text: editedLines[index], bbox: { ...rowBoxes[index] } };
    const fontScale = rowGroups[index]?.fontScale;
    // 자동 크기(1)는 값 없이 둔다 — 예전 저장 결과와 같은 모양을 유지한다.
    if (typeof fontScale === 'number' && Math.abs(fontScale - 1) > 0.0001) line.fontScale = fontScale;
    result.push(line);
  }

  // 줄이 늘어난 경우 — 마지막 원본 줄 아래에 이어 붙이되 페이지 밖으로 너무 넘치지 않게 맞춘다.
  const extraCount = editedLines.length - sharedCount;
  if (extraCount > 0) {
    const content = unionBoxes(rowBoxes) ?? fallbackContentBox(pageWidth, pageHeight);
    const last = rowBoxes[rowBoxes.length - 1];
    const typicalHeight = median(rowBoxes.map((row) => row.height)) || last.height || pageHeight * 0.04;
    const gap = typicalHeight * 0.25;
    const startY = last.y + last.height + gap;
    const pageBottom = Math.max(pageHeight - pageHeight * 0.03, startY + typicalHeight);
    const available = Math.max(pageBottom - startY, typicalHeight * extraCount);
    const slotHeight = available / extraCount;
    for (let index = 0; index < extraCount; index += 1) {
      const y = startY + index * slotHeight;
      result.push({
        text: editedLines[sharedCount + index],
        bbox: {
          x: Math.min(last.x, content.x),
          y,
          width: Math.max(last.width, content.x + content.width - Math.min(last.x, content.x)),
          height: Math.max(Math.min(slotHeight * 0.86, typicalHeight), MIN_LINE_HEIGHT_GUARD),
        },
      });
    }
  }

  return result;
}
