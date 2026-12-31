/**
 * 클라이언트 전용 Google OAuth(Google Identity Services) + Google Drive 연동 유틸.
 *
 * - 백엔드 · client_secret 없이 브라우저에서만 동작한다.
 * - GIS 스크립트(`accounts.google.com/gsi/client`)는 실제로 필요할 때만 1회 지연 로드한다.
 *   → Google 연동을 쓰지 않는 사용자의 초기 로딩 · 오프라인 동작에 영향을 주지 않는다.
 * - 토큰 · API 키는 어디에도 저장하지 않는다(호출부 스토어의 메모리에만 보관).
 * - Drive 스코프는 비민감 최소 권한 2개만 사용한다.
 *     · drive.appdata — 앱 전용 숨김 폴더(API 키 설정 파일)
 *     · drive.file    — 이 앱이 만든 파일(완성 PDF · ZIP 업로드)
 */
export const DRIVE_SCOPES =
  'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file';

/** `drive.appdata` 앱 전용 폴더에 두는 API 키 설정 파일 이름 */
export const APP_DATA_CONFIG_NAME = 'pdf-ocr-studio-config.json';

export type GoogleDriveErrorCode =
  | 'NOT_CONFIGURED'
  | 'GIS_LOAD_FAILED'
  | 'GIS_UNAVAILABLE'
  | 'TOKEN_FAILED'
  | 'popup_closed'
  | 'popup_failed_to_open'
  | 'access_denied'
  | 'UNAUTHORIZED'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'BUSY'
  | 'UNKNOWN';

/** Google 연동 실패를 구분하기 위한 오류 타입 (`status` 는 Drive API HTTP 상태) */
export class GoogleDriveError extends Error {
  code: GoogleDriveErrorCode | string;
  status?: number;

  constructor(code: GoogleDriveErrorCode | string, message?: string, status?: number) {
    super(message ?? code);
    this.name = 'GoogleDriveError';
    this.code = code;
    this.status = status;
  }
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type?: string } | unknown) => void;
  prompt?: string;
  include_granted_scopes?: boolean;
}

interface GoogleOauth2 {
  initTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClient;
  revoke: (token: string, done?: (response: { successful?: boolean; error?: string }) => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOauth2;
      };
    };
  }
}

// ---------------------------------------------------------------------------
// GIS 스크립트 지연 로드
// ---------------------------------------------------------------------------

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
let gisLoader: Promise<void> | null = null;

/**
 * Google Identity Services 스크립트를 1회만 지연 로드한다.
 * 이미 로드돼 있으면 즉시 완료되고, 실패하면 다음 호출에서 다시 시도할 수 있게 상태를 초기화한다.
 */
export function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new GoogleDriveError('GIS_UNAVAILABLE'));
  }
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoader) return gisLoader;

  gisLoader = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-gis-loader="true"]');
    const script = existing ?? document.createElement('script');

    const cleanup = () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
    const handleLoad = () => {
      cleanup();
      if (window.google?.accounts?.oauth2) {
        resolve();
      } else {
        gisLoader = null;
        reject(new GoogleDriveError('GIS_UNAVAILABLE'));
      }
    };
    const handleError = () => {
      cleanup();
      script.remove();
      gisLoader = null;
      reject(new GoogleDriveError('GIS_LOAD_FAILED'));
    };

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    if (!existing) {
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.dataset.gisLoader = 'true';
      document.head.appendChild(script);
    }
  });

  return gisLoader;
}

// ---------------------------------------------------------------------------
// OAuth 토큰 (메모리 전용 — 1시간 만료)
// ---------------------------------------------------------------------------

export interface DriveToken {
  accessToken: string;
  /** 만료 시각 (epoch ms) */
  expiresAt: number;
  scope: string;
}

export interface RequestDriveTokenOptions {
  /** ''(기본, 필요할 때만 동의 창) · 'none' · 'consent' · 'select_account' */
  prompt?: '' | 'none' | 'consent' | 'select_account';
}

/**
 * Google 동의 창을 띄워 Drive 접근 토큰을 받는다(또는 이미 동의한 경우 조용히 발급받는다).
 * 반환된 토큰은 호출부가 메모리에만 보관해야 한다.
 */
export async function requestDriveAccessToken(
  clientId: string,
  options: RequestDriveTokenOptions = {},
): Promise<DriveToken> {
  if (!clientId) throw new GoogleDriveError('NOT_CONFIGURED');
  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new GoogleDriveError('GIS_UNAVAILABLE');

  return new Promise<DriveToken>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES,
      prompt: options.prompt ?? '',
      callback: (response) => {
        if (settled) return;
        settled = true;
        if (!response || response.error || !response.access_token) {
          reject(new GoogleDriveError(response?.error || 'TOKEN_FAILED'));
          return;
        }
        const expiresIn = Number(response.expires_in ?? 3600);
        resolve({
          accessToken: response.access_token,
          expiresAt: Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000,
          scope: response.scope ?? DRIVE_SCOPES,
        });
      },
      error_callback: (error) => {
        if (settled) return;
        settled = true;
        const type =
          error && typeof error === 'object' && 'type' in error
            ? String((error as { type?: string }).type ?? 'TOKEN_FAILED')
            : 'TOKEN_FAILED';
        reject(new GoogleDriveError(type || 'TOKEN_FAILED'));
      },
    });
    try {
      client.requestAccessToken();
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(new GoogleDriveError('TOKEN_FAILED', String(error)));
      }
    }
  });
}

/** 연결 해제 시 토큰을 Google 쪽에서도 폐기한다. 실패해도 조용히 넘어간다(호출부가 메모리를 비운다). */
export async function revokeGoogleToken(token: string): Promise<void> {
  if (!token) return;
  try {
    await loadGisScript();
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2?.revoke) return;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = window.setTimeout(finish, 4000);
      try {
        oauth2.revoke(token, () => {
          window.clearTimeout(timer);
          finish();
        });
      } catch {
        window.clearTimeout(timer);
        finish();
      }
    });
  } catch {
    // 폐기 실패는 무시한다 — 메모리 초기화는 호출부 책임.
  }
}

// ---------------------------------------------------------------------------
// Drive REST 호출
// ---------------------------------------------------------------------------

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new GoogleDriveError('NETWORK_ERROR');
  }
  if (response.status === 401) {
    throw new GoogleDriveError('UNAUTHORIZED', 'Google token expired or revoked', 401);
  }
  if (!response.ok) {
    throw new GoogleDriveError('HTTP_ERROR', `Google Drive request failed (${response.status})`, response.status);
  }
  return response;
}

/** 앱 전용 폴더(`drive.appdata`)에서 설정 파일 ID를 찾는다. 없으면 null. */
export async function findAppDataFileId(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name = '${APP_DATA_CONFIG_NAME}' and trashed = false`);
  const fields = encodeURIComponent('files(id,name)');
  const url = `${DRIVE_API}/files?spaces=appdata&q=${q}&fields=${fields}&pageSize=10`;
  const response = await driveFetch(token, url);
  const data = (await response.json()) as { files?: Array<{ id?: string }> };
  return data.files?.find((file) => typeof file.id === 'string' && file.id)?.id ?? null;
}

export interface LoadedApiKey {
  id: string;
  apiKey: string;
  updatedAt?: string;
}

/** `drive.appdata` 에 저장된 API 키를 불러온다. 파일이 없거나 키가 비어 있으면 null. */
export async function loadApiKeyFromAppData(token: string): Promise<LoadedApiKey | null> {
  const id = await findAppDataFileId(token);
  if (!id) return null;
  const response = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`);
  let config: { apiKey?: unknown; updatedAt?: unknown };
  try {
    config = (await response.json()) as { apiKey?: unknown; updatedAt?: unknown };
  } catch {
    throw new GoogleDriveError('INVALID_RESPONSE');
  }
  const apiKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
  if (!apiKey) return null;
  return {
    id,
    apiKey,
    updatedAt: typeof config.updatedAt === 'string' ? config.updatedAt : undefined,
  };
}

function makeBoundary(): string {
  return `pdf-ocr-studio-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Drive multipart/related 본문 — 첫 파트(JSON 메타데이터) + 둘째 파트(미디어) */
function buildMultipartBody(
  boundary: string,
  metadata: unknown,
  media: { contentType: string; data: Blob | string },
): Blob {
  return new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: ${media.contentType}\r\n\r\n`,
    media.data,
    `\r\n--${boundary}--\r\n`,
  ]);
}

export interface SavedAppDataFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

/**
 * `drive.appdata` 에 API 키를 저장한다.
 * 기존 설정 파일이 있으면 PATCH(multipart), 없으면 POST(multipart)로 새로 만든다.
 */
export async function saveApiKeyToAppData(token: string, apiKey: string): Promise<SavedAppDataFile> {
  const existingId = await findAppDataFileId(token);
  const metadata = existingId
    ? { name: APP_DATA_CONFIG_NAME }
    : { name: APP_DATA_CONFIG_NAME, parents: ['appDataFolder'] };
  const payload = JSON.stringify({
    version: 1,
    apiKey,
    updatedAt: new Date().toISOString(),
  });
  const boundary = makeBoundary();
  const body = buildMultipartBody(boundary, metadata, {
    contentType: 'application/json; charset=UTF-8',
    data: payload,
  });
  const fields = encodeURIComponent('id,name,modifiedTime');
  const url = existingId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=${fields}`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=${fields}`;
  const response = await driveFetch(token, url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const data = (await response.json()) as { id?: string; name?: string; modifiedTime?: string };
  if (!data.id) throw new GoogleDriveError('INVALID_RESPONSE');
  return {
    id: data.id,
    name: data.name ?? APP_DATA_CONFIG_NAME,
    modifiedTime: data.modifiedTime,
  };
}

/** `drive.appdata` 의 API 키 설정 파일을 삭제한다. 파일이 없으면 false. */
export async function deleteApiKeyFromAppData(token: string): Promise<boolean> {
  const id = await findAppDataFileId(token);
  if (!id) return false;
  let response: Response;
  try {
    response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new GoogleDriveError('NETWORK_ERROR');
  }
  if (response.status === 401) {
    throw new GoogleDriveError('UNAUTHORIZED', 'Google token expired or revoked', 401);
  }
  if (response.status === 404) return false;
  if (!response.ok) {
    throw new GoogleDriveError('HTTP_ERROR', `Google Drive delete failed (${response.status})`, response.status);
  }
  return true;
}

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink?: string;
}

// ---------------------------------------------------------------------------
// 완성 파일 전용 저장 폴더(`PDF OCR Studio`)
// ---------------------------------------------------------------------------

export const DRIVE_APP_FOLDER_NAME = 'PDF OCR Studio';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

/**
 * 한 탭(메모리) 안에서만 재사용하는 폴더 ID 캐시.
 * - 토큰이 재발급(401)되거나 폴더가 삭제(404)되면 비운 뒤 다음 업로드에서 다시 찾거나 만든다.
 * - 어디에도 저장하지 않는다.
 */
let cachedAppFolderId: string | null = null;

/** 폴더 캐시를 비운다(연결 해제 · 토큰 재발급 · 404 폴백 시). */
export function clearDriveFolderCache(): void {
  cachedAppFolderId = null;
}

/**
 * `drive.file` 스코프로 `PDF OCR Studio` 폴더를 찾고, 없으면 만든다.
 * 이 앱이 만든 폴더만 조회되므로 사용자의 다른 폴더는 건드리지 않는다.
 */
export async function findOrCreateAppFolder(token: string): Promise<string> {
  if (cachedAppFolderId) return cachedAppFolderId;

  const q = encodeURIComponent(
    `name = '${DRIVE_APP_FOLDER_NAME}' and mimeType = '${FOLDER_MIME_TYPE}' and trashed = false`,
  );
  const fields = encodeURIComponent('files(id,name)');
  const listUrl = `${DRIVE_API}/files?q=${q}&fields=${fields}&pageSize=10`;
  const listResponse = await driveFetch(token, listUrl);
  const listData = (await listResponse.json()) as { files?: Array<{ id?: string }> };
  const existingId = listData.files?.find((file) => typeof file.id === 'string' && file.id)?.id;
  if (existingId) {
    cachedAppFolderId = existingId;
    return existingId;
  }

  const createUrl = `${DRIVE_API}/files?fields=${encodeURIComponent('id,name')}`;
  const createResponse = await driveFetch(token, createUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ name: DRIVE_APP_FOLDER_NAME, mimeType: FOLDER_MIME_TYPE }),
  });
  const created = (await createResponse.json()) as { id?: string };
  if (!created.id) throw new GoogleDriveError('INVALID_RESPONSE');
  cachedAppFolderId = created.id;
  return created.id;
}

/**
 * 완성 파일(PDF · ZIP)을 `drive.file` 스코프로 Google Drive의 `PDF OCR Studio` 폴더에 업로드한다.
 * (이 앱이 만든 파일만 접근하는 최소 권한 — 사용자의 다른 Drive 파일은 읽지 않는다.)
 * - 폴더 ID는 메모리에 캐시해 두고, 두 번째 업로드부터는 폴더 조회 없이 재사용한다.
 * - 토큰이 401이면 캐시를 비우고 그대로 올려보낸다(호출부가 새 토큰으로 1회 재시도).
 * - 폴더가 삭제돼 404가 나면 캐시를 비우고 폴더를 1회 다시 만든 뒤 업로드한다.
 */
export async function uploadBlobToDrive(
  token: string,
  blob: Blob,
  filename: string,
  mimeType: string,
): Promise<DriveUploadResult> {
  const fields = encodeURIComponent('id,name,webViewLink');
  const url = `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=${fields}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const folderId = await findOrCreateAppFolder(token);
      const boundary = makeBoundary();
      const body = buildMultipartBody(
        boundary,
        { name: filename, mimeType, parents: [folderId] },
        { contentType: mimeType, data: blob },
      );
      const response = await driveFetch(token, url, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      const data = (await response.json()) as { id?: string; name?: string; webViewLink?: string };
      if (!data.id) throw new GoogleDriveError('INVALID_RESPONSE');
      return {
        id: data.id,
        name: data.name ?? filename,
        webViewLink: typeof data.webViewLink === 'string' ? data.webViewLink : undefined,
      };
    } catch (error) {
      if (error instanceof GoogleDriveError && error.code === 'UNAUTHORIZED') {
        // 토큰 재발급 뒤에는 다른 계정일 수도 있으므로 폴더 캐시를 믿지 않는다.
        clearDriveFolderCache();
        throw error;
      }
      if (error instanceof GoogleDriveError && error.status === 404 && attempt === 0) {
        // 폴더가 삭제된 경우 — 캐시를 비우고 한 번만 다시 찾거나 만든다.
        clearDriveFolderCache();
        continue;
      }
      throw error;
    }
  }
  throw new GoogleDriveError('HTTP_ERROR', 'Google Drive upload failed', 404);
}
