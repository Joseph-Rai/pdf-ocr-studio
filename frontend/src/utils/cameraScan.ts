/**
 * 카메라 촬영 순간의 사각 스캔 크롭 (Canvas + 필요 시 경량 모서리 재검출).
 *
 * 가이드 카메라가 문서 테두리(4모서리)를 잡은 상태에서 촬영되면, 그 모서리로 4점 원근 크롭
 * (`warpPerspective` — 배경 제거 + 표준 A4 비율 정규화)한 컬러 스캔본을 만든다.
 * 이 파일이 타일의 **기본 원본(originalFile)** 이 되므로, 나중에 `원본 되돌리기`를
 * 눌러도 책상까지 나온 전체 촬영 프레임이 아니라 깔끔한 사각 컬러 스캔본으로 복원된다.
 *
 * **프리뷰 비율 ↔ 촬영본 비율 정합 (2026-12-30 수정 · 2027-01-02 재수정)**
 * - `getUserMedia` 프리뷰(`<video>`)와 `ImageCapture.takePhoto()` 정지 사진은 종횡비가 다를 수 있다
 *   (예: 프리뷰 9:16 · 고화질 사진 3:4 — 스트림은 센서 프레임을 꽉 채워 잘라낸 화면).
 *   이때 프리뷰 기준 정규화 모서리를 촬영본에 그대로 적용하면 양옆 배경이 크게 남거나 문서가 잘린다.
 * - 그래서 촬영본을 **EXIF 방향을 먼저 반영해 디코딩**하고,
 *   ① **비율 · 방향이 같으면** AI 세션이 준비돼 있어도 재검출로 덮어쓰지 않고 사용자가 가이드로 보고 누른
 *      `previewCorners` 를 그대로 신뢰한다(`cornerSource: 'preview'`). 셔터 순간 흔들림 · 초점 변화로
 *      가이드와 다른 모서리가 나오는 어긋남을 막는다. (프리뷰 모서리가 퇴화됐을 때만 재검출)
 *   ② **비율이나 방향이 다르면** 실제 촬영본에서 모서리를 다시 검출한다(`detectDocumentCornersSmart` —
 *      ORT 직렬화 락 `runOrtExclusive` 유지 · AI 미검출 시 밝은 종이 마스크 → 범용 에지 · 사각형 폴백).
 *   ③ 비율만 다르고 방향이 같을 때 재검출에 실패하면, 프리뷰가 촬영본을 꽉 채워 잘라낸(cover) 화면이라고 보고
 *      프리뷰 모서리를 촬영본 좌표로 역변환(`mapPreviewCornersToCapture`)해 폴백한다(`cornerSource: 'mapped'`).
 *   ④ 90° 회전처럼 방향 자체가 다르고 재검출도 실패하면 좌표를 안전하게 옮길 방법이 없다 —
 *      억지로 사진 안쪽 4%만 잘라 '성공한 스캔'처럼 만들지 않고 신뢰 불가(`reliable: false`)로 돌려
 *      호출부가 촬영 원본을 그대로 쓰게 한다.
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
 * 프리뷰(`<video>`) 프레임 기준 정규화 모서리를 실제 촬영본 기준 정규화 좌표로 역변환한다.
 *
 * 카메라 스트림은 보통 정지 사진을 꽉 채워 잘라낸(cover) 화면이다.
 * - 프리뷰가 촬영본보다 좁으면(세로로 김): 프리뷰는 촬영본의 가운데 세로 띠 → x 를 가운데로 모아 역변환
 * - 프리뷰가 촬영본보다 넓으면(가로로 넓음): 프리뷰는 촬영본의 가운데 가로 띠 → y 를 가운데로 모아 역변환
 * 90° 회전처럼 가로/세로 방향 자체가 다르면 매핑할 수 없어 null 을 돌려준다.
 */
export function mapPreviewCornersToCapture(
  corners: DocCorners,
  previewAspect: number,
  captureAspect: number,
): DocCorners | null {
  if (!(previewAspect > 0) || !(captureAspect > 0)) return null;
  if (isPortraitAspect(previewAspect) !== isPortraitAspect(captureAspect)) return null;
  if (Math.abs(captureAspect / previewAspect - 1) <= ASPECT_MISMATCH_TOLERANCE) return corners;
  const mapPoint = (point: Point): Point => {
    if (previewAspect < captureAspect) {
      // 프리뷰가 더 좁다(세로로 김) → 프리뷰 가로는 촬영본 가로의 일부(k)
      const k = previewAspect / captureAspect;
      return { x: 0.5 - k / 2 + point.x * k, y: point.y };
    }
    // 프리뷰가 더 넓다(가로로 넓음) → 프리뷰 세로는 촬영본 세로의 일부(k)
    const k = captureAspect / previewAspect;
    return { x: point.x, y: 0.5 - k / 2 + point.y * k };
  };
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

export type CameraCropCornerSource = 'preview' | 'redetected' | 'mapped' | 'unresolved';

export interface CropCameraCaptureOptions {
  /** 촬영 순간 `<video>` 프리뷰 프레임의 종횡비(width / height). 없으면 촬영본과 같은 비율로 본다 */
  previewAspect?: number;
}

export interface ResolvedCaptureCorners {
  /** 최종 크롭에 쓸 촬영본 기준 정규화 모서리 */
  corners: DocCorners;
  /** 모서리 출처 — preview(프리뷰 그대로) · redetected(촬영본에서 다시 검출) · mapped(비율 역변환) · unresolved(해석 불가) */
  cornerSource: CameraCropCornerSource;
  /** false 면 촬영본 좌표계에서 믿을 4모서리를 정하지 못한 것 — 호출부는 촬영 원본을 그대로 쓴다 */
  reliable: boolean;
}

export interface CameraCropResult {
  file: File;
  /** 최종 크롭에 쓴 촬영본 기준 정규화 모서리 */
  corners: DocCorners;
  /** 모서리 출처 — preview(프리뷰 그대로) · redetected(촬영본에서 다시 검출) · mapped(비율 역변환) */
  cornerSource: CameraCropCornerSource;
}

/**
 * 촬영본 픽셀과 1:1 로 맞는 최종 4모서리를 정한다.
 * - 비율 · 방향이 같으면 유효한 `previewCorners` 를 그대로 신뢰한다(재검출로 덮어쓰지 않음 — `preview`).
 * - 비율 · 방향이 다르거나 프리뷰 모서리가 퇴화됐으면 실제 촬영본에서 다시 검출한다(`redetected`).
 * - 재검출 실패 시: 비율만 다르면 프리뷰 모서리를 촬영본 좌표로 역변환(`mapped`),
 *   방향 자체가 다르면 억지 크롭 없이 신뢰 불가(`unresolved` · `reliable: false`)로 돌려준다.
 */
export async function resolveCaptureCorners(
  source: HTMLCanvasElement,
  previewCorners: DocCorners,
  options: CropCameraCaptureOptions = {},
): Promise<ResolvedCaptureCorners> {
  const captureAspect = source.width / Math.max(1, source.height);
  const previewAspect = options.previewAspect;
  const hasPreviewAspect = typeof previewAspect === 'number' && previewAspect > 0;
  const aspectMismatch =
    hasPreviewAspect && Math.abs(captureAspect / previewAspect - 1) > ASPECT_MISMATCH_TOLERANCE;
  const orientationMismatch =
    hasPreviewAspect && isPortraitAspect(captureAspect) !== isPortraitAspect(previewAspect);
  const previewValid = isValidCorners(previewCorners);

  // ① 비율 · 방향이 같으면 사용자가 가이드로 보고 누른 프리뷰 모서리를 그대로 신뢰한다.
  //    AI 세션이 준비돼 있어도 정지 사진에서 다시 검출해 덮어쓰지 않는다.
  if (!aspectMismatch && !orientationMismatch && previewValid) {
    return { corners: previewCorners, cornerSource: 'preview', reliable: true };
  }

  // ② 실제 촬영본에서 재검출 — 비율 · 방향 불일치 또는 프리뷰 모서리가 유효하지 않을 때.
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
    return { corners: detected.corners, cornerSource: 'redetected', reliable: true };
  }

  // ③ 재검출 실패 — 비율만 다르고 방향이 같으면 프리뷰 모서리를 촬영본 좌표로 역변환(cover 가정).
  if (hasPreviewAspect && aspectMismatch && !orientationMismatch && previewValid) {
    const mapped = mapPreviewCornersToCapture(previewCorners, previewAspect, captureAspect);
    if (mapped && isValidCorners(mapped)) {
      return { corners: mapped, cornerSource: 'mapped', reliable: true };
    }
  }

  // ④ 촬영본 좌표계에서 믿을 4모서리가 없다 — 90° 회전 등 방향 불일치에서 재검출까지 실패한 경우.
  //    사진 안쪽 4%만 억지로 잘라 '성공한 스캔'처럼 보이게 만들지 않고 신뢰 불가로 돌려준다.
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
    // 모서리를 믿을 수 없으면(방향 불일치 + 재검출 실패) null — 호출부는 촬영 원본을 그대로 쓴다.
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
