import { create } from 'zustand';
import { usePdfWorkflowStore } from './usePdfWorkflowStore';
import {
  clearDriveFolderCache,
  deleteApiKeyFromAppData,
  DRIVE_APPDATA_SCOPE,
  DRIVE_FILE_SCOPE,
  GoogleDriveError,
  hasScope,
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
const INSUFFICIENT_SCOPE_MESSAGE =
  'Google Drive 권한 체크박스가 선택되지 않았어요. 다시 연결할 때 권한에 체크해 주세요.';

/** Drive REST 실패(HTTP 상태 · Google `reason`)를 원인별로 구체적인 안내 문구로 바꾼다. */
function describeDriveHttpError(error: GoogleDriveError): string {
  const { reason, status } = error;
  if (reason === 'insufficientPermissions') return INSUFFICIENT_SCOPE_MESSAGE;
  if (reason === 'accessNotConfigured') {
    return 'Google Drive API가 아직 활성화되지 않았어요. Cloud 콘솔에서 설정을 확인해 주세요.';
  }
  if (reason === 'storageQuotaExceeded' || reason === 'quotaExceeded') {
    return 'Google Drive 저장 공간이 부족해요. 용량을 비운 뒤 다시 시도해 주세요.';
  }
  if (
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded' ||
    reason === 'dailyLimitExceeded' ||
    status === 429
  ) {
    return '요청이 잠시 몰렸어요. 몇 초 뒤 다시 시도해 주세요.';
  }
  if (status === 403) return INSUFFICIENT_SCOPE_MESSAGE;
  if (typeof status === 'number') {
    return `Google Drive 요청에 실패했어요 (${status}). 잠시 후 다시 시도해 주세요.`;
  }
  return 'Google Drive 작업을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
}

/** 실패 원인을 화면에 보여 줄 쉬운 한국어로 바꾼다(기술 용어 · 토큰 노출 금지). */
export function describeGoogleError(error: unknown): string {
  if (error instanceof GoogleDriveError) {
    switch (error.code) {
      case 'NOT_CONFIGURED':
        return NOT_CONFIGURED_MESSAGE;
      case 'INSUFFICIENT_SCOPE':
        return INSUFFICIENT_SCOPE_MESSAGE;
      case 'GIS_LOAD_FAILED':
      case 'GIS_UNAVAILABLE':
        return 'Google 연결을 불러오지 못했어요. 인터넷 연결이나 광고 차단을 확인한 뒤 다시 시도해 주세요.';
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
      case 'HTTP_ERROR':
        return describeDriveHttpError(error);
      default:
        return typeof error.status === 'number'
          ? describeDriveHttpError(error)
          : 'Google Drive 작업을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
    }
  }
  return 'Google Drive 작업을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export interface GoogleAuthState {
  accessToken: string | null;
  /** 토큰 만료 시각 (epoch ms) */
  expiresAt: number | null;
  /**
   * Google 이 실제로 허용한 스코프 목록(메모리 전용).
   * 요청한 스코프가 들어 있는지 확인한 뒤에만 Drive 호출에 쓴다.
   */
  grantedScopes: string[];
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
  /** 유효한 토큰을 돌려준다. 필요 스코프가 빠졌거나 만료 1분 전부터(또는 force 시) 새로 발급받는다. */
  ensureToken: (requiredScope?: string, force?: boolean) => Promise<string>;
  /** 완성 파일을 Drive 에 업로드한다. 미연결이면 동의 창을 띄워 연결과 업로드를 한 번에 처리한다. */
  uploadFile: (blob: Blob, filename: string, mimeType: string) => Promise<DriveUploadResult>;
  clearError: () => void;
}

export type GoogleAuthStore = GoogleAuthState & GoogleAuthActions;

/** 진행 중인 토큰 요청(스코프별 중복 요청 방지 — 메모리 전용) */
const inflightTokenRequests = new Map<string, Promise<string>>();

export const useGoogleAuthStore = create<GoogleAuthStore>()((set, get) => {
  /** Drive 호출 공통 래퍼 — 401 이면 같은 스코프로 토큰을 1회 재발급하고 요청을 다시 시도한다. */
  const withToken = async <T>(
    requiredScope: string,
    call: (token: string) => Promise<T>,
  ): Promise<T> => {
    const token = await get().ensureToken(requiredScope);
    try {
      return await call(token);
    } catch (error) {
      if (error instanceof GoogleDriveError && error.code === 'UNAUTHORIZED') {
        const fresh = await get().ensureToken(requiredScope, true);
        return await call(fresh);
      }
      throw error;
    }
  };

  return {
    accessToken: null,
    expiresAt: null,
    grantedScopes: [],
    isConnecting: false,
    isSyncing: false,
    keyStorageMode: 'memory',
    syncedKeyExists: false,
    lastSyncedAt: null,
    lastSyncedKey: null,
    error: null,
    isConfigured: Boolean(CLIENT_ID),

    ensureToken: (requiredScope = DRIVE_APPDATA_SCOPE, force = false) => {
      if (!CLIENT_ID) return Promise.reject(new GoogleDriveError('NOT_CONFIGURED'));
      const { accessToken, expiresAt, grantedScopes } = get();
      const hasValidToken =
        Boolean(accessToken) &&
        expiresAt !== null &&
        Date.now() < expiresAt - TOKEN_REFRESH_MARGIN_MS;
      // 유효한 토큰이 있어도 필요한 스코프가 없으면(예: appdata 토큰만 있고 drive.file 요청) 새로 받는다.
      if (!force && hasValidToken && grantedScopes.includes(requiredScope)) {
        return Promise.resolve(accessToken as string);
      }
      const inflight = inflightTokenRequests.get(requiredScope);
      if (inflight) return inflight;

      // 이 async 함수는 첫 await 전까지 동기 실행된다 → GIS 가 이미 로드돼 있으면
      // requestAccessToken() 이 클릭 제스처 안에서 바로 호출된다.
      const request = (async () => {
        try {
          // prompt '' — 이미 동의한 사용자는 조용히 재발급, 처음이면 동의 창이 뜬다.
          const token = await requestDriveAccessToken(CLIENT_ID, {
            scope: requiredScope,
            prompt: '',
          });
          if (!hasScope(token.scope, requiredScope)) {
            // 세부 동의 화면에서 체크박스를 해제한 경우 — 토큰은 나왔지만 필요한 권한이 없다.
            throw new GoogleDriveError(
              'INSUFFICIENT_SCOPE',
              `Missing required scope: ${requiredScope}`,
            );
          }
          const scopes = Array.from(new Set(token.scope.split(/\s+/).filter(Boolean)));
          set({ accessToken: token.accessToken, expiresAt: token.expiresAt, grantedScopes: scopes });
          return token.accessToken;
        } catch (error) {
          const current = get();
          const stillValid =
            Boolean(current.accessToken) &&
            current.expiresAt !== null &&
            Date.now() < current.expiresAt - TOKEN_REFRESH_MARGIN_MS;
          if (!stillValid) {
            // 유효한 토큰이 없을 때만 비운다 — 이미 유효한 drive.appdata 토큰이 있으면
            // drive.file 요청 실패가 기존 키 동기화를 깨지 않게 그대로 둔다.
            set({
              accessToken: null,
              expiresAt: null,
              grantedScopes: [],
              keyStorageMode: 'memory',
            });
          }
          throw error;
        } finally {
          inflightTokenRequests.delete(requiredScope);
        }
      })();
      inflightTokenRequests.set(requiredScope, request);
      return request;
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
        const loaded = await withToken(DRIVE_APPDATA_SCOPE, (token) =>
          loadApiKeyFromAppData(token),
        );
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
          await withToken(DRIVE_APPDATA_SCOPE, (token) => saveApiKeyToAppData(token, currentKey));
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
        await withToken(DRIVE_APPDATA_SCOPE, (token) => saveApiKeyToAppData(token, value));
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
        await withToken(DRIVE_APPDATA_SCOPE, (token) => deleteApiKeyFromAppData(token));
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
      inflightTokenRequests.clear();
      clearDriveFolderCache();
      set({
        accessToken: null,
        expiresAt: null,
        grantedScopes: [],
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
        return await withToken(DRIVE_FILE_SCOPE, (token) =>
          uploadBlobToDrive(token, blob, filename, mimeType),
        );
      } catch (error) {
        const message = describeGoogleError(error);
        set({ error: message });
        if (error instanceof GoogleDriveError) {
          throw new GoogleDriveError(error.code, message, error.status, error.reason);
        }
        throw new GoogleDriveError('UNKNOWN', message);
      } finally {
        set({ isSyncing: false });
      }
    },

    clearError: () => set({ error: null }),
  };
});
