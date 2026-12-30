/**
 * 카메라 촬영 순간의 초고속 사각 스캔 크롭 (Canvas 전용 · 모델/ORT 추론 0회).
 *
 * 가이드 카메라가 문서 테두리(4모서리)를 잡은 상태에서 촬영되면, 그 모서리로 바로 4점 원근 크롭
 * (`warpPerspective` — 배경 제거 + 표준 A4 비율 정규화)한 컬러 스캔본을 만든다.
 * 이 파일이 타일의 **기본 원본(originalFile)** 이 되므로, 나중에 `원본 되돌리기` · `원본` 필터를
 * 눌러도 책상까지 나온 전체 촬영 프레임이 아니라 깔끔한 사각 컬러 스캔본으로 복원된다.
 *
 * — 무거운 `UVDoc` · 배경 나눗셈 · `DocAligner` 재추론은 여기서 돌리지 않는다(카메라 프리뷰 멈춤 0).
 */
import { warpPerspective, type DocCorners } from './docScan';

/** 사각 스캔본의 최대 변 — A4 정규화 캔버스(세로 1131×1600 · 가로 1600×1131)와 같은 기준 */
const CAMERA_SCAN_MAX_SIDE = 1600;
const CAMERA_SCAN_JPEG_QUALITY = 0.92;

function decodeToCanvas(file: File): Promise<HTMLCanvasElement> {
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

function isValidCorners(corners: DocCorners): boolean {
  const points = [corners.tl, corners.tr, corners.br, corners.bl];
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return false;
  // 퇴화된 사각형(넓이 거의 0)은 버린다.
  const area =
    0.5 *
    Math.abs(
      corners.tl.x * corners.tr.y -
        corners.tr.x * corners.tl.y +
        corners.tr.x * corners.br.y -
        corners.br.x * corners.tr.y +
        corners.br.x * corners.bl.y -
        corners.bl.x * corners.br.y +
        corners.bl.x * corners.tl.y -
        corners.tl.x * corners.bl.y,
    );
  return area >= 0.02;
}

/**
 * 촬영한 원본 파일을 감지된 4모서리로 4점 원근 크롭(A4 정규화)한 컬러 JPG 로 만든다.
 * 실패하면 null(호출부는 촬영 원본을 그대로 쓴다).
 */
export async function cropCameraCaptureToA4(
  file: File,
  corners: DocCorners,
): Promise<File | null> {
  if (!isValidCorners(corners)) return null;
  let source: HTMLCanvasElement | null = null;
  let warped: HTMLCanvasElement | null = null;
  try {
    source = await decodeToCanvas(file);
    warped = warpPerspective(source, corners, CAMERA_SCAN_MAX_SIDE);
    const blob = await canvasToJpegBlob(warped);
    if (!blob) return null;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'camera-scan';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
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
