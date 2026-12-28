# API 명세 (작성 예정)

`pdf-ocr-studio`의 REST API 명세를 이 폴더에 정리한다. (현재는 자리만 잡아 둔 placeholder)

## 여기에 담을 내용

- 공통 규약: `ApiResponse<T>` 래퍼(`success`, `data`, `message`, `code`, `timestamp`), `/api/v1` 버저닝, 오류 코드(`ErrorCode`) 표
- 도메인별 명세 (엔드포인트 · 요청/응답 · 상태 코드 · 인증 필요 여부)
  - `auth` — Google OAuth 로그인 · 로그아웃 · 현재 사용자 (`/api/v1/auth/**`) → [인증 명세](../auth/README.md)
  - `convert` — PDF 병합 · 분할 · 회전 · PDF → 이미지 · 이미지 → PDF
  - `ocr` — BYOK AI OCR (서버는 API 키를 저장 · 수신하지 않음)
  - `presets` — 변환 · OCR 프리셋 (`USER_PRESETS`)
  - `history` — Google Drive 연동 활성 시 Drive 동기화 작업 메타 이력 (`PROCESSING_LOGS`)
  - `drive` — Google Drive 동기화 보조 (`drive.file` · `drive.appdata`)

## 실행 중인 문서

- Swagger UI: `/swagger-ui.html`
- OpenAPI JSON: `/v3/api-docs`

> 작성 규칙: 명세에 **API 키 · 파일 원문 · 추출 텍스트**를 예시 값으로도 넣지 않는다.
