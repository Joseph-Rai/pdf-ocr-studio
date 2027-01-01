import { create } from 'zustand';
import { registerSW } from 'virtual:pwa-register';

/**
 * PWA 새 버전 업데이트 안내 상태 (Zustand, **메모리 전용**).
 *
 * - `persist` 미들웨어를 붙이지 않는다 → localStorage · sessionStorage · IndexedDB 에 아무것도 저장하지 않는다.
 * - 서비스 워커는 `registerType: 'prompt'` 로 등록된다 — 새 버전이 내려오면 **대기 상태**에 머물러
 *   이미 열려 있는 화면의 작업(편집 중인 박스 · 인식 결과)을 갑자기 날리지 않는다.
 * - 새 버전을 발견하면(`onNeedRefresh`) `needRefresh` 를 켜 토스트를 띄우고, 사용자가 `업데이트` 를
 *   누르면 그때 새 워커를 활성화하고 새로고침한다.
 * - 앱이 다시 화면에 올라올 때(백그라운드 → 복귀 · 창 포커스) 새 버전이 있는지 한 번씩 확인한다.
 *   앱을 오래 켜 둔 사용자도 업데이트 안내를 받을 수 있게 한다.
 */

export interface PwaUpdateState {
  /** 새 버전이 준비돼 업데이트 안내를 띄울지 */
  needRefresh: boolean;
  /** 사용자가 `업데이트` 를 눌러 적용하는 중인지 */
  applying: boolean;
  /** 사용자가 이번 안내를 닫았는지 */
  dismissed: boolean;
}

export const usePwaUpdateStore = create<PwaUpdateState>(() => ({
  needRefresh: false,
  applying: false,
  dismissed: false,
}));

let initialized = false;
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;
let lastUpdateCheckAt = 0;
/** 같은 복귀 순간에 focus · visibilitychange 가 겹쳐도 한 번만 확인한다 */
const UPDATE_CHECK_INTERVAL_MS = 60_000;

async function checkForUpdate(registration: ServiceWorkerRegistration): Promise<void> {
  const now = Date.now();
  if (now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS) return;
  lastUpdateCheckAt = now;
  try {
    await registration.update();
  } catch {
    /* 오프라인 등으로 확인하지 못하면 다음 기회에 다시 확인한다 */
  }
}

export function initPwaUpdate(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  // 개발 서버에는 서비스 워커가 없으므로 운영 빌드에서만 등록한다.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  try {
    updateServiceWorker = registerSW({
      immediate: true,
      onNeedRefresh() {
        usePwaUpdateStore.setState({ needRefresh: true, dismissed: false });
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        lastUpdateCheckAt = Date.now();
        const check = () => void checkForUpdate(registration);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
        window.addEventListener('focus', check);
      },
      onRegisterError() {
        /* 등록에 실패해도 앱은 그대로 동작한다 */
      },
    });
  } catch {
    updateServiceWorker = null;
  }
}

/**
 * `업데이트` 버튼 — 대기 중인 새 워커를 활성화하고 새로고침한다.
 * `virtual:pwa-register` 가 워커 교체(controlling)를 감지해 자동으로 새로고침하며,
 * 혹시 몇 초 안에 새로고침되지 않으면 직접 다시 불러온다.
 */
export async function applyPwaUpdate(): Promise<void> {
  usePwaUpdateStore.setState({ applying: true });
  const update = updateServiceWorker;
  if (!update) {
    window.location.reload();
    return;
  }
  try {
    await update(true);
  } catch {
    window.location.reload();
    return;
  }
  window.setTimeout(() => window.location.reload(), 3000);
}

export function dismissPwaUpdate(): void {
  usePwaUpdateStore.setState({ dismissed: true });
}
