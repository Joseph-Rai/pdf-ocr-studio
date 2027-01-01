/**
 * 무료 AI 로컬 텍스트 인식(PP-OCRv5) 파이프라인의 순수 계산부 — DOM · onnxruntime 의존 없음.
 *
 * 1) 검출(det) 전처리 · DBNet 확률맵 후처리(연결 요소 → 볼록 껍질 → 최소 외접 사각형 → unclip)
 * 2) 기울어진 줄(회전 사각형)을 원본 픽셀에서 원근 없이 잘라내는 크롭(양선형 보간)
 * 3) 인식(rec) 전처리(높이 48 · 가로 비례 · (x/127.5 − 1) · BGR)
 * 4) CTC greedy 디코딩(중복 축소 → 공백 제거 → 사전 매핑 · 신뢰도)
 * 5) 한국어 최소 후처리(안전한 문장부호 공백만 — 숫자 · 소수점 · URL 불변)
 * 6) 2단 문서 읽기 순서 정렬(세로 단 간격 `COLUMN_SPLIT_RATIO` × 줄 높이 → 단별 위→아래, 같은 줄 왼→오른쪽)
 */

export type Point = [number, number];

export interface DetQuad {
  tl: Point;
  tr: Point;
  br: Point;
  bl: Point;
  /** 검출 점수(확률맵 평균, 0~1) */
  score: number;
}

export interface RgbaImage {
  rgba: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface RgbCrop {
  /** RGB 3바이트/픽셀 · row-major */
  rgb: Uint8Array;
  width: number;
  height: number;
}

export interface TextLineBox {
  text: string;
  bbox: { x: number; y: number; width: number; height: number };
  confidence: number;
}

/* ─────────────────────────── 검출(det) ─────────────────────────── */

/** 검출 입력 긴 변 상한 — PP-OCRv5 mobile det 학습 설정(resize_long 960) */
export const DET_LIMIT_SIDE = 960;
export const DET_THRESH = 0.3;
export const DET_BOX_THRESH = 0.6;
export const DET_UNCLIP_RATIO = 1.5;
export const DET_MIN_SIZE = 3;
export const DET_MAX_CANDIDATES = 1000;

/** 입력 이미지를 검출 모델 크기(긴 변 ≤ 960 · 32 배수)로 줄이고 BGR · ImageNet 정규화 텐서를 만든다. */
export function buildDetInput(image: RgbaImage): {
  data: Float32Array;
  width: number;
  height: number;
} {
  const { rgba, width: srcW, height: srcH } = image;
  const ratio = Math.min(DET_LIMIT_SIDE / Math.max(srcW, srcH), 1);
  const width = Math.max(32, Math.round((srcW * ratio) / 32) * 32);
  const height = Math.max(32, Math.round((srcH * ratio) / 32) * 32);
  const data = new Float32Array(3 * width * height);
  const plane = width * height;
  // 채널 0 = B, 1 = G, 2 = R (PaddleOCR 학습 입력과 같은 BGR 순서) · ImageNet mean/std
  const meanB = 0.485;
  const meanG = 0.456;
  const meanR = 0.406;
  const stdB = 0.229;
  const stdG = 0.224;
  const stdR = 0.225;
  const scaleX = srcW / width;
  const scaleY = srcH / height;
  for (let y = 0; y < height; y += 1) {
    const fy = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), srcH - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, srcH - 1);
    const wy = fy - y0;
    const row0 = y0 * srcW * 4;
    const row1 = y1 * srcW * 4;
    for (let x = 0; x < width; x += 1) {
      const fx = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), srcW - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, srcW - 1);
      const wx = fx - x0;
      const i00 = row0 + x0 * 4;
      const i01 = row0 + x1 * 4;
      const i10 = row1 + x0 * 4;
      const i11 = row1 + x1 * 4;
      const w00 = (1 - wx) * (1 - wy);
      const w01 = wx * (1 - wy);
      const w10 = (1 - wx) * wy;
      const w11 = wx * wy;
      const r =
        rgba[i00] * w00 + rgba[i01] * w01 + rgba[i10] * w10 + rgba[i11] * w11;
      const g =
        rgba[i00 + 1] * w00 + rgba[i01 + 1] * w01 + rgba[i10 + 1] * w10 + rgba[i11 + 1] * w11;
      const b =
        rgba[i00 + 2] * w00 + rgba[i01 + 2] * w01 + rgba[i10 + 2] * w10 + rgba[i11 + 2] * w11;
      const out = y * width + x;
      data[out] = (b / 255 - meanB) / stdB;
      data[plane + out] = (g / 255 - meanG) / stdG;
      data[2 * plane + out] = (r / 255 - meanR) / stdR;
    }
  }
  return { data, width, height };
}

function cross(o: Point, a: Point, b: Point): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/** Andrew monotone chain — 볼록 껍질(반시계 방향, 중복 · 일직선 점 제거) */
function convexHull(points: Point[]): Point[] {
  if (points.length <= 3) return points;
  points.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const lower: Point[] = [];
  for (const p of points) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const p = points[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

interface OrientedRect {
  cx: number;
  cy: number;
  /** 가로 축 단위 벡터 */
  ux: number;
  uy: number;
  /** 세로 축 단위 벡터 */
  vx: number;
  vy: number;
  width: number;
  height: number;
}

/** 볼록 껍질의 최소 넓이 외접 사각형 — 껍질의 각 변을 축으로 투영해 가장 작은 넓이를 고른다. */
function minAreaRect(hull: Point[]): OrientedRect {
  let best: OrientedRect | null = null;
  let bestArea = Infinity;
  const n = hull.length;
  for (let i = 0; i < n; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % n];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey);
    if (!(len > 0)) continue;
    const ux = ex / len;
    const uy = ey / len;
    const vx = -uy;
    const vy = ux;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let j = 0; j < n; j += 1) {
      const p = hull[j];
      const pu = p[0] * ux + p[1] * uy;
      const pv = p[0] * vx + p[1] * vy;
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
    }
    const width = maxU - minU;
    const height = maxV - minV;
    const area = width * height;
    if (area < bestArea) {
      bestArea = area;
      // 중심은 (u,v) 좌표 → 이미지 좌표로 되돌린다
      const cu = (minU + maxU) / 2;
      const cv = (minV + maxV) / 2;
      best = {
        cx: cu * ux + cv * vx,
        cy: cu * uy + cv * vy,
        ux,
        uy,
        vx,
        vy,
        width,
        height,
      };
    }
  }
  return (
    best ?? {
      cx: hull[0][0],
      cy: hull[0][1],
      ux: 1,
      uy: 0,
      vx: 0,
      vy: 1,
      width: 1,
      height: 1,
    }
  );
}

/** 4점을 화면 기준 [좌상, 우상, 우하, 좌하] 순서로 정렬한다. */
function orderCorners(points: Point[]): [Point, Point, Point, Point] {
  const byY = [...points].sort((a, b) => a[1] - b[1]);
  const top = [byY[0], byY[1]].sort((a, b) => a[0] - b[0]);
  const bottom = [byY[2], byY[3]].sort((a, b) => a[0] - b[0]);
  return [top[0], top[1], bottom[1], bottom[0]];
}

/**
 * DBNet 확률맵(검출 모델 출력, 0~1) → 원본 픽셀 좌표의 회전 사각형 목록.
 * 문턱값 이진화 → 8연결 요소 → 점수(확률 평균) → 최소 외접 사각형 → unclip(넓이 × 비율 ÷ 둘레만큼 확장).
 */
export function dbPostprocess(
  prob: Float32Array,
  mapW: number,
  mapH: number,
  origW: number,
  origH: number,
): DetQuad[] {
  const total = mapW * mapH;
  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (prob[i] > DET_THRESH) mask[i] = 1;
  }
  const stack = new Int32Array(total);
  const scaleX = origW / mapW;
  const scaleY = origH / mapH;
  const quads: DetQuad[] = [];

  for (let start = 0; start < total; start += 1) {
    if (mask[start] !== 1) continue;
    let top = 0;
    stack[top++] = start;
    mask[start] = 0;
    const xs: number[] = [];
    const ys: number[] = [];
    let sum = 0;
    while (top > 0) {
      const idx = stack[--top];
      const x = idx % mapW;
      const y = (idx - x) / mapW;
      xs.push(x);
      ys.push(y);
      sum += prob[idx];
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= mapH) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= mapW) continue;
          const ni = ny * mapW + nx;
          if (mask[ni] === 1) {
            mask[ni] = 0;
            stack[top++] = ni;
          }
        }
      }
    }
    const count = xs.length;
    if (count < 4) continue;
    if (quads.length >= DET_MAX_CANDIDATES) break;
    const score = sum / count;
    if (score < DET_BOX_THRESH) continue;

    const points: Point[] = new Array(count);
    for (let i = 0; i < count; i += 1) points[i] = [xs[i], ys[i]];
    const hull = convexHull(points);
    if (hull.length < 3) continue;
    const rect = minAreaRect(hull);
    if (Math.min(rect.width, rect.height) < DET_MIN_SIZE) continue;

    // unclip — PaddleOCR DBPostProcess 와 같은 식(넓이 × unclip_ratio ÷ 둘레)으로 사각형을 바깥으로 넓힌다
    const delta =
      (rect.width * rect.height * DET_UNCLIP_RATIO) / Math.max(2 * (rect.width + rect.height), 1e-6);
    const ew = rect.width + 2 * delta;
    const eh = rect.height + 2 * delta;
    if (Math.min(ew, eh) < DET_MIN_SIZE + 2) continue;

    const hw = ew / 2;
    const hh = eh / 2;
    const corners: Point[] = [
      [rect.cx - rect.ux * hw - rect.vx * hh, rect.cy - rect.uy * hw - rect.vy * hh],
      [rect.cx + rect.ux * hw - rect.vx * hh, rect.cy + rect.uy * hw - rect.vy * hh],
      [rect.cx + rect.ux * hw + rect.vx * hh, rect.cy + rect.uy * hw + rect.vy * hh],
      [rect.cx - rect.ux * hw + rect.vx * hh, rect.cy - rect.uy * hw + rect.vy * hh],
    ];
    const ordered = orderCorners(corners).map(([x, y]) => {
      return [
        Math.min(Math.max(x * scaleX, 0), origW),
        Math.min(Math.max(y * scaleY, 0), origH),
      ] as Point;
    }) as [Point, Point, Point, Point];
    quads.push({ tl: ordered[0], tr: ordered[1], br: ordered[2], bl: ordered[3], score });
  }
  return quads;
}

/** 검출 사각형 → 축 정렬 Bounding Box(원본 픽셀) */
export function quadToBBox(quad: DetQuad): { x: number; y: number; width: number; height: number } {
  const xs = [quad.tl[0], quad.tr[0], quad.br[0], quad.bl[0]];
  const ys = [quad.tl[1], quad.tr[1], quad.br[1], quad.bl[1]];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: round1(minX),
    y: round1(minY),
    width: round1(Math.max(maxX - minX, 0)),
    height: round1(Math.max(maxY - minY, 0)),
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/* ─────────────────────────── 크롭 · 인식(rec) ─────────────────────────── */

/** 인식 모델 입력 높이 · 가로 상한 */
export const REC_HEIGHT = 48;
export const REC_MAX_WIDTH = 3200;
/** 인식 신뢰도가 이 값보다 낮은 줄은 버린다 (PaddleOCR drop_score 기본값 0.5) */
export const CTC_DROP_SCORE = 0.5;

/**
 * 회전 사각형(검출 결과)을 원본 픽셀에서 잘라 RGB 크롭을 만든다.
 * 검출 사각형은 회전 직사각형이므로 평행사변형 사상(양선형 보간)으로 충분하다.
 * 세로로 긴 크롭(높이/너비 ≥ 1.5)은 PaddleOCR 처럼 반시계 방향으로 90° 돌려 글자가 가로로 읽히게 한다.
 */
export function cropQuad(image: RgbaImage, quad: DetQuad): RgbCrop | null {
  const { rgba, width: imgW, height: imgH } = image;
  const { tl, tr, br, bl } = quad;
  const topW = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
  const bottomW = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
  const leftH = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const rightH = Math.hypot(br[0] - tr[0], br[1] - tr[1]);
  const outW = Math.max(1, Math.round(Math.max(topW, bottomW)));
  const outH = Math.max(1, Math.round(Math.max(leftH, rightH)));
  if (outW < 2 || outH < 2) return null;

  const rgb = new Uint8Array(outW * outH * 3);
  const ax = tr[0] - tl[0];
  const ay = tr[1] - tl[1];
  const bx = bl[0] - tl[0];
  const by = bl[1] - tl[1];
  for (let y = 0; y < outH; y += 1) {
    const v = (y + 0.5) / outH;
    for (let x = 0; x < outW; x += 1) {
      const u = (x + 0.5) / outW;
      const sx = tl[0] + ax * u + bx * v - 0.5;
      const sy = tl[1] + ay * u + by * v - 0.5;
      const cx = sx < 0 ? 0 : sx > imgW - 1 ? imgW - 1 : sx;
      const cy = sy < 0 ? 0 : sy > imgH - 1 ? imgH - 1 : sy;
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = x0 + 1 < imgW ? x0 + 1 : x0;
      const y1 = y0 + 1 < imgH ? y0 + 1 : y0;
      const wx = cx - x0;
      const wy = cy - y0;
      const i00 = (y0 * imgW + x0) * 4;
      const i01 = (y0 * imgW + x1) * 4;
      const i10 = (y1 * imgW + x0) * 4;
      const i11 = (y1 * imgW + x1) * 4;
      const w00 = (1 - wx) * (1 - wy);
      const w01 = wx * (1 - wy);
      const w10 = (1 - wx) * wy;
      const w11 = wx * wy;
      const o = (y * outW + x) * 3;
      rgb[o] = rgba[i00] * w00 + rgba[i01] * w01 + rgba[i10] * w10 + rgba[i11] * w11;
      rgb[o + 1] =
        rgba[i00 + 1] * w00 + rgba[i01 + 1] * w01 + rgba[i10 + 1] * w10 + rgba[i11 + 1] * w11;
      rgb[o + 2] =
        rgba[i00 + 2] * w00 + rgba[i01 + 2] * w01 + rgba[i10 + 2] * w10 + rgba[i11 + 2] * w11;
    }
  }
  if (outH / outW >= 1.5) return rotateCrop90({ rgb, width: outW, height: outH }, outW, outH);
  return { rgb, width: outW, height: outH };
}

/** np.rot90 과 같은 반시계 방향 90° 회전 — 세로쓰기 줄을 가로로 읽는다. */
function rotateCrop90(crop: RgbCrop, width: number, height: number): RgbCrop {
  const outW = height;
  const outH = width;
  const rgb = new Uint8Array(outW * outH * 3);
  for (let y = 0; y < outH; y += 1) {
    // out[y][x] = src[x][width - 1 - y] : src row = x, src col = width - 1 - y
    const srcRow = y;
    for (let x = 0; x < outW; x += 1) {
      const srcY = srcRow;
      const srcX = width - 1 - x;
      const si = (srcY * width + srcX) * 3;
      const di = (y * outW + x) * 3;
      rgb[di] = crop.rgb[si];
      rgb[di + 1] = crop.rgb[si + 1];
      rgb[di + 2] = crop.rgb[si + 2];
    }
  }
  return { rgb, width: outW, height: outH };
}

/**
 * 인식 모델 입력 텐서 — 높이 48, 너비는 원본 비율(최대 3200), (x/127.5 − 1), BGR 순서 NCHW.
 */
export function buildRecInput(crop: RgbCrop): {
  data: Float32Array;
  width: number;
  height: number;
} {
  const height = REC_HEIGHT;
  const width = Math.max(
    1,
    Math.min(REC_MAX_WIDTH, Math.ceil((REC_HEIGHT * crop.width) / Math.max(crop.height, 1))),
  );
  const plane = width * height;
  const data = new Float32Array(3 * plane);
  const scaleX = crop.width / width;
  const scaleY = crop.height / height;
  for (let y = 0; y < height; y += 1) {
    const fy = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), crop.height - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, crop.height - 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x += 1) {
      const fx = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), crop.width - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, crop.width - 1);
      const wx = fx - x0;
      const i00 = (y0 * crop.width + x0) * 3;
      const i01 = (y0 * crop.width + x1) * 3;
      const i10 = (y1 * crop.width + x0) * 3;
      const i11 = (y1 * crop.width + x1) * 3;
      const w00 = (1 - wx) * (1 - wy);
      const w01 = wx * (1 - wy);
      const w10 = (1 - wx) * wy;
      const w11 = wx * wy;
      const r =
        crop.rgb[i00] * w00 + crop.rgb[i01] * w01 + crop.rgb[i10] * w10 + crop.rgb[i11] * w11;
      const g =
        crop.rgb[i00 + 1] * w00 +
        crop.rgb[i01 + 1] * w01 +
        crop.rgb[i10 + 1] * w10 +
        crop.rgb[i11 + 1] * w11;
      const b =
        crop.rgb[i00 + 2] * w00 +
        crop.rgb[i01 + 2] * w01 +
        crop.rgb[i10 + 2] * w10 +
        crop.rgb[i11 + 2] * w11;
      const out = y * width + x;
      data[out] = b / 127.5 - 1;
      data[plane + out] = g / 127.5 - 1;
      data[2 * plane + out] = r / 127.5 - 1;
    }
  }
  return { data, width, height };
}

/**
 * CTC greedy 디코딩 — 출력은 [1, T, C] 확률(softmax 포함).
 * 클래스 0 = blank, 1..N = 사전 글자, N+1 = 스페이스.
 */
export function decodeCtc(
  output: Float32Array,
  timesteps: number,
  classes: number,
  dict: readonly string[],
): { text: string; confidence: number } {
  const spaceIndex = dict.length + 1;
  let text = '';
  let confSum = 0;
  let confCount = 0;
  let prev = 0;
  for (let t = 0; t < timesteps; t += 1) {
    const base = t * classes;
    let best = 0;
    let bestProb = output[base];
    for (let c = 1; c < classes; c += 1) {
      const v = output[base + c];
      if (v > bestProb) {
        bestProb = v;
        best = c;
      }
    }
    if (best !== 0 && best !== prev) {
      if (best === spaceIndex) text += ' ';
      else if (best <= dict.length) text += dict[best - 1];
      confSum += bestProb;
      confCount += 1;
    }
    prev = best;
  }
  return { text, confidence: confCount > 0 ? confSum / confCount : 0 };
}

/**
 * 한국어 최소 후처리 — 모델이 흘려 쓴 문장부호 주변 공백 중 **명백히 안전한 것만** 되살린다.
 * - 숫자 천단위(1,234) · 소수점(1.5) · 날짜(2027-01-02) · URL(www.a.com) · 시간(1:23)은 건드리지 않는다.
 */
export function polishOcrText(text: string, hangulRules: boolean): string {
  let out = text.replace(/\s+/g, ' ').trim();
  if (!out) return '';
  // ! ? 뒤에 바로 글자가 붙으면 한 칸 띄운다 (예: "안녕하세요!오늘도" → "안녕하세요! 오늘도")
  out = out.replace(/([!?])(?=[\p{L}])/gu, '$1 ');
  if (hangulRules) {
    // 한글 문장 마침표/쉼표 뒤에 바로 한글이 붙은 경우만 띄운다 (예: "있습니다.다만" → "있습니다. 다만")
    out = out.replace(/(?<=[\uAC00-\uD7A3])\.(?=[\uAC00-\uD7A3])/g, '. ');
    out = out.replace(/(?<=[\uAC00-\uD7A3]),(?=[\uAC00-\uD7A3])/g, ', ');
    out = out.replace(/(?<=[\uAC00-\uD7A3])\s+([.,!?;:])/g, '$1');
  }
  return out.replace(/\s+/g, ' ').trim();
}

/* ─────────────────────────── 읽기 순서 ─────────────────────────── */

/**
 * 단(컬럼) 사이 세로 빈칸 판정 배율 — 빈칸 폭이 이 값 × 줄 높이 중앙값 이상이면
 * 좌우에 줄이 각각 2개 이상일 때 별도 단으로 나눠 왼쪽 단을 위→아래로 다 읽은 뒤 오른쪽 단을 읽는다.
 * (실측: 2단 안내문의 단 간격 ≈ 1.54 × 줄 높이)
 */
export const COLUMN_SPLIT_RATIO = 1.5;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

type Boxed = { bbox: { x: number; y: number; width: number; height: number } };

/** 한 단(또는 단이 없는 영역) 안에서 줄을 위→아래 · 같은 높이는 왼→오른쪽으로 정렬한다. */
function sortRows<T extends Boxed>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) =>
    a.bbox.y === b.bbox.y ? a.bbox.x - b.bbox.x : a.bbox.y - b.bbox.y,
  );
  const rows: Array<{ top: number; bottom: number; items: T[] }> = [];
  for (const item of sorted) {
    const top = item.bbox.y;
    const bottom = item.bbox.y + item.bbox.height;
    let placed = false;
    for (const row of rows) {
      const overlap = Math.min(row.bottom, bottom) - Math.max(row.top, top);
      if (overlap >= 0.5 * Math.min(row.bottom - row.top, bottom - top)) {
        row.items.push(item);
        row.top = Math.min(row.top, top);
        row.bottom = Math.max(row.bottom, bottom);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push({ top, bottom, items: [item] });
  }
  rows.sort((a, b) => a.top - b.top);
  const out: T[] = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.bbox.x - b.bbox.x);
    out.push(...row.items);
  }
  return out;
}

/**
 * 2단 문서를 포함한 읽기 순서 정렬 — 세로로 뚫린 가장 왼쪽 큰 빈칸(≥ 1.5 × 줄 높이 중앙값)을 찾아
 * 단을 나누고, 왼쪽 단 → 오른쪽 단 순서로 각 단을 위→아래로 읽는다. 빈칸이 없으면 줄 높이(행) 기준으로 정렬한다.
 */
export function sortLinesReadingOrder<T extends Boxed>(items: T[]): T[] {
  if (items.length <= 1) return [...items];
  const medH = median(items.map((item) => item.bbox.height));
  const intervals = items
    .map((item) => [item.bbox.x, item.bbox.x + item.bbox.width] as [number, number])
    .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const merged: Array<[number, number]> = [];
  for (const [a, b] of intervals) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) {
      if (b > last[1]) last[1] = b;
    } else {
      merged.push([a, b]);
    }
  }
  let splitX: number | null = null;
  for (let i = 0; i < merged.length - 1; i += 1) {
    const gap = merged[i + 1][0] - merged[i][1];
    if (!(medH > 0) || gap < COLUMN_SPLIT_RATIO * medH) continue;
    const candidate = (merged[i][1] + merged[i + 1][0]) / 2;
    const left = items.filter((item) => item.bbox.x + item.bbox.width / 2 < candidate);
    const right = items.filter((item) => item.bbox.x + item.bbox.width / 2 >= candidate);
    if (left.length >= 2 && right.length >= 2) {
      splitX = candidate;
      break; // 왼쪽에서 가장 먼저 나오는 유효한 빈칸에서 나눈다
    }
  }
  if (splitX === null) return sortRows(items);
  const left = items.filter((item) => item.bbox.x + item.bbox.width / 2 < splitX);
  const right = items.filter((item) => item.bbox.x + item.bbox.width / 2 >= splitX);
  return [...sortLinesReadingOrder(left), ...sortLinesReadingOrder(right)];
}
