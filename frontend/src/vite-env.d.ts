/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Google Drive 키 동기화 · 저장용 OAuth 클라이언트 ID (비어 있으면 기능만 비활성 — 앱은 정상 동작) */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
