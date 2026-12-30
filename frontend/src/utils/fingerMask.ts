/**
 * 손가락 자동 감지 & 지우기 유틸 (0KB 순수 TS + Canvas).
 *
 * 1단계 — `detectEdgeSkinMask(imageData, { borderRatio = 0.14 })`
 *   - 문서 영역(A4 정규화 · 원근 보정 캔버스에서는 보통 이미지 전체 — 아래 `findContentBounds` 참고)을 먼저 찾는다.
 *     A4 정규화 · 원근 보정은 **여백 없이 꽉 채우기(full-bleed fill)** 로 바뀌어서 인위적인 순백 여백은 없다.
 *   - 문서 영역 바깥 12~15% 테두리 밴드에 걸친 피부톤 연결 영역(Connected Component) 중
 *     **문서 외곽 변에 닿아 있는 덩어리만** 채택해 중앙 텍스트 · 삽화 오탐을 차단한다.
 *     (문서 영역에 닿은 손가락은 밴드 안쪽까지 뻗은 부분까지 **연결 영역 전체**를 마스크로 잡는다 —
 *     예전에는 밴드 안 픽셀만 잡아 손가락 윗부분이 남았고, A4 흰 여백 때문에 '외곽 변에 닿지 않음'으로
 *     오판해 아예 0px 로 조용히 건너뛰었다.)
 *   - YCbCr + HSV 복합 피부톤 임계값 + 테두리 종이 배경색 대비 결합.
 *   - 이미지 크기 비례 안전 여백(6~10px, 최소 6px)으로 팽창해 손톱 · 그림자 · 반투명 살색 후광까지 포함.
 *
 * 2단계 — `inpaintMask(canvas, mask)`
 *   - 마스크를 한 번 더 안전 여백 팽창해 경계의 반투명 살색 후광(halo)을 완전히 삼킨다.
 *   - 마스크 바깥 근접 링(팽창 후 3~28px)에서 **피부톤 · 따뜻한 색 · 극단적으로 어두운 그림자 픽셀을
 *     제외**하고 밝은 종이 픽셀을 골라 35~85% 휘도 절사 평균으로 블록별 국소 종이색을 추정한다.
 *   - 빈 블록은 이웃 블록에서 확산 보간해 책상 · 조명 그라데이션을 자연스럽게 잇고,
 *     경계 2~4px 페더링으로 이음새 없이 블렌딩한다 — 살색을 안쪽으로 문지르지 않는다.
 */

export interface FingerMaskOptions {
  /** 테두리 밴드 비율 (기본 0.14 = 바깥 14%) */
  borderRatio?: number;
  /** 채택할 연결 영역 최소 면적 비율 (기본 0.0004) */
  minAreaRatio?: number;
  /** 마스크 팽창 반경 px (기본: 이미지 크기 비례 안전 여백 6~10px, 최소 6px) */
  dilateRadius?: number;
}

export interface FingerMaskResult {
  /** width * height 크기의 0 / 255 마스크 */
  mask: Uint8Array;
  width: number;
  height: number;
  /** 마스크에 포함된 픽셀 수(피부 + 인접 그림자 확장 + 팽창 포함) */
  pixelCount: number;
  /** 문서 외곽 변에 닿아 채택된 연결 영역 개수 */
  components: number;
  /** 피부 마스크 경계에서 제한적으로 확장해 추가로 잡은 인접 어두운 그림자 픽셀 수(팽창 전) */
  shadowPixels?: number;
}

/** 문서 영역 경계 (A4 정규화 · 원근 보정 캔버스의 순백 여백 제외) */
interface ContentBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 문서 외곽 변 접촉 판정의 최소 허용 오차 px (워프 보간 · 가장자리 안티앨리어싱 · 얇은 그림자 여유) */
const EDGE_TOUCH_TOLERANCE = 4;
/** 문서 외곽 변 접촉 허용 오차의 상대 비율 — 긴 변의 1% (1600px → 16px) */
const EDGE_TOUCH_TOLERANCE_RATIO = 0.01;

/** 순백(#FFFFFF)에 가까운 여백 픽셀인지 — 예전 `warpPerspective` · `normalizeToA4` 가 넣던 A4 흰 여백(레거시 입력) */
function isPureWhitePadding(r: number, g: number, b: number): boolean {
  return r >= 250 && g >= 250 && b >= 250;
}

/**
 * 캔버스에서 순백 여백을 제외한 실제 문서 영역의 bounding box 를 찾는다.
 * A4 정규화 · 4점 원근 보정은 이제 여백 없이 꽉 채우므로(2026-12-30) 보통은 **이미지 전체가 문서 영역**이 된다
 * (여백 0 → 순백 행 · 열이 없어 바로 full 반환). 순백 여백이 남아 있는 예전 캐시 · 특수 입력에서는
 * 바깥 네 변에서 안쪽으로 이어지는 전체가 순백인 행 · 열을 건너뛰어 문서 영역을 찾는다(문서 안쪽의 흰 부분은 건드리지 않는다).
 */
function findContentBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): ContentBounds {
  const full: ContentBounds = { left: 0, top: 0, right: width - 1, bottom: height - 1 };
  // JPEG 잡음으로 순백 픽셀이 249 · 253 정도로 떨어지는 경우를 허용한다 — 줄의 1% 이내(최소 2px)만 이탈하면 여백으로 본다.
  const rowNoise = Math.max(2, Math.floor(width * 0.01));
  const colNoise = Math.max(2, Math.floor(height * 0.01));
  const isWhiteRow = (y: number): boolean => {
    const row = y * width;
    let nonWhite = 0;
    for (let x = 0; x < width; x += 1) {
      const i = (row + x) * 4;
      if (!isPureWhitePadding(data[i], data[i + 1], data[i + 2]) && ++nonWhite > rowNoise) return false;
    }
    return true;
  };
  let top = 0;
  while (top < height - 1 && isWhiteRow(top)) top += 1;
  let bottom = height - 1;
  while (bottom > top && isWhiteRow(bottom)) bottom -= 1;
  const isWhiteCol = (x: number): boolean => {
    let nonWhite = 0;
    for (let y = 0; y < height; y += 1) {
      const i = (y * width + x) * 4;
      if (!isPureWhitePadding(data[i], data[i + 1], data[i + 2]) && ++nonWhite > colNoise) return false;
    }
    return true;
  };
  let left = 0;
  while (left < width - 1 && isWhiteCol(left)) left += 1;
  let right = width - 1;
  while (right > left && isWhiteCol(right)) right -= 1;
  if (right - left < 4 || bottom - top < 4) return full;
  return { left, top, right, bottom };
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

/** 종이 배경색 추정 — 밝고 채도가 낮은 픽셀의 평균 (A4 흰 여백은 제외) */
function estimatePaperColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  bounds?: ContentBounds,
): PaperColor {
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  const xStart = bounds ? Math.max(0, bounds.left) : 0;
  const xEnd = bounds ? Math.min(width - 1, bounds.right) : width - 1;
  const yStart = bounds ? Math.max(0, bounds.top) : 0;
  const yEnd = bounds ? Math.min(height - 1, bounds.bottom) : height - 1;
  const span = Math.max(1, (xEnd - xStart + 1) * (yEnd - yStart + 1));
  const step = Math.max(1, Math.floor(Math.sqrt(span / 4000)));
  for (let y = yStart; y <= yEnd; y += step) {
    for (let x = xStart; x <= xEnd; x += step) {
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
 * 손가락 경계의 반투명 살색 후광(halo)을 삼키는 안전 여백 팽창 반경 — 이미지 크기 비례 6~10px (최소 6px).
 * 1600px 이미지 → 8px, 1200px → 6px, 2000px 이상 → 10px.
 */
export function fingerHaloRadius(width: number, height: number): number {
  return Math.max(6, Math.min(10, Math.round(Math.max(width, height) * 0.005)));
}

/**
 * 테두리 피부톤 기반 손가락 마스크 자동 감지 (모델 0KB).
 *
 * - 탐색 기준은 이미지 외곽이 아니라 **문서 영역**(`findContentBounds` — A4 가 여백 없이 꽉 찬 뒤로는 보통 이미지 전체)이다 —
 *   예전 A4 정규화 · 4점 원근 보정 캔버스처럼 흰 여백이 남아 있는 입력에서 여백을 '그림자'로 오인해
 *   손가락이 외곽 변에 닿지 않았다고 판정하지 않게 한다.
 * - 문서 영역 바깥 `borderRatio`(기본 14%) 밴드에 걸친 연결 영역 중 문서 외곽 변에 닿아 있는
 *   덩어리만 채택하고, 채택한 연결 영역은 **밴드 안쪽까지 뻗은 부분까지 통째로** 마스크로 잡는다.
 */
export function detectEdgeSkinMask(
  imageData: ImageData,
  options: FingerMaskOptions = {},
): FingerMaskResult {
  const { width, height, data } = imageData;
  const borderRatio = Math.max(0.05, Math.min(0.25, options.borderRatio ?? 0.14));
  const minAreaRatio = options.minAreaRatio ?? 0.0004;
  const dilateRadius = Math.max(
    0,
    Math.round(options.dilateRadius ?? fingerHaloRadius(width, height)),
  );

  const mask = new Uint8Array(width * height);
  if (width === 0 || height === 0) {
    return { mask, width, height, pixelCount: 0, components: 0 };
  }

  const content = findContentBounds(data, width, height);
  const contentW = content.right - content.left + 1;
  const contentH = content.bottom - content.top + 1;
  const bx = Math.max(1, Math.round(contentW * borderRatio));
  const by = Math.max(1, Math.round(contentH * borderRatio));
  const bandLeft = content.left + bx;
  const bandRight = content.right - bx;
  const bandTop = content.top + by;
  const bandBottom = content.bottom - by;
  // 문서 외곽 변에 "닿았다"고 보는 허용 거리 — 워프 보간 · 경계 혼합으로 마지막 몇 px 은 피부톤이 아닐 수 있다.
  const edgeTolerance = Math.max(
    EDGE_TOUCH_TOLERANCE,
    Math.round(Math.max(contentW, contentH) * EDGE_TOUCH_TOLERANCE_RATIO),
  );
  const paper = estimatePaperColor(data, width, height, content);

  // 전체 이미지의 피부톤 픽셀 맵 — 연결 영역은 문서 안쪽까지 이어진 부분을 통째로 쓰기 위해 전체를 훑는다.
  const skin = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const i = (row + x) * 4;
      if (isSkinPixel(data[i], data[i + 1], data[i + 2], paper)) {
        skin[row + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const minArea = Math.max(48, Math.floor(contentW * contentH * minAreaRatio));
  let components = 0;

  for (let start = 0; start < width * height; start += 1) {
    if (!skin[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    visited[start] = 1;
    const pixels: number[] = [];
    let inBand = false;
    let touchesEdge = false;
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      pixels.push(idx);
      const x = idx % width;
      const y = (idx - x) / width;
      if (x < bandLeft || x > bandRight || y < bandTop || y > bandBottom) inBand = true;
      if (
        x - content.left <= edgeTolerance ||
        content.right - x <= edgeTolerance ||
        y - content.top <= edgeTolerance ||
        content.bottom - y <= edgeTolerance
      ) {
        touchesEdge = true;
      }
      if (x > 0) {
        const n = idx - 1;
        if (skin[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (x < width - 1) {
        const n = idx + 1;
        if (skin[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (skin[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y < height - 1) {
        const n = idx + width;
        if (skin[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail] = n;
          tail += 1;
        }
      }
    }
    if (inBand && touchesEdge && pixels.length >= minArea) {
      components += 1;
      for (const idx of pixels) mask[idx] = 255;
    }
  }

  // --- 3단계: 피부 마스크 경계에서만 출발하는 제한된 BFS 로 인접한 어두운 그림자 띠까지 확장 (0KB) ---
  // 손가락 자체는 지워졌는데 그 옆에 길게 남는 어두운 그림자 띠를 함께 잡는다.
  // · 문서 영역 안에서만, 피부 마스크에서 긴 변의 3.5%(2400px → 84px) 이내 거리만 확장
  //   (경로 길이가 아니라 피부 마스크까지의 거리 기준 — 손가락을 따라 길게 뻗은 그림자 띠도 포함)
  // · 주변 종이 휘도 대비 뚜렷이 어둡고(paper*0.28~0.82) 저채도(중성 회색)인 픽셀만 — 파란 클립보드 ·
  //   컬러 일러스트 · 빨간 도장 제외
  // · 3x3 이웃 중 6개 이상도 같은 후보인 '넓은 띠'만 허용해 고대비 얇은 글자 잉크 획은 먹지 않는다
  // · 면적 상한(피부 마스크 면적의 0.9배, 최소 4,000px)을 넘으면 확장을 멈춘다
  let shadowPixels = 0;
  if (components > 0) {
    const total = width * height;
    const maxShadowDist = Math.max(24, Math.round(Math.max(width, height) * 0.035));
    let skinArea = 0;
    for (let i = 0; i < total; i += 1) if (mask[i]) skinArea += 1;
    const maxShadowArea = Math.max(4000, Math.round(skinArea * 0.9));
    const paperLum = luminance(paper.r, paper.g, paper.b);
    const darkMax = paperLum * 0.82;
    const darkMin = paperLum * 0.28;

    // 어둡고 저채도인 후보 맵 (문서 영역 안에서만)
    const neutralDark = new Uint8Array(total);
    for (let y = content.top; y <= content.bottom; y += 1) {
      const row = y * width;
      for (let x = content.left; x <= content.right; x += 1) {
        const idx = row + x;
        if (mask[idx]) continue;
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = luminance(r, g, b);
        if (lum < darkMin || lum > darkMax) continue;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const chroma = max - min;
        if (chroma > 46) continue;
        const sat = max === 0 ? 0 : chroma / max;
        if (sat > 0.3) continue;
        neutralDark[idx] = 1;
      }
    }

    // 넓은 띠 판정 — 3x3 안에 후보가 6개 이상(중심 포함)이어야 통과, 얇은 글자 잉크 획 배제
    const broadDark = new Uint8Array(total);
    for (let y = Math.max(1, content.top); y <= Math.min(height - 2, content.bottom); y += 1) {
      const row = y * width;
      for (let x = Math.max(1, content.left); x <= Math.min(width - 2, content.right); x += 1) {
        const idx = row + x;
        if (!neutralDark[idx]) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const o = row + dy * width;
          for (let dx = -1; dx <= 1; dx += 1) n += neutralDark[o + x + dx];
        }
        if (n >= 6) broadDark[idx] = 1;
      }
    }

    // 피부 마스크까지의 거리장 (BFS · 모든 픽셀 통과 · maxShadowDist 까지만)
    const skinDist = new Uint16Array(total).fill(0xffff);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < total; i += 1) {
      if (mask[i]) {
        skinDist[i] = 0;
        queue[tail] = i;
        tail += 1;
      }
    }
    while (head < tail) {
      const idx = queue[head];
      head += 1;
      const d = skinDist[idx];
      if (d >= maxShadowDist) continue;
      const next = d + 1;
      const x = idx % width;
      const y = (idx - x) / width;
      if (x > 0) {
        const n = idx - 1;
        if (skinDist[n] === 0xffff) {
          skinDist[n] = next;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (x < width - 1) {
        const n = idx + 1;
        if (skinDist[n] === 0xffff) {
          skinDist[n] = next;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (skinDist[n] === 0xffff) {
          skinDist[n] = next;
          queue[tail] = n;
          tail += 1;
        }
      }
      if (y < height - 1) {
        const n = idx + width;
        if (skinDist[n] === 0xffff) {
          skinDist[n] = next;
          queue[tail] = n;
          tail += 1;
        }
      }
    }

    // 피부 마스크 경계에서 출발해 후보(넓은 어두운 저채도 띠)로만 이어지는 제한적 확장
    const shadow = visited;
    shadow.fill(0);
    head = 0;
    tail = 0;
    for (let i = 0; i < total; i += 1) {
      if (mask[i]) {
        queue[tail] = i;
        tail += 1;
      }
    }
    while (head < tail && shadowPixels < maxShadowArea) {
      const idx = queue[head];
      head += 1;
      const x = idx % width;
      const y = (idx - x) / width;
      const accept = (n: number) => {
        if (shadowPixels >= maxShadowArea) return;
        if (mask[n] || shadow[n]) return;
        if (skinDist[n] > maxShadowDist) return;
        if (!broadDark[n]) return;
        const nx = n % width;
        const ny = (n - nx) / width;
        if (nx < content.left || nx > content.right || ny < content.top || ny > content.bottom) return;
        shadow[n] = 255;
        shadowPixels += 1;
        queue[tail] = n;
        tail += 1;
      };
      if (x > 0) accept(idx - 1);
      if (x < width - 1) accept(idx + 1);
      if (y > 0) accept(idx - width);
      if (y < height - 1) accept(idx + width);
    }
    if (shadowPixels > 0) {
      for (let i = 0; i < total; i += 1) {
        if (shadow[i]) mask[i] = 255;
      }
    }
  }

  const finalMask =
    dilateRadius > 0 && components > 0 ? dilateMask(mask, width, height, dilateRadius) : mask;
  let pixelCount = 0;
  for (let i = 0; i < finalMask.length; i += 1) {
    if (finalMask[i]) pixelCount += 1;
  }
  return { mask: finalMask, width, height, pixelCount, components, shadowPixels };
}

function cloneCanvasElement(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (ctx) ctx.drawImage(source, 0, 0);
  return copy;
}

type Sample = [number, number, number, number];

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * 샘플링 제외용 피부톤/따뜻한 색 판정 — 기존 isSkinPixel 보다 넓게(반투명 halo 포함) 잡는다.
 * 종이의 살짝 따뜻한 흰색(r - b ≈ 7)은 제외하지 않는다.
 */
function isSkinLikeColor(r: number, g: number, b: number, paper: PaperColor): boolean {
  if (isSkinPixel(r, g, b, paper)) return true;
  if (luminance(r, g, b) < 60) return false;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const warm = r - b >= 22 && r - g >= 6 && g - b >= 0;
  return warm && cr >= 132 && cb >= 70 && cb <= 134;
}

/** 블록 샘플을 휘도로 정렬해 35~85% 구간의 절사 평균 RGB 를 돌려준다(과노출 · 그늘 꼬리 제거). */
function trimmedSampleColor(samples: Sample[]): [number, number, number] | null {
  if (samples.length === 0) return null;
  samples.sort((a, b) => a[0] - b[0]);
  const n = samples.length;
  const lo = n >= 4 ? Math.floor(n * 0.35) : 0;
  const hi = n >= 4 ? Math.max(lo + 1, Math.ceil(n * 0.85)) : n;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;
  for (let i = lo; i < hi && i < n; i += 1) {
    const sample = samples[i];
    sr += sample[1];
    sg += sample[2];
    sb += sample[3];
    count += 1;
  }
  if (count === 0) return null;
  return [sr / count, sg / count, sb / count];
}

export interface InpaintOptions {
  /** 안전 여백 팽창 반경 px (기본: 이미지 크기 비례 4~8px) — 손가락 경계 후광을 완전히 삼킨다 */
  haloRadius?: number;
  /** 경계 페더링 폭 px (기본: 이미지 크기 비례 2~4px) */
  featherRadius?: number;
}

/**
 * 마스크 영역 인페인팅 — 살색 번짐 없는 국소 종이색 복원.
 *
 * 1) 마스크를 안전 여백으로 한 번 더 팽창해 경계의 반투명 살색 후광(anti-aliasing · 그림자 혼합)을
 *    마스크 안으로 완전히 삼킨다.
 * 2) 마스크 바깥 근접 링(팽창 후 3~28px)에서 피부톤 · 따뜻한 색 · 극단적인 어두운 그림자 픽셀을
 *    **완전히 제외**하고, 밝은 종이 픽셀만 24px 블록별로 모아 35~85% 휘도 절사 평균으로 국소 종이색을
 *    추정한다.
 * 3) 샘플이 없는 블록(깊은 마스크 내부 등)은 이웃 유효 블록에서 확산 보간해 책상 · 조명 그라데이션을
 *    자연스럽게 잇고, 3×3 블록 스무딩 후 픽셀별 양선형 보간으로 종이색을 칠한다.
 * 4) 경계는 2~4px 페더링으로 뚝 끊기는 이음새 없이 블렌딩한다 — 마스크 내부에는 살색 픽셀이 남지 않는다.
 */
export function inpaintMask(
  source: HTMLCanvasElement,
  mask: Uint8Array,
  options: InpaintOptions = {},
): HTMLCanvasElement {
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
  if (width === 0 || height === 0 || mask.length !== total) {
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

  const maxSide = Math.max(width, height);
  const haloRadius = Math.max(
    0,
    Math.round(options.haloRadius ?? Math.max(4, Math.min(8, Math.round(maxSide * 0.0035)))),
  );
  const featherRadius = Math.max(
    0,
    Math.round(options.featherRadius ?? Math.max(2, Math.min(4, Math.round(maxSide / 500)))),
  );

  // 1) 안전 여백 팽창 — 손가락 경계의 반투명 살색 후광을 마스크 안으로 삼킨다.
  const workMask = haloRadius > 0 ? dilateMask(mask, width, height, haloRadius) : mask;

  // 2) workMask 바깥 거리장 (근접 링 샘플링 · 페더링에 사용)
  const SAMPLE_MIN_DIST = 3;
  const SAMPLE_MAX_DIST = 28;
  const maxDist = Math.max(SAMPLE_MAX_DIST, featherRadius + 1);
  const dist = new Int16Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i += 1) {
    if (workMask[i]) {
      dist[i] = 0;
      queue[tail] = i;
      tail += 1;
    }
  }
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const d = dist[idx];
    if (d >= maxDist) continue;
    const x = idx % width;
    const y = (idx - x) / width;
    const next = d + 1;
    if (x > 0) {
      const n = idx - 1;
      if (dist[n] < 0) {
        dist[n] = next;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (x < width - 1) {
      const n = idx + 1;
      if (dist[n] < 0) {
        dist[n] = next;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (y > 0) {
      const n = idx - width;
      if (dist[n] < 0) {
        dist[n] = next;
        queue[tail] = n;
        tail += 1;
      }
    }
    if (y < height - 1) {
      const n = idx + width;
      if (dist[n] < 0) {
        dist[n] = next;
        queue[tail] = n;
        tail += 1;
      }
    }
  }

  const paper = estimatePaperColor(data, width, height);
  const paperLum = luminance(paper.r, paper.g, paper.b);
  const darkFloor = Math.max(45, paperLum * 0.42);
  const brightFloor = Math.max(darkFloor + 20, paperLum * 0.66);

  // 3) 블록별 국소 종이색 추정 — 밝은 종이 픽셀만, 35~85% 휘도 절사 평균
  const BLOCK = 24;
  const gw = Math.max(1, Math.ceil(width / BLOCK));
  const gh = Math.max(1, Math.ceil(height / BLOCK));
  const blockCount = gw * gh;
  const brightSamples: Sample[][] = Array.from({ length: blockCount }, () => []);
  const anySamples: Sample[][] = Array.from({ length: blockCount }, () => []);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const d = dist[idx];
      if (d < SAMPLE_MIN_DIST || d > SAMPLE_MAX_DIST) continue;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      // 피부톤 · 따뜻한 색 · 극단적으로 어두운 그림자 픽셀은 샘플링에서 완전히 제외
      if (isSkinLikeColor(r, g, b, paper)) continue;
      const lum = luminance(r, g, b);
      if (lum < darkFloor) continue;
      const bi = Math.floor(y / BLOCK) * gw + Math.floor(x / BLOCK);
      const sample: Sample = [lum, r, g, b];
      anySamples[bi].push(sample);
      if (lum >= brightFloor) brightSamples[bi].push(sample);
    }
  }

  const gridR = new Float32Array(blockCount);
  const gridG = new Float32Array(blockCount);
  const gridB = new Float32Array(blockCount);
  const filled = new Uint8Array(blockCount);
  let filledBlocks = 0;
  for (let bi = 0; bi < blockCount; bi += 1) {
    let color = trimmedSampleColor(brightSamples[bi]);
    if (!color) color = trimmedSampleColor(anySamples[bi]);
    if (color) {
      gridR[bi] = color[0];
      gridG[bi] = color[1];
      gridB[bi] = color[2];
      filled[bi] = 1;
      filledBlocks += 1;
    }
  }

  if (filledBlocks === 0) {
    // 샘플이 하나도 없으면(이미지 전체가 마스크 등) 전역 종이색으로 채운다.
    for (let bi = 0; bi < blockCount; bi += 1) {
      gridR[bi] = paper.r;
      gridG[bi] = paper.g;
      gridB[bi] = paper.b;
      filled[bi] = 1;
    }
  } else {
    // 빈 블록은 이웃 유효 블록에서 물결 확산으로 채운다(깊은 마스크 내부에도 경계 종이색이 이어짐).
    let remaining = blockCount - filledBlocks;
    while (remaining > 0) {
      const updates: Array<[number, number, number, number]> = [];
      for (let by = 0; by < gh; by += 1) {
        for (let bx = 0; bx < gw; bx += 1) {
          const bi = by * gw + bx;
          if (filled[bi]) continue;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let count = 0;
          for (let dy = -1; dy <= 1; dy += 1) {
            const ny = by + dy;
            if (ny < 0 || ny >= gh) continue;
            for (let dx = -1; dx <= 1; dx += 1) {
              if (dx === 0 && dy === 0) continue;
              const nx = bx + dx;
              if (nx < 0 || nx >= gw) continue;
              const ni = ny * gw + nx;
              if (!filled[ni]) continue;
              sr += gridR[ni];
              sg += gridG[ni];
              sb += gridB[ni];
              count += 1;
            }
          }
          if (count > 0) updates.push([bi, sr / count, sg / count, sb / count]);
        }
      }
      if (updates.length === 0) break;
      for (const [bi, r, g, b] of updates) {
        gridR[bi] = r;
        gridG[bi] = g;
        gridB[bi] = b;
        filled[bi] = 1;
      }
      remaining -= updates.length;
    }
    for (let bi = 0; bi < blockCount; bi += 1) {
      if (!filled[bi]) {
        gridR[bi] = paper.r;
        gridG[bi] = paper.g;
        gridB[bi] = paper.b;
      }
    }
  }

  // 블록 격자 스무딩 2회 — 블록 경계의 각짐을 없앤다.
  for (let pass = 0; pass < 2; pass += 1) {
    const prevR = gridR.slice();
    const prevG = gridG.slice();
    const prevB = gridB.slice();
    for (let by = 0; by < gh; by += 1) {
      for (let bx = 0; bx < gw; bx += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = by + dy;
          if (ny < 0 || ny >= gh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = bx + dx;
            if (nx < 0 || nx >= gw) continue;
            const ni = ny * gw + nx;
            const weight = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            sr += prevR[ni] * weight;
            sg += prevG[ni] * weight;
            sb += prevB[ni] * weight;
            sw += weight;
          }
        }
        const bi = by * gw + bx;
        gridR[bi] = sr / sw;
        gridG[bi] = sg / sw;
        gridB[bi] = sb / sw;
      }
    }
  }

  // 4) 마스크 내부는 국소 종이색으로 완전히 교체, 경계는 feather px 페더링으로 블렌딩
  for (let y = 0; y < height; y += 1) {
    const gyf = Math.max(0, Math.min(gh - 1, (y + 0.5) / BLOCK - 0.5));
    const y0 = Math.floor(gyf);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = gyf - y0;
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      let alpha = 0;
      if (workMask[idx]) {
        alpha = 1;
      } else {
        const d = dist[idx];
        if (featherRadius > 0 && d > 0 && d <= featherRadius) {
          alpha = 1 - d / (featherRadius + 1);
        } else {
          continue;
        }
      }
      const gxf = Math.max(0, Math.min(gw - 1, (x + 0.5) / BLOCK - 0.5));
      const x0 = Math.floor(gxf);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = gxf - x0;
      const i00 = y0 * gw + x0;
      const i10 = y0 * gw + x1;
      const i01 = y1 * gw + x0;
      const i11 = y1 * gw + x1;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      // 미세한 종이 질감 노이즈(±1.2) — 평탄한 면의 밴딩을 막는다.
      const hash = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
      const noise = (((hash ^ (hash >>> 13)) & 0xff) / 255 - 0.5) * 2.4;
      const pr = Math.max(
        0,
        Math.min(255, gridR[i00] * w00 + gridR[i10] * w10 + gridR[i01] * w01 + gridR[i11] * w11 + noise),
      );
      const pg = Math.max(
        0,
        Math.min(255, gridG[i00] * w00 + gridG[i10] * w10 + gridG[i01] * w01 + gridG[i11] * w11 + noise),
      );
      const pb = Math.max(
        0,
        Math.min(255, gridB[i00] * w00 + gridB[i10] * w10 + gridB[i01] * w01 + gridB[i11] * w11 + noise),
      );
      const p = idx * 4;
      if (alpha >= 1) {
        data[p] = pr;
        data[p + 1] = pg;
        data[p + 2] = pb;
        data[p + 3] = 255;
      } else {
        data[p] = data[p] * (1 - alpha) + pr * alpha;
        data[p + 1] = data[p + 1] * (1 - alpha) + pg * alpha;
        data[p + 2] = data[p + 2] * (1 - alpha) + pb * alpha;
        data[p + 3] = 255;
      }
    }
  }

  outCtx.putImageData(image, 0, 0);
  return outCanvas;
}
