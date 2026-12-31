/**
 * 다운로드 버튼의 `idle → downloading → done → idle` 피드백 상태 훅.
 *
 * - `idle`: 기존 아이콘 + 라벨
 * - `downloading`: 스피너 + `준비 중…` (중복 클릭 방지 — 버튼은 disabled 처리)
 * - `done`: 초록 체크(✓) + `완료` 를 `doneDurationMs`(기본 2초) 동안 보여 주고 자동으로 `idle` 로 돌아간다.
 * - 컴포넌트가 언마운트되면 예약된 타이머를 모두 정리한다.
 * - ZIP 파일명 모달 취소처럼 실제로 파일이 저장되지 않으면 task 가 `false` 를 돌려줘 `done` 없이 `idle` 로 돌아간다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type DownloadFeedbackState = 'idle' | 'downloading' | 'done';

export interface DownloadFeedbackOptions {
  /** `완료` 표시를 유지하는 시간(ms) — 기본 2000ms */
  doneDurationMs?: number;
  /** 스피너를 최소한 이만큼은 보여 준다(ms) — 즉시 끝나는 다운로드에서도 스피너 → 완료 전환이 눈에 보이게 */
  minDurationMs?: number;
}

export interface DownloadFeedback {
  state: DownloadFeedbackState;
  /**
   * 다운로드 작업을 실행한다.
   * task 가 `false` 를 돌려주면(예: 파일명 입력 모달 취소) 완료 표시 없이 `idle` 로 되돌린다.
   */
  run: (task: () => Promise<boolean | void> | boolean | void) => Promise<void>;
  /** 진행 중인 피드백을 즉시 초기화한다(결과가 바뀔 때 등). */
  reset: () => void;
}

export function useDownloadFeedback({
  doneDurationMs = 2000,
  minDurationMs = 800,
}: DownloadFeedbackOptions = {}): DownloadFeedback {
  const [state, setState] = useState<DownloadFeedbackState>('idle');
  const stateRef = useRef<DownloadFeedbackState>('idle');
  const mountedRef = useRef(false);
  const doneTimerRef = useRef<number | null>(null);
  const minTimerRef = useRef<number | null>(null);
  /** 실행 세대 — reset 되거나 새 실행이 시작되면 이전 실행의 지연 콜백을 무시한다. */
  const runIdRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    }
    if (minTimerRef.current !== null) {
      window.clearTimeout(minTimerRef.current);
      minTimerRef.current = null;
    }
  }, []);

  const applyState = useCallback((next: DownloadFeedbackState) => {
    stateRef.current = next;
    if (mountedRef.current) setState(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      clearTimers();
    };
  }, [clearTimers]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    clearTimers();
    applyState('idle');
  }, [applyState, clearTimers]);

  const run = useCallback(
    async (task: () => Promise<boolean | void> | boolean | void) => {
      if (stateRef.current === 'downloading') return;
      clearTimers();
      const runId = ++runIdRef.current;
      applyState('downloading');

      const startedAt = performance.now();
      let saved = true;
      try {
        const result = await task();
        saved = result !== false;
      } catch {
        saved = false;
      }

      const remaining = minDurationMs - (performance.now() - startedAt);
      if (remaining > 0) {
        await new Promise<void>((resolve) => {
          minTimerRef.current = window.setTimeout(() => {
            minTimerRef.current = null;
            resolve();
          }, remaining);
        });
      }

      if (!mountedRef.current || runId !== runIdRef.current) return;

      if (!saved) {
        applyState('idle');
        return;
      }

      applyState('done');
      doneTimerRef.current = window.setTimeout(() => {
        doneTimerRef.current = null;
        if (!mountedRef.current || runId !== runIdRef.current) return;
        applyState('idle');
      }, doneDurationMs);
    },
    [applyState, clearTimers, doneDurationMs, minDurationMs],
  );

  return { state, run, reset };
}
