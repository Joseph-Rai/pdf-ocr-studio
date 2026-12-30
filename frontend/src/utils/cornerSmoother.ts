/**
 * 문서 모서리 EMA 스무딩 · 안정도 판별 · 자동 촬영 게이트 유틸.
 *
 * - 최근 프레임의 4모서리를 지수 이동 평균(EMA, `alpha` 0.35~0.45)으로 보간해 가이드 떨림을 줄인다.
 * - 검출이 1~2프레임 끊겨도 바로 사라지지 않고 유지(히스테리시스)하고, 크게 바뀌거나
 *   미검출이 길어지면 리셋한다.
 * - **안정도 판별**: 4모서리 모두 신뢰도 임계치 이상 + 직전 프레임 대비 최대 모서리 이동량
 *   ≤ `moveThreshold`(정규화 0.02 = 화면 2% 이내) 가 `holdMs`(3000ms) 연속 유지되면
 *   `ready` 가 true 가 된다.
 * - **자동 촬영 게이트**: `markCaptured()` 로 촬영을 기록하면 `cooldownMs`(1500ms) 동안 잠기고,
 *   쿨다운이 끝난 뒤에도 **촬영 시점과 비교해** 모서리 이동(또는 호출부가 넘긴 프레임 변화 점수)이
 *   `rearmShift` 이상으로 달라야 재장전(`armed`)된다 — 같은 화면을 연속으로 중복 촬영하지 않는다.
 *   (잠깐 스치는 손처럼 한순간만 달라졌다가 같은 화면으로 돌아오면 자동으로 다시 잠긴다.)
 *
 * 모든 좌표는 `docScan.ts` 의 `DocCorners` 와 같은 정규화(0~1) 좌표다.
 */

import type { DocCorners, Point } from './docScan';

export const DEFAULT_SMOOTHER_ALPHA = 0.4;
export const DEFAULT_SMOOTHER_MIN_CONFIDENCE = 0.5;
export const DEFAULT_SMOOTHER_HYSTERESIS_FRAMES = 3;
export const DEFAULT_SMOOTHER_MOVE_THRESHOLD = 0.02;
export const DEFAULT_SMOOTHER_HOLD_MS = 3000;
export const DEFAULT_SMOOTHER_COOLDOWN_MS = 1500;
export const DEFAULT_SMOOTHER_REARM_SHIFT = 0.06;
export const DEFAULT_SMOOTHER_RESET_SHIFT = 0.12;

export interface CornerSmootherOptions {
  /** EMA 계수 (0~1 · 클수록 원본에 민감, 기본 0.4) */
  alpha?: number;
  /** 모든 모서리 신뢰도 임계치 (기본 0.5) */
  minConfidence?: number;
  /** 미검출 시 직전 모서리를 유지할 프레임 수 (기본 3) */
  hysteresisFrames?: number;
  /** 안정 판정을 위한 직전 프레임 대비 최대 모서리 이동량 (정규화 · 기본 0.02) */
  moveThreshold?: number;
  /** 자동 촬영까지 안정 상태를 유지해야 하는 시간(ms · 기본 3000) */
  holdMs?: number;
  /** 자동 촬영 직후 중복 촬영 방지 쿨다운(ms · 기본 1500) */
  cooldownMs?: number;
  /** 촬영 후 재장전에 필요한 화면 변화량 (모서리 이동 정규화 · 프레임 변화 점수와 같은 척도 · 기본 0.06) */
  rearmShift?: number;
  /** 이 이상 크게 바뀌면 EMA 를 리셋하고 새 모서리로 스냅 (기본 0.12) */
  resetShift?: number;
}

export interface CornerSmootherInput {
  corners: DocCorners;
  confidence: number;
  cornerConfidences?: Partial<Record<keyof DocCorners, number>>;
}

export interface SmootherSnapshot {
  /** 표시할 스무딩 모서리 (미검출 · 히스테리시스 만료 시 null) */
  corners: DocCorners | null;
  /** 현재 프레임에서 실제 검출됨 */
  rawDetected: boolean;
  /** 히스테리시스 포함 화면에 표시 중 */
  visible: boolean;
  /** 마지막 검출 신뢰도 (0~1) */
  confidence: number;
  cornerConfidences: Record<keyof DocCorners, number>;
  /** 직전 프레임 대비 최대 모서리 이동량 (원본 검출 기준 · 정규화) */
  maxShift: number;
  /** 스무딩 결과의 직전 프레임 대비 최대 이동량 (정규화) */
  smoothedShift: number;
  /** 이번 프레임이 안정 조건(신뢰도 · 이동량 · 게이트)을 충족하는지 */
  frameStable: boolean;
  /** 연속 안정 유지 시간(ms) */
  stableMs: number;
  /** 0~1 자동 촬영 안정 진행률 = stableMs / holdMs */
  progress: number;
  /** 안정 유지 시간이 holdMs 를 넘어 자동 촬영 가능 상태 */
  ready: boolean;
  /** 쿨다운 남은 시간(ms) */
  cooldownRemainingMs: number;
  /** 촬영 후 화면 변화를 기다리는 중(재장전 전) */
  awaitingRearm: boolean;
  /** 촬영 시점과 비교한 현재 화면 변화량 (모서리 이동 · 프레임 변화 점수 중 큰 값) */
  sceneShift: number;
  /** 쿨다운 · 재장전 게이트를 통과해 자동 촬영이 허용된 상태 */
  armed: boolean;
}

const KEYS: Array<keyof DocCorners> = ['tl', 'tr', 'br', 'bl'];

function cloneCorners(corners: DocCorners): DocCorners {
  return {
    tl: { x: corners.tl.x, y: corners.tl.y },
    tr: { x: corners.tr.x, y: corners.tr.y },
    br: { x: corners.br.x, y: corners.br.y },
    bl: { x: corners.bl.x, y: corners.bl.y },
  };
}

function blendCorners(previous: DocCorners, next: DocCorners, alpha: number): DocCorners {
  const blendPoint = (a: Point, b: Point): Point => ({
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
  });
  return {
    tl: blendPoint(previous.tl, next.tl),
    tr: blendPoint(previous.tr, next.tr),
    br: blendPoint(previous.br, next.br),
    bl: blendPoint(previous.bl, next.bl),
  };
}

/** 두 모서리 집합에서 가장 크게 움직인 모서리의 정규화 이동량 (유클리드) */
export function maxCornerDistance(a: DocCorners, b: DocCorners): number {
  let max = 0;
  for (const key of KEYS) {
    const dx = a[key].x - b[key].x;
    const dy = a[key].y - b[key].y;
    const d = Math.hypot(dx, dy);
    if (d > max) max = d;
  }
  return max;
}

export class CornerSmoother {
  private readonly alpha: number;
  private readonly minConfidence: number;
  private readonly hysteresisFrames: number;
  private readonly moveThreshold: number;
  private readonly holdMs: number;
  private readonly cooldownMs: number;
  private readonly rearmShift: number;
  private readonly resetShift: number;

  private smoothed: DocCorners | null = null;
  private lastRaw: DocCorners | null = null;
  private age = 0;
  private confidence = 0;
  private cornerConfidences: Record<keyof DocCorners, number> = { tl: 0, tr: 0, br: 0, bl: 0 };
  private lastNow: number | null = null;
  private lastSmoothedForShift: DocCorners | null = null;

  private wasFrameStable = false;
  private stableMs = 0;
  private cooldownUntil = 0;
  private hasCaptured = false;
  private capturedCorners: DocCorners | null = null;

  constructor(options: CornerSmootherOptions = {}) {
    this.alpha = Math.max(0.05, Math.min(1, options.alpha ?? DEFAULT_SMOOTHER_ALPHA));
    this.minConfidence = options.minConfidence ?? DEFAULT_SMOOTHER_MIN_CONFIDENCE;
    this.hysteresisFrames = Math.max(
      0,
      options.hysteresisFrames ?? DEFAULT_SMOOTHER_HYSTERESIS_FRAMES,
    );
    this.moveThreshold = options.moveThreshold ?? DEFAULT_SMOOTHER_MOVE_THRESHOLD;
    this.holdMs = options.holdMs ?? DEFAULT_SMOOTHER_HOLD_MS;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_SMOOTHER_COOLDOWN_MS;
    this.rearmShift = options.rearmShift ?? DEFAULT_SMOOTHER_REARM_SHIFT;
    this.resetShift = options.resetShift ?? DEFAULT_SMOOTHER_RESET_SHIFT;
  }

  /**
   * 프레임 하나를 반영하고 스냅샷을 돌려준다.
   * `frameShift` 는 촬영 시점과 비교한 현재 프레임의 변화 점수(0~1 · 모서리 이동량과 같은 척도,
   * 0.06 이상이면 "다른 화면"으로 본다). 촬영 전에는 무시한다.
   */
  update(
    detection: CornerSmootherInput | null,
    nowMs: number,
    frameShift = 0,
  ): SmootherSnapshot {
    const dt = this.lastNow === null ? 0 : Math.max(0, Math.min(1000, nowMs - this.lastNow));
    this.lastNow = nowMs;

    const valid = Boolean(
      detection &&
        detection.confidence >= this.minConfidence &&
        this.cornerConfidencesPass(detection.cornerConfidences),
    );

    let maxShift = 0;
    let smoothedShift = 0;
    let cornerShiftFromCaptured = 0;

    if (valid && detection) {
      const raw = detection.corners;
      if (this.lastRaw) {
        maxShift = maxCornerDistance(raw, this.lastRaw);
      }
      if (this.hasCaptured && this.capturedCorners) {
        cornerShiftFromCaptured = maxCornerDistance(raw, this.capturedCorners);
      }

      // EMA 스무딩 — 첫 검출이거나 크게 바뀐 경우(새 문서)에는 새 모서리로 스냅
      if (!this.smoothed || maxShift > this.resetShift) {
        this.smoothed = cloneCorners(raw);
      } else {
        this.smoothed = blendCorners(this.smoothed, raw, this.alpha);
      }
      if (this.lastSmoothedForShift) {
        smoothedShift = maxCornerDistance(this.smoothed, this.lastSmoothedForShift);
      }
      this.lastSmoothedForShift = cloneCorners(this.smoothed);
      this.lastRaw = cloneCorners(raw);
      this.age = 0;
      this.confidence = detection.confidence;
      this.cornerConfidences = {
        tl: detection.cornerConfidences?.tl ?? detection.confidence,
        tr: detection.cornerConfidences?.tr ?? detection.confidence,
        br: detection.cornerConfidences?.br ?? detection.confidence,
        bl: detection.cornerConfidences?.bl ?? detection.confidence,
      };
    } else {
      this.age += 1;
      if (this.age > this.hysteresisFrames) {
        this.smoothed = null;
        this.lastRaw = null;
        this.lastSmoothedForShift = null;
        this.confidence = 0;
        this.cornerConfidences = { tl: 0, tr: 0, br: 0, bl: 0 };
      }
    }

    // 촬영 시점과 비교한 현재 화면 변화량 — 모서리 이동 또는 프레임 변화 점수
    const safeFrameShift = Number.isFinite(frameShift) ? Math.max(0, frameShift) : 0;
    const sceneShift = this.hasCaptured
      ? Math.max(cornerShiftFromCaptured, safeFrameShift)
      : 0;

    const cooldownRemainingMs = Math.max(0, this.cooldownUntil - nowMs);
    const armed = cooldownRemainingMs === 0 && (!this.hasCaptured || sceneShift >= this.rearmShift);

    // 안정도 판별 — 검출 · 신뢰도 · 이동량 · 게이트를 모두 만족해야 한다.
    const frameStable = valid && maxShift <= this.moveThreshold && armed;
    if (frameStable) {
      this.stableMs = this.wasFrameStable ? this.stableMs + dt : 0;
    } else {
      this.stableMs = 0;
    }
    this.wasFrameStable = frameStable;

    const progress = Math.max(0, Math.min(1, this.stableMs / this.holdMs));
    return {
      corners: this.smoothed ? cloneCorners(this.smoothed) : null,
      rawDetected: valid,
      visible: this.smoothed !== null,
      confidence: this.confidence,
      cornerConfidences: { ...this.cornerConfidences },
      maxShift,
      smoothedShift,
      frameStable,
      stableMs: this.stableMs,
      progress,
      ready: frameStable && this.stableMs >= this.holdMs,
      cooldownRemainingMs,
      awaitingRearm: this.hasCaptured && !armed,
      sceneShift,
      armed,
    };
  }

  /** 자동 촬영을 기록한다 — 쿨다운 + 화면 변화(재장전) 게이트로 같은 화면 중복 촬영을 막는다. */
  markCaptured(nowMs: number): void {
    this.cooldownUntil = nowMs + this.cooldownMs;
    this.hasCaptured = true;
    this.capturedCorners = this.smoothed
      ? cloneCorners(this.smoothed)
      : this.lastRaw
        ? cloneCorners(this.lastRaw)
        : null;
    this.stableMs = 0;
    this.wasFrameStable = false;
  }

  /** 안정 유지 타이머만 초기화한다 (자동 촬영 토글을 새로 켰을 때 등). */
  resetStability(): void {
    this.stableMs = 0;
    this.wasFrameStable = false;
  }

  /** 모든 상태 초기화 (새 카메라 세션). */
  reset(): void {
    this.smoothed = null;
    this.lastRaw = null;
    this.age = 0;
    this.confidence = 0;
    this.cornerConfidences = { tl: 0, tr: 0, br: 0, bl: 0 };
    this.lastNow = null;
    this.lastSmoothedForShift = null;
    this.wasFrameStable = false;
    this.stableMs = 0;
    this.cooldownUntil = 0;
    this.hasCaptured = false;
    this.capturedCorners = null;
  }

  private cornerConfidencesPass(
    cornerConfidences?: Partial<Record<keyof DocCorners, number>>,
  ): boolean {
    if (!cornerConfidences) return true;
    for (const key of KEYS) {
      const value = cornerConfidences[key];
      if (value !== undefined && value < this.minConfidence) return false;
    }
    return true;
  }
}
