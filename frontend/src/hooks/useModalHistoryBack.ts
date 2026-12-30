import { useEffect, useId, useRef } from 'react';

/**
 * 모달이 열려 있는 동안 브라우저 history에 "모달 전용 가드 엔트리"를 1개 쌓아,
 * 모바일 물리/제스처 뒤로가기(`history.back()` · `popstate`)가 현재 라우트(`/upload` 등)를
 * pop해 이전 단계(`/`)로 돌아가 버리는 대신 **모달만 닫히고 현재 라우트에 그대로 머무르게** 하는 훅.
 *
 * 동작
 * - 마운트(모달 열림): `history.pushState({ ...history.state, __modalGuard: id }, '')`로 같은 URL의
 *   가짜 엔트리를 1개 추가한다. 이 엔트리가 최상단이므로 뒤로가기 1회는 URL을 바꾸지 않는다.
 * - `popstate`: 내 가드 엔트리가 빠져나갔을 때(`history.state.__modalGuard !== id`)만 `onClose()`를
 *   호출한다. `onClose`는 상태만 닫을 뿐 `navigate`하지 않으므로 URL은 현재 라우트에 그대로 남는다.
 * - 직접 닫기(`×` · 완료 · 취소 · `Esc` 등)로 언마운트: `popstate`로 닫힌 게 아니고 내 가드 엔트리가
 *   아직 최상단이면 `history.back()`을 1회 호출해 가짜 엔트리를 정리한다(유령 엔트리 방지 →
 *   다음 뒤로가기 1회로 이전 단계 `/`에 정상 복귀).
 * - **React 19 `StrictMode` 안전**: dev의 mount → cleanup → mount 이중 실행에서 첫 cleanup은
 *   `setTimeout(0)`으로 `history.back()`을 미뤄 두고, 곧바로 이어지는 두 번째 mount가 그 타이머를
 *   취소한다. 두 번째 mount에서는 이미 최상단에 내 가드 엔트리가 있으므로 다시 `pushState`하지
 *   않는다(엔트리 중복 · 잘못된 back 없음).
 * - **다중 중첩 모달 안전**: `useId()`로 컴포넌트 인스턴스마다 고유 id를 써서 자기 엔트리만 판별한다.
 *   위에 다른 모달이 쌓인 경우 뒤로가기는 최상단 모달만 닫고, 아래 모달은 자기 가드 엔트리가
 *   여전히 현재 상태(`__modalGuard === id`)이므로 반응하지 않는다.
 */
const MODAL_GUARD_KEY = '__modalGuard';

type ModalHistoryState = Record<string, unknown> & {
  [MODAL_GUARD_KEY]?: string;
};

function currentModalGuardId(): string | undefined {
  const state = window.history.state as ModalHistoryState | null;
  if (!state || typeof state !== 'object') return undefined;
  return state[MODAL_GUARD_KEY];
}

export function useModalHistoryBack(onClose: () => void): void {
  // 컴포넌트 인스턴스마다 고유한 id (StrictMode 재실행에도 유지)
  const guardId = `modal-guard:${useId()}`;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  /** `popstate`로 이미 닫힌 경우 true — 언마운트 cleanup에서 `history.back()`을 또 하지 않는다. */
  const closedByPopRef = useRef(false);
  /** StrictMode 첫 cleanup이 예약한 `history.back()` 정리 타이머 */
  const pendingBackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    // StrictMode: 직전 cleanup이 예약한 back 정리를 취소하고 같은 엔트리를 이어서 쓴다.
    if (pendingBackTimerRef.current !== null) {
      window.clearTimeout(pendingBackTimerRef.current);
      pendingBackTimerRef.current = null;
    }
    closedByPopRef.current = false;

    // 이미 최상단이 내 가드 엔트리면(StrictMode 두 번째 mount) 다시 push하지 않는다.
    if (currentModalGuardId() !== guardId) {
      window.history.pushState(
        { ...((window.history.state as ModalHistoryState | null) ?? {}), [MODAL_GUARD_KEY]: guardId },
        '',
      );
    }

    const handlePopState = () => {
      if (closedByPopRef.current) return;
      // 현재 최상단이 아직 내 가드 엔트리면 내가 빠진 게 아니다(위 모달 또는 무관한 이동).
      if (currentModalGuardId() === guardId) return;
      closedByPopRef.current = true;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      // 뒤로가기(popstate)로 닫힌 경우: 가드 엔트리는 이미 소비됐으므로 back()을 호출하지 않는다.
      if (closedByPopRef.current) return;

      // 직접 닫기(버튼 · Esc · 저장 완료 등)로 언마운트: 가짜 엔트리 정리.
      // StrictMode 이중 mount에서 잘못 back()하지 않도록 다음 태스크로 미루고,
      // 실제로 그때까지 살아남아 내 엔트리가 최상단일 때만 1회 back()한다.
      if (pendingBackTimerRef.current !== null) {
        window.clearTimeout(pendingBackTimerRef.current);
      }
      pendingBackTimerRef.current = window.setTimeout(() => {
        pendingBackTimerRef.current = null;
        if (closedByPopRef.current) return;
        if (currentModalGuardId() === guardId) {
          window.history.back();
        }
      }, 0);
    };
  }, [guardId]);
}

export default useModalHistoryBack;
