/**
 * 범용 에지 · 사각형(4모서리) 검출기 — 순수 TS · 추가 용량 0KB.
 *
 * 기존 `docScan.ts` 의 **밝은 종이 마스크**는 밝고 무채색인 종이만 찾는다. 그래서 어두운 모니터/태블릿 화면,
 * 진한 유색 상자, 액자, 간판, 어두운 명함처럼 **종이가 아닌 사각형**은 `DocAligner` 도 밝은 종이 마스크도
 * 놓치는 경우가 있다. 이 모듈은 색 · 밝기 · 채도 가정 없이 **에지(윤곽선)만으로** 임의의 사각형을 찾는다.
 *
 * 처리 순서(모두 320px 이하 저해상도 · typed array · 전역 상태 없음):
 *  1) 최대 변 `maxDimension`(기본 320) RGB 로 박스 다운샘플 → 채널별 3×3 이항 블러.
 *  2) **멀티채널 최대 그래디언트** — R · G · B 각각 Sobel 을 구해 가장 강한 채널의 (gx, gy, 크기)를 쓴다.
 *     밝기(휘도)가 비슷한 유색 경계(예: 빨간 상자 ↔ 회색 배경)도 채널 그래디언트에선 강하게 잡힌다.
 *  3) 비최대 억제(NMS) → Otsu + 절대 하한으로 적응형 임계값(강한 에지) → 강한 에지 픽셀만 Hough 투표.
 *  4) Hough 직선 누적(θ 1° 간격) → 상위 직선 후보마다 **PCA 로 직선 재적합**(부화소 정밀도).
 *  5) 상위 직선 4개의 조합으로 사각형 후보를 만들고 **오탐 방어 게이트**를 모두 통과한 것 중 점수 최고를 고른다:
 *     - 면적 비율(이미지의 8%~90%) · 볼록성 · 4개 내각(40°~140°) · 변 길이 균형 · 마주 보는 변 길이 비
 *     - **4변 에지 지지율**: 각 변을 따라 실제 강한 에지가 변의 법선 방향 그래디언트로 놓여 있는 비율(변별·평균)
 *     - **안팎 색 대비**: 사각형 안쪽 평균색과 바깥쪽 테두리 띠 평균색의 차이(격자 무늬 같은 허수 사각형 방어)
 *
 * 좌표 규약은 `docScan.ts` 의 `DocCorners` 와 같은 정규화(0~1) 좌표다(구조적으로 동일한 타입).
 */

export interface QuadPoint {
  x: number;
  y: number;
}

export interface QuadCorners {
  tl: QuadPoint;
  tr: QuadPoint;
  br: QuadPoint;
  bl: QuadPoint;
}

export interface EdgeQuadResult {
  /** 정규화(0~1) 사각형 4모서리 — tl → tr → br → bl 순서(화면 좌표 기준 시계 방향) */
  corners: QuadCorners;
  /** 0~1 신뢰도 점수 */
  confidence: number;
  /** 이미지 면적 대비 사각형 면적 비율 */
  areaRatio: number;
  /** 4변 에지 지지율 평균(0~1) */
  support: number;
}

/** 진단 · 튜닝용 값 (옵션으로 넘긴 객체에 채워 준다) */
export interface EdgeQuadDebugInfo {
  width: number;
  height: number;
  strongThreshold: number;
  maxMagnitude: number;
  strongPixels: number;
  lineCandidates: number;
  lines: number;
  quadsEvaluated: number;
  quadsPassed: number;
  bestConfidence: number;
  bestSupport: number;
}

export interface EdgeQuadOptions {
  /** 검출용 축소 이미지의 최대 변 (기본 320px) */
  maxDimension?: number;
  /** 사각형 면적 비율 하한 (기본 0.08) */
  minAreaRatio?: number;
  /** 사각형 면적 비율 상한 (기본 0.90) */
  maxAreaRatio?: number;
  /** 이 값 미만의 신뢰도는 실패(null)로 본다 (기본 0.5) */
  minConfidence?: number;
  /** 진단용 — 넘기면 내부 지표를 채워 준다 */
  debug?: EdgeQuadDebugInfo;
}

/* ─────────────────────────── 상수 ─────────────────────────── */

/** Sobel/4 기준 그래디언트 크기(휘도 0~255 스텝)의 절대 하한 — 잡음이 없는 장면에서도 이보다 약한 에지는 버린다 */
const MIN_STRONG_MAG = 12;
/** Hough θ 간격 1° · 투표 수 하한(직선 최소 지지 픽셀) */
const HOUGH_THETA_COUNT = 180;
const MIN_LINE_VOTES = 12;
/** Hough 누적 공간에서 같은 직선의 번짐을 합치는 반경(θ bin, ρ bin) */
const PEAK_SUPPRESS_THETA = 3;
const PEAK_SUPPRESS_RHO = 4;
/** PCA 재적합으로 넘길 직선 후보 수 · 사각형 조합에 쓸 최종 직선 수 */
const MAX_LINE_CANDIDATES = 36;
const MAX_LINES_FOR_QUADS = 14;
/** 직선 재적합 반경(px) — 1차는 Hough θ 양자화 오차를 흡수, 2차는 좁게 */
const REFINE_RADIUS_COARSE = 4.5;
const REFINE_RADIUS_FINE = 2.2;
/** 에지 그래디언트가 변의 법선과 이만큼 정렬돼야 그 변의 지지 픽셀로 본다(≈ 52°) */
const SUPPORT_ORIENTATION_COS = 0.62;
const SUPPORT_ORIENTATION_COS2 = SUPPORT_ORIENTATION_COS * SUPPORT_ORIENTATION_COS;
/** 사각형 내각 하한/상한(도) 과 '자연스러운' 범위 */
const MIN_ANGLE_DEG = 40;
const MAX_ANGLE_DEG = 140;
const NATURAL_ANGLE_MIN_DEG = 60;
const NATURAL_ANGLE_MAX_DEG = 120;
/** 변별 에지 지지율 하한 · 평균 하한 */
const MIN_SIDE_SUPPORT = 0.55;
const MIN_MEAN_SUPPORT = 0.68;
/** 안팎 색 대비 하한(채널 최대 차이, 0~255) */
const MIN_CONTRAST = 8;
/** 직선 교차 판정 최소 |sin(각도차)| — 이보다 평행에 가까우면 교점을 만들지 않는다(≈ 12°) */
const MIN_INTERSECT_SIN = 0.2;
/** 모서리는 이미지 안쪽에 있어야 한다(px 여유) */
const CORNER_BOUNDS_TOLERANCE = 1;

/* ─────────────────────────── 작은 유틸 ─────────────────────────── */

const clamp = (value: number, lo: number, hi: number): number =>
  value < lo ? lo : value > hi ? hi : value;

const clamp01 = (value: number): number => clamp(value, 0, 1);

interface Line {
  /** 단위 법선 (nx, ny) · θ ∈ [0, π) 로 정규화 */
  nx: number;
  ny: number;
  /** 직선 위의 한 점까지의 거리 ρ = nx·x + ny·y */
  rho: number;
  /** 지지 픽셀 수(Hough 표 · PCA 재적합 모두) */
  votes: number;
  /** 지지 픽셀 무게중심 */
  cx: number;
  cy: number;
}

interface Scratch {
  width: number;
  height: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  tmp: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
  nms: Float32Array;
  strong: Int32Array;
  strongCount: number;
  strongThreshold: number;
  lowThreshold: number;
  maxMagnitude: number;
}

/* ─────────────────────────── 1. 다운샘플 · 블러 · 그래디언트 ─────────────────────────── */

function downsampleRgb(imageData: ImageData, maxDimension: number): {
  width: number;
  height: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
} {
  const srcW = imageData.width;
  const srcH = imageData.height;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(8, Math.round(srcW * scale));
  const height = Math.max(8, Math.round(srcH * scale));
  const total = width * height;
  const r = new Float32Array(total);
  const g = new Float32Array(total);
  const b = new Float32Array(total);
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
      const idx = y * width + x;
      r[idx] = sr / n;
      g[idx] = sg / n;
      b[idx] = sb / n;
    }
  }
  return { width, height, r, g, b };
}

/** 3×3 이항 블러([1,2,1]/4 가로→세로) — 결과를 src 에 되돌려 쓴다(추가 배열은 tmp 하나). */
function blur3x3(src: Float32Array, tmp: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const left = x > 0 ? src[row + x - 1] : src[row + x];
      const center = src[row + x];
      const right = x < width - 1 ? src[row + x + 1] : src[row + x];
      tmp[row + x] = (left + 2 * center + right) * 0.25;
    }
  }
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const upRow = (y > 0 ? y - 1 : y) * width;
    const downRow = (y < height - 1 ? y + 1 : y) * width;
    for (let x = 0; x < width; x += 1) {
      src[row + x] = (tmp[upRow + x] + 2 * tmp[row + x] + tmp[downRow + x]) * 0.25;
    }
  }
}

/**
 * R · G · B 각각 Sobel → 픽셀마다 **가장 강한 채널**의 그래디언트를 gx · gy · mag(Sobel/4)에 적는다.
 * 색상 · 밝기 가정 없이 컬러 경계(휘도는 같고 색만 다른 경계)도 잡기 위해서다.
 */
function computeGradients(scratch: Scratch): void {
  const { width, height, r, g, b, gx, gy, nms } = scratch;
  for (let y = 1; y < height - 1; y += 1) {
    const yUp = (y - 1) * width;
    const yMid = y * width;
    const yDown = (y + 1) * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = yMid + x;
      let bestMag2 = 0;
      let bestGx = 0;
      let bestGy = 0;
      for (let c = 0; c < 3; c += 1) {
        const plane = c === 0 ? r : c === 1 ? g : b;
        const tl = plane[yUp + x - 1];
        const tc = plane[yUp + x];
        const tr = plane[yUp + x + 1];
        const ml = plane[yMid + x - 1];
        const mr = plane[yMid + x + 1];
        const bl = plane[yDown + x - 1];
        const bc = plane[yDown + x];
        const br = plane[yDown + x + 1];
        const cgx = tr + 2 * mr + br - (tl + 2 * ml + bl);
        const cgy = bl + 2 * bc + br - (tl + 2 * tc + tr);
        const mag2 = cgx * cgx + cgy * cgy;
        if (mag2 > bestMag2) {
          bestMag2 = mag2;
          bestGx = cgx;
          bestGy = cgy;
        }
      }
      gx[i] = bestGx;
      gy[i] = bestGy;
      // Sobel 최대 가중치 합 4 → '한 픽셀당 휘도 변화량' 척도(0~255)로 정규화
      nms[i] = Math.sqrt(bestMag2) * 0.25;
    }
  }
}

/** 비최대 억제(NMS) — 그래디언트 방향으로 이웃보다 크지 않은 에지를 0 으로 지운다. */
function nonMaximumSuppress(scratch: Scratch): void {
  const { width, height, gx, gy, nms } = scratch;
  for (let y = 1; y < height - 1; y += 1) {
    const yUp = (y - 1) * width;
    const yMid = y * width;
    const yDown = (y + 1) * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = yMid + x;
      const mag = nms[i];
      if (mag < 1) continue;
      const ax = Math.abs(gx[i]);
      const ay = Math.abs(gy[i]);
      let a: number;
      let bp: number;
      if (ax >= ay * 2.41421356) {
        a = nms[i - 1];
        bp = nms[i + 1];
      } else if (ay >= ax * 2.41421356) {
        a = nms[i - width];
        bp = nms[i + width];
      } else if (gx[i] * gy[i] > 0) {
        a = nms[yUp + x - 1];
        bp = nms[yDown + x + 1];
      } else {
        a = nms[yUp + x + 1];
        bp = nms[yDown + x - 1];
      }
      if (mag < a || mag < bp) nms[i] = 0;
    }
  }
}

/** NMS 후 그래디언트 크기 히스토그램의 Otsu 임계값(0~255) */
function otsuMagnitude(values: Float32Array): { threshold: number; maxMagnitude: number } {
  const hist = new Float64Array(256);
  let maxMagnitude = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v <= 0) continue;
    if (v > maxMagnitude) maxMagnitude = v;
    hist[v >= 255 ? 255 : Math.round(v)] += 1;
  }
  let total = 0;
  let totalSum = 0;
  for (let i = 0; i < 256; i += 1) {
    total += hist[i];
    totalSum += i * hist[i];
  }
  if (total === 0) return { threshold: 0, maxMagnitude: 0 };
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB <= 0) continue;
    const wF = total - wB;
    if (wF <= 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (totalSum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return { threshold: best, maxMagnitude };
}

/** 강한 에지 픽셀 목록(Int32Array)을 만든다. 적응형 임계값 + 절대 하한. */
function collectStrongPixels(scratch: Scratch): void {
  const { nms } = scratch;
  const total = nms.length;
  const { threshold, maxMagnitude } = otsuMagnitude(nms);
  // Otsu 값은 고대비 장면에서 너무 높게 치우칠 수 있어 최댓값의 55% 로 상한을 둔다.
  const strongThreshold = Math.max(
    MIN_STRONG_MAG,
    Math.min(threshold, Math.max(MIN_STRONG_MAG, maxMagnitude * 0.55)),
  );
  const lowThreshold = Math.max(6, strongThreshold * 0.5);
  const strong = new Int32Array(total);
  let count = 0;
  for (let i = 0; i < total; i += 1) {
    if (nms[i] >= strongThreshold) {
      strong[count] = i;
      count += 1;
    } else if (nms[i] > 0 && nms[i] < lowThreshold) {
      nms[i] = 0;
    }
  }
  scratch.strong = strong;
  scratch.strongCount = count;
  scratch.strongThreshold = strongThreshold;
  scratch.lowThreshold = lowThreshold;
  scratch.maxMagnitude = maxMagnitude;
}

/* ─────────────────────────── 2. Hough 직선 + PCA 재적합 ─────────────────────────── */

/** θ 1° 간격의 cos · sin 표 (모듈 로드 시 1회 계산, 읽기 전용) */
const HOUGH_COS = new Float32Array(HOUGH_THETA_COUNT);
const HOUGH_SIN = new Float32Array(HOUGH_THETA_COUNT);
for (let t = 0; t < HOUGH_THETA_COUNT; t += 1) {
  const rad = (t * Math.PI) / HOUGH_THETA_COUNT;
  HOUGH_COS[t] = Math.cos(rad);
  HOUGH_SIN[t] = Math.sin(rad);
}

interface HoughPeak {
  thetaIndex: number;
  rhoIndex: number;
  votes: number;
}

/** 강한 에지 픽셀의 Hough 누적에서 상위 직선 후보(θ, ρ bin)를 뽑는다. */
function houghLineCandidates(scratch: Scratch): HoughPeak[] {
  const { width, height, strong, strongCount } = scratch;
  const diag = Math.ceil(Math.hypot(width, height));
  const rhoCount = diag * 2 + 1;
  const acc = new Int32Array(HOUGH_THETA_COUNT * rhoCount);
  for (let s = 0; s < strongCount; s += 1) {
    const idx = strong[s];
    const x = idx % width;
    const y = (idx - x) / width;
    for (let t = 0; t < HOUGH_THETA_COUNT; t += 1) {
      const rho = Math.round(x * HOUGH_COS[t] + y * HOUGH_SIN[t]) + diag;
      acc[t * rhoCount + rho] += 1;
    }
  }

  const peaks: HoughPeak[] = [];
  for (let t = 0; t < HOUGH_THETA_COUNT; t += 1) {
    const row = t * rhoCount;
    const tPrev = (t + HOUGH_THETA_COUNT - 1) % HOUGH_THETA_COUNT;
    const tNext = (t + 1) % HOUGH_THETA_COUNT;
    const rowPrev = tPrev * rhoCount;
    const rowNext = tNext * rhoCount;
    for (let r = 1; r < rhoCount - 1; r += 1) {
      const votes = acc[row + r];
      if (votes < MIN_LINE_VOTES) continue;
      // 같은 직선의 번짐(이웃 bin) 중 대표 하나만 남긴다
      if (
        votes < acc[row + r - 1] ||
        votes <= acc[row + r + 1] ||
        votes < acc[rowPrev + r] ||
        votes < acc[rowNext + r]
      ) {
        continue;
      }
      peaks.push({ thetaIndex: t, rhoIndex: r, votes });
    }
  }
  peaks.sort((a, b) => b.votes - a.votes);

  // 누적 공간에서 가까운 peak 는 같은 직선으로 보고 솎아 낸다
  const selected: HoughPeak[] = [];
  for (const peak of peaks) {
    let duplicate = false;
    for (const kept of selected) {
      const dt = Math.abs(peak.thetaIndex - kept.thetaIndex);
      const thetaGap = Math.min(dt, HOUGH_THETA_COUNT - dt);
      if (thetaGap <= PEAK_SUPPRESS_THETA && Math.abs(peak.rhoIndex - kept.rhoIndex) <= PEAK_SUPPRESS_RHO) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) continue;
    selected.push(peak);
    if (selected.length >= MAX_LINE_CANDIDATES) break;
  }
  return selected;
}

/** 강한 픽셀 집합을 법선 (nx, ny) · ρ 로 최소제곱(PCA) 적합한다(한 번의 순회로 1·2차 모멘트 누적). */
function fitLineFromInliers(
  scratch: Scratch,
  nx: number,
  ny: number,
  rho: number,
  radius: number,
): Line | null {
  const { width, gx, gy, strong, strongCount } = scratch;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumYY = 0;
  let sumXY = 0;
  let n = 0;
  for (let s = 0; s < strongCount; s += 1) {
    const idx = strong[s];
    const x = idx % width;
    const y = (idx - x) / width;
    const dist = x * nx + y * ny - rho;
    if (dist > radius || dist < -radius) continue;
    const gxi = gx[idx];
    const gyi = gy[idx];
    const dot = gxi * nx + gyi * ny;
    // 그래디언트가 직선의 법선과 정렬된 픽셀만(같은 자리를 지나는 다른 방향 에지 · 글자 획 배제)
    // sqrt 없이 제곱으로 비교: dot² ≥ cos² · (gx² + gy²)
    if (dot * dot < SUPPORT_ORIENTATION_COS2 * (gxi * gxi + gyi * gyi)) continue;
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumYY += y * y;
    sumXY += x * y;
    n += 1;
  }
  if (n < 8) return null;
  const cx = sumX / n;
  const cy = sumY / n;
  const cxx = sumXX / n - cx * cx;
  const cyy = sumYY / n - cy * cy;
  const cxy = sumXY / n - cx * cy;
  // 주축(가장 퍼진 방향) = 직선 방향. 그 법선을 구한다.
  const axisAngle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let fnx = Math.sin(axisAngle);
  let fny = -Math.cos(axisAngle);
  if (fnx < 0 || (fnx === 0 && fny < 0)) {
    fnx = -fnx;
    fny = -fny;
  }
  const frho = cx * fnx + cy * fny;
  return { nx: fnx, ny: fny, rho: frho, votes: n, cx, cy };
}

/** Hough 후보 직선을 PCA 로 두 번(굵게 → 좁게) 재적합해 부화소 정밀도로 다듬는다. */
function refineLines(scratch: Scratch, peaks: HoughPeak[]): Line[] {
  const { width, height } = scratch;
  const diag = Math.ceil(Math.hypot(width, height));
  const lines: Line[] = [];
  for (const peak of peaks) {
    let nx = HOUGH_COS[peak.thetaIndex];
    let ny = HOUGH_SIN[peak.thetaIndex];
    let rho = peak.rhoIndex - diag;
    const coarse = fitLineFromInliers(scratch, nx, ny, rho, REFINE_RADIUS_COARSE);
    if (!coarse) continue;
    nx = coarse.nx;
    ny = coarse.ny;
    rho = coarse.rho;
    const fine = fitLineFromInliers(scratch, nx, ny, rho, REFINE_RADIUS_FINE) ?? coarse;
    if (fine.votes < MIN_LINE_VOTES) continue;
    // 재적합 결과가 같은 직선으로 겹치면 지지가 많은 쪽만 남긴다
    let merged = false;
    for (let i = 0; i < lines.length; i += 1) {
      const other = lines[i];
      const dot = Math.abs(other.nx * fine.nx + other.ny * fine.ny);
      const angleDeg = (Math.acos(clamp01(dot)) * 180) / Math.PI;
      if (angleDeg <= 2.5) {
        const distFromOther = Math.abs(fine.cx * other.nx + fine.cy * other.ny - other.rho);
        if (distFromOther <= 3) {
          if (fine.votes > other.votes) lines[i] = fine;
          merged = true;
          break;
        }
      }
    }
    if (!merged) lines.push(fine);
  }
  lines.sort((a, b) => b.votes - a.votes);
  return lines.slice(0, MAX_LINES_FOR_QUADS);
}

/* ─────────────────────────── 3. 사각형 후보 · 오탐 방어 ─────────────────────────── */

interface Intersection {
  x: number;
  y: number;
}

/** 두 직선의 교점. 평행에 가까우면(|sin| < MIN_INTERSECT_SIN) null. */
function intersectLines(a: Line, b: Line): Intersection | null {
  const det = a.nx * b.ny - a.ny * b.nx;
  if (Math.abs(det) < MIN_INTERSECT_SIN) return null;
  return {
    x: (a.rho * b.ny - b.rho * a.ny) / det,
    y: (a.nx * b.rho - b.nx * a.rho) / det,
  };
}

function polygonArea(points: QuadPoint[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function cross(o: QuadPoint, a: QuadPoint, b: QuadPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function pointInQuad(px: number, py: number, quad: QuadCorners): boolean {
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

/** 사각형 4개 내각(도) */
function quadAngles(quad: QuadCorners): number[] {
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
    return (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI;
  });
}

/** 변 하나의 에지 지지율 — 변을 따라 샘플한 점 근처(±1px)에 법선 정렬된 강한 에지가 있는 비율 */
function sideSupport(
  scratch: Scratch,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const { width, height, gx, gy, nms, lowThreshold } = scratch;
  const ex = bx - ax;
  const ey = by - ay;
  const len = Math.hypot(ex, ey) || 1;
  const nx = ey / len;
  const ny = -ex / len;
  const samples = 24;
  let supported = 0;
  for (let k = 0; k < samples; k += 1) {
    const t = 0.06 + (k / (samples - 1)) * 0.88;
    const cx = Math.round(ax + ex * t);
    const cy = Math.round(ay + ey * t);
    let hit = false;
    for (let dy = -1; dy <= 1 && !hit; dy += 1) {
      const yy = cy + dy;
      if (yy < 0 || yy >= height) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        const xx = cx + dx;
        if (xx < 0 || xx >= width) continue;
        const idx = yy * width + xx;
        if (nms[idx] < lowThreshold) continue;
        const gxi = gx[idx];
        const gyi = gy[idx];
        const dot = gxi * nx + gyi * ny;
        if (dot * dot >= SUPPORT_ORIENTATION_COS2 * (gxi * gxi + gyi * gyi)) {
          hit = true;
          break;
        }
      }
    }
    if (hit) supported += 1;
  }
  return supported / samples;
}

/** 사각형 안쪽(변에서 4px 이상 들어온 점) 평균색과 바깥쪽(각 변에서 6px 밖) 띠 평균색의 최대 채널 차이 */
function interiorExteriorContrast(scratch: Scratch, quad: QuadCorners): number {
  const { width, height, r, g, b } = scratch;
  const pts = [quad.tl, quad.tr, quad.br, quad.bl];
  const minX = Math.min(quad.tl.x, quad.tr.x, quad.br.x, quad.bl.x);
  const maxX = Math.max(quad.tl.x, quad.tr.x, quad.br.x, quad.bl.x);
  const minY = Math.min(quad.tl.y, quad.tr.y, quad.br.y, quad.bl.y);
  const maxY = Math.max(quad.tl.y, quad.tr.y, quad.br.y, quad.bl.y);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  let inR = 0;
  let inG = 0;
  let inB = 0;
  let inN = 0;
  const grid = 14;
  for (let j = 0; j < grid; j += 1) {
    const y = minY + ((j + 0.5) / grid) * spanY;
    for (let i = 0; i < grid; i += 1) {
      const x = minX + ((i + 0.5) / grid) * spanX;
      if (!pointInQuad(x, y, quad)) continue;
      // 경계 근처(4px 이내)는 샘플 제외 — 변의 블러 · 안쪽 내용물 번짐 방지
      let nearEdge = false;
      for (let e = 0; e < 4; e += 1) {
        const a = pts[e];
        const c = pts[(e + 1) % 4];
        const ex = c.x - a.x;
        const ey = c.y - a.y;
        const len = Math.hypot(ex, ey) || 1;
        const dist = Math.abs((x - a.x) * ey - (y - a.y) * ex) / len;
        if (dist < 4) {
          nearEdge = true;
          break;
        }
      }
      if (nearEdge) continue;
      const idx = Math.round(y) * width + Math.round(x);
      if (idx < 0 || idx >= width * height) continue;
      inR += r[idx];
      inG += g[idx];
      inB += b[idx];
      inN += 1;
    }
  }
  if (inN === 0) return 0;

  let outR = 0;
  let outG = 0;
  let outB = 0;
  let outN = 0;
  const cxQuad = (quad.tl.x + quad.tr.x + quad.br.x + quad.bl.x) / 4;
  const cyQuad = (quad.tl.y + quad.tr.y + quad.br.y + quad.bl.y) / 4;
  const sides: Array<[QuadPoint, QuadPoint]> = [
    [quad.tl, quad.tr],
    [quad.tr, quad.br],
    [quad.br, quad.bl],
    [quad.bl, quad.tl],
  ];
  for (const [a, c] of sides) {
    const ex = c.x - a.x;
    const ey = c.y - a.y;
    const len = Math.hypot(ex, ey) || 1;
    let nx = ey / len;
    let ny = -ex / len;
    const mx = (a.x + c.x) / 2;
    const my = (a.y + c.y) / 2;
    if ((mx - cxQuad) * nx + (my - cyQuad) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    for (let k = 0; k < 9; k += 1) {
      const t = 0.12 + (k / 8) * 0.76;
      const x = a.x + ex * t + nx * 6;
      const y = a.y + ey * t + ny * 6;
      if (x < 0 || y < 0 || x > width - 1 || y > height - 1) continue;
      const idx = Math.round(y) * width + Math.round(x);
      outR += r[idx];
      outG += g[idx];
      outB += b[idx];
      outN += 1;
    }
  }
  if (outN === 0) return 0;
  const dR = Math.abs(inR / inN - outR / outN);
  const dG = Math.abs(inG / inN - outG / outN);
  const dB = Math.abs(inB / inN - outB / outN);
  return Math.max(dR, dG, dB);
}

interface QuadCandidate {
  corners: QuadCorners;
  confidence: number;
  areaRatio: number;
  support: number;
  supportMin: number;
  contrast: number;
}

/** 교차점 4개 → 볼록 사각형(DocCorners 순서)으로 정리. 볼록하지 않으면 null. */
function cornersFromPoints(points: Intersection[]): QuadCorners | null {
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= 4;
  cy /= 4;
  const ordered = points
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  // 화면 좌표(y 아래)에서 atan2 오름차순 = 시계 방향. 볼록하려면 모든 연속 3점의 외적이 양수여야 한다.
  for (let i = 0; i < 4; i += 1) {
    const a = ordered[i];
    const b = ordered[(i + 1) % 4];
    const c = ordered[(i + 2) % 4];
    if (cross(a, b, c) <= 0) return null;
  }
  // tl = x+y 최소 모서리, 시계 방향 순서 유지
  let start = 0;
  let best = ordered[0].x + ordered[0].y;
  for (let i = 1; i < 4; i += 1) {
    const s = ordered[i].x + ordered[i].y;
    if (s < best) {
      best = s;
      start = i;
    }
  }
  const tl = ordered[start];
  const tr = ordered[(start + 1) % 4];
  const br = ordered[(start + 2) % 4];
  const bl = ordered[(start + 3) % 4];
  return {
    tl: { x: tl.x, y: tl.y },
    tr: { x: tr.x, y: tr.y },
    br: { x: br.x, y: br.y },
    bl: { x: bl.x, y: bl.y },
  };
}

/** 4개 직선 → 사각형 후보. 오탐 방어 게이트를 통과하면 점수까지 계산해 돌려준다. */
function evaluateLineQuad(
  scratch: Scratch,
  combo: [Line, Line, Line, Line],
  minAreaRatio: number,
  maxAreaRatio: number,
): QuadCandidate | null {
  const { width, height } = scratch;
  const total = width * height;

  // 4개 직선을 '마주 보는 변 2쌍'으로 나눈다 — 법선이 가장 parallel 한 쌍이 마주 보는 변.
  const pairings: Array<[[number, number], [number, number]]> = [
    [[0, 1], [2, 3]],
    [[0, 2], [1, 3]],
    [[0, 3], [1, 2]],
  ];
  let bestPairing: [[number, number], [number, number]] | null = null;
  let bestParallel = -Infinity;
  for (const pairing of pairings) {
    const [a, b] = pairing[0];
    const [c, d] = pairing[1];
    const p1 = Math.abs(combo[a].nx * combo[b].nx + combo[a].ny * combo[b].ny);
    const p2 = Math.abs(combo[c].nx * combo[d].nx + combo[c].ny * combo[d].ny);
    const score = p1 + p2;
    if (score > bestParallel) {
      bestParallel = score;
      bestPairing = pairing;
    }
  }
  if (!bestPairing) return null;
  const [p1, p2] = bestPairing;
  const intersections: Intersection[] = [];
  for (const i of p1) {
    for (const j of p2) {
      const pt = intersectLines(combo[i], combo[j]);
      if (!pt) return null;
      if (
        pt.x < -CORNER_BOUNDS_TOLERANCE ||
        pt.y < -CORNER_BOUNDS_TOLERANCE ||
        pt.x > width - 1 + CORNER_BOUNDS_TOLERANCE ||
        pt.y > height - 1 + CORNER_BOUNDS_TOLERANCE
      ) {
        return null;
      }
      intersections.push(pt);
    }
  }
  const quad = cornersFromPoints(intersections);
  if (!quad) return null;

  const areaRatio =
    polygonArea([quad.tl, quad.tr, quad.br, quad.bl]) / total;
  if (areaRatio < minAreaRatio || areaRatio > maxAreaRatio) return null;

  const angles = quadAngles(quad);
  if (angles.some((angle) => angle < MIN_ANGLE_DEG || angle > MAX_ANGLE_DEG)) return null;
  const anglesNatural = angles.every(
    (angle) => angle >= NATURAL_ANGLE_MIN_DEG && angle <= NATURAL_ANGLE_MAX_DEG,
  );

  const top = Math.hypot(quad.tr.x - quad.tl.x, quad.tr.y - quad.tl.y);
  const right = Math.hypot(quad.br.x - quad.tr.x, quad.br.y - quad.tr.y);
  const bottom = Math.hypot(quad.br.x - quad.bl.x, quad.br.y - quad.bl.y);
  const left = Math.hypot(quad.bl.x - quad.tl.x, quad.bl.y - quad.tl.y);
  const sidesLen = [top, right, bottom, left];
  const minSide = Math.min(...sidesLen);
  const maxSide = Math.max(...sidesLen);
  if (minSide < Math.max(8, Math.min(width, height) * 0.06)) return null;
  if (maxSide / Math.max(1, minSide) > 10) return null;
  // 원근으로 마주 보는 변이 지나치게 벌어지면(한쪽이 다른 쪽의 3배 초과) 사각형으로 보지 않는다
  const hRatio = Math.max(top, bottom) / Math.max(1, Math.min(top, bottom));
  const vRatio = Math.max(left, right) / Math.max(1, Math.min(left, right));
  if (hRatio > 3 || vRatio > 3) return null;

  const supportTop = sideSupport(scratch, quad.tl.x, quad.tl.y, quad.tr.x, quad.tr.y);
  if (supportTop < MIN_SIDE_SUPPORT) return null;
  const supportRight = sideSupport(scratch, quad.tr.x, quad.tr.y, quad.br.x, quad.br.y);
  if (supportRight < MIN_SIDE_SUPPORT) return null;
  const supportBottom = sideSupport(scratch, quad.br.x, quad.br.y, quad.bl.x, quad.bl.y);
  if (supportBottom < MIN_SIDE_SUPPORT) return null;
  const supportLeft = sideSupport(scratch, quad.bl.x, quad.bl.y, quad.tl.x, quad.tl.y);
  if (supportLeft < MIN_SIDE_SUPPORT) return null;
  const supportMin = Math.min(supportTop, supportRight, supportBottom, supportLeft);
  const supportMean = (supportTop + supportRight + supportBottom + supportLeft) / 4;
  if (supportMean < MIN_MEAN_SUPPORT) return null;

  const contrast = interiorExteriorContrast(scratch, quad);
  if (contrast < MIN_CONTRAST) return null;

  const sArea = areaRatio >= 0.14 && areaRatio <= 0.86 ? 1 : 0.8;
  const sAngle = anglesNatural ? 1 : 0.72;
  const sContrast = clamp01((contrast - MIN_CONTRAST) / 28);
  const confidence = Math.min(
    0.98,
    0.5 * supportMean +
      0.2 * supportMin +
      0.12 * sAngle +
      0.08 * sArea +
      0.1 * sContrast,
  );
  return { corners: quad, confidence, areaRatio, support: supportMean, supportMin, contrast };
}

/* ─────────────────────────── 4. 공개 진입점 ─────────────────────────── */

/**
 * 임의의 색 · 밝기 사각형의 4모서리를 에지만으로 찾는다(순수 TS · 0KB).
 * 못 찾으면 null. 반환 좌표는 원본 이미지 기준 정규화(0~1)다.
 */
export function detectEdgeQuad(
  imageData: ImageData,
  options: EdgeQuadOptions = {},
): EdgeQuadResult | null {
  const srcW = imageData.width;
  const srcH = imageData.height;
  if (srcW < 24 || srcH < 24) return null;
  const maxDimension = options.maxDimension ?? 320;
  const minAreaRatio = options.minAreaRatio ?? 0.08;
  const maxAreaRatio = options.maxAreaRatio ?? 0.9;
  const minConfidence = options.minConfidence ?? 0.5;

  const scaled = downsampleRgb(imageData, maxDimension);
  const { width, height } = scaled;
  const total = width * height;
  const tmp = new Float32Array(total);

  blur3x3(scaled.r, tmp, width, height);
  blur3x3(scaled.g, tmp, width, height);
  blur3x3(scaled.b, tmp, width, height);

  const scratch: Scratch = {
    width,
    height,
    r: scaled.r,
    g: scaled.g,
    b: scaled.b,
    tmp,
    gx: new Float32Array(total),
    gy: new Float32Array(total),
    nms: new Float32Array(total),
    strong: new Int32Array(0),
    strongCount: 0,
    strongThreshold: 0,
    lowThreshold: 0,
    maxMagnitude: 0,
  };

  computeGradients(scratch);
  nonMaximumSuppress(scratch);
  collectStrongPixels(scratch);
  if (scratch.strongCount < 40) {
    if (options.debug) {
      options.debug.width = width;
      options.debug.height = height;
      options.debug.strongThreshold = scratch.strongThreshold;
      options.debug.maxMagnitude = scratch.maxMagnitude;
      options.debug.strongPixels = scratch.strongCount;
      options.debug.lineCandidates = 0;
      options.debug.lines = 0;
      options.debug.quadsEvaluated = 0;
      options.debug.quadsPassed = 0;
      options.debug.bestConfidence = 0;
      options.debug.bestSupport = 0;
    }
    return null;
  }

  const peaks = houghLineCandidates(scratch);
  const lines = refineLines(scratch, peaks);
  const n = lines.length;

  let best: QuadCandidate | null = null;
  let quadsEvaluated = 0;
  let quadsPassed = 0;
  for (let a = 0; a < n - 3; a += 1) {
    for (let b = a + 1; b < n - 2; b += 1) {
      for (let c = b + 1; c < n - 1; c += 1) {
        for (let d = c + 1; d < n; d += 1) {
          quadsEvaluated += 1;
          const candidate = evaluateLineQuad(
            scratch,
            [lines[a], lines[b], lines[c], lines[d]],
            minAreaRatio,
            maxAreaRatio,
          );
          if (!candidate) continue;
          quadsPassed += 1;
          if (!best || candidate.confidence > best.confidence) best = candidate;
        }
      }
    }
  }

  if (options.debug) {
    options.debug.width = width;
    options.debug.height = height;
    options.debug.strongThreshold = scratch.strongThreshold;
    options.debug.maxMagnitude = scratch.maxMagnitude;
    options.debug.strongPixels = scratch.strongCount;
    options.debug.lineCandidates = peaks.length;
    options.debug.lines = n;
    options.debug.quadsEvaluated = quadsEvaluated;
    options.debug.quadsPassed = quadsPassed;
    options.debug.bestConfidence = best ? best.confidence : 0;
    options.debug.bestSupport = best ? best.support : 0;
  }

  if (!best || best.confidence < minConfidence) return null;

  return {
    corners: {
      tl: { x: best.corners.tl.x / width, y: best.corners.tl.y / height },
      tr: { x: best.corners.tr.x / width, y: best.corners.tr.y / height },
      br: { x: best.corners.br.x / width, y: best.corners.br.y / height },
      bl: { x: best.corners.bl.x / width, y: best.corners.bl.y / height },
    },
    confidence: best.confidence,
    areaRatio: best.areaRatio,
    support: best.support,
  };
}
