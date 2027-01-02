/**
 * 카메라 촬영 순간의 사각 스캔 크롭 (Canvas + 필요 시 경량 모서리 재검출).
 *
 * 가이드 카메라가 문서 테두리(4모서리)를 잡은 상태에서 촬영되면, 그 모서리로 4점 원근 크롭
 * (`warpPerspective` — 배경 제거 + 표준 A4 비율 정규화)한 컬러 스캔본을 만든다.
 * 이 파일이 타일의 **기본 원본(originalFile)** 이 되므로, 나중에 `원본 되돌리기`를
 * 눌러도 책상까지 나온 전체 촬영 프레임이 아니라 깔끔한 사각 컬러 스캔본으로 복원된다.
 *
 * **프리뷰 영역 ↔ 촬영본 정확 역매핑 (WYSIWYG · 2027-01-02 단일 `<video>` 직접 캡처)**
 * - 카메라 스캔은 이제 처음부터 화질 3단계(`1080p` / `2K` / `4K`)의 단일 `<video>` 스트림을 열고
 *   셔터 순간 그 프레임을 `videoWidth × videoHeight` 그대로 캡처한다(`ImageCapture.takePhoto()` 제거).
 *   프리뷰와 촬영본이 **같은 프레임**이라 비율 · 방향이 항상 같고, 가이드 모서리가 재검출 · 역매핑 없이
 *   그대로 크롭된다(`cornerSource: 'preview'` · 재검출 0회 · 회전 매칭 0회 · 오차 0).
 * - 아래 ② · ③ 역매핑 · 회전 매칭은 비율 · 방향이 다른 촬영본(예: `ImageCapture.takePhoto()` 를 쓰던
 *   과거 경로 · 외부 파일 등 예외 상황 방어)을 위한 안전한 폴백으로 남겨 둔다. 가이드가 유효하면
 *   **촬영본 전체에서 모서리를 다시 검출해 덮어쓰지 않는다** — 화면에 안 보이던 옆 페이지까지 삼키는 일을 막는다.
 *   ② 비율만 다르면(같은 방향) 프리뷰를 촬영본의 중앙 cover 크롭으로 보고 정확히 역변환한다
 *      (`mapPreviewCornersToCapture` · `cornerSource: 'mapped'`).
 *   ③ 90° 방향이 다르면 촬영 순간 프리뷰 프레임의 16×12 휘도 그리드(`previewGrid`)와 촬영본의
 *      회전 후보(90° CW/CCW)를 같은 cover 영역에서 비교해 방향을 확정한 뒤 역변환한다
 *      (`matchCaptureRotation` · `cornerSource: 'mapped'`). 방향을 확정할 수 없으면 억지로
 *      자르지 않고 신뢰 불가(`reliable: false` · 호출부가 촬영 원본 유지)로 돌려준다.
 *   ④ 프리뷰 모서리가 없거나 퇴화됐을 때만 촬영본에서 모서리를 다시 검출한다(`cornerSource: 'redetected'`,
 *      ORT 직렬화 락 `runOrtExclusive` 유지 · AI 미검출 시 밝은 종이 마스크 → 범용 에지 · 사각형 폴백).
 *      재검출도 실패하면 억지 크롭 없이 `unresolved` · `reliable: false`.
 *
 * — 무거운 `UVDoc` · 배경 나눗셈은 여기서 돌리지 않는다.
 */
import { warpPerspective, type DocCorners, type Point } from './docScan';
import { detectDocumentCornersSmart } from './docAligner';

/** 사각 스캔본의 최대 변 — A4 정규화 캔버스(세로 1697×2400 · 가로 2400×1697)와 같은 기준 */
const CAMERA_SCAN_MAX_SIDE = 2400;
const CAMERA_SCAN_JPEG_QUALITY = 0.92;
/** 촬영본에서 모서리를 다시 검출할 때 쓰는 축소 감지 캔버스의 최대 변 */
const REDETECT_MAX_SIDE = 1024;
/** 프리뷰와 촬영본의 종횡비가 이 비율(2%) 이상 다르면 같은 좌표계로 보지 않는다 */
const ASPECT_MISMATCH_TOLERANCE = 0.02;
/** 재검출된 사각형이 문서로 인정할 최소 면적 비율 */
const MIN_PLAUSIBLE_AREA = 0.02;

/** 촬영 순간 프리뷰 프레임 저해상도 휘도 그리드의 열 수 (`ScanCameraModal` FRAME_GRID_W 와 동일) */
export const PREVIEW_GRID_COLS = 16;
/** 촬영 순간 프리뷰 프레임 저해상도 휘도 그리드의 행 수 (`ScanCameraModal` FRAME_GRID_H 와 동일) */
export const PREVIEW_GRID_ROWS = 12;
/** 그리드 비교용 부분 샘플링 배율 (16×12 셀을 4×4 픽셀 평균으로) */
const GRID_SUPERSAMPLE = 4;
/** 회전 판별 최소 상관계수 — 이보다 낮으면 방향을 확정하지 않는다 */
const ROTATION_MATCH_MIN_CORRELATION = 0.5;
/** 최적 회전과 차선 회전의 상관계수 차이 — 이보다 작으면 모호하므로 확정하지 않는다 */
const ROTATION_MATCH_MIN_MARGIN = 0.12;

/** EXIF 회전(방향)을 픽셀에 먼저 반영해 이미지를 캔버스로 디코딩한다. */
async function decodeToCanvas(file: File): Promise<HTMLCanvasElement> {
  // ① createImageBitmap — `imageOrientation: 'from-image'` 로 EXIF 방향을 먼저 픽셀에 반영한다.
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const width = bitmap.width;
      const height = bitmap.height;
      if (width > 0 && height > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          return canvas;
        }
      }
      bitmap.close();
      bitmap = null;
    } catch {
      if (bitmap) {
        try {
          bitmap.close();
        } catch {
          // 무시
        }
      }
    }
  }
  // ② 폴백 — HTMLImageElement (모던 브라우저는 <img> 디코딩에서도 EXIF 방향을 적용한다)
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      URL.revokeObjectURL(url);
    };
    const image = new Image();
    image.onload = () => {
      try {
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        if (!width || !height) throw new Error('이미지 크기를 확인할 수 없습니다.');
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
        ctx.drawImage(image, 0, 0);
        release();
        resolve(canvas);
      } catch (error) {
        release();
        reject(error);
      }
    };
    image.onerror = () => {
      release();
      reject(new Error('이미지를 불러오지 못했습니다.'));
    };
    image.src = url;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', CAMERA_SCAN_JPEG_QUALITY);
  });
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

function isValidCorners(corners: DocCorners, minArea = MIN_PLAUSIBLE_AREA): boolean {
  const points = [corners.tl, corners.tr, corners.br, corners.bl];
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    return false;
  }
  // 퇴화된 사각형(넓이 거의 0)은 버린다.
  return shoelaceArea(points) >= minArea;
}

function isPortraitAspect(aspect: number): boolean {
  return aspect < 1;
}

/**
 * 촬영본에 적용할 시계방향 회전 각도(0 · 90 · 180 · 270).
 * `rotationDeg` 만큼 촬영본을 회전하면 프리뷰와 같은 방향(정렬 프레임)이 된다.
 */
export type CaptureRotationDegrees = 0 | 90 | 180 | 270;

/** 촬영본을 `rotationDeg` 만큼 시계방향 회전해 프리뷰 방향에 맞췄을 때의 종횡비 */
function alignedAspectFor(captureAspect: number, rotationDeg: CaptureRotationDegrees): number {
  return rotationDeg % 180 === 0 ? captureAspect : 1 / captureAspect;
}

/**
 * 프리뷰(`<video>`) 프레임 기준 정규화 모서리를 실제 촬영본 기준 정규화 좌표로 역변환한다.
 *
 * 카메라 스트림은 보통 정지 사진을 꽉 채워 잘라낸(cover) 화면이다.
 * - 프리뷰가 (정렬된) 촬영본보다 좁으면(세로로 김): 프리뷰는 촬영본의 가운데 세로 띠 → x 를 가운데로 모아 역변환
 * - 프리뷰가 (정렬된) 촬영본보다 넓으면(가로로 넓음): 프리뷰는 촬영본의 가운데 가로 띠 → y 를 가운데로 모아 역변환
 * `rotationDeg` 는 촬영본을 프리뷰 방향으로 맞추기 위해 시계방향으로 돌릴 각도다(0 · 90 · 180 · 270).
 * 회전 후 방향(가로/세로)이 프리뷰와 다르면 매핑할 수 없어 null 을 돌려준다.
 */
export function mapPreviewCornersToCapture(
  corners: DocCorners,
  previewAspect: number,
  captureAspect: number,
  rotationDeg: CaptureRotationDegrees = 0,
): DocCorners | null {
  if (!(previewAspect > 0) || !(captureAspect > 0)) return null;
  const alignedAspect = alignedAspectFor(captureAspect, rotationDeg);
  if (isPortraitAspect(previewAspect) !== isPortraitAspect(alignedAspect)) return null;
  // 프리뷰 정규화 좌표 → 정렬된(촬영본을 회전한) 프레임 정규화 좌표
  const mapToAligned = (point: Point): Point => {
    if (Math.abs(alignedAspect / previewAspect - 1) <= ASPECT_MISMATCH_TOLERANCE) {
      return { x: point.x, y: point.y };
    }
    if (previewAspect < alignedAspect) {
      // 프리뷰가 더 좁다(세로로 김) → 프리뷰 가로는 정렬 프레임 가로의 가운데 일부(k)
      const k = previewAspect / alignedAspect;
      return { x: 0.5 - k / 2 + point.x * k, y: point.y };
    }
    // 프리뷰가 더 넓다(가로로 넓음) → 프리뷰 세로는 정렬 프레임 세로의 가운데 일부(k)
    const k = alignedAspect / previewAspect;
    return { x: point.x, y: 0.5 - k / 2 + point.y * k };
  };
  // 정렬 프레임 정규화 좌표 → 회전 전 촬영본 정규화 좌표 (역회전)
  const mapAlignedToCapture = (point: Point): Point => {
    switch (rotationDeg) {
      case 90:
        // (x', y') = (1 - v, u)  →  (u, v) = (y', 1 - x')
        return { x: point.y, y: 1 - point.x };
      case 180:
        return { x: 1 - point.x, y: 1 - point.y };
      case 270:
        // (x', y') = (v, 1 - u)  →  (u, v) = (1 - y', x')
        return { x: 1 - point.y, y: point.x };
      default:
        return { x: point.x, y: point.y };
    }
  };
  const mapPoint = (point: Point): Point => mapAlignedToCapture(mapToAligned(point));
  return {
    tl: mapPoint(corners.tl),
    tr: mapPoint(corners.tr),
    br: mapPoint(corners.br),
    bl: mapPoint(corners.bl),
  };
}

/** 실제 촬영본에서 모서리를 다시 검출하기 위한 축소 캔버스 (최대 변 `maxSide`) */
function makeDetectionCanvas(source: HTMLCanvasElement, maxSide: number): HTMLCanvasElement {
  const longest = Math.max(source.width, source.height);
  const scale = Math.min(1, maxSide / longest);
  const width = Math.max(8, Math.round(source.width * scale));
  const height = Math.max(8, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height);
  }
  return canvas;
}

/**
 * 촬영본을 `rotationDeg` 만큼 회전한 뒤, 프리뷰가 보여 주는 cover 영역(중앙 크롭)을
 * `PREVIEW_GRID_COLS × PREVIEW_GRID_ROWS` 블록 평균 휘도(0~255) 그리드로 샘플링한다.
 * 프리뷰 프레임 그리드(`previewGrid`)와 같은 구도끼리 비교하기 위한 것이다.
 */
function sampleAlignedCoverGrid(
  source: HTMLCanvasElement,
  rotationDeg: CaptureRotationDegrees,
  previewAspect: number,
): Float32Array | null {
  const sw = source.width;
  const sh = source.height;
  if (sw <= 0 || sh <= 0) return null;
  const captureAspect = sw / sh;
  const alignedAspect = alignedAspectFor(captureAspect, rotationDeg);
  if (isPortraitAspect(alignedAspect) !== isPortraitAspect(previewAspect)) return null;
  let cropX0 = 0;
  let cropW = 1;
  let cropY0 = 0;
  let cropH = 1;
  if (Math.abs(alignedAspect / previewAspect - 1) > ASPECT_MISMATCH_TOLERANCE) {
    if (previewAspect < alignedAspect) {
      const k = previewAspect / alignedAspect;
      cropX0 = 0.5 - k / 2;
      cropW = k;
    } else {
      const k = alignedAspect / previewAspect;
      cropY0 = 0.5 - k / 2;
      cropH = k;
    }
  }
  const cw = PREVIEW_GRID_COLS * GRID_SUPERSAMPLE;
  const ch = PREVIEW_GRID_ROWS * GRID_SUPERSAMPLE;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = 'high';
  } catch {
    // 무시
  }
  const gx = cw / cropW;
  const gy = ch / cropH;
  // setTransform(a, b, c, d, e, f): x_out = a·sx + c·sy + e, y_out = b·sx + d·sy + f
  // 회전 후 정렬 프레임 정규화 좌표 (x', y') → 출력 캔버스 픽셀
  let a = 0;
  let b = 0;
  let c = 0;
  let d = 0;
  let e = 0;
  let f = 0;
  if (rotationDeg === 0) {
    a = gx / sw;
    e = -gx * cropX0;
    d = gy / sh;
    f = -gy * cropY0;
  } else if (rotationDeg === 90) {
    // x' = 1 - v, y' = u
    c = -gx / sh;
    e = gx * (1 - cropX0);
    b = gy / sw;
    f = -gy * cropY0;
  } else if (rotationDeg === 180) {
    // x' = 1 - u, y' = 1 - v
    a = -gx / sw;
    e = gx * (1 - cropX0);
    d = -gy / sh;
    f = gy * (1 - cropY0);
  } else {
    // 270: x' = v, y' = 1 - u
    c = gx / sh;
    e = -gx * cropX0;
    b = -gy / sw;
    f = gy * (1 - cropY0);
  }
  let imageData: ImageData;
  try {
    ctx.setTransform(a, b, c, d, e, f);
    ctx.drawImage(source, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    imageData = ctx.getImageData(0, 0, cw, ch);
  } catch {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }
  canvas.width = 0;
  canvas.height = 0;
  const data = imageData.data;
  const grid = new Float32Array(PREVIEW_GRID_COLS * PREVIEW_GRID_ROWS);
  const perCell = GRID_SUPERSAMPLE * GRID_SUPERSAMPLE;
  for (let row = 0; row < PREVIEW_GRID_ROWS; row += 1) {
    for (let col = 0; col < PREVIEW_GRID_COLS; col += 1) {
      let sum = 0;
      for (let dy = 0; dy < GRID_SUPERSAMPLE; dy += 1) {
        const y = row * GRID_SUPERSAMPLE + dy;
        for (let dx = 0; dx < GRID_SUPERSAMPLE; dx += 1) {
          const x = col * GRID_SUPERSAMPLE + dx;
          const i = (y * cw + x) * 4;
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
      }
      grid[row * PREVIEW_GRID_COLS + col] = sum / perCell;
    }
  }
  return grid;
}

/** 두 휘도 그리드의 제로평균 정규화 상관계수 — 한쪽이 거의 단색이면 판별 불가(null) */
function gridCorrelation(a: ArrayLike<number>, b: ArrayLike<number>): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 8) return null;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i += 1) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let num = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    varA += da * da;
    varB += db * db;
  }
  if (varA < 1e-3 || varB < 1e-3) return null;
  return num / Math.sqrt(varA * varB);
}

/**
 * 프리뷰와 방향이 다른(90° 돌아온) 촬영본에서, 촬영본을 어느 방향으로 회전해야 프리뷰와 같은
 * 구도가 되는지 프리뷰 프레임 그리드와의 상관계수로 판별한다(90° CW / 90° CCW).
 * 두 후보의 차이가 뚜렷하지 않거나 프리뷰 그리드가 없으면 확정하지 않고 null 을 돌려준다.
 */
function matchCaptureRotation(
  source: HTMLCanvasElement,
  previewAspect: number,
  previewGrid?: ArrayLike<number> | null,
): CaptureRotationDegrees | null {
  if (!(previewAspect > 0)) return null;
  if (!previewGrid || previewGrid.length !== PREVIEW_GRID_COLS * PREVIEW_GRID_ROWS) return null;
  const captureAspect = source.width / Math.max(1, source.height);
  const candidates: CaptureRotationDegrees[] = [0, 90, 180, 270];
  const scored: { deg: CaptureRotationDegrees; corr: number }[] = [];
  for (const deg of candidates) {
    const alignedAspect = alignedAspectFor(captureAspect, deg);
    if (isPortraitAspect(alignedAspect) !== isPortraitAspect(previewAspect)) continue;
    const grid = sampleAlignedCoverGrid(source, deg, previewAspect);
    if (!grid) continue;
    const corr = gridCorrelation(grid, previewGrid);
    if (corr !== null) scored.push({ deg, corr });
  }
  if (scored.length === 0) return null;
  scored.sort((left, right) => right.corr - left.corr);
  const best = scored[0];
  if (best.corr < ROTATION_MATCH_MIN_CORRELATION) return null;
  if (scored.length > 1 && best.corr - scored[1].corr < ROTATION_MATCH_MIN_MARGIN) return null;
  return best.deg;
}

/** 촬영본에서 모서리를 다시 검출한다(프리뷰 모서리가 없거나 퇴화됐을 때만). */
async function redetectCaptureCorners(source: HTMLCanvasElement): Promise<DocCorners | null> {
  let detected: Awaited<ReturnType<typeof detectDocumentCornersSmart>> = null;
  const detectCanvas = makeDetectionCanvas(source, REDETECT_MAX_SIDE);
  try {
    detected = await detectDocumentCornersSmart(detectCanvas);
  } catch {
    detected = null;
  } finally {
    detectCanvas.width = 0;
    detectCanvas.height = 0;
  }
  if (detected && detected.detected && isValidCorners(detected.corners)) {
    return detected.corners;
  }
  return null;
}

export type CameraCropCornerSource = 'preview' | 'redetected' | 'mapped' | 'unresolved';

export interface CropCameraCaptureOptions {
  /** 촬영 순간 `<video>` 프리뷰 프레임의 종횡비(width / height). 없으면 촬영본과 같은 비율로 본다 */
  previewAspect?: number;
  /**
   * 촬영 순간 프리뷰 프레임의 16×12 블록 평균 휘도 그리드(0~255) — 비율 · 방향이 다른 촬영본의
   * 회전 방향(90° CW / 90° CCW)을 판별하는 방어용 폴백에서 쓴다. `<video>` 프레임 직접 캡처에는 필요 없다.
   */
  previewGrid?: ArrayLike<number> | null;
}

export interface ResolvedCaptureCorners {
  /** 최종 크롭에 쓸 촬영본 기준 정규화 모서리 */
  corners: DocCorners;
  /** 모서리 출처 — preview(프리뷰 그대로) · redetected(촬영본에서 다시 검출) · mapped(프리뷰 영역 역변환) · unresolved(해석 불가) */
  cornerSource: CameraCropCornerSource;
  /** false 면 촬영본 좌표계에서 믿을 4모서리를 정하지 못한 것 — 호출부는 촬영 원본을 그대로 쓴다 */
  reliable: boolean;
}

export interface CameraCropResult {
  file: File;
  /** 최종 크롭에 쓴 촬영본 기준 정규화 모서리 */
  corners: DocCorners;
  /** 모서리 출처 — preview(프리뷰 그대로) · redetected(촬영본에서 다시 검출) · mapped(프리뷰 영역 역변환) · unresolved(해석 불가) */
  cornerSource: CameraCropCornerSource;
}

/**
 * 촬영본 픽셀과 1:1 로 맞는 최종 4모서리를 정한다.
 * - 비율 · 방향이 같으면 유효한 `previewCorners` 를 그대로 신뢰한다(`preview`).
 * - 비율이나 방향이 다르면 유효한 `previewCorners` 를 **촬영본에서 다시 검출해 덮어쓰지 않고**
 *   프리뷰가 보여 준 cover 영역으로 역변환한다(`mapped`). 방향이 다르면 `previewGrid` 로
 *   회전 방향을 확정한 뒤 매핑하며, 확정할 수 없으면 `unresolved` · `reliable: false`.
 * - 프리뷰 모서리가 없거나 퇴화됐을 때만 실제 촬영본에서 다시 검출한다(`redetected`).
 *   (단일 `<video>` 직접 캡처에서는 비율 · 방향이 같아 항상 `preview` 로 즉시 끝난다)
 * - 재검출도 실패하면 억지 크롭 없이 `unresolved` · `reliable: false` 로 돌려준다.
 */
export async function resolveCaptureCorners(
  source: HTMLCanvasElement,
  previewCorners: DocCorners,
  options: CropCameraCaptureOptions = {},
): Promise<ResolvedCaptureCorners> {
  const captureAspect = source.width / Math.max(1, source.height);
  const previewAspect = options.previewAspect;
  const hasPreviewAspect = typeof previewAspect === 'number' && previewAspect > 0;
  const previewAsp = hasPreviewAspect ? (previewAspect as number) : captureAspect;
  const aspectMismatch =
    hasPreviewAspect && Math.abs(captureAspect / previewAsp - 1) > ASPECT_MISMATCH_TOLERANCE;
  const orientationMismatch =
    hasPreviewAspect && isPortraitAspect(captureAspect) !== isPortraitAspect(previewAsp);
  const previewValid = isValidCorners(previewCorners);

  // ① 비율 · 방향이 같으면 사용자가 가이드로 보고 누른 프리뷰 모서리를 그대로 신뢰한다.
  //    AI 세션이 준비돼 있어도 정지 사진에서 다시 검출해 덮어쓰지 않는다.
  if (previewValid && (!hasPreviewAspect || (!aspectMismatch && !orientationMismatch))) {
    return { corners: previewCorners, cornerSource: 'preview', reliable: true };
  }

  // ② 비율 · 방향이 다르더라도 프리뷰 모서리가 유효하면 WYSIWYG 역매핑이 최우선이다.
  //    (화면에 안 보이던 옆 페이지까지 촬영본 전체에서 재검출해 삼키는 것을 막는다)
  if (previewValid && hasPreviewAspect) {
    let rotation: CaptureRotationDegrees = 0;
    if (orientationMismatch) {
      const matched = matchCaptureRotation(source, previewAsp, options.previewGrid);
      if (matched === null) {
        // 방향을 확정할 수 없다 — 억지로 자르지 않고 호출부가 촬영 원본을 유지하게 한다.
        return { corners: previewCorners, cornerSource: 'unresolved', reliable: false };
      }
      rotation = matched;
    }
    const mapped = mapPreviewCornersToCapture(previewCorners, previewAsp, captureAspect, rotation);
    if (mapped && isValidCorners(mapped)) {
      return { corners: mapped, cornerSource: 'mapped', reliable: true };
    }
    return { corners: previewCorners, cornerSource: 'unresolved', reliable: false };
  }

  // ③ 프리뷰 모서리가 없거나 퇴화된 경우에만 실제 촬영본에서 재검출한다.
  const redetected = await redetectCaptureCorners(source);
  if (redetected) {
    return { corners: redetected, cornerSource: 'redetected', reliable: true };
  }

  // ④ 촬영본 좌표계에서 믿을 4모서리가 없다 — 사진 안쪽 4%만 억지로 잘라 '성공한 스캔'처럼
  //    만들지 않고 신뢰 불가로 돌려준다.
  return { corners: previewCorners, cornerSource: 'unresolved', reliable: false };
}

/**
 * 촬영한 원본 파일을 촬영본 픽셀과 1:1 로 맞춘 4모서리로 4점 원근 크롭(A4 정규화)한 컬러 JPG 로 만든다.
 * 실패하면 null(호출부는 촬영 원본을 그대로 쓴다).
 */
export async function cropCameraCaptureToA4Detailed(
  file: File,
  corners: DocCorners,
  options: CropCameraCaptureOptions = {},
): Promise<CameraCropResult | null> {
  if (!isValidCorners(corners)) return null;
  let source: HTMLCanvasElement | null = null;
  let warped: HTMLCanvasElement | null = null;
  try {
    source = await decodeToCanvas(file);
    const resolved = await resolveCaptureCorners(source, corners, options);
    // 모서리를 믿을 수 없으면 null — 호출부는 촬영 원본을 그대로 쓴다.
    if (!resolved.reliable || !isValidCorners(resolved.corners, 0.005)) return null;
    warped = warpPerspective(source, resolved.corners, CAMERA_SCAN_MAX_SIDE);
    const blob = await canvasToJpegBlob(warped);
    if (!blob) return null;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'camera-scan';
    const cropped = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
    return { file: cropped, corners: resolved.corners, cornerSource: resolved.cornerSource };
  } catch {
    return null;
  } finally {
    if (source) {
      source.width = 0;
      source.height = 0;
    }
    if (warped) {
      warped.width = 0;
      warped.height = 0;
    }
  }
}

/**
 * 촬영한 원본 파일을 4모서리로 4점 원근 크롭(A4 정규화)한 컬러 JPG 로 만든다.
 * 실패하면 null(호출부는 촬영 원본을 그대로 쓴다).
 */
export async function cropCameraCaptureToA4(
  file: File,
  corners: DocCorners,
  options: CropCameraCaptureOptions = {},
): Promise<File | null> {
  const result = await cropCameraCaptureToA4Detailed(file, corners, options);
  return result ? result.file : null;
}
