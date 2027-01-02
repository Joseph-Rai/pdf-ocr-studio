/**
 * 카메라 스캔 화질 3단계 — 단일 `<video>` 스트림을 처음부터 선택한 해상도로 열고,
 * 셔터 순간에는 그 `<video>` 현재 프레임을 `videoWidth × videoHeight` 원본 그대로 캡처한다.
 * 프리뷰와 촬영본이 같은 프레임이라 화각 · 비율이 구조적으로 100% 일치한다(WYSIWYG).
 *
 * - `standard` 1080p · `high`(기본) 2K · `max` 4K — 모두 `ideal` 제약만 쓴다(`exact` 금지).
 *   기기가 지원하지 않는 해상도면 브라우저가 가능한 최고치로 협상한다.
 * - 선택값은 기기별 UI 설정으로 `localStorage`(`pdf-ocr-studio:camera-quality`)에 저장한다.
 *   파일 · API 키 같은 민감 정보는 이 키에 담지 않는다.
 */
export type CameraQuality = 'standard' | 'high' | 'max';

export interface CameraQualityOption {
  value: CameraQuality;
  /** 화질 칩에 보이는 짧은 라벨 (숫자 · 단위라 언어 공통) */
  shortLabel: string;
  /** 툴팁 · 접근성 라벨용 i18n 키 */
  labelKey: string;
  /** `getUserMedia` 에 요청할 `ideal` 가로 · 세로 해상도 */
  width: number;
  height: number;
}

export const CAMERA_QUALITY_STORAGE_KEY = 'pdf-ocr-studio:camera-quality';
export const DEFAULT_CAMERA_QUALITY: CameraQuality = 'high';

export const CAMERA_QUALITY_OPTIONS: readonly CameraQualityOption[] = [
  {
    value: 'standard',
    shortLabel: '1080p',
    labelKey: 'scan.camera.qualityStandard',
    width: 1920,
    height: 1080,
  },
  {
    value: 'high',
    shortLabel: '2K',
    labelKey: 'scan.camera.qualityHigh',
    width: 2560,
    height: 1440,
  },
  {
    value: 'max',
    shortLabel: '4K',
    labelKey: 'scan.camera.qualityMax',
    width: 3840,
    height: 2160,
  },
];

export function isCameraQuality(value: unknown): value is CameraQuality {
  return value === 'standard' || value === 'high' || value === 'max';
}

export function getCameraQualityOption(quality: CameraQuality): CameraQualityOption {
  return CAMERA_QUALITY_OPTIONS.find((option) => option.value === quality) ?? CAMERA_QUALITY_OPTIONS[1];
}

/** 저장된 화질 — 없거나 알 수 없는 값이면 기본값 `high`(2K) */
export function readStoredCameraQuality(): CameraQuality {
  if (typeof window === 'undefined') return DEFAULT_CAMERA_QUALITY;
  try {
    const stored = window.localStorage.getItem(CAMERA_QUALITY_STORAGE_KEY);
    return isCameraQuality(stored) ? stored : DEFAULT_CAMERA_QUALITY;
  } catch {
    return DEFAULT_CAMERA_QUALITY;
  }
}

/** 화질 선택 저장 — 저장소를 쓸 수 없어도(시크릿 모드 등) 이번 선택은 그대로 동작한다. */
export function storeCameraQuality(quality: CameraQuality): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CAMERA_QUALITY_STORAGE_KEY, quality);
  } catch {
    // 저장 실패는 무시 — 화질 전환 자체는 계속 동작한다.
  }
}

/** 선택한 화질의 `getUserMedia` 비디오 제약 — `ideal` 만 써서 기기가 가능한 해상도로 협상하게 한다. */
export function buildCameraConstraints(quality: CameraQuality): MediaTrackConstraints {
  const option = getCameraQualityOption(quality);
  return {
    facingMode: { ideal: 'environment' },
    width: { ideal: option.width },
    height: { ideal: option.height },
  };
}

/** `OverconstrainedError` 등 제약 협상 실패 시 쓰는 최소 폴백 제약 — 카메라 오픈 자체는 실패하지 않게 한다. */
export const FALLBACK_CAMERA_CONSTRAINTS: MediaTrackConstraints = { facingMode: 'environment' };
