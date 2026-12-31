import { create } from 'zustand';

/**
 * "홈 화면에 추가" 안내 상태 (Zustand, **메모리 전용**).
 *
 * - `persist` 미들웨어를 붙이지 않는다 → localStorage · sessionStorage · IndexedDB 에 아무것도 저장하지 않는다.
 * - 브라우저가 `beforeinstallprompt` 이벤트를 한 번만 보내 주므로, 앱이 마운트되는 즉시
 *   `initPwaInstall()` 으로 리스너를 한 번만 붙여 어느 단계(작업 선택 · 완료)에 있든 놓치지 않는다.
 * - 이미 홈 화면에서 앱처럼 열린 상태(standalone)면 `isInstalled` 가 true 가 되어 안내 버튼이 자동으로 숨는다.
 */

export type PwaPlatform = 'ios' | 'android' | 'desktop';

/** 브라우저가 보내는 설치 프롬프트 이벤트 (표준 타입에 아직 없음) */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/** iOS(아이폰 · 아이패드) / Android / 데스크톱 판별 */
function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  // iPadOS 13+ 는 데스크톱 UA 를 쓰므로 터치 포인트로 구분한다.
  const isIpadOs = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isIpadOs) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/** 이미 홈 화면에 추가된 앱(standalone)으로 열렸는지 */
function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const displayMode = window.matchMedia('(display-mode: standalone)').matches === true;
    const iosStandalone =
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return displayMode || iosStandalone;
  } catch {
    return false;
  }
}

/** 마지막으로 받아 둔 설치 프롬프트 이벤트 — 한 번만 사용할 수 있다. */
let deferredPromptEvent: BeforeInstallPromptEvent | null = null;
/** 리스너는 앱 실행 중 한 번만 붙인다(StrictMode 이중 실행 안전). */
let listenersAttached = false;

export interface PwaInstallState {
  platform: PwaPlatform;
  /** 이미 홈 화면에 추가된 앱으로 열린 상태 */
  isInstalled: boolean;
  /** 브라우저의 바로 추가 창을 띄울 수 있는 상태 */
  canPrompt: boolean;
  /** 안내 하단 시트가 열려 있는지 */
  isGuideOpen: boolean;
  openGuide: () => void;
  closeGuide: () => void;
  /** 바로 추가 창을 띄우고 사용자가 수락/취소한 결과를 돌려준다. */
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export const usePwaInstallStore = create<PwaInstallState>((set) => ({
  platform: detectPlatform(),
  isInstalled: detectStandalone(),
  canPrompt: false,
  isGuideOpen: false,
  openGuide: () => set({ isGuideOpen: true }),
  closeGuide: () => set({ isGuideOpen: false }),
  promptInstall: async () => {
    const event = deferredPromptEvent;
    if (!event) return 'unavailable';
    // 설치 프롬프트 이벤트는 한 번만 쓸 수 있으므로 사용 즉시 비운다.
    deferredPromptEvent = null;
    set({ canPrompt: false });
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice?.outcome === 'accepted') {
        set({ isInstalled: true, isGuideOpen: false });
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'dismissed';
    }
  },
}));

/**
 * PWA 설치 관련 전역 리스너 등록 — `App` 마운트 시 한 번 호출한다.
 * - `beforeinstallprompt`: 이벤트를 보관하고 기본 배너를 막는다(브라우저가 직접 띄우는 배너 대신 우리 안내를 쓴다).
 * - `appinstalled`: 설치가 끝나면 안내를 숨긴다.
 * - standalone 표시 모드 변화도 감지한다.
 */
export function initPwaInstall(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  usePwaInstallStore.setState({
    platform: detectPlatform(),
    isInstalled: detectStandalone(),
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    const promptEvent = event as BeforeInstallPromptEvent;
    if (typeof promptEvent.prompt !== 'function') return;
    deferredPromptEvent = promptEvent;
    usePwaInstallStore.setState({ canPrompt: true, isInstalled: false });
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptEvent = null;
    usePwaInstallStore.setState({ isInstalled: true, canPrompt: false, isGuideOpen: false });
  });

  try {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const syncStandalone = (event?: MediaQueryListEvent) => {
      if (!mediaQuery.matches && !event?.matches) return;
      deferredPromptEvent = null;
      usePwaInstallStore.setState({
        isInstalled: true,
        canPrompt: false,
        isGuideOpen: false,
      });
    };
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncStandalone);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(syncStandalone);
    }
    syncStandalone();
  } catch {
    // matchMedia 를 지원하지 않는 환경은 무시한다.
  }
}
