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
  /** 이 조각이 원본 원문의 몇 번째 줄에서 나왔는지 — 한 줄이 단 간격으로 여러 조각으로 나뉠 수 있다 */
  lineIndex: number;
  /** 이 조각이 담당하는 원문 줄 텍스트 */
  text: string;
}

/**
 * 한 줄 안 인접한 두 단어 사이 가로 여백이 그 줄 단어 높이 중앙값의 이 배 이상이면
 * 2단 컬럼·표 칸 사이의 빈칸으로 보고 줄을 별도 박스로 나눈다.
 * 일반 띄어쓰기(보통 단어 높이의 0.2~0.8배)는 이 값보다 훨씬 작아 쪼개지지 않는다.
 */
export const COLUMN_GAP_RATIO = 3;

/** 줄로 묶인 단어들을 넓은 가로 빈칸(>= 3.0 × 단어 높이 중앙값) 기준으로 조각들로 나눈다 */
function splitWordsByWideGap(slice: OcrLine[]): OcrLine[][] {
  if (slice.length < 2) return [slice];
  const heights = slice
    .map((word) => word.bbox.height)
    .filter((height) => Number.isFinite(height) && height > 0);
  const medianWordH = median(heights);
  if (!(medianWordH > 0)) return [slice];
  const threshold = medianWordH * COLUMN_GAP_RATIO;
  const segments: OcrLine[][] = [];
  let current: OcrLine[] = [slice[0]];
  for (let index = 1; index < slice.length; index += 1) {
    const previous = slice[index - 1];
    const next = slice[index];
    const gap =
      isValidBox(previous.bbox) && isValidBox(next.bbox)
        ? next.bbox.x - (previous.bbox.x + previous.bbox.width)
        : 0;
    if (gap >= threshold) {
      segments.push(current);
      current = [next];
    } else {
      current.push(next);
    }
  }
  segments.push(current);
  return segments;
}

/**
 * 원문 한 줄 글자를 단어 조각들에 맞춰 나눈다.
 * 단어 글자 수 합과 원문 줄 글자 수가 같을 때만 원문을 그대로 쓰고, 어긋나면 단어 텍스트를 붙여 대신한다.
 */
function splitLineTextBySegments(line: string, slice: OcrLine[], segments: OcrLine[][]): string[] {
  const strippedLineLength = stripWhitespace(line).length;
  const sliceStripped = slice.map((word) => stripWhitespace(word.text));
  const totalWordChars = sliceStripped.reduce((sum, text) => sum + text.length, 0);
  const fallback = () => segments.map((segment) => segment.map((word) => word.text.replace(/\s+/g, ' ').trim()).join(' '));
  if (totalWordChars !== strippedLineLength) return fallback();
  const result: string[] = [];
  let rawPos = 0;
  let wordCursor = 0;
  for (const segment of segments) {
    let chars = 0;
    for (let index = 0; index < segment.length; index += 1) {
      chars += sliceStripped[wordCursor].length;
      wordCursor += 1;
    }
    let consumed = 0;
    let cursor = rawPos;
    while (cursor < line.length && consumed < chars) {
      if (!/\s/.test(line[cursor])) consumed += 1;
      cursor += 1;
    }
    result.push(line.slice(rawPos, cursor).trim());
    rawPos = cursor;
  }
  const joined = result.filter((text) => text.length > 0);
  return joined.length === segments.length ? joined : fallback();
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
    const text = words.map((word) => word.text.replace(/\s+/g, ' ').trim()).join(' ');
    return all ? [{ box: all, fontScale: firstFontScale(words), lineIndex: 0, text }] : [];
  }
  const rows: RowBox[] = [];
  let wordIndex = 0;
  for (let lineIndex = 0; lineIndex < textLines.length; lineIndex += 1) {
    const line = textLines[lineIndex];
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
    // 2단 문서처럼 한 줄에 왼쪽·오른쪽 단이 붙어 들어온 경우, 넓은 가로 빈칸 기준으로 별도 박스로 나눈다
    const segments = splitWordsByWideGap(slice);
    const segmentTexts = splitLineTextBySegments(line, slice, segments);
    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
      const segment = segments[segmentIndex];
      const box = unionBoxes(segment.map((word) => word.bbox));
      if (!box) continue;
      rows.push({
        box,
        fontScale: firstFontScale(segment),
        lineIndex,
        text: segmentTexts[segmentIndex] ?? segment.map((word) => word.text.replace(/\s+/g, ' ').trim()).join(' '),
      });
    }
  }
  if (wordIndex < words.length) {
    const restWords = words.slice(wordIndex);
    const restBoxes = splitWordsByWideGap(restWords);
    for (const segment of restBoxes) {
      const rest = unionBoxes(segment.map((word) => word.bbox));
      if (rest) {
        rows.push({
          box: rest,
          fontScale: firstFontScale(segment),
          lineIndex: textLines.length,
          text: segment.map((word) => word.text.replace(/\s+/g, ' ').trim()).join(' '),
        });
      }
    }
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
  const rows = groupOriginalLineBoxes(originalText, originalLines);
  // 상자로 묶을 원본 단어가 하나도 없으면 예전처럼 본문 영역에 줄을 고르게 배치한다.
  if (rows.length === 0) return rebuildEditedOcrLines(originalText, originalLines, originalText, width, height);
  return rows.map((row) => {
    const line: OcrLine = { text: row.text, bbox: { ...row.box } };
    // 자동 크기(1)는 값 없이 둔다 — 예전 저장 결과와 같은 모양을 유지한다.
    if (typeof row.fontScale === 'number' && Math.abs(row.fontScale - 1) > 0.0001) line.fontScale = row.fontScale;
    return line;
  });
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
  // 전체 텍스트 편집에서는 한 원문 줄이 단 간격으로 여러 조각이 됐어도 그 줄의 영역 하나(합집합)로 본다.
  // (이미지 편집기 박스는 buildLineBoxes 가 조각별로 따로 돌려준다)
  const mergedGroups: RowBox[] = [];
  for (const group of rowGroups) {
    const last = mergedGroups[mergedGroups.length - 1];
    if (last && last.lineIndex === group.lineIndex) {
      last.box = unionBoxes([last.box, group.box]) ?? last.box;
      if (last.fontScale === undefined) last.fontScale = group.fontScale;
    } else {
      mergedGroups.push({ ...group });
    }
  }
  const rowBoxes = mergedGroups.map((group) => group.box);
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
    const fontScale = mergedGroups[index]?.fontScale;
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
