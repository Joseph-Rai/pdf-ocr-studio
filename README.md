# 📄 pdf-ocr-studio

**무료 PDF 변환 · 이미지 내보내기 · BYOK AI OCR 웹앱** — 알PDF / vFlat Scan의 무료 대체를 목표로 합니다.

## 주요 기능

- **PDF 변환** — PDF 병합(MERGE) · 분할(SPLIT) · 회전(ROTATE) · PDF → 이미지 · 이미지 → PDF
- **이미지 내보내기** — 페이지를 PNG / JPG / WEBP로 저장
- **BYOK AI OCR** — 사용자가 넣은 본인 API 키로 텍스트 인식 (비용은 사용자 부담, 키는 서버에 저장하지 않음)
- **Google 로그인(선택)** — Google Drive 기기 간 동기화 · Drive 동기화 시 작업 이력 · 변환/OCR 프리셋

## 원칙

1. **기본 기능은 로그인 없이 바로** 사용한다. (Flexcil 벤치마크)
2. **로그인은 선택형 Google OAuth 하나**(서버 세션 Cookie). Drive 동기화 · 이력 · 프리셋을 쓸 때만 로그인하며, 사용자는 Google Drive API를 따로 활성화할 필요가 없다.
3. **BYOK API 키는 서버 DB · KMS · Secret Manager에 저장하지 않는다.** 기본은 브라우저 메모리/`sessionStorage`, 기기 간 동기화는 사용자 본인 Google Drive 숨김 폴더(`drive.appdata`) + 선택적 PIN(Web Crypto AES-GCM) E2EE.
4. **파일 원문은 서버에 저장하지 않는다.** 서버 DB에는 계정 · 연동 · 프리셋 · 작업 메타 이력만 두며, 작업 이력(`PROCESSING_LOGS`)은 Google Drive 연동을 활성화(`DRIVE_SYNC_ENABLED = 'Y'`)한 사용자가 Drive에 동기화한 작업만 기록한다.
5. 모든 테이블은 **공통 감사 컬럼 6종**과 **Soft Delete(`DEL_YN`)** 를 따른다 — 물리 삭제 없음.

## 기술 스택

Spring Boot 4.2.1 · Java 17 · Gradle 9.9 · Spring Data JPA · H2(로컬) / React 19.3 · TypeScript · Vite 7 · TanStack Query 5 · React Router 7 · Axios

## 문서

- [요구사항 명세](.docs/requirements/README.md)
- [아키텍처 · 설계 결정](.docs/architecture.md)
- [데이터베이스 ERD](.docs/spec/database/erd.md)
- [API 명세](.docs/spec/api/README.md) · [인증 명세](.docs/spec/auth/README.md)

## 빠른 시작

```bash
cd backend && ./gradlew bootRun             # API : http://localhost:8080 (Swagger : /swagger-ui.html)
cd frontend && npm install && npm run dev   # 웹   : http://localhost:5173
```
