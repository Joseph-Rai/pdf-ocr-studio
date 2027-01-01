# 요구사항 명세 — pdf-ocr-studio

최우석님이 지금까지 말한 `pdf-ocr-studio` 요구사항을 정리한 문서 모음이다. **기준일: 2026-12-29**. 근거는 2026-12-28 ~ 12-29 대화와 `.docs/architecture.md`(ADR)·`.docs/spec/database/erd.md`에 확정된 설계이며, 추측으로 항목을 더하지 않았다.

## 문서 구성

| 문서 | 내용 |
| --- | --- |
| [functional.md](functional.md) | 기능 요구사항 (`FR-001` ~ `FR-050`) |
| [non-functional.md](non-functional.md) | 비기능 · 아키텍처 · 운영 요구사항 (`NFR-001` ~ `NFR-032`) |
| [.list.md](.list.md) | 요구사항 목록(인덱스) — AGENTS.md 3절의 `.docs/requirements/.list.md` 형식 (`WORKFLOW-001` · `LOGGING-001` 샘플) |
| [sample.md](sample.md) | 요구사항 상세 명세 작성 샘플 — 실제 기능이 아니므로 요구사항 목록에 등록하지 않는다 |

## 상태 범례

| 상태 | 의미 |
| --- | --- |
| **확정** | 사용자가 직접 정했거나 확인한 요구사항 |
| **보류** | 사용자가 명시적으로 나중에 하자고 한 항목 (1차 MVP 제외) |
| **후속 결정** | 방향은 정해졌으나 세부 내용 · 시점이 아직 정해지지 않은 항목 |
| **확인 필요** | 사실 확인이나 사용자 응답을 기다리는 항목 |

## 핵심 원칙 요약

1. **무료 대체재** — 유료 PDF 변환 · OCR 도구의 PDF 변환 · 이미지 내보내기 · 텍스트 인식 기능을 무료 웹앱으로 만든다. **카메라 촬영 UI(스캔 앱)는 1차 MVP 범위 밖**(실시간 카메라 가이드는 향후 확장 `FR-050`, ADR-016), **Word ↔ PDF 변환은 보류**. 다만 이미 첨부한 문서 사진의 **선택형 온디바이스 스캔 보정(그림자 제거 · 기울기 펴기 · 곡면 펴기)과 손가락 지우기**는 포함한다(FR-045 ~ FR-049, ADR-013 ~ ADR-015). 모델 · WASM은 앱 번들에 넣지 않고 외부 CDN 전용으로 받는다(`FR-047`, `NFR-031`).
2. **로그인 없이 핵심 기능 즉시 사용** — PDF 변환 · 이미지 내보내기 · BYOK OCR은 무로그인으로 동작한다. 로그인은 Google OAuth 하나의 선택형 기능(기기 간 동기화 · 이력 · 프리셋)이다.
3. **Google Drive 연동** — 사용자는 Google Drive API를 따로 활성화할 필요 없이 로그인 · 권한 허용 한 번으로 연동한다(`drive.file` · `drive.appdata` 비민감 스코프만 사용).
4. **BYOK API 키 서버 미저장** — 사용자 본인 Google Cloud Vision API 키를 사용하고, 키는 서버 DB · KMS · Secret Manager · `localStorage` 평문에 두지 않는다. 기본은 브라우저 메모리/`sessionStorage`, 기기 간 동기화는 사용자 본인 Drive `drive.appdata` + 선택적 PIN E2EE.
5. **서버 DB 최소화** — 테이블은 `USERS`, `OAUTH_ACCOUNTS`, `USER_PRESETS`, `PROCESSING_LOGS` 4개뿐이다. `PROCESSING_LOGS`는 **Google Drive 연동(`DRIVE_SYNC_ENABLED = 'Y'`) 활성 시에만** Drive에 동기화한 작업을 기록한다. Drive 미연동 · 무로그인 작업은 저장하지 않고 GA4로만 집계한다.
6. **공통 감사 컬럼 6종 + Soft Delete 전용** — 모든 테이블에 `INPUT_DT`, `INPUT_USER_ID`, `TIME_STAMP`, `LAST_USER_ID`, `DEL_YN`, `COMMENTS`를 두고 물리 삭제를 하지 않는다.
7. **브라우저 로컬 처리 + 단일 서버** — PDF 처리 라이브러리(`pdfjs-dist`, `pdf-lib`)로 브라우저에서 처리하고, Vite 빌드를 Spring `static`으로 직결한 단일 `bootJar`로 서빙한다. 호스팅은 Oracle Cloud Always Free ARM VM + Podman Compose + Caddy, CI/CD는 GitHub Actions `ubuntu-24.04-arm` → GHCR → SSH.
8. **DAU 집계는 GA4** — 서버 집계 테이블 없이 Google Analytics 4로만 집계한다. 글로벌 · 다국어 서비스를 지향하고, 경쟁사 상표 · 코드 · 디자인 복제 및 라이선스 · API 약관 위반은 하지 않는다.

## 요약 현황

| 구분 | 개수 | ID |
| --- | --- | --- |
| 기능 요구사항 합계 | 50 | `FR-001` ~ `FR-050` |
| ├ 확정 | 43 | — |
| ├ 보류 | 1 | `FR-004` |
| ├ 후속 결정 | 5 | `FR-020`, `FR-039`, `FR-040`, `FR-041`, `FR-050` |
| └ 확인 필요 | 1 | `FR-042` |
| 비기능 요구사항 합계 | 32 | `NFR-001` ~ `NFR-032` |
| ├ 확정 | 28 | — |
| ├ 보류 | 0 | — |
| ├ 후속 결정 | 3 | `NFR-011`, `NFR-018`, `NFR-027` |
| └ 확인 필요 | 1 | `NFR-028` |

### 미결 · 확인 대기 목록

| ID | 항목 | 상태 | 메모 |
| --- | --- | --- | --- |
| `FR-004` | Word ↔ PDF 문서 변환 | 보류 | 1차 MVP 제외. Word → PDF는 LibreOffice Headless, PDF → Word는 AI/레이아웃 파서 방향으로 추후 검토 |
| `FR-020` | LLM OCR 보조 옵션 | 후속 결정 | Google Vision이 기본 엔진. 표 · 마크다운 요약 보조 옵션으로만 검토 |
| `FR-039` | 글로벌 · 다국어 | 후속 결정 | 지향은 확정, 지원 언어 목록은 미정 |
| `FR-040` | PWA | 후속 결정 | 기능 구현 이후 결정. 사용자는 제작 전 개념 설명을 요청함 |
| `FR-041` | 광고 수익화 | 후속 결정 | 서버비 회수 목적으로 관심 표시, 도입 여부 · 시점 미정 |
| `FR-042` / `NFR-028` | `oxstone.com` 소유 확인 · 도메인 | 확인 필요 | RDAP상 등록 중(만료 `2027-08-23`, Azure DNS). 본인 계정 소유면 `pdf.oxstone.com` 사용 |
| `FR-050` | 실시간 문서 가이드 카메라 | 후속 결정 | 향후 확장(1차 MVP 제외). `getUserMedia` + `<canvas>` 오버레이 · 100~200ms 저해상도 검출 · 원본 고해상도 프레임 캡처, HTTPS · 카메라 권한 필요 (ADR-016) |
| `NFR-011` | Spring Session JDBC | 후속 결정 | 멀티 인스턴스 확장 시 전환 |
| `NFR-018` | `obra/superpowers` 스킬 적용 | 후속 결정 | 핵심 정리본(`.docs/workflow.md`) vs 원문 그대로 배치 미결정 |
| `NFR-027` | CI/CD · 배포 산출물 · 패키지명 | 후속 결정 | 워크플로 · Dockerfile · compose · Caddyfile · Actuator · 패키지명 정리는 구현 시 추가 |

## 변경 이력

| 날짜 | 내용 |
| --- | --- |
| 2026-12-28 | 최초 작성 — 2026-12-28 대화(02:39 ~ 19:47)와 `.docs/architecture.md` · `.docs/spec/database/erd.md` 기준으로 요구사항 정리 |
| 2026-12-28 | `PROCESSING_LOGS`를 **Google Drive 연동 활성(`DRIVE_SYNC_ENABLED = 'Y'`) 시에만 기록**으로 확정 반영 (`FR-032`, `FR-033`, `FR-035`) |
| 2026-12-29 | `FR-044`(5단계 변환 워크플로 UI) · `WORKFLOW-001` 추가 — Tailwind CSS 웹 · 모바일 반응형 5단계 화면 |
| 2026-12-29 | `FR-044` · `WORKFLOW-001` 보강 — 2단계 바둑판 그리드 · 길게 눌러 다중 선택 묶음 드래그 정렬, 4단계 내보내기 파일명 지정, 모바일 완료 화면 중복 버튼 제거 |
| 2026-12-29 | `FR-044` · `WORKFLOW-001` 갱신 — PDF → Image 를 텍스트 인식 단계 없는 4단계 흐름으로 축소(동적 4/5단계 인디케이터 · `/ocr` 진입 시 `/merge` 리다이렉트), 화면 표기 `OCR` → `텍스트 인식` 통일(브랜드명 `Oxstone PDF OCR` 유지) |
| 2027-01-02 | 브랜드명 `Oxstone PDF OCR` · 기본 파일명 `Oxstone_PDF_OCR_…` 통일 — 문서 전반 브랜드 동기화(코드 `65c1bf7`) |
| 2026-12-28 | `USER_PRESETS.DEFAULT_OCR_PROMPT` 제거 반영 (`FR-031`) |
| 2026-12-29 | 선택형 온디바이스 스캔 보정 · 손가락 지우기 요구사항 추가 — `FR-045` ~ `FR-048`, `NFR-029` ~ `NFR-032`, `FR-003` · `FR-005` 범위 문구 조정 (ADR-013 · ADR-014) |
| 2026-12-29 | CDN 전용 모델 로드 · 다운로드 진행 UI · `UVDoc` 곡면 펴기 · 테두리 피부톤 손가락 감지(0KB) · 실시간 문서 가이드 카메라(향후 확장) 반영 — `FR-047` 재작성, `FR-049` 신규(확정), `FR-050` 향후 확장(후속 결정), `FR-003` · `FR-005` · `FR-045` · `FR-046` · `NFR-029` ~ `NFR-032` 보강, ADR-015 · ADR-016 신규(ADR-013 · ADR-014 보강) |
