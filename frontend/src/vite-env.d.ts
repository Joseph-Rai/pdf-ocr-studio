/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Google Drive 키 동기화 · 저장용 OAuth 클라이언트 ID (비어 있으면 기능만 비활성 — 앱은 정상 동작) */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Google Analytics 4 측정 ID (공개 값 · 비어 있으면 GA 스크립트를 전혀 불러오지 않음) */
  readonly VITE_GA_MEASUREMENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** `messages_*.properties` 를 파싱한 i18next 리소스 (vite-plugins/springPropertiesPlugin.ts) */
declare module 'virtual:i18n-messages' {
  const messages: Record<string, Record<string, string>>;
  export default messages;
}

/** 언어 1개(예: `virtual:i18n-messages:ko`)의 평면 메시지 — 현재 언어 청크만 지연 로드한다 */
declare module 'virtual:i18n-messages:*' {
  const messages: Record<string, string>;
  export default messages;
}
