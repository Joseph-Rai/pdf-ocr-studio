# 비기능 · 아키텍처 · 운영 요구사항 (Non-Functional Requirements)

상태 범례는 [README.md](README.md)를 참고한다. 근거의 시각은 모두 KST(Asia/Seoul) 기준이다.

## 1. 기술 스택 · 프로젝트 구조

| ID | 요구사항 | 내용 | 상태 | 근거 |
| --- | --- | --- | --- | --- |
| `NFR-001` | 스타터 기반 스택 | `springboot-react-starter` 기반으로 시작한다. Spring Boot 4.2.1 · Java 17 · Gradle 9.9.4 · Spring Data JPA · React 19.3.1 · TypeScript · Vite 7 · TanStack Query 5 · React Router 7 · Axios. | 확정 | 12-28 09:02 대화, 02:40 업그레이드 |
| `NFR-002` | 최신 안정 버전 | 프레임워크는 최신 안정 버전을 사용한다(React 18 · Spring Boot 3.3 같은 구버전 고정 지양). | 확정 | 12-28 02:40 대화 |
| `NFR-003` | 단일 서버 서빙 | `vite.config.ts`의 `build.outDir`을 `backend/src/main/resources/static`으로 직결(`emptyOutDir: true`)해, 단일 `bootJar` · 단일 톰캣으로 프론트와 API를 함께 서빙한다. | 확정 | 12-28 02:40 대화 |
| `NFR-004` | API · 응답 규약 | API 경로는 `/api/v1/**`, 응답은 `ApiResponse<T>` 공통 래퍼, 예외는 `GlobalExceptionHandler`로 변환하고 Swagger UI(`/swagger-ui.html`)를 제공한다. | 확정 | starter 4-4 · 4-5 |
| `NFR-005` | 테스트 전략 | Controller는 `MockMvcBuilders.standaloneSetup`, Service는 `mock()` + `new` 생성자 주입, Repository는 `@DataJpaTest` + H2로 검증한다. | 확정 | architecture 4-8 |

## 2. 데이터 · 보안

| ID | 요구사항 | 내용 | 상태 | 근거 |
| --- | --- | --- | --- | --- |
| `NFR-006` | 서버 DB 최소화 | 서버 DB 테이블은 `USERS`, `OAUTH_ACCOUNTS`, `USER_PRESETS`, `PROCESSING_LOGS` 4개뿐이다. BYOK API 키 · 파일 원문 · 변환 결과 파일 · OCR 추출 텍스트 · Drive 미연동 이력은 저장하지 않는다. | 확정 | ADR-006, ERD |
| `NFR-007` | 공통 감사 컬럼 6종 | 모든 테이블에 `INPUT_DT`, `INPUT_USER_ID`, `TIME_STAMP`, `LAST_USER_ID`, `DEL_YN`, `COMMENTS`를 `BaseEntity` 상속 · JPA Auditing으로 포함한다. | 확정 | ADR-005, ERD |
| `NFR-008` | Soft Delete 전용 | `DEL_YN`은 `'N'`(정상) / `'Y'`(삭제)만 사용하고 **물리 삭제를 하지 않는다**(`@SQLRestriction("DEL_YN = 'N'")` + `@SQLDelete`). UK 컬럼 충돌은 삭제 행 복원으로 처리한다. | 확정 | ADR-005, ERD |
| `NFR-009` | 시크릿 · 로그 노출 금지 | API 키 · 파일 내용을 애플리케이션 로그 · 예외 메시지 · 감사 로그 · 응답에 남기지 않는다. `GOOGLE_CLIENT_SECRET`은 서버에만 두고 프론트 번들 · 환경 변수에 넣지 않는다. | 확정 | ADR-004, ADR-006 |
| `NFR-010` | 운영 전 API 접근 가드 | 운영 배포 전 Spring Security 등으로 백엔드 API 접근을 반드시 보호한다(현재 골격은 화면 단 가드만 있음). | 확정 | architecture 4-6 |
| `NFR-011` | 세션 저장소 확장 | 초기에는 서버 메모리 HttpSession을 쓰고, 멀티 인스턴스로 확장할 때 Spring Session JDBC(`SPRING_SESSION`, `SPRING_SESSION_ATTRIBUTES`)로 전환한다. | 후속 결정 | ERD 참고 절, ADR-002 |

## 3. 프론트엔드 처리

| ID | 요구사항 | 내용 | 상태 | 근거 |
| --- | --- | --- | --- | --- |
| `NFR-012` | PDF 라이브러리 | `pdfjs-dist`(읽기 · 렌더링)와 `pdf-lib`(생성 · 편집) 2종으로 역할을 나눠 브라우저에서 로컬 처리한다. | 확정 | ADR-010 |
| `NFR-013` | 한글 폰트 · 지연 로딩 | Searchable PDF의 한글 텍스트 레이어는 `@pdf-lib/fontkit` + `NotoSansKR` 서브셋 폰트로 임베딩하고, 3단계 시점에 `lazy import`로 지연 로딩해 초기 번들 크기를 늘리지 않는다. | 확정 | ADR-010 |
| `NFR-029` | 기본 번들 영향 0KB · 선택적 지연 로딩 | 스캔 보정 · 곡면 펴기(`UVDoc` ~30MB) · 손가락 지우기 모델(ONNX), OpenCV.js, `onnxruntime-web` WASM은 정적 import하지 않고 사용자가 해당 옵션을 **명시적으로 활성화할 때만** 외부 CDN에서 동적 로딩한다. 30MB급 모델을 포함한 모든 모델 다운로드 중 `모델 준비 중… (NN% · XX / XX MB)` 진행률 바 + **취소 가능** UI를 표시하고(`ReadableStream` 스트리밍 카운트 기반), 첫 다운로드 후 **Cache API / IndexedDB**에 영구 캐싱해 재방문 시 즉시 실행한다. | 확정 | ADR-013 ~ ADR-015, FR-047 |
| `NFR-030` | 온디바이스 ONNX 추론 · 메인 스레드 보호 | 스캔 보정 · 곡면 펴기 · 손가락 지우기 추론은 **Web Worker**에서 `onnxruntime-web`으로 실행하고 **WebGPU 우선 · WASM 폴백**으로 메인 스레드 · UI 멈춤을 막는다. 이미지 · 모델 처리에 서버 업로드는 없다(100% 브라우저 온디바이스, ADR-006 유지). | 확정 | ADR-013 ~ ADR-015 |
| `NFR-031` | 외부 모델 · WASM은 CDN 전용 로드 · 무결성 검증 | 모든 ONNX 모델 · WASM(`@aiif/docscan` DocAligner 2.4MB, OpenCV.js, `UVDoc` ~30MB, LaMa ONNX 등)은 **앱 정적 번들 · 서버에 포함하지 않고 반드시 외부 CDN**(예: jsDelivr 버전 고정 URL, Hugging Face CDN 등)에서 직접 다운로드한다. **SHA-256 해시 무결성 검증**(또는 핀 고정 버전 URL)을 적용하고, 다운로드 실패 · 검증 실패 시 사용자 안내와 재시도를 제공하며, 로드한 자산은 캐시한다. | 확정 | ADR-013 ~ ADR-015, FR-047 |
| `NFR-032` | 외부 모델 · 라이브러리 라이선스 준수 | 채택하는 모델 · 라이브러리(`@aiif/docscan` Apache-2.0, `PaddlePaddle/UVDoc_onnx` Apache-2.0 등)의 라이선스를 확인해 문서에 기록하고, 상용 앱의 상표 · 코드 · 디자인은 복제하지 않는다. | 확정 | ADR-013 ~ ADR-015, NFR-026 |

## 4. 문서 · 작업 규칙

| ID | 요구사항 | 내용 | 상태 | 근거 |
| --- | --- | --- | --- | --- |
| `NFR-014` | 문서 구조 | `README.md`에는 프로젝트 소개만 두고, 구조 · 설정 · ADR은 `.docs/architecture.md`, 종류별 명세는 `.docs/spec/<종류>/`(`database/erd.md`, `api/`, `auth/`), 요구사항은 `.docs/requirements/`에 둔다. | 확정 | 12-28 09:02 대화 |
| `NFR-015` | ERD 작성 규칙 | ERD는 Mermaid `erDiagram`으로 쓰고 테이블마다 데이터형 · 컬럼명 · 키 · Description을 표기한다. 가독성을 위해 공통 감사 컬럼 6종은 다이어그램에서 생략하고 인덱스 등 꼭 필요한 컬럼(`PROCESSING_LOGS.INPUT_DT`)만 선택적으로 표기하며, 전체 명세는 테이블별 상세 표로 둔다. | 확정 | 12-28 09:02 · 19:46 대화, ERD |
| `NFR-016` | 설계 결정 기록 | 제품 · 아키텍처 결정은 `.docs/architecture.md`에 ADR(이유 · 제약 · 검토 대안 포함)로 남긴다. | 확정 | architecture 1장 |
| `NFR-017` | AGENTS.md 작업 규칙 | 두 저장소(`pdf-ocr-studio`, `springboot-react-starter`) 루트에 동일한 `AGENTS.md`를 둔다(보내주신 샘플 원문 그대로). | 확정 | 12-28 19:46 대화 |
| `NFR-018` | superpowers 스킬 | `obra/superpowers` 스킬을 개발에 적용하길 원하나, 핵심 정리본(`.docs/workflow.md`)으로 둘지 원문 그대로 배치할지 미결정이다. | 후속 결정 | 12-28 15:24 · 15:27 대화 |

## 5. 인프라 · 배포 · 운영

| ID | 요구사항 | 내용 | 상태 | 근거 |
| --- | --- | --- | --- | --- |
| `NFR-019` | 호스팅 | Oracle Cloud Always Free Ampere A1.Flex(ARM64, 최대 4 OCPU / 24GB RAM) 1대 VM + Podman Compose(앱 단일 `bootJar` + MariaDB/MySQL + Caddy)로 운영한다. | 확정 | 12-28 18:15 대화, ADR-011 |
| `NFR-020` | 리전 | 서울 · 춘천 고정이 아니라 ARM 재고가 잘 잡히는 도쿄 · 오사카 또는 미국 서부를 우선한다(홈 리전은 평생 변경 불가, 글로벌 · 다국어 지향이라 서울 고집 불필요). | 확정 | 12-28 18:14 대화, ADR-011 |
| `NFR-021` | HTTPS · 방화벽 | Caddy로 Let's Encrypt 인증서를 자동 발급 · 갱신하고, 80 · 443만 공개(22는 관리 IP 제한 권장, 8080 · 3306은 비공개)한다. | 확정 | ADR-011 |
| `NFR-022` | 운영 DB 설정 | 운영(`prod`) 프로필은 MariaDB/MySQL, `ddl-auto: validate`, DB 포트는 Compose 내부 네트워크 전용으로 호스트에 노출하지 않는다. | 확정 | architecture 5장, ADR-011 |
| `NFR-023` | CI/CD | `main` push · `workflow_dispatch` → GitHub Actions `ubuntu-24.04-arm` → GHCR(`ghcr.io/joseph-rai/pdf-ocr-studio`, `linux/arm64`, `sha-<short>` + `latest`) → SSH(`appleboy/ssh-action`) → `podman compose up -d` → 헬스체크, 실패 시 이전 sha 태그로 롤백. | 확정 | ADR-012 |
| `NFR-024` | 시크릿 주입 | `GOOGLE_CLIENT_SECRET` · DB 비밀번호 등 서버 시크릿은 VM `.env`로만 주입하고 이미지에 굽지 않는다. GitHub Actions Secrets에는 SSH 접속 정보만, 프론트 공개 값(`VITE_GA_MEASUREMENT_ID` 등)은 Actions Variables로 둔다. | 확정 | ADR-004, ADR-012 |
| `NFR-025` | 비용 · 예산 | 상시 무료($0) 운영을 목표로 한다. 유휴 회수 방지를 위해 PAYG로 전환하더라도 Always Free 한도 안에서만 쓰고 **예산 알림을 먼저 설정**한다. | 확정 | ADR-011 |
| `NFR-026` | 법적 · 경쟁 | 무료 대체 서비스 공개는 정당한 경쟁이다. 경쟁사 상표 · 코드 · 디자인 복제는 하지 않고 라이선스 · API 약관을 준수한다. | 확정 | 12-28 15:41 대화 |
| `NFR-027` | 구현 시 추가 산출물 · 패키지명 | `.github/workflows/deploy.yml`, `Dockerfile`(arm64), `compose.yaml`, `Caddyfile`, Actuator 헬스체크, 패키지 · 아티팩트명 정리(`com.example.starter` → `com.example.pdfocrstudio`, `springboot-react-starter-backend` → `pdf-ocr-studio-backend`)은 구현 시 추가한다. | 후속 결정 | architecture 9-2 |
| `NFR-028` | 도메인 소유 확인 | `oxstone.com`(만료 `2027-08-23`, Azure DNS 네임서버)이 사용자 본인 계정 소유인지 확인 전이다. 본인 소유면 `pdf.oxstone.com`, 아니면 대체 도메인을 찾는다. | 확인 필요 | 12-28 15:44 대화, ADR-011 |
