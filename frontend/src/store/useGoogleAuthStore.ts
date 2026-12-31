import { create } from 'zustand';
import { usePdfWorkflowStore } from './usePdfWorkflowStore';
import {
  clearDriveFolderCache,
  deleteApiKeyFromAppData,
  GoogleDriveError,
  loadApiKeyFromAppData,
  requestDriveAccessToken,
  revokeGoogleToken,
  saveApiKeyToAppData,
  uploadBlobToDrive,
  type DriveUploadResult,
} from '../utils/googleDrive';

/**
 * Google OAuth + Google Drive 연동 상태 (Zustand, **메모리 전용**).
 *
 * - `accessToken` · `expiresAt` · 동기화한 API 키는 절대 localStorage · sessionStorage ·
 *   IndexedDB 에 저장하지 않는다. → 이 store 에 persist 미들웨어를 붙이지 않는다.
 * - `VITE_GOOGLE_CLIENT_ID` 가 비어 있으면 `isConfigured` 가 false 이고, 토큰 요청 ·
 *   Drive 호출은 전혀 일어나지 않는다(앱의 기존 기능은 그대로 동작).
 * - 토큰은 1시간 만료 → 만료 1분 전부터 `ensureToken()` 이 조용히 재발급한다.
 * - Drive 호출이 `401` 을 돌려주면 토큰을 한 번 재발급하고 같은 요청을 1회 재시도한다.
 */

const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
const TOKEN_REFRESH_MARGIN_MS = 60_000;

const NOT_CONFIGURED_MESSAGE = 'Google 키 저장 기능이 아직 설정되지 않았어요.';

/** 실패 원인을 화면에 보여 줄 쉬운 한국어로 바꾼다(기술 용어 · 상태 코드 노출 금지). */
export function describeGoogleError(error: unknown): string {
  if (error instanceof GoogleDriveError) {
    switch (error.code) {
      case 'NOT_CONFIGURED':
        return NOT_CONFIGURED_MESSAGE;
      case 'GIS_LOAD_FAILED':
      case 'GIS_UNAVAILABLE':
        return 'Google 연결을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
      case 'popup_closed':
        return 'Google 연결 창을 닫아서 연결이 취소되었어요.';
      case 'popup_failed_to_open':
        return '팝업이 차단되었어요. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.';
      case 'access_denied':
        return 'Google 연결 권한이 허용되지 않았어요.';
      case 'UNAUTHORIZED':
        return 'Google 연결이 만료되었어요. 다시 연결해 주세요.';
      case 'NETWORK_ERROR':
        return 'Google Drive에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
      case 'INVALID_RESPONSE':
        return 'Google Drive에서 응답을 읽지 못했어요. 잠시 후 다시 시도해 주세요.';
      case 'BUSY':
        return '다른 저장 작업이 진행 중이에요. 잠시 후 다시 시도해 주세요.';
      default:
        return 'Google Drive 작업을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
    }
  }
  return 'Google Drive 작업을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export interface GoogleAuthState {
  accessToken: string | null;
  /** 토큰 만료 시각 (epoch ms) */
  expiresAt: number | null;
  isConnecting: boolean;
  isSyncing: boolean;
  /**
   * API 키 저장 방식 — `'memory'` 임시(미저장, 기본값) / `'drive'` Google Drive.
   * `'drive'` 일 때만 OCR 실행 시 입력한 키를 Drive 에 조용히 반영한다.
   */
  keyStorageMode: 'memory' | 'drive';
  /** Drive 앱 전용 폴더에 저장된 API 키가 있는지 */
  syncedKeyExists: boolean;
  /** 마지막으로 Drive 와 키를 맞춘 시각 (epoch ms) */
  lastSyncedAt: number | null;
  /**
   * 마지막으로 Drive 와 맞춘 키 값(메모리 전용) — 입력값이 바뀌었을 때만 조용히 다시 저장하려고 비교한다.
   * 화면에는 표시하지 않는다.
   */
  lastSyncedKey: string | null;
  error: string | null;
  isConfigured: boolean;
}

export interface GoogleAuthActions {
  /** 저장 방식(임시/Google Drive)을 바꾼다. `'memory'` 로 바꿔도 연결된 토큰은 유지한다. */
  setKeyStorageMode: (mode: 'memory' | 'drive') => void;
  /** Google 연결 → Drive 에 저장된 키가 있으면 불러와 API 키 입력란에 채우고, 없으면 현재 키를 저장한다. */
  connectAndSyncApiKey: () => Promise<void>;
  /** 현재(또는 지정한) API 키를 Drive 앱 전용 폴더에 저장한다. */
  saveApiKey: (key?: string) => Promise<boolean>;
  /** Drive 앱 전용 폴더에 저장된 키를 삭제한다. (입력란의 키는 그대로 둔다) */
  deleteSyncedApiKey: () => Promise<boolean>;
  /** 연결 해제 — Google 쪽 토큰 폐기 후 메모리 상태를 비운다. */
  disconnect: () => Promise<void>;
  /** 유효한 토큰을 돌려준다. 만료 1분 전부터(또는 force 시) 새로 발급받는다. */
  ensureToken: (force?: boolean) => Promise<string>;
  /** 완성 파일을 Drive 에 업로드한다. 미연결이면 동의 창을 띄워 연결과 업로드를 한 번에 처리한다. */
  uploadFile: (blob: Blob, filename: string, mimeType: string) => Promise<DriveUploadResult>;
  clearError: () => void;
}

export type GoogleAuthStore = GoogleAuthState & GoogleAuthActions;

/** 진행 중인 토큰 요청(중복 요청 방지 — 메모리 전용) */
let inflightTokenRequest: Promise<string> | null = null;

export const useGoogleAuthStore = create<GoogleAuthStore>()((set, get) => {
  /** Drive 호출 공통 래퍼 — `401` 이면 토큰을 1회 재발급하고 같은 요청을 다시 시도한다. */
  const withToken = async <T>(call: (token: string) => Promise<T>): Promise<T> => {
    const token = await get().ensureToken();
    try {
      return await call(token);
    } catch (error) {
      if (error instanceof GoogleDriveError && error.code === 'UNAUTHORIZED') {
        const fresh = await get().ensureToken(true);
        return await call(fresh);
      }
      throw error;
    }
  };

  return {
    accessToken: null,
    expiresAt: null,
    isConnecting: false,
    isSyncing: false,
    keyStorageMode: 'memory',
    syncedKeyExists: false,
    lastSyncedAt: null,
    lastSyncedKey: null,
    error: null,
    isConfigured: Boolean(CLIENT_ID),

    ensureToken: async (force = false) => {
      if (!CLIENT_ID) throw new GoogleDriveError('NOT_CONFIGURED');
      const { accessToken, expiresAt } = get();
      if (
        !force &&
        accessToken &&
        expiresAt !== null &&
        Date.now() < expiresAt - TOKEN_REFRESH_MARGIN_MS
      ) {
        return accessToken;
      }
      if (inflightTokenRequest) return inflightTokenRequest;
      inflightTokenRequest = (async () => {
        try {
          // prompt '' — 이미 동의한 사용자는 조용히 재발급, 처음이면 동의 창이 뜬다.
          const token = await requestDriveAccessToken(CLIENT_ID, { prompt: '' });
          set({ accessToken: token.accessToken, expiresAt: token.expiresAt });
          return token.accessToken;
        } catch (error) {
          // 토큰을 못 받으면 Drive 선택 상태를 풀고 임시(미저장)로 돌려놓는다.
          set({ accessToken: null, expiresAt: null, keyStorageMode: 'memory' });
          throw error;
        } finally {
          inflightTokenRequest = null;
        }
      })();
      return inflightTokenRequest;
    },

    setKeyStorageMode: (mode) => {
      set({ keyStorageMode: mode, error: mode === 'memory' ? null : get().error });
    },

    connectAndSyncApiKey: async () => {
      if (!CLIENT_ID) {
        set({ error: NOT_CONFIGURED_MESSAGE, keyStorageMode: 'memory' });
        return;
      }
      if (get().isConnecting || get().isSyncing) return;
      set({ isConnecting: true, error: null, keyStorageMode: 'drive' });
      try {
        const loaded = await withToken((token) => loadApiKeyFromAppData(token));
        // 유효한 토큰이 있으면 withToken 이 팝업 없이 그대로 재사용한다.
        set({ keyStorageMode: 'drive' });
        if (loaded) {
          // Drive 에 저장돼 있던 키를 입력란에 채운다.
          usePdfWorkflowStore.getState().setApiKey(loaded.apiKey);
          const syncedAt = loaded.updatedAt ? Date.parse(loaded.updatedAt) : NaN;
          set({
            syncedKeyExists: true,
            lastSyncedAt: Number.isFinite(syncedAt) ? syncedAt : Date.now(),
            lastSyncedKey: loaded.apiKey,
          });
          return;
        }
        // 저장된 키가 없으면 → 지금 입력돼 있는 키가 있을 때만 저장한다.
        const currentKey = usePdfWorkflowStore.getState().ocrApiKey.trim();
        if (currentKey) {
          await withToken((token) => saveApiKeyToAppData(token, currentKey));
          set({ syncedKeyExists: true, lastSyncedAt: Date.now(), lastSyncedKey: currentKey });
        } else {
          set({ syncedKeyExists: false, lastSyncedAt: null, lastSyncedKey: null });
        }
      } catch (error) {
        // 팝업을 닫았거나 실패하면 임시(미저장)로 부드럽게 되돌린다.
        set({ error: describeGoogleError(error), keyStorageMode: 'memory' });
      } finally {
        set({ isConnecting: false });
      }
    },

    saveApiKey: async (key) => {
      const value = (key ?? usePdfWorkflowStore.getState().ocrApiKey).trim();
      if (!value) {
        set({ error: '저장할 API 키가 없어요. 키를 먼저 입력해 주세요.' });
        return false;
      }
      if (!CLIENT_ID) {
        set({ error: NOT_CONFIGURED_MESSAGE });
        return false;
      }
      if (get().isSyncing) return false;
      set({ isSyncing: true, error: null });
      try {
        await withToken((token) => saveApiKeyToAppData(token, value));
        set({ syncedKeyExists: true, lastSyncedAt: Date.now(), lastSyncedKey: value });
        return true;
      } catch (error) {
        set({ error: describeGoogleError(error) });
        return false;
      } finally {
        set({ isSyncing: false });
      }
    },

    deleteSyncedApiKey: async () => {
      if (!CLIENT_ID) {
        set({ error: NOT_CONFIGURED_MESSAGE });
        return false;
      }
      if (get().isSyncing) return false;
      set({ isSyncing: true, error: null });
      try {
        await withToken((token) => deleteApiKeyFromAppData(token));
        set({ syncedKeyExists: false, lastSyncedAt: null, lastSyncedKey: null });
        return true;
      } catch (error) {
        set({ error: describeGoogleError(error) });
        return false;
      } finally {
        set({ isSyncing: false });
      }
    },

    disconnect: async () => {
      const token = get().accessToken;
      if (token) await revokeGoogleToken(token);
      inflightTokenRequest = null;
      clearDriveFolderCache();
      set({
        accessToken: null,
        expiresAt: null,
        keyStorageMode: 'memory',
        syncedKeyExists: false,
        lastSyncedAt: null,
        lastSyncedKey: null,
        error: null,
      });
    },

    uploadFile: async (blob, filename, mimeType) => {
      if (!CLIENT_ID) throw new GoogleDriveError('NOT_CONFIGURED', NOT_CONFIGURED_MESSAGE);
      if (get().isSyncing) throw new GoogleDriveError('BUSY', describeGoogleError(new GoogleDriveError('BUSY')));
      set({ isSyncing: true, error: null });
      try {
        return await withToken((token) => uploadBlobToDrive(token, blob, filename, mimeType));
      } catch (error) {
        const message = describeGoogleError(error);
        set({ error: message });
        if (error instanceof GoogleDriveError) {
          throw new GoogleDriveError(error.code, message, error.status);
        }
        throw new GoogleDriveError('UNKNOWN', message);
      } finally {
        set({ isSyncing: false });
      }
    },

    clearError: () => set({ error: null }),
  };
});
