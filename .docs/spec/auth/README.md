# 인증 · 인가 명세 (작성 예정)

Google OAuth 단일 로그인 · 서버 세션 Cookie · BYOK 키 보관 정책의 상세 명세를 이 폴더에 정리한다. (현재는 자리만 잡아 둔 placeholder)

## 여기에 담을 내용

- **로그인 흐름**: `GET /oauth2/authorization/google` → Google 동의 화면 → `GET /login/oauth2/code/google` → 회원 upsert → 서버 세션(`JSESSIONID`, HttpOnly · Secure · SameSite=Lax)
- **스코프**: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive.file`, `https://www.googleapis.com/auth/drive.appdata` (비민감 스코프만 사용)
- **세션 · API 계약**: `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, 401 처리 규칙
- **무로그인 접근 범위**: 기본 변환 · 이미지 내보내기 · BYOK AI OCR은 인증 없이 사용, 동기화 · 이력 · 프리셋만 로그인 필요
- **회원 상태**: `USERS.STATUS`(`ACTIVE` / `DORMANT` / `WITHDRAWN`) · `ROLE`(`USER` / `ADMIN`)별 접근 규칙
- **연동 해제 · 재연결**: `OAUTH_ACCOUNTS`의 Soft Delete와 UK 충돌 → 삭제 행 복원 규칙 (→ [ERD](../database/erd.md))
- **BYOK API 키**: 서버 · KMS · Secret Manager에 저장하지 않음. 브라우저 메모리/`sessionStorage`, 기기 간 동기화는 `drive.appdata` + 선택적 PIN E2EE(Web Crypto AES-GCM)
- **운영 전 보완**: Spring Security 기반 API 접근 가드 (현재 골격의 `/api/v1/auth`는 데모 세션)

> 설계 배경과 결정 이유는 [아키텍처 문서](../../architecture.md)의 ADR-002 · ADR-003 · ADR-004를 참고한다.
