import { useEffect, useRef } from 'react';

/**
 * Screen Wake Lock API 로 변환 중 화면이 꺼지지 않게 잡아 둔 센티널인지 확인한다.
 * 미지원 브라우저 · HTTP(비보안 컨텍스트) · 구형 WebView 에서는 `null` 을 돌려주고 조용히 지나간다.
 */
function getWakeLock(): WakeLock | null {
  if (typeof navigator === 'undefined') return null;
  try {
    const wakeLock = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
    return wakeLock && typeof wakeLock.request === 'function' ? wakeLock : null;
  } catch {
    return null;
  }
}

/**
 * `active` 가 `true` 인 동안 화면 잠금(Wake Lock)을 잡아 둔다 — 오래 걸리는 변환 중
 * 휴대폰 화면이 꺼져 작업이 끊기는 일을 막는다.
 *
 * - `active` 가 `true` 가 되면 `navigator.wakeLock.request('screen')` 을 한 번 요청한다.
 * - `active` 가 `false` 가 되거나 컴포넌트가 사라지면 잡아 둔 잠금을 곧바로 푼다.
 * - 브라우저는 탭이 백그라운드로 가면 잠금을 스스로 푸므로, 문서가 다시 보일 때
 *   (`visibilitychange` → `visible`) `active` 가 아직 `true` 면 자동으로 다시 잡는다.
 * - 미지원 환경 · 권한 거부 · 배터리 절약 모드처럼 요청이 실패해도 오류를 내지 않는다(기능은 본래대로 동작).
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active) return;
    if (typeof document === 'undefined') return;

    let disposed = false;

    /** 잡아 둔 잠금을 조용히 푼다. 이미 풀렸거나 미지원이어도 오류 없이 지나간다. */
    const dropSentinel = () => {
      const sentinel = sentinelRef.current;
      sentinelRef.current = null;
      if (!sentinel || sentinel.released) return;
      try {
        void Promise.resolve(sentinel.release()).catch(() => undefined);
      } catch {
        // 이미 해제된 센티널 · release 를 지원하지 않는 환경은 무시한다.
      }
    };

    const acquire = async () => {
      if (disposed) return;
      const held = sentinelRef.current;
      if (held && !held.released) return; // 이미 화면을 깨워 두고 있다.
      if (document.visibilityState === 'hidden') return; // 백그라운드에선 브라우저가 허용하지 않는다.
      const wakeLock = getWakeLock();
      if (!wakeLock) return;
      try {
        const sentinel = await wakeLock.request('screen');
        if (disposed) {
          // 요청을 기다리는 사이 변환이 끝났으면 잡은 잠금을 바로 푼다.
          try {
            void Promise.resolve(sentinel.release()).catch(() => undefined);
          } catch {
            // ignore
          }
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
        });
      } catch {
        // 배터리 절약 · 권한 거부 등은 조용히 무시한다 — 변환은 그대로 진행된다.
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dropSentinel();
    };
  }, [active]);
}
