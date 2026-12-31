/**
 * 온디바이스 AI 보정 순수 연산 (LaMa · UVDoc · DocAligner) — DOM · canvas · onnxruntime 의존 0.
 *
 * 같은 코드가 두 곳에서 실행된다.
 *  - `workers/onnxWorker.ts` — 전용 Web Worker (기본 경로 · 메인 스레드 블로킹 0)
 *  - 메인 스레드 폴백 (`lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts` — Worker 미지원 · 생성 실패 환경)
 *
 * 입력은 항상 raw 픽셀 버퍼(`Uint8ClampedArray` RGBA · `Float32Array`)라 `ImageData` · `HTMLCanvasElement`
 * 없이 동작한다. 계산식 · 상수는 기존 메인 스레드 구현과 동일해 두 경로의 결과가 픽셀 단위로 같다.
 */

import type { CornerDetectionResult, DocCorners, Point } from './docScan';

/* ═════════════════════════════ LaMa (손가락 지우기) ═════════════════════════ */

/** 모델 입출력 크기 (512×512 정사각) */
export const LAMA_INPUT_SIZE = 512;
/** 패치 주변 컨텍스트 여백 — 마스크 박스 크기의 1.0배 (최소 96px) */
const PATCH_MARGIN_RATIO = 1.0;
const PATCH_MIN_MARGIN = 96;
/**
 * 손가락 안전 여백 비율(원본 이미지 긴 변 기준) — 2400px → 약 53px.
 * 손가락 둘레의 그림자 · 반투명 후광까지 지움 영역에 넣는다.
 */
export const FINGER_SAFETY_MARGIN_RATIO = 0.022;
/** 512 패치 그리드에서 마스크 경계를 1칸 더 넓힌다(다운샘플 손실 보정 — 모델 마스크가 합성 마스크를 덮게) */
const MASK_GRID_EDGE_DILATE = 1;
/** 원본 합성 경계의 바깥쪽 페더링 폭 px */
const FEATHER_RADIUS = 3;

export interface LamaPatchRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 마스크에서 0 이 아닌 픽셀 수 (길이가 기대치와 다르면 0 — 마스크 없음으로 본다) */
export function countMaskPixels(mask: Uint8Array, expectedLength: number): number {
  if (expectedLength <= 0 || mask.length !== expectedLength) return 0;
  let count = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i]) count += 1;
  }
  return count;
}

/** 원본 이미지 해상도 기준 손가락 안전 여백 px — 긴 변 2400px → 약 53px */
export function fingerSafetyRadius(width: number, height: number): number {
  const longSide = Math.max(0, width, height);
  if (longSide === 0) return 0;
  return Math.max(1, Math.round(longSide * FINGER_SAFETY_MARGIN_RATIO));
}

/**
 * 원본 해상도 이진 마스크 팽창(정사각형 구조 요소 · 분리형) — 행/열의 1 구간을 좌우·위아래로 `radius` 만큼
 * 확장한다. 구간 확장 + 누적 합(O(W·H))이라 2400px 이미지에서도 수십 ms 안에 끝난다.
 * 반환은 새 0/1 배열(`Uint8Array`)이며 입력 마스크는 건드리지 않는다.
 */
export function dilateMaskBinary(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const out = new Uint8Array(w * h);
  const n = Math.min(out.length, mask.length);
  for (let i = 0; i < n; i += 1) out[i] = mask[i] ? 1 : 0;
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || w === 0 || h === 0) return out;

  // ① 가로 — 각 행의 1 구간 [s, e] → [s-r, e+r]
  const diff = new Int32Array(w + 1);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    diff.fill(0);
    let x = 0;
    while (x < w) {
      if (!out[row + x]) {
        x += 1;
        continue;
      }
      const s = x;
      while (x < w && out[row + x]) x += 1;
      const a = Math.max(0, s - r);
      const b = Math.min(w - 1, x - 1 + r);
      diff[a] += 1;
      diff[b + 1] -= 1;
    }
    let cover = 0;
    for (let xx = 0; xx < w; xx += 1) {
      cover += diff[xx];
      out[row + xx] = cover > 0 ? 1 : 0;
    }
  }
  // ② 세로 — 각 열의 1 구간 [s, e] → [s-r, e+r]
  const colDiff = new Int32Array(h + 1);
  for (let x = 0; x < w; x += 1) {
    colDiff.fill(0);
    let y = 0;
    while (y < h) {
      if (!out[y * w + x]) {
        y += 1;
        continue;
      }
      const s = y;
      while (y < h && out[y * w + x]) y += 1;
      const a = Math.max(0, s - r);
      const b = Math.min(h - 1, y - 1 + r);
      colDiff[a] += 1;
      colDiff[b + 1] -= 1;
    }
    let cover = 0;
    for (let yy = 0; yy < h; yy += 1) {
      cover += colDiff[yy];
      out[yy * w + x] = cover > 0 ? 1 : 0;
    }
  }
  return out;
}

/**
 * 마스크 bounding box 주변에 컨텍스트 여백을 붙인 정사각 패치 영역을 계산한다.
 * (문서 경계는 클램핑 — 패치가 캔버스 밖으로 나가지 않는다)
 * 마스크가 비어 있으면 null.
 */
export function findLamaPatchRect(
  width: number,
  height: number,
  workMask: Uint8Array,
): LamaPatchRect | null {
  if (width <= 0 || height <= 0) return null;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!workMask[row + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  if (boxW <= 0 || boxH <= 0) return null;
  const core = Math.max(boxW, boxH);
  const margin = Math.max(PATCH_MIN_MARGIN, Math.round(core * PATCH_MARGIN_RATIO));
  const patchW = Math.min(width, Math.max(core + margin * 2, boxW));
  const patchH = Math.min(height, Math.max(core + margin * 2, boxH));
  if (patchW < 8 || patchH < 8) return null;
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;
  const x = Math.max(0, Math.min(width - patchW, Math.round(cx - patchW / 2)));
  const y = Math.max(0, Math.min(height - patchH, Math.round(cy - patchH / 2)));
  return { x, y, width: patchW, height: patchH };
}

/** 전체 RGBA 이미지에서 패치 영역만 잘라낸다(canvas `getImageData(rect)` 와 같은 사본). */
export function extractPatchRgba(
  rgba: Uint8ClampedArray,
  width: number,
  rect: LamaPatchRect,
): Uint8ClampedArray {
  const patch = new Uint8ClampedArray(rect.width * rect.height * 4);
  for (let y = 0; y < rect.height; y += 1) {
    const srcStart = ((rect.y + y) * width + rect.x) * 4;
    patch.set(rgba.subarray(srcStart, srcStart + rect.width * 4), y * rect.width * 4);
  }
  return patch;
}

/** 패치 영역의 작업 마스크(팽창 마스크를 패치 좌표로 크롭 · 0/1 이진화) */
export function buildLamaPatchMask(
  workMask: Uint8Array,
  width: number,
  rect: LamaPatchRect,
): Uint8Array {
  const patchMask = new Uint8Array(rect.width * rect.height);
  for (let y = 0; y < rect.height; y += 1) {
    const srcRow = (rect.y + y) * width + rect.x;
    const dstRow = y * rect.width;
    for (let x = 0; x < rect.width; x += 1) {
      patchMask[dstRow + x] = workMask[srcRow + x] > 0 ? 1 : 0;
    }
  }
  return patchMask;
}

/** 512×512 이진 마스크 팽창 (분리형 최댓값 필터) — 경계 soft edge 를 지움 영역으로 삼킨다. */
function dilateBinary(input: Uint8Array, size: number, radius: number): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return input;
  const horizontal = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      if (!input[row + x]) continue;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(size - 1, x + r);
      for (let xx = x0; xx <= x1; xx += 1) horizontal[row + xx] = 1;
    }
  }
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      if (!horizontal[row + x]) continue;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(size - 1, y + r);
      for (let yy = y0; yy <= y1; yy += 1) out[yy * size + x] = 1;
    }
  }
  return out;
}

function toBinaryU8(values: Float32Array): Uint8Array {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i += 1) out[i] = values[i] > 0 ? 1 : 0;
  return out;
}

/**
 * 패치(RGB) 를 `512×512` float32 NCHW RGB `0..1` 로, 마스크(0/1) 를 `512×512` 이진(0/1)으로
 * 리사이즈한다. half-pixel center bilinear — 마스크는 보간값이 0보다 크면 1(지움)로 이진화해
 * 반투명 가장자리 픽셀도 전부 지움 영역으로 포함한다.
 */
export function preprocessLamaPatch(
  patchData: Uint8ClampedArray,
  patchWidth: number,
  patchHeight: number,
  patchMask: Uint8Array,
): { image: Float32Array; mask: Float32Array } {
  const size = LAMA_INPUT_SIZE;
  const plane = size * size;
  const image = new Float32Array(3 * plane);
  const mask = new Float32Array(plane);

  const x0s = new Int32Array(size);
  const x1s = new Int32Array(size);
  const txs = new Float32Array(size);
  for (let x = 0; x < size; x += 1) {
    const sx = Math.max(0, Math.min(patchWidth - 1, ((x + 0.5) * patchWidth) / size - 0.5));
    const x0 = Math.floor(sx);
    x0s[x] = x0;
    x1s[x] = Math.min(patchWidth - 1, x0 + 1);
    txs[x] = sx - x0;
  }

  for (let y = 0; y < size; y += 1) {
    const sy = Math.max(0, Math.min(patchHeight - 1, ((y + 0.5) * patchHeight) / size - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(patchHeight - 1, y0 + 1);
    const ty = sy - y0;
    const w0 = 1 - ty;
    const row0 = y0 * patchWidth;
    const row1 = y1 * patchWidth;
    const outRow = y * size;
    for (let x = 0; x < size; x += 1) {
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const i00 = row0 + xa;
      const i10 = row0 + xb;
      const i01 = row1 + xa;
      const i11 = row1 + xb;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const p00 = i00 * 4;
      const p10 = i10 * 4;
      const p01 = i01 * 4;
      const p11 = i11 * 4;
      const o = outRow + x;
      image[o] =
        (patchData[p00] * w00 + patchData[p10] * w10 + patchData[p01] * w01 + patchData[p11] * w11) /
        255;
      image[plane + o] =
        (patchData[p00 + 1] * w00 +
          patchData[p10 + 1] * w10 +
          patchData[p01 + 1] * w01 +
          patchData[p11 + 1] * w11) /
        255;
      image[2 * plane + o] =
        (patchData[p00 + 2] * w00 +
          patchData[p10 + 2] * w10 +
          patchData[p01 + 2] * w01 +
          patchData[p11 + 2] * w11) /
        255;
      // 마스크 — 0/1 이진(보간값 > 0 이면 지움) · soft edge 까지 전부 지움 영역
      const m =
        patchMask[i00] * w00 + patchMask[i10] * w10 + patchMask[i01] * w01 + patchMask[i11] * w11;
      mask[o] = m > 0 ? 1 : 0;
    }
  }

  const dilated =
    MASK_GRID_EDGE_DILATE > 0 ? dilateBinary(toBinaryU8(mask), size, MASK_GRID_EDGE_DILATE) : null;
  if (dilated) {
    for (let i = 0; i < plane; i += 1) mask[i] = dilated[i] ? 1 : 0;
  }
  return { image, mask };
}

/**
 * LaMa 출력(`[1, 3, 512, 512]` RGB 0..255)을 패치 크기로 되돌리며 마스크 영역(+바깥쪽 페더링)만
 * 전체 RGBA 버퍼에 합성한다. 마스크 밖(페더링 링 바깥) 픽셀은 원본 그대로 보존한다.
 */
export function composeLamaOutput(
  rgba: Uint8ClampedArray,
  width: number,
  rect: LamaPatchRect,
  patchMask: Uint8Array,
  outputData: Float32Array,
): void {
  const size = LAMA_INPUT_SIZE;
  const plane = size * size;
  const pw = rect.width;
  const ph = rect.height;

  // 마스크 밖 페더링용 거리장(패치 좌표)
  const dist = new Int16Array(pw * ph).fill(-1);
  const queue = new Int32Array(pw * ph);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < patchMask.length; i += 1) {
    if (patchMask[i]) {
      dist[i] = 0;
      queue[tail] = i;
      tail += 1;
    }
  }
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const d = dist[idx];
    if (d >= FEATHER_RADIUS) continue;
    const x = idx % pw;
    const y = (idx - x) / pw;
    const next = d + 1;
    if (x > 0 && dist[idx - 1] < 0) {
      dist[idx - 1] = next;
      queue[tail] = idx - 1;
      tail += 1;
    }
    if (x < pw - 1 && dist[idx + 1] < 0) {
      dist[idx + 1] = next;
      queue[tail] = idx + 1;
      tail += 1;
    }
    if (y > 0 && dist[idx - pw] < 0) {
      dist[idx - pw] = next;
      queue[tail] = idx - pw;
      tail += 1;
    }
    if (y < ph - 1 && dist[idx + pw] < 0) {
      dist[idx + pw] = next;
      queue[tail] = idx + pw;
      tail += 1;
    }
  }

  const x0s = new Int32Array(pw);
  const x1s = new Int32Array(pw);
  const txs = new Float32Array(pw);
  for (let x = 0; x < pw; x += 1) {
    const sx = Math.max(0, Math.min(size - 1, ((x + 0.5) * size) / pw - 0.5));
    const x0 = Math.floor(sx);
    x0s[x] = x0;
    x1s[x] = Math.min(size - 1, x0 + 1);
    txs[x] = sx - x0;
  }
  for (let y = 0; y < ph; y += 1) {
    const sy = Math.max(0, Math.min(size - 1, ((y + 0.5) * size) / ph - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(size - 1, y0 + 1);
    const ty = sy - y0;
    const w0 = 1 - ty;
    const row0 = y0 * size;
    const row1 = y1 * size;
    const patchRow = y * pw;
    for (let x = 0; x < pw; x += 1) {
      const idx = patchRow + x;
      const d = dist[idx];
      if (d < 0) continue; // 마스크 밖(페더링 링 바깥) — 원본 그대로 보존
      const alpha = d === 0 ? 1 : 1 - d / (FEATHER_RADIUS + 1);
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const i00 = row0 + xa;
      const i10 = row0 + xb;
      const i01 = row1 + xa;
      const i11 = row1 + xb;
      const r =
        outputData[i00] * w00 + outputData[i10] * w10 + outputData[i01] * w01 + outputData[i11] * w11;
      const g =
        outputData[plane + i00] * w00 +
        outputData[plane + i10] * w10 +
        outputData[plane + i01] * w01 +
        outputData[plane + i11] * w11;
      const b =
        outputData[2 * plane + i00] * w00 +
        outputData[2 * plane + i10] * w10 +
        outputData[2 * plane + i01] * w01 +
        outputData[2 * plane + i11] * w11;
      const p = ((rect.y + y) * width + rect.x + x) * 4;
      if (alpha >= 1) {
        rgba[p] = Math.max(0, Math.min(255, Math.round(r)));
        rgba[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        rgba[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
      } else {
        rgba[p] = Math.max(0, Math.min(255, Math.round(rgba[p] * (1 - alpha) + r * alpha)));
        rgba[p + 1] = Math.max(
          0,
          Math.min(255, Math.round(rgba[p + 1] * (1 - alpha) + g * alpha)),
        );
        rgba[p + 2] = Math.max(
          0,
          Math.min(255, Math.round(rgba[p + 2] * (1 - alpha) + b * alpha)),
        );
      }
      rgba[p + 3] = 255;
    }
  }
}

/* ═════════════════════════════ UVDoc (곡면 펴기) ═════════════════════════════ */

/** UVDoc 모델 입력 크기 (H, W) */
export const UVDOC_INPUT_HEIGHT = 712;
export const UVDOC_INPUT_WIDTH = 488;
/** 출력 캔버스 최대 변 (업스케일 방지 상한) */
export const UVDOC_MAX_OUTPUT_SIDE = 2400;

/**
 * 원본 픽셀(RGBA) → `[1, 3, 712, 488]` float32 NCHW, BGR 0..1.
 * `align_corners=true` bilinear 리사이즈 (픽셀 0 ↔ 0, 마지막 픽셀 ↔ 마지막 픽셀).
 */
export function preprocessUvdocInput(
  rgba: Uint8ClampedArray,
  sw: number,
  sh: number,
): Float32Array {
  const plane = UVDOC_INPUT_WIDTH * UVDOC_INPUT_HEIGHT;
  const out = new Float32Array(plane * 3);

  const x0s = new Int32Array(UVDOC_INPUT_WIDTH);
  const x1s = new Int32Array(UVDOC_INPUT_WIDTH);
  const txs = new Float32Array(UVDOC_INPUT_WIDTH);
  for (let x = 0; x < UVDOC_INPUT_WIDTH; x += 1) {
    const sx = (x * (sw - 1)) / (UVDOC_INPUT_WIDTH - 1);
    const x0 = Math.min(sw - 1, Math.floor(sx));
    x0s[x] = x0;
    x1s[x] = Math.min(sw - 1, x0 + 1);
    txs[x] = sx - x0;
  }

  for (let y = 0; y < UVDOC_INPUT_HEIGHT; y += 1) {
    const sy = (y * (sh - 1)) / (UVDOC_INPUT_HEIGHT - 1);
    const y0 = Math.min(sh - 1, Math.floor(sy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = sy - y0;
    const w0 = 1 - ty;
    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const rowOut = y * UVDOC_INPUT_WIDTH;
    for (let x = 0; x < UVDOC_INPUT_WIDTH; x += 1) {
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const i00 = (row0 + xa) * 4;
      const i10 = (row0 + xb) * 4;
      const i01 = (row1 + xa) * 4;
      const i11 = (row1 + xb) * 4;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const r = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
      const g = rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
      const b = rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;
      const p = rowOut + x;
      // BGR 순서 · 0..1 정규화
      out[p] = b / 255;
      out[plane + p] = g / 255;
      out[2 * plane + p] = r / 255;
    }
  }
  return out;
}

export interface UvdocResampleResult {
  width: number;
  height: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * UVDoc 그리드 출력(`[1, 2, 45, 31]` 정규화 좌표)으로 원본 픽셀을 곡면 보정한다.
 *
 * 출력 크기는 그리드가 매핑하는 페이지 bbox(원본 픽셀 기준)의 가로/세로로 정한다(최대 변 2400px 캡).
 * 그리드(45×31) → 출력 픽셀별 `align_corners=true` bilinear 업샘플 → 원본 bilinear 리샘플링(가장자리 replicate).
 */
export function resampleUvdocOutput(
  grid: Float32Array,
  gh: number,
  gw: number,
  rgba: Uint8ClampedArray,
  sw: number,
  sh: number,
): UvdocResampleResult {
  // 1) 그리드가 매핑하는 페이지 bbox (원본 픽셀 좌표)
  const gridChannelSize = gh * gw;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < gridChannelSize; i += 1) {
    const gx = grid[i];
    const gy = grid[gridChannelSize + i];
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    const px = ((gx + 1) * 0.5) * (sw - 1);
    const py = ((gy + 1) * 0.5) * (sh - 1);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY)
  ) {
    minX = 0;
    maxX = sw - 1;
    minY = 0;
    maxY = sh - 1;
  }
  minX = Math.max(0, Math.min(sw - 1, minX));
  maxX = Math.max(0, Math.min(sw - 1, maxX));
  minY = Math.max(0, Math.min(sh - 1, minY));
  maxY = Math.max(0, Math.min(sh - 1, maxY));
  if (maxX - minX < 4 || maxY - minY < 4) {
    minX = 0;
    maxX = sw - 1;
    minY = 0;
    maxY = sh - 1;
  }

  let outW = Math.max(16, Math.round(maxX - minX));
  let outH = Math.max(16, Math.round(maxY - minY));
  const longest = Math.max(outW, outH);
  if (longest > UVDOC_MAX_OUTPUT_SIDE) {
    const scale = UVDOC_MAX_OUTPUT_SIDE / longest;
    outW = Math.max(16, Math.round(outW * scale));
    outH = Math.max(16, Math.round(outH * scale));
  }

  // 2) 그리드 업샘플(align_corners=true bilinear) + 원본 이미지 리샘플
  const out = new Uint8ClampedArray(outW * outH * 4);

  const gwMinus1 = gw - 1;
  const ghMinus1 = gh - 1;
  const gxStep = gwMinus1 / (outW - 1);
  const gyStep = ghMinus1 / (outH - 1);
  const swMinus1 = sw - 1;
  const shMinus1 = sh - 1;

  let p = 0;
  for (let v = 0; v < outH; v += 1) {
    const gyGrid = Math.max(0, Math.min(ghMinus1, v * gyStep));
    const gy0 = Math.floor(gyGrid);
    const gy1 = Math.min(ghMinus1, gy0 + 1);
    const ty = gyGrid - gy0;
    const gyW0 = 1 - ty;
    const r0 = gy0 * gw;
    const r1 = gy1 * gw;
    for (let u = 0; u < outW; u += 1) {
      const gxGrid = Math.max(0, Math.min(gwMinus1, u * gxStep));
      const gx0 = Math.floor(gxGrid);
      const gx1 = Math.min(gwMinus1, gx0 + 1);
      const tx = gxGrid - gx0;
      const gxW0 = 1 - tx;

      const w00 = gxW0 * gyW0;
      const w10 = tx * gyW0;
      const w01 = gxW0 * ty;
      const w11 = tx * ty;

      const i00 = r0 + gx0;
      const i10 = r0 + gx1;
      const i01 = r1 + gx0;
      const i11 = r1 + gx1;

      // 정규화(-1..1) 그리드 좌표 (ch0 = x, ch1 = y)
      const gx = grid[i00] * w00 + grid[i10] * w10 + grid[i01] * w01 + grid[i11] * w11;
      const gy =
        grid[gridChannelSize + i00] * w00 +
        grid[gridChannelSize + i10] * w10 +
        grid[gridChannelSize + i01] * w01 +
        grid[gridChannelSize + i11] * w11;

      // 원본 픽셀 좌표 + 가장자리 replicate
      let px = ((gx + 1) * 0.5) * swMinus1;
      let py = ((gy + 1) * 0.5) * shMinus1;
      if (px < 0) px = 0;
      else if (px > swMinus1) px = swMinus1;
      if (py < 0) py = 0;
      else if (py > shMinus1) py = shMinus1;

      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = px - x0;
      const fy = py - y0;
      const sxW0 = 1 - fx;
      const syW0 = 1 - fy;
      const s00 = (y0 * sw + x0) * 4;
      const s10 = (y0 * sw + x1) * 4;
      const s01 = (y1 * sw + x0) * 4;
      const s11 = (y1 * sw + x1) * 4;
      const sw00 = sxW0 * syW0;
      const sw10 = fx * syW0;
      const sw01 = sxW0 * fy;
      const sw11 = fx * fy;
      out[p] = rgba[s00] * sw00 + rgba[s10] * sw10 + rgba[s01] * sw01 + rgba[s11] * sw11;
      out[p + 1] =
        rgba[s00 + 1] * sw00 + rgba[s10 + 1] * sw10 + rgba[s01 + 1] * sw01 + rgba[s11 + 1] * sw11;
      out[p + 2] =
        rgba[s00 + 2] * sw00 + rgba[s10 + 2] * sw10 + rgba[s01 + 2] * sw01 + rgba[s11 + 2] * sw11;
      out[p + 3] = 255;
      p += 4;
    }
  }
  return { width: outW, height: outH, rgba: out };
}

/* ═════════════════════════ DocAligner (문서 4모서리 감지) ═════════════════════════ */

/** 모델 입력 크기 (정사각 256×256 스트레치) */
export const DOCALIGNER_INPUT_SIZE = 256;
/** 출력 heatmap 한 변 (128×128 = 입력의 1/2 해상도) */
export const DOCALIGNER_HEATMAP_SIZE = 128;
/** heatmap peak 임계값 — 공식 기본값 0.3 보다 낮춰 저조도에서 약한 모서리 응답을 살린다(문서 없는 배경 실측 peak < 0.03) */
export const DOCALIGNER_HEATMAP_THRESHOLD = 0.2;

/** 이 평균 휘도(0~255) 미만이면 저조도로 보고 추론 입력에만 밝기 · 대비 보정을 적용한다 */
export const DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD = 110;
/** 1차 추론 실패(null) 시 보정본으로 한 번 더 시도하는 상한 평균 휘도(이보다 밝으면 재시도하지 않는다) */
export const DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD = 150;
/** 적응형 감마 범위 — 어두울수록 낮은 값(밝게) */
export const DOCALIGNER_LOWLIGHT_GAMMA_MIN = 0.5;
export const DOCALIGNER_LOWLIGHT_GAMMA_MAX = 0.7;
/** 퍼센타일 스트레치 하한 · 상한 (%) */
export const DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT = 2;
export const DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT = 98;
/** 스트레치 구간이 이보다 좁으면(단색에 가까운 프레임) 이 폭으로 벌려 노이즈 폭주를 막는다 */
export const DOCALIGNER_LOWLIGHT_MIN_RANGE = 0.08;

export interface DocAlignerLuminanceStats {
  /** 평균 휘도 (0~255) */
  mean: number;
  /** 2% · 98% 휘도 퍼센타일 (0~255) */
  p2: number;
  p98: number;
}

/**
 * 원본 픽셀(RGBA) → `[1, 3, 256, 256]` float32 NCHW, **BGR 0..1**.
 * cv2 `INTER_LINEAR` 과 같은 하프픽셀 중심 매핑(`(dst + 0.5) * src / dst - 0.5`)으로
 * 종횡비 그대로 256×256 으로 스트레치한다(레터박스 없음 — DocAligner 공식 전처리와 동일).
 */
export function preprocessDocAlignerPixels(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
): Float32Array {
  const dst = DOCALIGNER_INPUT_SIZE;
  const plane = dst * dst;
  const out = new Float32Array(plane * 3);

  const x0s = new Int32Array(dst);
  const x1s = new Int32Array(dst);
  const txs = new Float32Array(dst);
  for (let x = 0; x < dst; x += 1) {
    const sx = ((x + 0.5) * sw) / dst - 0.5;
    if (sx <= 0) {
      x0s[x] = 0;
      x1s[x] = 0;
      txs[x] = 0;
    } else if (sx >= sw - 1) {
      x0s[x] = sw - 1;
      x1s[x] = sw - 1;
      txs[x] = 0;
    } else {
      const x0 = Math.floor(sx);
      x0s[x] = x0;
      x1s[x] = Math.min(sw - 1, x0 + 1);
      txs[x] = sx - x0;
    }
  }

  for (let y = 0; y < dst; y += 1) {
    const sy = ((y + 0.5) * sh) / dst - 0.5;
    let y0: number;
    let y1: number;
    let ty: number;
    if (sy <= 0) {
      y0 = 0;
      y1 = 0;
      ty = 0;
    } else if (sy >= sh - 1) {
      y0 = sh - 1;
      y1 = sh - 1;
      ty = 0;
    } else {
      y0 = Math.floor(sy);
      y1 = Math.min(sh - 1, y0 + 1);
      ty = sy - y0;
    }
    const w0 = 1 - ty;
    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const rowOut = y * dst;
    for (let x = 0; x < dst; x += 1) {
      const xa = x0s[x];
      const xb = x1s[x];
      const tx = txs[x];
      const wa = 1 - tx;
      const i00 = (row0 + xa) * 4;
      const i10 = (row0 + xb) * 4;
      const i01 = (row1 + xa) * 4;
      const i11 = (row1 + xb) * 4;
      const w00 = wa * w0;
      const w10 = tx * w0;
      const w01 = wa * ty;
      const w11 = tx * ty;
      const r = data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
      const g =
        data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
      const b =
        data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
      const p = rowOut + x;
      // BGR 순서 · 0..1 정규화
      out[p] = b / 255;
      out[plane + p] = g / 255;
      out[2 * plane + p] = r / 255;
    }
  }
  return out;
}

/**
 * `[1, 3, 256, 256]` BGR 0..1 버퍼에서 휘도(Y) 평균과 2% · 98% 퍼센타일을 256빈 히스토그램으로 빠르게 구한다.
 * (65,536픽셀 순회 한 번 — 원본 픽셀에는 아무것도 쓰지 않는다)
 */
export function analyzeDocAlignerLuminance(input: Float32Array): DocAlignerLuminanceStats {
  const plane = DOCALIGNER_INPUT_SIZE * DOCALIGNER_INPUT_SIZE;
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < plane; i += 1) {
    const b = input[i];
    const g = input[plane + i];
    const r = input[2 * plane + i];
    let y = Math.round((0.114 * b + 0.587 * g + 0.299 * r) * 255);
    if (y < 0) y = 0;
    else if (y > 255) y = 255;
    hist[y] += 1;
    sum += y;
  }
  const lowCount = Math.floor(plane * (DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT / 100));
  const highCount = Math.ceil(plane * (DOCALIGNER_LOWLIGHT_STRETCH_HIGH_PCT / 100));
  let acc = 0;
  let p2 = 0;
  let p98 = 255;
  let gotLow = false;
  let gotHigh = false;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (!gotLow && acc > lowCount) {
      p2 = v;
      gotLow = true;
    }
    if (!gotHigh && acc >= highCount) {
      p98 = v;
      gotHigh = true;
    }
    if (gotLow && gotHigh) break;
  }
  if (p98 < p2) p98 = p2;
  return { mean: sum / plane, p2, p98 };
}

/** 평균 휘도에 따른 적응형 감마 (어두울수록 작아 밝게) */
export function lowLightGammaForMean(mean: number): number {
  const t = Math.max(0, Math.min(1, (mean - 20) / 90));
  return (
    DOCALIGNER_LOWLIGHT_GAMMA_MIN +
    (DOCALIGNER_LOWLIGHT_GAMMA_MAX - DOCALIGNER_LOWLIGHT_GAMMA_MIN) * t
  );
}

/**
 * 저조도 보정 — 준비된 256×256 BGR 버퍼를 **제자리에서** 변환한다(원본 이미지 아님).
 * ① 휘도 2%~98% 퍼센타일 스트레치(채널 비율 유지) → ② 적응형 감마(mean 기반 0.5~0.7)로 밝게.
 */
export function boostDocAlignerLowLight(input: Float32Array, stats: DocAlignerLuminanceStats): void {
  const plane = DOCALIGNER_INPUT_SIZE * DOCALIGNER_INPUT_SIZE;
  let lo = stats.p2 / 255;
  let hi = stats.p98 / 255;
  if (hi - lo < DOCALIGNER_LOWLIGHT_MIN_RANGE) {
    hi = Math.min(1, lo + DOCALIGNER_LOWLIGHT_MIN_RANGE);
    if (hi - lo < DOCALIGNER_LOWLIGHT_MIN_RANGE) lo = Math.max(0, hi - DOCALIGNER_LOWLIGHT_MIN_RANGE);
  }
  const inv = 1 / (hi - lo);
  const gamma = lowLightGammaForMean(stats.mean);
  // 0~1 구간 1024단계 룩업 테이블 (BGR 3채널 × 65,536픽셀 pow 호출 제거)
  const lut = new Float32Array(1025);
  for (let i = 0; i <= 1024; i += 1) {
    let v = (i / 1024 - lo) * inv;
    if (v < 0) v = 0;
    else if (v > 1) v = 1;
    lut[i] = Math.pow(v, gamma);
  }
  const total = plane * 3;
  for (let i = 0; i < total; i += 1) {
    let idx = Math.round(input[i] * 1024);
    if (idx < 0) idx = 0;
    else if (idx > 1024) idx = 1024;
    input[i] = lut[idx];
  }
}

/** 0..255 히스토그램의 Otsu 임계값 (cv2.THRESH_OTSU 와 같은 between-class variance 최대화) */
function otsuThresholdFromUint8Histogram(hist: Uint32Array, total: number): number {
  let sum = 0;
  for (let v = 0; v < 256; v += 1) sum += v * hist[v];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return best;
}

interface HeatCornerPoint {
  peak: number;
  x: number;
  y: number;
}

/**
 * heatmap 한 채널에서 모서리 하나를 뽑는다 (DocAligner 공식 postprocess 와 동일).
 * 임계값 미만은 0 → 8비트 → Otsu 이진화 → 최대 면적 8-연결 요소의 무게중심 → 정규화 좌표.
 */
function extractCornerFromHeatmapChannel(
  heatmap: Float32Array,
  offset: number,
  gh: number,
  gw: number,
  threshold: number,
): HeatCornerPoint | null {
  const total = gh * gw;
  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    const v = heatmap[offset + i];
    if (v > peak) peak = v;
  }
  if (peak < threshold) return null;

  const q = new Uint8Array(total);
  const hist = new Uint32Array(256);
  let above = 0;
  for (let i = 0; i < total; i += 1) {
    const v = heatmap[offset + i];
    if (v < threshold) continue;
    let qv = Math.round(v * 255);
    if (qv > 255) qv = 255;
    if (qv < 1) qv = 1;
    q[i] = qv;
    hist[qv] += 1;
    above += 1;
  }
  if (above === 0) return null;
  hist[0] = total - above;
  const t = otsuThresholdFromUint8Histogram(hist, total);

  // Otsu 이진화(q > t) → 8-연결 요소 중 최대 면적의 무게중심
  const labels = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let bestArea = 0;
  let bestSumX = 0;
  let bestSumY = 0;
  let nextId = 0;
  for (let start = 0; start < total; start += 1) {
    if (q[start] <= t || labels[start] !== -1) continue;
    const id = nextId;
    nextId += 1;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    labels[start] = id;
    let area = 0;
    let sumX = 0;
    let sumY = 0;
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      area += 1;
      const x = idx % gw;
      const y = (idx - x) / gw;
      sumX += x;
      sumY += y;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= gw) continue;
          const n = ny * gw + nx;
          if (q[n] > t && labels[n] === -1) {
            labels[n] = id;
            queue[tail] = n;
            tail += 1;
          }
        }
      }
    }
    if (area > bestArea) {
      bestArea = area;
      bestSumX = sumX;
      bestSumY = sumY;
    }
  }
  if (bestArea === 0) return null;
  return {
    peak,
    // 픽셀 중심(+0.5)을 128×128 정규화 좌표로 — 256 입력 → 원본 정규화 좌표와 같다.
    x: (bestSumX / bestArea + 0.5) / gw,
    y: (bestSumY / bestArea + 0.5) / gh,
  };
}

function shoelaceArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function isConvexQuad(corners: DocCorners): boolean {
  const pts = [corners.tl, corners.tr, corners.br, corners.bl];
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

export interface DocAlignerHeatmapResult extends CornerDetectionResult {
  corners: DocCorners;
  confidence: number;
  detected: boolean;
  areaRatio: number;
  /** 모서리별 신뢰도(해당 heatmap 채널 peak 0~1) */
  cornerConfidences: Record<keyof DocCorners, number>;
  /** 모서리별 heatmap peak 값 (0~1) */
  peaks: Record<keyof DocCorners, number>;
  sourceWidth: number;
  sourceHeight: number;
}

/**
 * heatmap `[1, 4, 128, 128]` → 정규화 4모서리 · 신뢰도.
 * 네 채널(tl, tr, br, bl) 중 하나라도 peak < `DOCALIGNER_HEATMAP_THRESHOLD`(0.2) 이거나 사각형 기하가 깨지면 null.
 */
export function postprocessDocAlignerHeatmap(
  heatmap: Float32Array,
  gh: number,
  gw: number,
  sourceWidth: number,
  sourceHeight: number,
): DocAlignerHeatmapResult | null {
  const channelSize = gh * gw;
  if (heatmap.length < 4 * channelSize) return null;
  const points: HeatCornerPoint[] = [];
  for (let c = 0; c < 4; c += 1) {
    const point = extractCornerFromHeatmapChannel(
      heatmap,
      c * channelSize,
      gh,
      gw,
      DOCALIGNER_HEATMAP_THRESHOLD,
    );
    if (!point) return null;
    points.push(point);
  }
  const corners: DocCorners = {
    tl: { x: points[0].x, y: points[0].y },
    tr: { x: points[1].x, y: points[1].y },
    br: { x: points[2].x, y: points[2].y },
    bl: { x: points[3].x, y: points[3].y },
  };
  const all = [corners.tl, corners.tr, corners.br, corners.bl];
  if (all.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  if (all.some((p) => p.x < -0.02 || p.x > 1.02 || p.y < -0.02 || p.y > 1.02)) return null;
  const areaRatio = shoelaceArea(all);
  if (areaRatio < 0.015 || areaRatio > 0.998) return null;
  if (!isConvexQuad(corners)) return null;
  // tl/tr/br/bl 순서가 뒤집힌 경우(위·아래 또는 좌·우 반전)는 버린다.
  if (!(corners.tl.y + corners.tr.y < corners.bl.y + corners.br.y)) return null;
  if (!(corners.tl.x + corners.bl.x < corners.tr.x + corners.br.x)) return null;

  const cornerConfidences = {
    tl: points[0].peak,
    tr: points[1].peak,
    br: points[2].peak,
    bl: points[3].peak,
  };
  const confidence = Math.max(
    0,
    Math.min(1, Math.min(points[0].peak, points[1].peak, points[2].peak, points[3].peak)),
  );
  return {
    corners,
    confidence,
    detected: true,
    areaRatio,
    cornerConfidences,
    peaks: { ...cornerConfidences },
    sourceWidth,
    sourceHeight,
  };
}
