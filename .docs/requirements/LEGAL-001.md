# LEGAL-001 · 개인정보처리방침 · 이용약관 페이지

| 항목 | 내용 |
| --- | --- |
| KEY | `LEGAL-001` |
| 제목 | 개인정보처리방침 · 이용약관 페이지 (`/privacy` · `/terms`) |
| 상태 | 확정 |
| 관련 요구사항 | `NFR-027`(문서·라이선스), Google OAuth 프로덕션 검증 제출 서류 |
| 최초 작성일 | 2027-01-01 |
| 최종 수정일 | 2027-01-01 |

## 설명

Google OAuth 프로덕션 검증과 이용자 신뢰를 위해 `/privacy`(개인정보처리방침)와 `/terms`(이용약관) 페이지를 제공한다.
`/guide/api-key` 와 같은 밝은 카드 레이아웃(상단 앱 헤더 · 흰 카드 · Pretendard)으로 표시하고, 문구는 7개 언어(`ko` · `en` · `es` · `ja` · `zh-CN` · `ru` · `vi`)의 `messages_*.properties` `legal.*` 키에서 가져온다.

## 내용 기준

- **개인정보처리방침**: 이미지 · PDF 변환 · 병합 · 스캔 보정은 100% 브라우저 로컬 처리로 서버 업로드 없음, Google Cloud Vision 텍스트 인식은 이용자 본인 API 키로 브라우저에서 Google 로 직접 전송, Google Drive 연동(`drive.appdata` · `drive.file`)은 이용자 요청 시에만 Google Identity Services 로 동작하며 Google API Services User Data Policy(제한적 사용) 준수, GA4(`G-4DLXVGMV82`) 익명 이용 이벤트(파일명 · 문서 내용 · 인식 텍스트 · API 키 · 이메일 · 토큰 미전송), 언어 쿠키 `pdf_ocr_lang`, API 키는 평문 `localStorage` 에 저장하지 않음, 문의 `oxstone7@gmail.com`.
- **이용약관**: 무료 · 있는 그대로 제공, 이용자가 문서와 결과물의 권리를 가짐, 금지 행위, 지식재산권(`All Rights Reserved`), 제3자 서비스(Google Cloud Vision · Drive 약관 · 요금 · 무료 한도), 보증 부인 · 책임 제한, 변경 고지, 문의 및 대한민국 준거법.
- **진입 링크**: `ModeStep` 하단 푸터(`footer-legal-links`)와 `/guide/api-key` 페이지 푸터에 `개인정보처리방침 · 이용약관` 링크를 둔다.
- **문서 메타**: 페이지 진입 시 `setDocumentTitleKey` 로 `<title>` · 메타 설명(`meta.privacyTitle` · `meta.privacyDescription` · `meta.termsTitle` · `meta.termsDescription`)을 바꾼다.

## 인수 기준

- [x] `/privacy` · `/terms` 가 모바일(390×844) · 데스크톱(1280×800)에서 가로 넘침 · 콘솔 오류 없이 표시되고 7개 언어로 전환된다.
- [x] `/` 하단 푸터의 `개인정보처리방침 · 이용약관` 링크로 각 페이지에 이동하고 `돌아가기` 로 `/` 에 돌아온다.
- [x] 7개 `messages_*.properties` 키 수가 서로 같다.

## 변경 이력

| 날짜 | 내용 | 작업자 |
| --- | --- | --- |
| 2027-01-01 | 최초 작성 — `/privacy` · `/terms` 페이지 · 푸터 링크 · 7개 언어 문구 | 민정이 (subagent) |
