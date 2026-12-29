/**
 * 손가락 자동 감지 & 지우기 유틸 (0KB 순수 TS + Canvas).
 *
 * 1단계 — `detectEdgeSkinMask(imageData, { borderRatio = 0.14 })`
 *   - 이미지 바깥 12~15% 테두리 밴드만 탐색한다.
 *   - YCbCr + HSV 복합 피부톤 임계값 + 테두리 종이 배경색 대비 결합.
 *   - BFS 연결 영역(Connected Component) 중 **이미지 외곽 변에 닿아 있는 덩어리만** 채택해
 *     중앙 텍스트 · 삽화 오탐을 차단한다.
 *   - 가벼운 팽창(dilate) 2~4px 로 손톱 · 그림자 테두리까지 포함.
 *
 * 2단계 — `inpaintMask(canvas, mask)`
 *   - 마스크 주변의 정상 픽셀(특히 밝은 종이 배경색 가중)을 외곽에서 안쪽으로 확산 · 보간 +
 *     가벼운 스무딩으로 손가락을 자연스럽게 제거한다.
 */

export interface FingerMaskOptions {
  /** 테두리 밴드 비율 (기본 0.14 = 바깥 14%) */
  borderRatio?: number;
  /** 채택할 연결 영역 최소 면적 비율 (기본 0.0004) */
  minAreaRatio?: number;
  /** 마스크 팽창 반경 px (기본 3) */
  dilateRadius?: number;
}

export interface FingerMaskResult {
  /** width * height 크기의 0 / 255 마스크 */
  mask: Uint8Array;
  width: number;
  height: number;
  /** 마스크에 포함된 픽셀 수 */
  pixelCount: number;
  /** 외곽 변에 닿아 채택된 연결 영역 개수 */
  components: number;
}

interface PaperColor {
  r: number;
  g: number;
  b: number;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * ((((gn - bn) / delta) % 6 + 6) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : delta / max;
  return [h, s, max];
}

/** 종이 배경색 추정 — 밝고 채도가 낮은 픽셀의 평균 */
function estimatePaperColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): PaperColor {
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 4000)));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const v = max / 255;
      const s = max === 0 ? 0 : (max - min) / max;
      if (v > 0.72 && s < 0.22) {
        sr += r;
        sg += g;
        sb += b;
        n += 1;
      }
    }
  }
  if (n === 0) return { r: 245, g: 244, b: 240 };
  return { r: sr / n, g: sg / n, b: sb / n };
}

/** YCbCr + HSV 복합 피부톤 + 종이 배경색 대비 */
function isSkinPixel(r: number, g: number, b: number, paper: PaperColor): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  if (!(cb >= 77 && cb <= 130 && cr >= 136 && cr <= 180 && y >= 40)) return false;
  // 붉은 기가 초록 · 파랑보다 뚜렷해야 한다 (목재 책상 등 갈색 배경 오탐 완화)
  if (!(r - g >= 12 && g - b >= 6)) return false;

  const [h, s, v] = rgbToHsv(r, g, b);
  const hueOk = h <= 42 || h >= 325;
  if (!(hueOk && s >= 0.08 && s <= 0.78 && v >= 0.15)) return false;

  const dr = r - paper.r;
  const dg = g - paper.g;
  const db = b - paper.b;
  const distance = Math.sqrt(dr * dr + dg * dg + db * db);
  return distance >= 38;
}

/** 정사각형(분리형) 팽창 — 가로 최댓값 필터 후 세로 최댓값 필터 */
export function dilateMask(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return mask;
  const horizontal = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!mask[row + x]) continue;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let xx = x0; xx <= x1; xx += 1) horizontal[row + xx] = 255;
    }
  }
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!horizontal[row + x]) continue;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let yy = y0; yy <= y1; yy += 1) out[yy * width + x] = 255;
    }
  }
  return out;
}

/**
 * 테두리 피부톤 기반 손가락 마스크 자동 감지 (모델 0KB).
 * 외곽 변에 닿은 연결 영역만 채택한다.
 */
export function detectEdgeSkinMask(
  imageData: ImageData,
  options: FingerMaskOptions = {},
): FingerMaskResult {
  const { width, height, data } = imageData;
  const borderRatio = Math.max(0.05, Math.min(0.25, options.borderRatio ?? 0.14));
  const minAreaRatio = options.minAreaRatio ?? 0.0004;
  const dilateRadius = Math.max(0, Math.round(options.dilateRadius ?? 3));

  const mask = new Uint8Array(width * height);
  if (width === 0 || height === 0) {
    return { mask, width, height, pixelCount: 0, components: 0 };
  }

  const bx = Math.max(1, Math.round(width * borderRatio));
  const by = Math.max(1, Math.round(height * borderRatio));
  const paper = estimatePaperColor(data, width, height);

  const candidate = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const inRowBand = y < by || y >= height - by;
    for (let x = 0; x < width; x += 1) {
      if (!inRowBand && x >= bx && x < width - bx) continue;
      const i = (y * width + x) * 4;
      if (isSkinPixel(data[i], data[i + 1], data[i + 2], paper)) {
        candidate[y * width + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const minArea = Math.max(48, Math.floor(width * height * minAreaRatio));
  let components = 0;

  for (let start = 0; start < width * height; start += 1) {
    if (!candidate[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    visited[start] = 1;
    const pixels: number[] = [];
    let touchesEdge = false;
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      pixels.push(idx);
      const x = idx % width;
      const y = (idx - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
      if (x > 0) {
        const n = idx - 1;
        if (candidate[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (x < width - 1) {
        const n = idx + 1;
        if (candidate[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (candidate[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y < height - 1) {
        const n = idx + width;
        if (candidate[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
    }
    if (touchesEdge && pixels.length >= minArea) {
      components += 1;
      for (const idx of pixels) mask[idx] = 255;
    }
  }

  const finalMask =
    dilateRadius > 0 && components > 0 ? dilateMask(mask, width, height, dilateRadius) : mask;
  let pixelCount = 0;
  for (let i = 0; i < finalMask.length; i += 1) {
    if (finalMask[i]) pixelCount += 1;
  }
  return { mask: finalMask, width, height, pixelCount, components };
}

function cloneCanvasElement(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (ctx) ctx.drawImage(source, 0, 0);
  return copy;
}

function hasKnownNeighbor(
  known: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
): boolean {
  for (let dy = -1; dy <= 1; dy += 1) {
    const yy = y + dy;
    if (yy < 0 || yy >= height) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const xx = x + dx;
      if (xx < 0 || xx >= width) continue;
      if (known[yy * width + xx]) return true;
    }
  }
  return false;
}

/**
 * 마스크 영역 인페인팅 (경량 확산 인페인팅).
 * 외곽 → 안쪽으로 층(layer)을 따라 확산하고 밝은 종이 픽셀에 더 큰 가중치를 준 뒤,
 * 마스크 내부를 가볍게 스무딩한다. 반환은 새 캔버스다.
 */
export function inpaintMask(source: HTMLCanvasElement, mask: Uint8Array): HTMLCanvasElement {
  const width = source.width;
  const height = source.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const srcCtx = source.getContext('2d', { willReadFrequently: true });
  const outCtx = outCanvas.getContext('2d');
  if (!srcCtx || !outCtx) return cloneCanvasElement(source);

  const image = srcCtx.getImageData(0, 0, width, height);
  const data = image.data;
  const total = width * height;
  if (mask.length !== total) {
    outCtx.putImageData(image, 0, 0);
    return outCanvas;
  }

  let maskedCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (mask[i]) maskedCount += 1;
  }
  if (maskedCount === 0) {
    outCtx.putImageData(image, 0, 0);
    return outCanvas;
  }

  const known = new Uint8Array(total);
  let knownCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (mask[i]) known[i] = 0;
    else {
      known[i] = 1;
      knownCount += 1;
    }
  }

  if (knownCount === 0) {
    // 이미지 전체가 마스크 — 종이색으로 채운다.
    for (let p = 0; p < total * 4; p += 4) {
      data[p] = 248;
      data[p + 1] = 247;
      data[p + 2] = 244;
      data[p + 3] = 255;
    }
    outCtx.putImageData(image, 0, 0);
    return outCanvas;
  }

  // 1) 마스크 경계에서 시작하는 다중 소스 BFS 로 안쪽 층(layer) 계산
  const dist = new Int32Array(total).fill(-1);
  for (let i = 0; i < total; i += 1) {
    if (known[i]) dist[i] = 0;
  }
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      if (known[idx]) continue;
      if (hasKnownNeighbor(known, width, height, x, y)) {
        dist[idx] = 1;
        queue[tail] = idx;
        tail += 1;
      }
    }
  }

  const buckets: number[][] = [[]];
  let maxDist = 0;
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const d = dist[idx];
    if (d > maxDist) maxDist = d;
    while (buckets.length <= d) buckets.push([]);
    buckets[d].push(idx);
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) {
      const n = idx - 1;
      if (!known[n] && dist[n] === -1) {
        dist[n] = d + 1;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (x < width - 1) {
      const n = idx + 1;
      if (!known[n] && dist[n] === -1) {
        dist[n] = d + 1;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (y > 0) {
      const n = idx - width;
      if (!known[n] && dist[n] === -1) {
        dist[n] = d + 1;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (y < height - 1) {
      const n = idx + width;
      if (!known[n] && dist[n] === -1) {
        dist[n] = d + 1;
        queue[tail] = n;
        tail += 1;
      }
    }
  }

  // 2) 바깥층부터 안쪽으로 확산 — 이미 채워진 이웃 8개의 가중 평균(밝은 종이 가중)
  const layerDone: number[] = [];
  for (let d = 1; d <= maxDist; d += 1) {
    const bucket = buckets[d];
    if (!bucket || bucket.length === 0) continue;
    layerDone.length = 0;
    for (const idx of bucket) {
      const x = idx % width;
      const y = (idx - x) / width;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sw = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const ni = yy * width + xx;
          if (!known[ni]) continue;
          const p = ni * 4;
          const lum = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
          const weight = 0.35 + lum * lum * 2.2;
          sr += data[p] * weight;
          sg += data[p + 1] * weight;
          sb += data[p + 2] * weight;
          sw += weight;
        }
      }
      if (sw > 0) {
        const p = idx * 4;
        data[p] = sr / sw;
        data[p + 1] = sg / sw;
        data[p + 2] = sb / sw;
        data[p + 3] = 255;
        layerDone.push(idx);
      }
    }
    for (const idx of layerDone) known[idx] = 1;
  }

  // 3) 마스크 내부 가벼운 스무딩 (2회)
  const snapshot = new Uint8ClampedArray(data);
  for (let iter = 0; iter < 2; iter += 1) {
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const idx = y * width + x;
        if (!mask[idx]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const ni = (y + dy) * width + (x + dx);
            const p = ni * 4;
            const weight = dx === 0 && dy === 0 ? 2 : 1;
            sr += snapshot[p] * weight;
            sg += snapshot[p + 1] * weight;
            sb += snapshot[p + 2] * weight;
            sw += weight;
          }
        }
        const p = idx * 4;
        data[p] = sr / sw;
        data[p + 1] = sg / sw;
        data[p + 2] = sb / sw;
        data[p + 3] = 255;
      }
    }
    snapshot.set(data);
  }

  outCtx.putImageData(image, 0, 0);
  return outCanvas;
}
