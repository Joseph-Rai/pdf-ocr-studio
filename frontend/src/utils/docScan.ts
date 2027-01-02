/**
 * 온디바이스 문서 스캔 보정 유틸 (0KB 순수 TS + Canvas).
 *
 * 모델 · WASM을 전혀 사용하지 않고 브라우저에서만 동작한다.
 *  1) `detectDocumentCorners(imageData)` — 저해상도(최대 320px) 축소 → 그레이스케일 ·
 *     밝기 대비 기반 최대 사각형(문서 4모서리) 자동 검출 + 신뢰도 점수.
 *  2) `warpPerspective(sourceCanvas, corners, maxSide?)` — 4점 호모그래피(순수 JS 가우스 소거)로
 *     기울어진 문서를 평면 직사각형으로 보정.
 *  3) `applyScanFilter(canvas, { mode, removeShadow })` — 배경 나눗셈(background division) 기반
 *     그림자 제거 + 컬러 / 그레이 / 흑백 스캔 필터.
 *
 * 좌표 규약: `DocCorners`의 모든 점은 원본 이미지 기준 정규화 좌표(0~1)다.
 *
 * 1-b) `detectDocumentCorners()` 의 2차 폴백 — `edgeQuadDetector.ts` 의 **범용 에지 · 사각형 검출**.
 *   밝은 종이 마스크가 못 찾았거나 신뢰도가 낮을 때만 실행해, 종이가 아닌 사각형(어두운 모니터 · 태블릿 화면,
 *   진한 유색 상자, 액자, 간판, 어두운 명함 등)도 색 · 밝기 가정 없이 에지로 찾는다(순수 TS · 0KB).
 *   밝은 종이 문서는 기존 마스크가 우선 처리하므로 회귀 없음.
 */

import { detectEdgeQuad } from './edgeQuadDetector';

export interface Point {
  x: number;
  y: number;
}

export interface DocCorners {
  tl: Point;
  tr: Point;
  br: Point;
  bl: Point;
}

export type ScanFilterMode = 'original' | 'color' | 'gray' | 'bw';

export interface ScanFilterOptions {
  mode: ScanFilterMode;
  removeShadow: boolean;
}

export interface CornerDetectionResult {
  /** 정규화(0~1) 문서 4모서리 */
  corners: DocCorners;
  /** 0~1 신뢰도 점수 */
  confidence: number;
  detected: boolean;
  /** 사각형이 이미지에서 차지하는 면적 비율 */
  areaRatio: number;
}

export interface DetectDocumentOptions {
  /** 검출용 축소 이미지의 최대 변 (기본 320px) */
  maxDimension?: number;
  /** 이 값 미만이면 검출 실패(null)로 본다 (기본 0.35) */
  minConfidence?: number;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** 밝은 종이 마스크 결과가 이 신뢰도 미만이면 범용 에지 · 사각형 2차 폴백도 함께 평가한다 */
const EDGE_FALLBACK_CONFIDENCE = 0.55;

/** 기본 안쪽 8% 여백 사각형 (검출 실패 시 fallback) */
export function insetCorners(inset = 0.08): DocCorners {
  const i = clamp01(inset);
  return {
    tl: { x: i, y: i },
    tr: { x: 1 - i, y: i },
    br: { x: 1 - i, y: 1 - i },
    bl: { x: i, y: 1 - i },
  };
}

/** 정규화 좌표(0~1) → 픽셀 좌표 */
export function normalizedToPixelCorners(
  corners: DocCorners,
  width: number,
  height: number,
): DocCorners {
  const toPixel = (point: Point): Point => ({ x: point.x * width, y: point.y * height });
  return {
    tl: toPixel(corners.tl),
    tr: toPixel(corners.tr),
    br: toPixel(corners.br),
    bl: toPixel(corners.bl),
  };
}

/** 픽셀 좌표 → 정규화 좌표(0~1) */
export function pixelToNormalizedCorners(
  corners: DocCorners,
  width: number,
  height: number,
): DocCorners {
  const toNormalized = (point: Point): Point => ({
    x: width > 0 ? clamp01(point.x / width) : 0,
    y: height > 0 ? clamp01(point.y / height) : 0,
  });
  return {
    tl: toNormalized(corners.tl),
    tr: toNormalized(corners.tr),
    br: toNormalized(corners.br),
    bl: toNormalized(corners.bl),
  };
}

/** 한 모서리 점을 0~1 범위로 고정해 옮긴 새 corners 를 돌려준다. */
export function moveCorner(corners: DocCorners, key: keyof DocCorners, point: Point): DocCorners {
  return {
    ...corners,
    [key]: { x: clamp01(point.x), y: clamp01(point.y) },
  };
}

// ---------------------------------------------------------------------------
// 1. 문서 4모서리 자동 감지
// ---------------------------------------------------------------------------

interface DownscaledImage {
  width: number;
  height: number;
  lum: Float32Array;
  sat: Float32Array;
  /** 피부톤처럼 따뜻한 색(빨강 우세) — 종이 마스크에서 제외해 손가락이 문서 영역을 확장하지 않게 한다 */
  warm: Uint8Array;
}

function downscaleForDetection(imageData: ImageData, maxDimension: number): DownscaledImage {
  const srcW = imageData.width;
  const srcH = imageData.height;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(4, Math.round(srcW * scale));
  const height = Math.max(4, Math.round(srcH * scale));
  const lum = new Float32Array(width * height);
  const sat = new Float32Array(width * height);
  const warm = new Uint8Array(width * height);
  const data = imageData.data;
  const cellW = srcW / width;
  const cellH = srcH / height;

  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor(y * cellH);
    const y1 = Math.min(srcH, Math.max(y0 + 1, Math.floor((y + 1) * cellH)));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 4));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor(x * cellW);
      const x1 = Math.min(srcW, Math.max(x0 + 1, Math.floor((x + 1) * cellW)));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 4));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy += stepY) {
        for (let sx = x0; sx < x1; sx += stepX) {
          const i = (sy * srcW + sx) * 4;
          sr += data[i];
          sg += data[i + 1];
          sb += data[i + 2];
          n += 1;
        }
      }
      if (n === 0) n = 1;
      const r = sr / n;
      const g = sg / n;
      const b = sb / n;
      const idx = y * width + x;
      lum[idx] = 0.299 * r + 0.587 * g + 0.114 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      sat[idx] = max <= 0 ? 0 : (max - min) / max;
      warm[idx] = r - b > 32 && r - g > 18 ? 1 : 0;
    }
  }
  return { width, height, lum, sat, warm };
}

/** 0~255 히스토그램의 Otsu 임계값 */
function otsuThresholdFromHistogram(inputHist: Float64Array): number {
  const smooth = new Float64Array(256);
  for (let i = 0; i < 256; i += 1) {
    let sum = 0;
    let count = 0;
    for (let k = -3; k <= 3; k += 1) {
      const j = i + k;
      if (j >= 0 && j < 256) {
        sum += inputHist[j];
        count += 1;
      }
    }
    smooth[i] = sum / count;
  }
  let total = 0;
  let totalSum = 0;
  for (let i = 0; i < 256; i += 1) {
    total += smooth[i];
    totalSum += i * smooth[i];
  }
  let sumB = 0;
  let wB = 0;
  let best = 128;
  let bestVar = -1;
  for (let t = 0; t < 256; t += 1) {
    wB += smooth[t];
    if (wB <= 0) continue;
    const wF = total - wB;
    if (wF <= 0) break;
    sumB += t * smooth[t];
    const mB = sumB / wB;
    const mF = (totalSum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return best;
}

/** 0~255 히스토그램의 Otsu 임계값 (텍스트를 종이 피크에 흡수하도록 약하게 스무딩) */
function otsuThreshold(values: Float32Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < values.length; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(values[i])));
    hist[v] += 1;
  }
  return otsuThresholdFromHistogram(hist);
}

function largestBrightComponent(
  bright: Uint8Array,
  width: number,
  height: number,
): { label: Int32Array; bestId: number; bestSize: number } {
  const label = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(width * height);
  let bestId = -1;
  let bestSize = 0;
  let nextId = 0;

  for (let start = 0; start < width * height; start += 1) {
    if (!bright[start] || label[start] !== -1) continue;
    const id = nextId;
    nextId += 1;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    label[start] = id;
    let size = 0;
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      size += 1;
      const x = idx % width;
      const y = (idx - x) / width;
      if (x > 0) {
        const n = idx - 1;
        if (bright[n] && label[n] === -1) {
          label[n] = id;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (x < width - 1) {
        const n = idx + 1;
        if (bright[n] && label[n] === -1) {
          label[n] = id;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (bright[n] && label[n] === -1) {
          label[n] = id;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y < height - 1) {
        const n = idx + width;
        if (bright[n] && label[n] === -1) {
          label[n] = id;
          queue[tail] = n;
          tail += 1;
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
  }
  return { label, bestId, bestSize };
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew monotone chain convex hull (경계 픽셀의 잡음을 제거) */
function convexHull(points: Point[]): Point[] {
  if (points.length < 3) return points.slice();
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** 볼록 껍질에서 대각선 극값으로 문서 4모서리(TL, TR, BR, BL)를 고른다. */
function pickQuadCorners(hull: Point[]): DocCorners | null {
  let tl = hull[0];
  let tr = hull[0];
  let br = hull[0];
  let bl = hull[0];
  let sumMin = Infinity;
  let sumMax = -Infinity;
  let diffMax = -Infinity;
  let diffMin = Infinity;
  for (const p of hull) {
    const s = p.x + p.y;
    const d = p.x - p.y;
    if (s < sumMin) {
      sumMin = s;
      tl = p;
    }
    if (s > sumMax) {
      sumMax = s;
      br = p;
    }
    if (d > diffMax) {
      diffMax = d;
      tr = p;
    }
    if (d < diffMin) {
      diffMin = d;
      bl = p;
    }
  }
  const keys = new Set([tl, tr, br, bl].map((p) => `${p.x},${p.y}`));
  if (keys.size < 4) return null;
  return { tl, tr, br, bl };
}

function polygonArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function quadAngles(quad: DocCorners): number[] {
  const pts = [quad.tl, quad.tr, quad.br, quad.bl];
  return pts.map((p, i) => {
    const prev = pts[(i + 3) % 4];
    const next = pts[(i + 1) % 4];
    const v1x = prev.x - p.x;
    const v1y = prev.y - p.y;
    const v2x = next.x - p.x;
    const v2y = next.y - p.y;
    const denom = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1;
    const cos = (v1x * v2x + v1y * v2y) / denom;
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  });
}

function sampleLum(lum: Float32Array, width: number, height: number, x: number, y: number): number {
  const cx = Math.max(0, Math.min(width - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(height - 1, Math.round(y)));
  return lum[cy * width + cx];
}

/** 사각형 각 변을 따라 안쪽(종이)과 바깥쪽(배경)의 밝기 차이 · 그라디언트를 확인 */
function edgeSupport(
  lum: Float32Array,
  width: number,
  height: number,
  quad: DocCorners,
): number {
  const centroid = {
    x: (quad.tl.x + quad.tr.x + quad.br.x + quad.bl.x) / 4,
    y: (quad.tl.y + quad.tr.y + quad.br.y + quad.bl.y) / 4,
  };
  const edges: Array<[Point, Point]> = [
    [quad.tl, quad.tr],
    [quad.tr, quad.br],
    [quad.br, quad.bl],
    [quad.bl, quad.tl],
  ];
  let total = 0;
  let supported = 0;
  for (const [a, b] of edges) {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey) || 1;
    let nx = ey / len;
    let ny = -ex / len;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if ((mx - centroid.x) * nx + (my - centroid.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    for (let k = 0; k < 36; k += 1) {
      const t = 0.06 + (k / 35) * 0.88;
      const px = a.x + ex * t;
      const py = a.y + ey * t;
      const inside = sampleLum(lum, width, height, px - nx * 3, py - ny * 3);
      const outside = sampleLum(lum, width, height, px + nx * 3, py + ny * 3);
      total += 1;
      if (inside - outside > 14) {
        supported += 1;
        continue;
      }
      const gx =
        sampleLum(lum, width, height, px + 2, py) -
        sampleLum(lum, width, height, px - 2, py);
      const gy =
        sampleLum(lum, width, height, px, py + 2) -
        sampleLum(lum, width, height, px, py - 2);
      if (Math.hypot(gx, gy) > 40) supported += 1;
    }
  }
  return total > 0 ? supported / total : 0;
}

function pointInQuad(px: number, py: number, quad: DocCorners): boolean {
  const pts = [quad.tl, quad.tr, quad.br, quad.bl];
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (Math.abs(c) < 1e-9) continue;
    if (sign === 0) sign = c > 0 ? 1 : -1;
    else if (c > 0 !== sign > 0) return false;
  }
  return true;
}

function insideBrightFraction(
  label: Int32Array,
  bestId: number,
  width: number,
  height: number,
  quad: DocCorners,
): number {
  const minX = Math.max(0, Math.floor(Math.min(quad.tl.x, quad.bl.x)));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(quad.tr.x, quad.br.x)));
  const minY = Math.max(0, Math.floor(Math.min(quad.tl.y, quad.tr.y)));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(quad.bl.y, quad.br.y)));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const samples = 28;
  let inside = 0;
  let bright = 0;
  for (let j = 0; j < samples; j += 1) {
    const y = minY + ((j + 0.5) / samples) * spanY;
    for (let i = 0; i < samples; i += 1) {
      const x = minX + ((i + 0.5) / samples) * spanX;
      if (!pointInQuad(x, y, quad)) continue;
      inside += 1;
      const idx = Math.round(y) * width + Math.round(x);
      if (label[idx] === bestId) bright += 1;
    }
  }
  return inside > 0 ? bright / inside : 0;
}

interface CandidateQuad {
  corners: DocCorners;
  confidence: number;
  areaRatio: number;
}

/** 하나의 종이 마스크(bright)에서 최대 사각형을 찾아 정규화 모서리 · 신뢰도를 계산한다. */
function evaluateBrightCandidate(
  bright: Uint8Array,
  lum: Float32Array,
  width: number,
  height: number,
): CandidateQuad | null {
  const total = width * height;
  let brightCount = 0;
  let darkCount = 0;
  let brightSum = 0;
  let darkSum = 0;
  for (let i = 0; i < total; i += 1) {
    if (bright[i]) {
      brightCount += 1;
      brightSum += lum[i];
    } else if (lum[i] > 35) {
      darkCount += 1;
      darkSum += lum[i];
    }
  }
  if (brightCount === 0 || darkCount === 0) return null;
  const contrast = brightSum / brightCount - darkSum / darkCount;
  if (contrast < 18) return null;

  const { label, bestId, bestSize } = largestBrightComponent(bright, width, height);
  if (bestId < 0) return null;
  const componentRatio = bestSize / total;
  if (componentRatio < 0.08 || componentRatio > 0.985) return null;

  const boundary: Point[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      if (label[idx] !== bestId) continue;
      const isBoundary =
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1 ||
        label[idx - 1] !== bestId ||
        label[idx + 1] !== bestId ||
        label[idx - width] !== bestId ||
        label[idx + width] !== bestId;
      if (isBoundary) boundary.push({ x, y });
    }
  }
  if (boundary.length < 12) return null;

  const hull = convexHull(boundary);
  if (hull.length < 4) return null;
  const quad = pickQuadCorners(hull);
  if (!quad) return null;

  const areaRatio = polygonArea([quad.tl, quad.tr, quad.br, quad.bl]) / total;
  if (areaRatio < 0.08 || areaRatio > 0.985) return null;

  const angles = quadAngles(quad);
  if (angles.some((angle) => angle < 35 || angle > 145)) return null;
  const anglesNatural = angles.every((angle) => angle >= 65 && angle <= 115);

  const support = edgeSupport(lum, width, height, quad);
  const fill = insideBrightFraction(label, bestId, width, height, quad);
  const sArea = areaRatio >= 0.18 && areaRatio <= 0.94 ? 1 : 0.6;
  const sFill = Math.max(0, Math.min(1, (fill - 0.35) / 0.45));
  const confidence = Math.max(
    0,
    Math.min(1, 0.6 * support + 0.2 * sArea + 0.2 * sFill - (anglesNatural ? 0 : 0.15)),
  );
  return {
    corners: {
      tl: { x: quad.tl.x / width, y: quad.tl.y / height },
      tr: { x: quad.tr.x / width, y: quad.tr.y / height },
      br: { x: quad.br.x / width, y: quad.br.y / height },
      bl: { x: quad.bl.x / width, y: quad.bl.y / height },
    },
    confidence,
    areaRatio,
  };
}

interface NeutralBackgroundField {
  gw: number;
  gh: number;
  block: number;
  values: Float32Array;
}

/** 중성(종이 후보) 픽셀만으로 블록 80백분위 국소 배경장을 만든다 (빈 블록은 이웃으로 전파). */
function buildNeutralBackgroundField(
  lum: Float32Array,
  neutral: Uint8Array,
  width: number,
  height: number,
): NeutralBackgroundField | null {
  const block = Math.max(6, Math.round(Math.max(width, height) / 20));
  const gw = Math.max(2, Math.ceil(width / block));
  const gh = Math.max(2, Math.ceil(height / block));
  const values = new Float32Array(gw * gh);
  const valid = new Uint8Array(gw * gh);
  const hist = new Int32Array(256);
  let validCount = 0;
  for (let gy = 0; gy < gh; gy += 1) {
    const y0 = gy * block;
    const y1 = Math.min(height, y0 + block);
    for (let gx = 0; gx < gw; gx += 1) {
      const x0 = gx * block;
      const x1 = Math.min(width, x0 + block);
      hist.fill(0);
      let totalSamples = 0;
      let neutralSamples = 0;
      const stepY = Math.max(1, Math.floor((y1 - y0) / 10));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 10));
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          totalSamples += 1;
          const idx = y * width + x;
          if (!neutral[idx]) continue;
          neutralSamples += 1;
          hist[Math.max(0, Math.min(255, Math.round(lum[idx])))] += 1;
        }
      }
      if (totalSamples === 0 || neutralSamples < totalSamples * 0.35) continue;
      let acc = 0;
      let q = 200;
      const target = neutralSamples * 0.8;
      for (let v = 0; v < 256; v += 1) {
        acc += hist[v];
        if (acc >= target) {
          q = v;
          break;
        }
      }
      values[gy * gw + gx] = Math.max(q, 24);
      valid[gy * gw + gx] = 1;
      validCount += 1;
    }
  }
  if (validCount === 0) return null;
  let pending = gw * gh - validCount;
  for (let pass = 0; pass < gw + gh && pending > 0; pass += 1) {
    const cells: number[] = [];
    const nextValues: number[] = [];
    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        const cell = gy * gw + gx;
        if (valid[cell]) continue;
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = gy + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const xx = gx + dx;
            if (xx < 0 || xx >= gw) continue;
            const ni = yy * gw + xx;
            if (valid[ni]) {
              sum += values[ni];
              n += 1;
            }
          }
        }
        if (n > 0) {
          cells.push(cell);
          nextValues.push(sum / n);
        }
      }
    }
    if (cells.length === 0) break;
    for (let i = 0; i < cells.length; i += 1) {
      values[cells[i]] = nextValues[i];
      valid[cells[i]] = 1;
      pending -= 1;
    }
  }
  if (pending > 0) return null;

  let current = values;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = gy + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = gx + dx;
            if (xx < 0 || xx >= gw) continue;
            sum += current[yy * gw + xx];
            n += 1;
          }
        }
        next[gy * gw + gx] = sum / n;
      }
    }
    current = next;
  }
  return { gw, gh, block, values: current };
}

function sampleBackgroundField(
  field: NeutralBackgroundField,
  x: number,
  y: number,
): number {
  const { gw, gh, block, values } = field;
  const fx = Math.max(0, Math.min(gw - 1, (x + 0.5) / block - 0.5));
  const fy = Math.max(0, Math.min(gh - 1, (y + 0.5) / block - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(gw - 1, x0 + 1);
  const y1 = Math.min(gh - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const top = values[y0 * gw + x0] * (1 - tx) + values[y0 * gw + x1] * tx;
  const bottom = values[y1 * gw + x0] * (1 - tx) + values[y1 * gw + x1] * tx;
  return Math.max(16, top * (1 - ty) + bottom * ty);
}

/**
 * 문서 4모서리 자동 감지.
 * 못 찾으면 `null` 을 돌려준다 — 호출부에서 `insetCorners(0.08)` 를 fallback 으로 쓰면 된다.
 *
 * 두 가지 종이 마스크 전략을 모두 평가해 신뢰도가 높은 사각형을 고른다.
 *  A) 중성(저채도 · 비피부톤) 픽셀의 Otsu 임계값 — 고른 조명의 일반 문서 사진용.
 *  B) 중성 픽셀만으로 만든 국소 배경 추정으로 휘도를 나눈 뒤 Otsu — 깊은 그림자 · 조명 차이가 큰 사진용.
 */
export function detectDocumentCorners(
  imageData: ImageData,
  options: DetectDocumentOptions = {},
): CornerDetectionResult | null {
  const maxDimension = options.maxDimension ?? 320;
  const minConfidence = options.minConfidence ?? 0.35;
  if (imageData.width < 8 || imageData.height < 8) return null;

  const { width, height, lum, sat, warm } = downscaleForDetection(imageData, maxDimension);
  const total = width * height;
  if (total === 0) return null;

  // 종이는 밝고 **채도가 낮은(무채색에 가까운)** 픽셀이다. 컬러 배경 · 목재 책상 · 스탬프 · 손가락은
  // 중성 픽셀에서 제외해 컬러 배경과 섞이지 않게 한다.
  const neutral = new Uint8Array(total);
  let neutralCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (sat[i] < 0.16 && !warm[i] && lum[i] > 35) {
      neutral[i] = 1;
      neutralCount += 1;
    }
  }
  if (neutralCount < total * 0.15) return null;

  // 전략 A — 중성 픽셀(종이 + 잉크) 히스토그램에서만 Otsu
  const histA = new Float64Array(256);
  for (let i = 0; i < total; i += 1) {
    if (neutral[i]) histA[Math.max(0, Math.min(255, Math.round(lum[i])))] += 1;
  }
  const thresholdA = otsuThresholdFromHistogram(histA);
  const brightA = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    brightA[i] = neutral[i] && lum[i] > thresholdA ? 1 : 0;
  }
  const candidateA = evaluateBrightCandidate(brightA, lum, width, height);

  // 전략 B — 중성 픽셀만으로 만든 국소 배경으로 휘도를 나눈 뒤 Otsu (깊은 그림자 대응)
  let candidateB: CandidateQuad | null = null;
  const field = buildNeutralBackgroundField(lum, neutral, width, height);
  if (field) {
    const histB = new Float64Array(256);
    const normalizedNeutral = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      if (!neutral[i]) continue;
      const x = i % width;
      const y = (i - x) / width;
      const bg = sampleBackgroundField(field, x, y);
      const nv = Math.min(255, Math.round((lum[i] * 250) / bg));
      normalizedNeutral[i] = nv;
      histB[nv] += 1;
    }
    const thresholdB = otsuThresholdFromHistogram(histB);
    const brightB = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      brightB[i] = neutral[i] && normalizedNeutral[i] > thresholdB ? 1 : 0;
    }
    candidateB = evaluateBrightCandidate(brightB, lum, width, height);
  }

  const valid = [candidateA, candidateB]
    .filter((candidate): candidate is CandidateQuad =>
      candidate !== null && candidate.confidence >= minConfidence
    )
    .sort((a, b) => b.confidence - a.confidence);
  const best: CandidateQuad | null = valid.length > 0 ? valid[0] : null;

  // 2차 폴백 — 밝은 종이 마스크가 실패(null)했거나 신뢰도가 낮을 때만 범용 에지 · 사각형 검출을 시도한다.
  // (종이 문서는 위 마스크가 확실히 잡으므로 이 경로를 타지 않아 비용 · 회귀 0)
  if (!best || best.confidence < EDGE_FALLBACK_CONFIDENCE) {
    const edge = detectEdgeQuad(imageData, { maxDimension });
    if (edge && (!best || edge.confidence > best.confidence + 0.05)) {
      return {
        corners: edge.corners,
        confidence: edge.confidence,
        detected: true,
        areaRatio: edge.areaRatio,
      };
    }
  }

  if (!best) return null;
  return {
    corners: best.corners,
    confidence: best.confidence,
    detected: true,
    areaRatio: best.areaRatio,
  };
}

// ---------------------------------------------------------------------------
// 2. 원근 보정 (4점 호모그래피)
// ---------------------------------------------------------------------------

export function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (ctx) ctx.drawImage(source, 0, 0);
  return copy;
}

// ---------------------------------------------------------------------------
// 2-b. 기하 보정 결과의 A4 비율 정규화
// ---------------------------------------------------------------------------

/** A4 용지 표준 비율 — 짧은 변 / 긴 변 = 210 / 297 (≈ 0.7071) */
export const A4_SHORT_RATIO = 210 / 297;
/** 기하 보정 결과를 정규화하는 A4 캔버스의 긴 변(px) — 약 200 DPI (297mm ≈ 2400px) */
export const A4_LONG_SIDE = 2400;
/** A4 캔버스의 짧은 변(px) — Math.round(2400 × 210 / 297) = 1697 */
export const A4_SHORT_SIDE = Math.round(A4_LONG_SIDE * A4_SHORT_RATIO);

export interface A4FitLayout {
  /** A4 캔버스 크기(px) — 세로 1697×2400 · 가로 2400×1697 */
  canvasWidth: number;
  canvasHeight: number;
  /** 보정 결과가 가로로 긴 문서인지 — true 면 가로 A4(297:210) */
  landscape: boolean;
  /** A4 캔버스를 꽉 채우는 내용 영역 — 항상 캔버스 전체(여백 없음, full-bleed) */
  content: { x: number; y: number; width: number; height: number };
  /** 가로 배율 — 내용을 A4 캔버스 너비에 꽉 채우는 배율 */
  scaleX: number;
  /** 세로 배율 — 내용을 A4 캔버스 높이에 꽉 채우는 배율 */
  scaleY: number;
}

/**
 * 기하 보정 결과 크기(width × height)를 표준 A4 비율로 정규화할 배치를 계산한다.
 * - 세로 문서(width ≤ height) → 210:297 · 가로 문서(width > height) → 297:210 자동 판별
 * - 흰 여백(letterbox/contain) 없이 A4 캔버스 전체를 꽉 채운다(fill/stretch) — 위아래/양옆 흰 띠가 생기지 않는다
 */
export function computeA4Layout(width: number, height: number): A4FitLayout {
  const sw = Math.max(1, width);
  const sh = Math.max(1, height);
  const landscape = sw > sh;
  const canvasWidth = landscape ? A4_LONG_SIDE : A4_SHORT_SIDE;
  const canvasHeight = landscape ? A4_SHORT_SIDE : A4_LONG_SIDE;
  return {
    canvasWidth,
    canvasHeight,
    landscape,
    content: { x: 0, y: 0, width: canvasWidth, height: canvasHeight },
    scaleX: canvasWidth / sw,
    scaleY: canvasHeight / sh,
  };
}

/**
 * 기하 보정 결과 캔버스를 표준 A4 비율 캔버스에 **여백 없이 꽉 채워(fill)** 그린다.
 * 결과 캔버스는 항상 정확히 같은 A4 크기(세로 1697×2400 · 가로 2400×1697)이고, 네 변 끝까지 내용으로 채워진다.
 */
export function normalizeToA4(source: HTMLCanvasElement): HTMLCanvasElement {
  const layout = computeA4Layout(source.width, source.height);
  const dest = document.createElement('canvas');
  dest.width = layout.canvasWidth;
  dest.height = layout.canvasHeight;
  const ctx = dest.getContext('2d');
  if (!ctx) return cloneCanvas(source);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 흰 여백 없이 A4 캔버스 전체(0, 0, canvasWidth, canvasHeight)를 꽉 채운다.
  ctx.drawImage(source, 0, 0, dest.width, dest.height);
  return dest;
}

/** A4 캔버스 크기 — `landscape`/`longSide`(긴 변 px)로 방향을 정한다(2400 → 세로 1697×2400 · 가로 2400×1697). */
function a4CanvasSize(landscape: boolean, longSide: number): { width: number; height: number } {
  const long = Math.max(16, Math.round(longSide));
  const short = Math.max(16, Math.round(long * A4_SHORT_RATIO));
  return landscape ? { width: long, height: short } : { width: short, height: long };
}

/**
 * (u, v) → (x, y) 호모그래피 행렬(3×3, 마지막 원소 1)을 가우스 소거(pivoting)로 푼다.
 * 반환: [h0..h7, 1] (row-major)
 */
function solveHomography(
  source: [Point, Point, Point, Point],
  target: [Point, Point, Point, Point],
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const u = source[i].x;
    const v = source[i].y;
    const x = target[i].x;
    const y = target[i].y;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      const tmpRow = A[col];
      A[col] = A[pivot];
      A[pivot] = tmpRow;
      const tmpB = b[col];
      b[col] = b[pivot];
      b[pivot] = tmpB;
    }
    const p = A[col][col];
    for (let k = col; k < n; k += 1) A[col][k] /= p;
    b[col] /= p;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = A[row][col];
      if (factor === 0) continue;
      for (let k = col; k < n; k += 1) A[row][k] -= factor * A[col][k];
      b[row] -= factor * b[col];
    }
  }
  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

/**
 * 4점 호모그래피로 기울어진 문서를 평면 직사각형으로 보정한다.
 * `maxSide` 기본값은 A4 긴 변(2400px)이다.
 * `corners` 는 정규화 좌표(0~1)이며 반환은 새 캔버스다.
 * 결과는 **표준 A4 비율**로 정규화된다 — 문서의 네 모서리를 A4 캔버스의 네 꼭짓점(0,0)~(W-1,H-1)에
 * 직접 매핑해 **여백 없이 꽉 채운다(full-bleed fill)**. 중간 캔버스 없이 한 번만 리샘플링하므로 더 선명하고,
 * 촬영 각도 · 검출 박스와 무관하게 모든 사진이 같은 비율(세로 210:297 · 가로 297:210)로 떨어진다.
 */
export function warpPerspective(
  sourceCanvas: HTMLCanvasElement,
  corners: DocCorners,
  maxSide = A4_LONG_SIDE,
): HTMLCanvasElement {
  return warpPerspectiveDetailed(sourceCanvas, corners, maxSide).canvas;
}

export interface PerspectiveWarpResult {
  /** A4 로 정규화된 원근 보정 결과 캔버스 */
  canvas: HTMLCanvasElement;
  /** 결과(A4) 픽셀 좌표 → 원본 픽셀 좌표 호모그래피 `[h0..h7, 1]` (픽셀 중심 = index + 0.5 기준). 계산 실패 시 null */
  destToSource: number[] | null;
  destWidth: number;
  destHeight: number;
}

/**
 * `warpPerspective` 와 같은 4점 원근 보정을 하되, 결과(A4) → 원본 호모그래피 `destToSource` 도 함께 돌려준다.
 * 손가락 지우기 결과를 원본 작업 캔버스로 역투영(`projectInpaintToSource`)할 때 쓴다.
 */
export function warpPerspectiveDetailed(
  sourceCanvas: HTMLCanvasElement,
  corners: DocCorners,
  maxSide = A4_LONG_SIDE,
): PerspectiveWarpResult {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  const pixelCorners = normalizedToPixelCorners(corners, sw, sh);
  const { tl, tr, br, bl } = pixelCorners;
  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);
  const docW = Math.max(16, Math.max(topW, bottomW));
  const docH = Math.max(16, Math.max(leftH, rightH));
  // 세로 문서(폭 ≤ 높이) → 1697×2400 · 가로 문서(폭 > 높이) → 2400×1697
  const destSize = a4CanvasSize(docW > docH, maxSide);
  const destW = destSize.width;
  const destH = destSize.height;

  const dest = document.createElement('canvas');
  dest.width = destW;
  dest.height = destH;
  const destCtx = dest.getContext('2d');
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!destCtx || !srcCtx) {
    return { canvas: cloneCanvas(sourceCanvas), destToSource: null, destWidth: destW, destHeight: destH };
  }

  // A4 캔버스 네 꼭짓점(0,0)~(W-1,H-1) ↔ 문서 네 모서리(tl · tr · br · bl) 직접 호모그래피 — 흰 여백 없음
  const H = solveHomography(
    [
      { x: 0, y: 0 },
      { x: destW - 1, y: 0 },
      { x: destW - 1, y: destH - 1 },
      { x: 0, y: destH - 1 },
    ],
    [tl, tr, br, bl],
  );
  if (!H) {
    destCtx.imageSmoothingEnabled = true;
    destCtx.imageSmoothingQuality = 'high';
    destCtx.drawImage(sourceCanvas, 0, 0, destW, destH);
    return { canvas: dest, destToSource: null, destWidth: destW, destHeight: destH };
  }

  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;
  const outImage = destCtx.createImageData(destW, destH);
  const out = outImage.data;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = H;
  let p = 0;
  for (let v = 0; v < destH; v += 1) {
    const vv = v + 0.5;
    for (let u = 0; u < destW; u += 1) {
      const uu = u + 0.5;
      const den = h6 * uu + h7 * vv + 1;
      const sx = (h0 * uu + h1 * vv + h2) / den - 0.5;
      const sy = (h3 * uu + h4 * vv + h5) / den - 0.5;
      if (sx < -1 || sy < -1 || sx > sw || sy > sh) {
        // 정상 코너(0~1)에서는 닿지 않는 안전장치 — 문서 밖은 흰색
        out[p] = 255;
        out[p + 1] = 255;
        out[p + 2] = 255;
        out[p + 3] = 255;
        p += 4;
        continue;
      }
      const fx0 = Math.floor(sx);
      const fy0 = Math.floor(sy);
      const x0 = Math.max(0, Math.min(sw - 1, fx0));
      const y0 = Math.max(0, Math.min(sh - 1, fy0));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const tx = Math.max(0, Math.min(1, sx - fx0));
      const ty = Math.max(0, Math.min(1, sy - fy0));
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      out[p] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[p + 1] =
        srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      out[p + 2] =
        srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      out[p + 3] = 255;
      p += 4;
    }
  }
  destCtx.putImageData(outImage, 0, 0);
  return { canvas: dest, destToSource: H, destWidth: destW, destHeight: destH };
}

// ---------------------------------------------------------------------------
// 3. 그림자 제거 · 스캔 필터
// ---------------------------------------------------------------------------

/** 큰 반경의 배경 조명장 추정 → 픽셀별 이득(gain) 배열. 75백분위 블록 + 박스 블러 + 쌍선형 보간 */
function computeShadowGain(lum: Float32Array, width: number, height: number): Float32Array {
  const block = Math.max(8, Math.round(Math.max(width, height) / 28));
  const gw = Math.max(2, Math.ceil(width / block));
  const gh = Math.max(2, Math.ceil(height / block));
  const field = new Float32Array(gw * gh);
  const hist = new Int32Array(256);

  for (let gy = 0; gy < gh; gy += 1) {
    const y0 = gy * block;
    const y1 = Math.min(height, y0 + block);
    for (let gx = 0; gx < gw; gx += 1) {
      const x0 = gx * block;
      const x1 = Math.min(width, x0 + block);
      hist.fill(0);
      let count = 0;
      const stepY = Math.max(1, Math.floor((y1 - y0) / 16));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 16));
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const v = Math.max(0, Math.min(255, Math.round(lum[y * width + x])));
          hist[v] += 1;
          count += 1;
        }
      }
      let acc = 0;
      let q = 220;
      const targetCount = count * 0.75;
      for (let v = 0; v < 256; v += 1) {
        acc += hist[v];
        if (acc >= targetCount) {
          q = v;
          break;
        }
      }
      field[gy * gw + gx] = Math.max(q, 40);
    }
  }

  let current = field;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = gy + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = gx + dx;
            if (xx < 0 || xx >= gw) continue;
            sum += current[yy * gw + xx];
            n += 1;
          }
        }
        next[gy * gw + gx] = sum / n;
      }
    }
    current = next;
  }

  const gain = new Float32Array(width * height);
  const targetWhite = 250;
  for (let y = 0; y < height; y += 1) {
    const fy = Math.max(0, Math.min(gh - 1, (y + 0.5) / block - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x += 1) {
      const fx = Math.max(0, Math.min(gw - 1, (x + 0.5) / block - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = fx - x0;
      const top = current[y0 * gw + x0] * (1 - tx) + current[y0 * gw + x1] * tx;
      const bottom = current[y1 * gw + x0] * (1 - tx) + current[y1 * gw + x1] * tx;
      const bg = top * (1 - ty) + bottom * ty;
      const g = targetWhite / Math.max(bg, 32);
      gain[y * width + x] = Math.max(0.7, Math.min(3.2, g));
    }
  }
  return gain;
}

function luminancePercentiles(
  values: Float32Array,
  low: number,
  high: number,
): { lo: number; hi: number } {
  const hist = new Uint32Array(256);
  for (let i = 0; i < values.length; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(values[i])));
    hist[v] += 1;
  }
  const total = values.length;
  const loTarget = total * low;
  const hiTarget = total * high;
  let acc = 0;
  let lo = 0;
  let hi = 255;
  let loFound = false;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (!loFound && acc >= loTarget) {
      lo = v;
      loFound = true;
    }
    if (acc >= hiTarget) {
      hi = v;
      break;
    }
  }
  if (hi <= lo) hi = Math.min(255, lo + 32);
  return { lo, hi };
}

/**
 * 스캔 필터 적용.
 * - `removeShadow`: 큰 반경 배경 추정 기반 **배경 나눗셈(background division)** 으로 그림자 · 조명 그라데이션 제거.
 *   컬러 모드에서는 R/G/B 에 같은 이득을 곱해 **색 비율(도장 · 빨간 글씨)을 보존**한다.
 * - `original`: 색감 · 명암 필터 없음 — `removeShadow === false` 면 픽셀을 그대로 둔다.
 *   `removeShadow === true` 면 배경 나눗셈(조명 균일화)만 적용하고 R/G/B 비율(원본 색감)은 그대로 유지한다.
 * - `color`: 배경 나눗셈 컬러 (원본+그림자 제거 포함).
 * - `gray`: 균일 그레이스케일 (백분위 대비 스트레치).
 * - `bw`: 깔끔한 대비 흑백 문서 (Otsu + 고립 점 제거로 어두운 가장자리 프린지 억제).
 */
export function applyScanFilter(
  canvas: HTMLCanvasElement,
  options: ScanFilterOptions,
): HTMLCanvasElement {
  const { mode, removeShadow } = options;
  const width = canvas.width;
  const height = canvas.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const srcCtx = canvas.getContext('2d', { willReadFrequently: true });
  const outCtx = outCanvas.getContext('2d');
  if (!srcCtx || !outCtx) return cloneCanvas(canvas);

  const srcImage = srcCtx.getImageData(0, 0, width, height);
  const outImage = new ImageData(new Uint8ClampedArray(srcImage.data), width, height);
  const src = srcImage.data;
  const out = outImage.data;
  const total = width * height;

  // '원본' 필터 + 그림자 제거 OFF — 색감 · 명암을 전혀 건드리지 않고 픽셀 그대로.
  if (mode === 'original' && !removeShadow) {
    outCtx.putImageData(outImage, 0, 0);
    return outCanvas;
  }

  const lum = new Float32Array(total);
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    lum[i] = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
  }
  const gain = removeShadow ? computeShadowGain(lum, width, height) : null;

  if (mode === 'color' || mode === 'original') {
    // RGB 에 같은 이득을 곱하는 배경 나눗셈 → 색 비율(빨간 도장 등) 보존
    for (let i = 0, p = 0; i < total; i += 1, p += 4) {
      const g = gain ? gain[i] : 1;
      out[p] = src[p] * g;
      out[p + 1] = src[p + 1] * g;
      out[p + 2] = src[p + 2] * g;
      out[p + 3] = 255;
    }
    outCtx.putImageData(outImage, 0, 0);
    return outCanvas;
  }

  // gray · bw: 보정된 휘도 기준
  const gray = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const v = gain ? lum[i] * gain[i] : lum[i];
    gray[i] = v > 255 ? 255 : v;
  }

  if (mode === 'gray') {
    const { lo, hi } = luminancePercentiles(gray, 0.02, 0.98);
    const span = Math.max(32, hi - lo);
    for (let i = 0, p = 0; i < total; i += 1, p += 4) {
      const v = Math.max(0, Math.min(255, ((gray[i] - lo) / span) * 255));
      out[p] = v;
      out[p + 1] = v;
      out[p + 2] = v;
      out[p + 3] = 255;
    }
    outCtx.putImageData(outImage, 0, 0);
    return outCanvas;
  }

  // bw: Otsu 이진화 + 고립된 검은 점 제거(가장자리 프린지 억제)
  const threshold = Math.max(70, Math.min(205, otsuThreshold(gray)));
  const bits = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) bits[i] = gray[i] < threshold ? 1 : 0;
  const cleaned = new Uint8Array(bits);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (!bits[idx]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          neighbors += bits[idx + dy * width + dx];
        }
      }
      if (neighbors <= 1) cleaned[idx] = 0;
    }
  }
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const v = cleaned[i] ? 0 : 255;
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  outCtx.putImageData(outImage, 0, 0);
  return outCanvas;
}
