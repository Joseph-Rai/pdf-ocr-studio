/**
 * 손가락 지우기 결과 **역투영(write-back)** 유틸.
 *
 * 4점 원근 보정(`warpPerspective` · `normalizeToA4`)으로 만든 결과(A4) 캔버스 위에서 손가락을 지우면,
 * 그 지운 픽셀 영역을 `destToSource` 호모그래피의 **역행렬**로 모달 작업용 원본(`workingSource`) 위에
 * 되돌려 덮어쓴다. 지운 영역 밖(지우지 않은 픽셀 · 바깥 배경)은 100% 원본 그대로 둔다.
 *
 * → 이후 사용자가 모서리를 안쪽으로 줄이든 바깥으로 넓히든, `기울기 보정`을 껐다 켜든,
 *   재추론 없이 원본에서 다시 계산해도 지웠던 손가락이 되살아나지 않는다.
 *   (최초 `originalFile` 은 건드리지 않으므로 `원본 되돌리기` 를 누르면 손가락까지 그대로 복원된다)
 */

export interface InpaintMapping {
  /** dest(A4) 픽셀 좌표 → source 픽셀 좌표 호모그래피 `[h0..h7, 1]` */
  destToSource: number[];
  destWidth: number;
  destHeight: number;
}

export interface InpaintProjectionResult {
  /** 되돌려 덮어쓴 원본 픽셀 수 */
  pixels: number;
  /** 되돌려 덮어쓴 원본 픽셀 영역(포함 bbox) */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 3×3 호모그래피 `[h0..h7, 1]` 의 역행렬을 마지막 원소 1 로 정규화해 돌려준다. 특이 행렬이면 null */
export function invertHomography(h: number[]): number[] | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  if (h.length < 9 || j === undefined) return null;
  // M = [[a,b,c],[d,e,f],[g,i,j]] → adj(M) / det
  const c11 = e * j - f * i;
  const c12 = -(d * j - f * g);
  const c13 = d * i - e * g;
  const det = a * c11 + b * c12 + c * c13;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [
    c11 / det,
    -(b * j - c * i) / det,
    (b * f - c * e) / det,
    c12 / det,
    (a * j - c * g) / det,
    -(a * f - c * d) / det,
    c13 / det,
    -(a * i - b * g) / det,
    (a * e - b * d) / det,
  ];
  const last = inv[8];
  if (Math.abs(last) < 1e-12) return null;
  return [
    inv[0] / last,
    inv[1] / last,
    inv[2] / last,
    inv[3] / last,
    inv[4] / last,
    inv[5] / last,
    inv[6] / last,
    inv[7] / last,
    1,
  ];
}

/**
 * `cleanedCanvas`(dest 해상도 · 인페인팅 결과)의 **지운 영역**(`mask` + `dilatePx`)을
 * `sourceCanvas`(작업용 원본) 위에 호모그래피 역변환으로 덮어쓴다.
 *
 * - source 픽셀마다 중심 `(x+0.5, y+0.5)` 를 `H⁻¹` 로 dest 좌표에 매핑해, 팽창 마스크 안이면
 *   `cleanedCanvas` 를 양선형 샘플링해 그 색으로 덮는다. source 쪽에 빈 구멍이 생기지 않는다.
 * - 팽창 마스크 밖 source 픽셀은 건드리지 않는다.
 * - `cleanedCanvas` 크기가 매핑의 dest 크기와 다르면 아무것도 하지 않고 null 을 돌려준다.
 */
export function projectInpaintToSource(
  sourceCanvas: HTMLCanvasElement,
  cleanedCanvas: HTMLCanvasElement,
  mask: Uint8Array,
  mapping: InpaintMapping,
  dilateMask: (mask: Uint8Array, width: number, height: number, radius: number) => Uint8Array,
  dilatePx = 4,
): InpaintProjectionResult | null {
  const dw = cleanedCanvas.width;
  const dh = cleanedCanvas.height;
  if (dw <= 0 || dh <= 0 || dw !== mapping.destWidth || dh !== mapping.destHeight) return null;
  if (mask.length !== dw * dh) return null;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (sw <= 0 || sh <= 0) return null;
  const inv = invertHomography(mapping.destToSource);
  if (!inv) return null;

  const dilated = dilateMask(mask, dw, dh, Math.max(0, Math.round(dilatePx)));
  // 팽창 마스크 bbox(dest) → 역투영 bbox(source) 로 탐색 범위를 좁힌다.
  let dMinX = dw;
  let dMinY = dh;
  let dMaxX = -1;
  let dMaxY = -1;
  for (let y = 0; y < dh; y += 1) {
    const row = y * dw;
    for (let x = 0; x < dw; x += 1) {
      if (!dilated[row + x]) continue;
      if (x < dMinX) dMinX = x;
      if (x > dMaxX) dMaxX = x;
      if (y < dMinY) dMinY = y;
      if (y > dMaxY) dMaxY = y;
    }
  }
  if (dMaxX < 0) return null;
  // dest bbox 네 꼭짓점을 H(dest→source) 로 옮겨 source bbox 를 잡는다.
  const [h0, h1, h2, h3, h4, h5, h6, h7] = mapping.destToSource;
  const toSource = (u: number, v: number) => {
    const den = h6 * u + h7 * v + 1;
    return {
      x: (h0 * u + h1 * v + h2) / den,
      y: (h3 * u + h4 * v + h5) / den,
    };
  };
  const probe = [
    toSource(dMinX, dMinY),
    toSource(dMaxX + 1, dMinY),
    toSource(dMaxX + 1, dMaxY + 1),
    toSource(dMinX, dMaxY + 1),
  ];
  let sMinX = sw;
  let sMinY = sh;
  let sMaxX = -1;
  let sMaxY = -1;
  for (const pt of probe) {
    if (pt.x < sMinX) sMinX = pt.x;
    if (pt.x > sMaxX) sMaxX = pt.x;
    if (pt.y < sMinY) sMinY = pt.y;
    if (pt.y > sMaxY) sMaxY = pt.y;
  }
  const x0 = Math.max(0, Math.floor(sMinX) - 2);
  const y0 = Math.max(0, Math.floor(sMinY) - 2);
  const x1 = Math.min(sw - 1, Math.ceil(sMaxX) + 2);
  const y1 = Math.min(sh - 1, Math.ceil(sMaxY) + 2);
  if (x1 < x0 || y1 < y0) return null;

  const cleanCtx = cleanedCanvas.getContext('2d', { willReadFrequently: true });
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!cleanCtx || !srcCtx) return null;
  const clean = cleanCtx.getImageData(0, 0, dw, dh).data;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const region = srcCtx.getImageData(x0, y0, bw, bh);
  const out = region.data;

  const [g0, g1, g2, g3, g4, g5, g6, g7] = inv;
  let painted = 0;
  let pMinX = sw;
  let pMinY = sh;
  let pMaxX = -1;
  let pMaxY = -1;
  for (let sy = y0; sy <= y1; sy += 1) {
    const py = sy + 0.5;
    const rowOut = (sy - y0) * bw;
    for (let sx = x0; sx <= x1; sx += 1) {
      const px = sx + 0.5;
      const den = g6 * px + g7 * py + 1;
      const u = (g0 * px + g1 * py + g2) / den;
      const v = (g3 * px + g4 * py + g5) / den;
      if (u < 0 || v < 0 || u >= dw || v >= dh) continue;
      const du = Math.floor(u);
      const dv = Math.floor(v);
      if (!dilated[dv * dw + du]) continue;
      // cleaned 양선형 샘플링 (픽셀 중심 = index + 0.5)
      const fx = u - 0.5;
      const fy = v - 0.5;
      const ix0 = Math.max(0, Math.min(dw - 1, Math.floor(fx)));
      const iy0 = Math.max(0, Math.min(dh - 1, Math.floor(fy)));
      const ix1 = Math.min(dw - 1, ix0 + 1);
      const iy1 = Math.min(dh - 1, iy0 + 1);
      const tx = Math.max(0, Math.min(1, fx - ix0));
      const ty = Math.max(0, Math.min(1, fy - iy0));
      const i00 = (iy0 * dw + ix0) * 4;
      const i10 = (iy0 * dw + ix1) * 4;
      const i01 = (iy1 * dw + ix0) * 4;
      const i11 = (iy1 * dw + ix1) * 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      const o = (rowOut + (sx - x0)) * 4;
      out[o] = Math.round(
        clean[i00] * w00 + clean[i10] * w10 + clean[i01] * w01 + clean[i11] * w11,
      );
      out[o + 1] = Math.round(
        clean[i00 + 1] * w00 + clean[i10 + 1] * w10 + clean[i01 + 1] * w01 + clean[i11 + 1] * w11,
      );
      out[o + 2] = Math.round(
        clean[i00 + 2] * w00 + clean[i10 + 2] * w10 + clean[i01 + 2] * w01 + clean[i11 + 2] * w11,
      );
      out[o + 3] = 255;
      painted += 1;
      if (sx < pMinX) pMinX = sx;
      if (sx > pMaxX) pMaxX = sx;
      if (sy < pMinY) pMinY = sy;
      if (sy > pMaxY) pMaxY = sy;
    }
  }
  if (painted === 0) return null;
  srcCtx.putImageData(region, x0, y0);
  return { pixels: painted, minX: pMinX, minY: pMinY, maxX: pMaxX, maxY: pMaxY };
}
