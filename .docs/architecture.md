# 아키텍처 · 설계 결정

`pdf-ocr-studio`의 프로젝트 구조 · 설정 · 아키텍처와 제품 설계 결정(ADR)을 모두 담는다. `README.md`에는 프로젝트 소개만 두고, 원래 `springboot-react-starter` README에 있던 상세 구조·설정·설명은 전부 이 문서로 옮겼다.

> 출발점: `springboot-react-starter`(Spring Boot 4.2.1 · React 19.3 · Vite `outDir → static` 직결) 골격을 그대로 복사해 시작했다. 패키지(`com.example.starter`)와 Gradle 아티팩트명(`springboot-react-starter-backend`)은 아직 스타터 이름을 쓰고 있다 — 도메인 구현을 시작할 때 `com.example.pdfocrstudio` 등으로 일괄 변경한다(로드맵 참고).

---

## 현재 한눈에 (2026-12-31 · `03caf44`)

> 이 문서 전체의 기준은 `origin/main` **`03caf44`** 다. 아래는 지금 코드에 있는 구조를 한 장으로 줄인 요약이다.

### 핵심 파일 트리

```
frontend/src/
├── workers/onnxWorker.ts          전용 ES module Worker — DocAligner · UVDoc · LaMa 세션 초기화 · 추론 · 전처리/후처리(단일 큐)
├── store/
│   ├── usePdfWorkflowStore.ts     워크플로 전역 상태(Zustand · 메모리 전용) · WorkflowFile(originalFile / baseFile / file)
│   └── useScanQueueStore.ts       일괄 스캔 보정 큐(순차) · DEFAULT_SCAN_QUEUE_OPTIONS
├── components/
│   ├── ui/                        AppHeader · Button · IconButton · Logo · MobileActionBar · SegmentedControl · StepIndicator
│   └── workflow/
│       ├── ModeStep · UploadStep · OcrStep · MergeStep · CompleteStep     5단계 화면
│       ├── ScanCameraModal · ScanEnhanceModal · FloatingSelectionBar · StickyActionBar · PdfPreview · 스피너 · ModelProgressBar
│       ├── upload/                ImageGrid · ImageTile · ImageZoomModal · SortControls · ThumbnailHoverPreview · useFileSort · useGridMultiDrag
│       ├── scan/                  FingerProgressBanner · ScanControlPanel · ScanPreviewCanvas
│       └── ocr/                   OcrSettingsBar · OcrTaskGrid · OcrRetryPicker
├── utils/
│   ├── PDF · 텍스트 인식          pdfEngine · pdfToImages · pdfjs · ocr · taskQueue · ocrError
│   ├── 스캔 보정                  docScan · cameraScan · docAligner · cornerSmoother · fingerMask · lamaInpaint · uvdoc · inpaintProjection · ortMutex
│   ├── 온디바이스 AI 실행         onnxModels · onnxMath · onnxWorkerClient · onnxWorkerProtocol · modelLoader · modelProgressCopy
│   └── 공통                       alerts(SweetAlert2) · zip · download · format · imageFiles · cn
├── routes/                        AppRoutes(/, /upload, /ocr, /merge, /complete) · WorkflowLayout
├── hooks/ · i18n/ · assets/ · api/ · layouts/ · pages/
backend/src/main/java/com/example/starter/
├── config/                        WebConfig · WebDevConfig · SpaRoutingInterceptor · MultiDataSourceConfig · JpaAuditConfig · SwaggerConfig
├── domain/auth/ · domain/sample/  스타터 골격(데모 세션 · 예제)
└── common/                        BaseEntity(감사 컬럼 6종 · Soft Delete) · ApiResponse · 예외 처리
```

### 데이터 흐름

```
[파일 첨부 / 카메라 촬영]
   │  파일 첨부 = 원본 그대로 · 카메라 촬영 = 촬영 순간 사각 크롭한 A4 컬러 스캔본(croppedSource)
   ▼
originalFile ──▶ ① 곡면 펴기(UVDoc · ON일 때만, 정규화 전) ──▶ ② 기울기 보정 4점 크롭 / A4 2400px 정규화(DocAligner → 실패 시 0KB)
   ──▶ ③ 손가락 지우기(0KB 테두리 피부톤 마스크 → LaMa 패치 인페인팅 · 지운 영역은 H⁻¹ 역투영으로 작업용 원본에 덮어씀)
   ──▶ ④ 그림자 제거 ──▶ ⑤ 스캔 필터(원본 · 컬러 · 그레이 · 흑백) ──▶ A4 full-bleed(긴 변 2400px)
   ▼
baseFile(1층 컬러본 + lastScanOptions) ──▶ file(최종본 · 타일 / 미리보기 / 내보내기)
   ▼
(Image → PDF) OcrStep: Google Cloud Vision DOCUMENT_TEXT_DETECTION (BYOK · 브라우저 직접 호출 · 최대 5 병렬 · 30초 타임아웃)
   ▼
MergeStep: pdf-lib(+fontkit · NotoSansKR 서브셋) → CompleteStep 다운로드 / ZIP
(Image → PDF 는 5단계, PDF → Image 는 텍스트 인식 없이 4단계 — /ocr 를 건너뛰고 /merge)
```

### 기본값 표 (`DEFAULT_SCAN_QUEUE_OPTIONS` · `DEFAULT_BATCH_ENHANCE_CHOICE` 공통 · 2026-12-31)

| 항목 | 기본값 | 비고 |
| --- | --- | --- |
| 기울기 보정(테두리 자르기) | **ON** | 4모서리 크롭 + A4 정규화. `croppedSource` + `useUvdoc=false`면 재크롭 없이 A4만 |
| 곡면 펴기 | **OFF** | 켤 때만 UVDoc 31.7MB CDN 다운로드 |
| 손가락 자동 제거 | **ON** | 마스크 0px인 장은 LaMa 요청 · 추론 0건 |
| 그림자 제거 | **ON** | |
| 스캔 필터 | **컬러 (추천)** | 원본 · 컬러 · 그레이 · 흑백 |
| 카메라 자동 촬영 | OFF | 2초 안정(`holdMs` 2000) + 1.5초 쿨다운 + 재장전 게이트 |
| 카메라 프리뷰 | 1280×720 (ideal) | 촬영은 `ImageCapture.takePhoto()` 우선(기기 최대 해상도) · 미지원 · 실패 시 `<video>` 폴백 |
| 저조도 재시도 | `allowLowLightRetry: true` | 프리뷰 · 정지 촬영 · 보정 모달 모두 기본 true |
| 텍스트 인식 동시성 · 타임아웃 | 5 병렬 · 30초 | `OCR_MAX_CONCURRENCY` · `OCR_REQUEST_TIMEOUT_MS` |
| 저장 | 메모리 전용 | `persist` 미사용 · API 키는 브라우저 세션 메모리 · 파일은 서버 미전송 |

현재 구현된 화면은 `/`(작업 선택) · `/upload`(파일 첨부) · `/ocr`(텍스트 인식) · `/merge`(변환 설정) · `/complete`(완료) 다섯 라우트이며, **Image → PDF**(5단계)와 **PDF → Image**(4단계) 두 워크플로를 제공한다. PDF 분할 · 회전 등 나머지 변환은 로드맵(9-1)이다.

### Worker 메시지 흐름 (`workers/onnxWorker.ts` ↔ `utils/onnxWorkerClient.ts`)

```
메인 스레드 onnxWorkerClient                                  전용 Worker onnxWorker
  request  { type: 'load' | 'run-lama' | 'run-uvdoc' | 'run-docaligner', id, ... } ──▶ 단일 promise 큐에 넣고 직렬 실행
    · load          : { model: 'docaligner' | 'uvdoc' | 'lama' }                ├─ Cache API(pdf-ocr-models-v1) 확인
    · run-lama      : rgba · mask (Transferable)                                 ├─ 없으면 CDN 다운로드 + SHA-256 검증
    · run-uvdoc     : rgba (Transferable)                                        ├─ InferenceSession.create (RAM 세션 보관)
    · run-docaligner: rgba (Transferable) · allowLowLightRetry                   └─ 추론 → 결과
  ◀──  progress { type: 'progress', id, progress: { phase, percent, loadedBytes, totalBytes, ... } }
  ◀──  result   { type: 'result', id, ok: true, value } | { type: 'result', id, ok: false, error: { name, message } }
  cancel   { type: 'cancel', id } ──▶ 큐를 거치지 않고 진행 중 다운로드 즉시 중단(AbortError)
  phase: checking → downloading(첫 다운로드) → verifying → caching → initializing(RAM 세션 컴파일) → running → ready
  대용량 버퍼(RGBA · 마스크)는 Transferable(ArrayBuffer)로 소유권만 이동
  응답 타임아웃: 로드 15분 · LaMa 20분 · UVDoc 5분 · DocAligner 2분 → Worker 종료
  Worker 미지원 · 생성 실패 · 타임아웃 → OnnxWorkerFallbackError → 기존 메인 스레드 경로(같은 onnxMath.ts)로 조용히 폴백
```

---

## 0. 제품 개요와 범위

- **목표**: 유료 PDF 변환·OCR 도구의 대체 — **무료 PDF 변환 · 이미지 내보내기 + BYOK AI OCR 웹앱**
- **1차 MVP 범위**: 3단계 로드맵(9-1) — ① PDF ↔ 이미지 · 병합 · 분할 · 회전 · 페이지 삭제 → ② Google Cloud Vision BYOK OCR + 텍스트 위치 오버레이 → ③ **Searchable PDF** 생성 · Drive 동기화. **Word ↔ PDF 변환은 후순위 보류**(ADR-008)
- **범위 밖**: **Word → PDF / PDF → Word 문서 변환** — 1차 MVP 제외(ADR-008). **카메라 스캔(실시간 문서 가이드 카메라, FR-050)** 과 **선택형 온디바이스 스캔 보정(기울기 펴기 · 그림자 제거 · 곡면 펴기)과 손가락 지우기**는 1차 MVP에 포함해 이미 구현돼 있다(ADR-013 ~ ADR-016, FR-045 ~ FR-050) — `/upload`의 `카메라 스캔`(2026-12-29 실시간 가이드 카메라 → 2026-12-30 경량 AI 테두리 감지 · EMA 스무딩 · 자동 촬영 → 2026-12-31 720p 프리뷰 · `takePhoto()` 고화질 촬영 · 2초 자동 촬영)
- **DAU 집계**: **Google Analytics 4 (GA4)** 이벤트 기반. 서버는 별도 집계 테이블을 두지 않는다.
- **호스팅 구조**: **Oracle Cloud Always Free (Ampere A1.Flex ARM64) 단일 VM + Podman Compose + Caddy** — ADR-011. CI/CD는 GitHub Actions → GHCR → SSH 자동 배포(ADR-012), 운영 요청 흐름은 3-3 참고
- **PWA 적용 여부**: 기능 구현 이후 결정 (ADR-007)

### 0-1. 사용자 여정 — 로그인 없이 핵심 기능, 로그인하면 동기화

| 구분 | 로그인 | 사용할 수 있는 것 |
| --- | --- | --- |
| 기본 사용자 | **불필요 (무로그인 즉시 사용)** | 이미지 → PDF(병합), PDF → 이미지, 카메라 스캔 · 스캔 보정, BYOK 텍스트 인식(Searchable PDF) — PDF 분할 · 회전은 로드맵 |
| 로그인 사용자 (선택) | Google OAuth 1회 | 위 기능 전부 + Google Drive 기기 간 동기화(`drive.file`), Drive 동기화 시 작업 이력(`PROCESSING_LOGS` — Drive 연동 활성 시에만 기록), 변환 · OCR 프리셋(`USER_PRESETS`) |

- 기본 사용은 가볍게, 로그인은 기기 간 동기화·개인 설정을 위한 선택 기능으로 동작하는 구조다.
- 로그인하지 않은 작업과 Google Drive 연동을 활성화하지 않은 로그인 사용자의 작업은 GA4 이벤트로만 집계하고 서버 DB에는 남기지 않는다. `PROCESSING_LOGS`는 **Google Drive 연동(`DRIVE_SYNC_ENABLED = 'Y'`)을 활성화한 사용자가 Drive에 동기화한 작업만** 기록한다.

---

## 1. 제품 설계 결정 (ADR 요약)

| ID | 결정 | 핵심 이유 | 주요 제약 · 결과 |
| --- | --- | --- | --- |
| ADR-001 | 기본 변환 · 내보내기 · BYOK OCR은 **무로그인 즉시 사용**, 로그인은 선택 | 유료 도구 대체재의 진입 장벽은 로그인 창이다. 로그인 없이 전부 동작해야 이탈하지 않는다 | 무로그인 작업 · Drive 미연동 작업 이력은 서버에 남지 않음(GA4로만 집계). `PROCESSING_LOGS`는 Drive 연동 활성 시에만 기록 |
| ADR-002 | 로그인은 **Google OAuth 단일** · **서버 세션 Cookie**(`JSESSIONID`, HttpOnly) | Drive 동기화가 로그인의 목적이므로 Google 계정 하나면 충분하다. 세션 Cookie는 토큰을 브라우저 JS에 노출하지 않는다 | 다른 소셜 · 자체 이메일 로그인은 도입하지 않음. `OAUTH_ACCOUNTS`로 확장 여지는 열어 둠 |
| ADR-003 | **BYOK API 키는 서버 · DB · KMS · Secret Manager에 저장하지 않음.** 기본은 브라우저 메모리/`sessionStorage`, 기기 간 동기화는 본인 Drive `drive.appdata` + **선택적 PIN E2EE**(Web Crypto AES-GCM) | 서버가 뚫려도 사용자 API 키가 아예 없다. KMS · Secret Manager는 비용도 붙고 "내 클라우드에 남의 유료 키가 모이는" 책임 구조가 서버 DB 저장과 같다 | PIN을 잊으면 키는 복구 불가(API 키 재발급으로 해결). 평문 동기화는 사용자가 PIN을 설정하지 않은 경우에만 |
| ADR-004 | **개발자 GCP 프로젝트에서 Drive API를 1회만 활성화**. 일반 사용자는 API 활성화 없이 "로그인 → 권한 허용" 한 번으로 연동 | OAuth 클라이언트 · API 할당량 · 동의 화면은 개발자 프로젝트에 속하므로 사용자 쪽 설정이 0이다 | 스코프는 비민감(non-sensitive) 2종(`drive.file`, `drive.appdata`)만 사용. 개발 중 Testing 상태의 테스트 사용자(최대 100명) 승인은 7일 후 만료된다 |
| ADR-005 | 모든 테이블에 **공통 감사 컬럼 6종** + **Soft Delete(`DEL_YN` `'N'`/`'Y'`, 물리 삭제 없음)** | 사내 시스템과 같은 감사 추적 · 복구 가능성. Hibernate `@SQLRestriction`/`@SQLDelete`로 일관되게 강제 | UK 컬럼과 Soft Delete가 충돌하는 재가입 · 재연결은 삭제 행 복원으로 처리(4-2 · ERD 문서 참고) |
| ADR-006 | **서버 DB에 파일 원문 · 추출 텍스트 · API 키를 저장하지 않는다.** 서버 DB는 `USERS`, `OAUTH_ACCOUNTS`, `USER_PRESETS`, `PROCESSING_LOGS` 4개 테이블뿐 | 개인정보 · 유료 키 유출 시 영향 범위를 최소화한다 | 파일 동기화는 Google Drive(`drive.file`)에만. `PROCESSING_LOGS`는 Google Drive 연동 활성(`DRIVE_SYNC_ENABLED = 'Y'`) 시 Drive에 동기화한 작업의 메타데이터만 |
| ADR-007 | DAU는 **GA4**로 집계. 호스팅은 후속 결정(→ ADR-011에서 확정), PWA 여부는 후속 결정 | 별도 분석 저장소·테이블을 만들지 않는다 | GA4 스크립트 · 측정 ID는 프론트 환경 변수로 주입 |
| ADR-008 | **Word ↔ PDF 문서 변환은 1차 MVP에서 제외(후순위 보류)** | 브라우저 JS만으로는 표 · 폰트 · 줄바꿈이 깨져 상용 PDF 도구 수준의 품질이 나오지 않는다. 1차 MVP는 이미지 · PDF 변환과 Searchable PDF OCR에 집중한다 | 향후 Word → PDF는 백엔드 **LibreOffice Headless**, PDF → Word는 AI/레이아웃 파서 기반 재구성으로 별도 검토 |
| ADR-009 | OCR 결과물은 **Searchable PDF**(원본 이미지 + Bounding Box 투명 텍스트 레이어)를 기본 목표로 고정. 엔진은 **Google Cloud Vision API `DOCUMENT_TEXT_DETECTION`** | `page → block → paragraph → word → symbol` 단위 정확한 Bounding Box를 주고, **브라우저 CORS 직접 호출**이 가능해 파일 원문 · 사용자 API 키가 백엔드 서버를 전혀 통과하지 않는다(ADR-006). 월 1,000페이지(유닛) 무료, 초과 시 1,000유닛당 $1.50 | 일반 LLM(GPT/Gemini 프롬프트 OCR)은 픽셀 좌표 정확도가 떨어져 기본 엔진에서 제외(표 · 마크다운 요약 보조 옵션으로만 검토). 사용자 GCP 결제 계정 · Vision API 활성화 · API 키 발급 필요(BYOK 온보딩 안내) |
| ADR-010 | 프론트 PDF 처리는 **`pdfjs-dist`(읽기 · 렌더링) + `pdf-lib`(생성 · 편집)** 2종으로 고정. 한글 텍스트 임베딩은 **`@pdf-lib/fontkit` + `NotoSansKR` 서브셋/지연 로딩(`lazy import`)** | 읽기(PDF.js)와 쓰기(pdf-lib)의 역할이 겹치지 않고 둘 다 브라우저 100% 로컬 처리라 무로그인 즉시 사용(ADR-001) · 서버 무저장(ADR-006)에 맞다 | 한글 폰트를 번들에 그대로 넣으면 수 MB이므로 서브셋 폰트 또는 lazy import로 초기 번들 크기를 늘리지 않는다 |
| ADR-011 | 호스팅은 **Oracle Cloud Always Free — Ampere A1.Flex(ARM64, 최대 4 OCPU / 24GB RAM) 1대 VM**에 **Podman Compose**로 앱(단일 `bootJar`) + DB(MariaDB/MySQL) + 리버스 프록시 **Caddy**(Let's Encrypt HTTPS 자동 발급 · 갱신) 통합 운영 | 상시 무료 VM 중 Spring Boot + DB를 함께 올릴 사양이 사실상 유일하다. PDF · 이미지 변환이 브라우저 로컬 처리라 서버는 메타데이터 · 정적 자산만 서빙해 서울 리전을 고집할 이유가 없다 | 홈 리전은 평생 변경 불가 → ARM 재고가 잘 잡히는 도쿄 · 오사카 또는 미국 서부(산호세 · 피닉스) 우선. 유휴 회수 방지로 PAYG 전환 시 **예산 알림 필수**(무료 한도 내 $0). 도메인 · DNS는 추후 연결 |
| ADR-012 | CI/CD는 **GitHub Actions `ubuntu-24.04-arm` 네이티브 ARM64 러너 → GHCR(`ghcr.io/joseph-rai/pdf-ocr-studio`, `linux/arm64`) → SSH(`appleboy/ssh-action`) → `podman compose up -d`** | Public 저장소는 Actions · ARM 러너 · GHCR이 무료다. VM에서 직접 빌드하지 않고 네이티브 ARM 러너에서 이미지를 구워 내려받으므로 QEMU 에뮬레이션 없이 빠르고 VM 부하가 없다 | `main` push · `workflow_dispatch` 트리거. Secrets(`ORACLE_HOST` · `ORACLE_USER` · `ORACLE_SSH_KEY` · `ORACLE_PORT`) 등록 필요. 워크플로 · Dockerfile · compose 파일은 아직 미생성(구현 시 추가) |
| ADR-013 | **선택형 온디바이스 스캔 보정** — 문서 4모서리 자동 감지 → 원근 보정(기울기 펴기) → 배경 나눗셈 기반 **그림자 제거** → 컬러/그레이/흑백 필터. `@aiif/docscan`(Apache-2.0 · DocAligner `lcnet100` + OpenCV.js 번들) + 경량 OpenCV.js(`chaxus/leaf` 참고) — 설계 검토 때의 후보 조합. **구현은 자체 코드로 정착(2026-12-31)**: `utils/docAligner.ts` 가 `kittypdf/DocAligner-ONNX` `lcnet100`(**4,767,987 B · 4.8MB**)를 직접 로드하고, 그림자 제거 · 필터는 OpenCV.js 없이 `utils/docScan.ts` Canvas 연산, 손가락 마스크는 0KB 테두리 피부톤 휴리스틱이다(`@aiif/docscan` · OpenCV.js 패키지는 미사용) | 사용자가 옵션을 **명시적으로 활성화할 때만** 모델 · WASM을 내려받아 **기본 번들 영향 0KB**. **모든 ONNX 모델 · WASM은 앱 정적 번들 · 서버에 포함하지 않고 외부 CDN(커밋 고정 Hugging Face URL · jsDelivr 버전 고정 WASM)에서 직접 다운로드**하고 SHA-256 무결성 검증 · 실패 시 0KB 폴백. 다운로드 중 `모델 준비 중… (NN% · XX / XX MB)` 진행률 바 + 취소 UI(`ReadableStream` 스트리밍 카운트), Cache API / IndexedDB 영구 캐시 완료 후 즉시 실행. Web Worker + `onnxruntime-web`(WebGPU 우선 · WASM 폴백), 100% 브라우저 온디바이스(서버 업로드 없음) | 4점 평면 호모그래피 기준이라 곡면 펴기는 별도 모델로 보완한다(ADR-015, FR-049). **보정 옵션은 한 벌로 통일(2026-12-30)** — `기울기 보정 (테두리 자르기)` · `곡면 펴기` · `손가락 자동 제거` · `그림자 제거` 4종 + 스캔 필터 4종(원본 · 컬러 · 그레이 · 흑백)을 `⚙ 스캔 설정` · `보정하기` · 개별 보정 모달이 **같은 기본값**(기울기 ON · 곡면 OFF · 손가락 ON · 그림자 ON · 컬러(추천) — 2026-12-31 손가락 자동 제거 기본 ON)과 **같은 함수**(`normalizeToA4` · `warpPerspective` · `detectDocumentCornersSmart` · `detectEdgeSkinMask` · `inpaintMask` · `applyScanFilter`)로 적용해, 같은 입력 · 같은 옵션이면 세 곳의 결과가 픽셀 단위로 같다(실측 일괄 ↔ 개별 `maxAbsDiff = 0`). 기울기 보정 OFF는 크롭 없이 `normalizeToA4` 만 한다. **2층 캐시 · 2400px A4(2026-12-30)** — `WorkflowFile` 은 `originalFile`(최초 원본) · `baseFile`(기울기 · 곡면 · 손가락 지우기까지 끝난 필터 · 그림자 전 컬러본) · `file`(최종본) + `lastScanOptions` 스냅샷을 둔다. 보정 모달을 다시 열면 `baseFile` + 스냅샷으로 즉시 열어 초기 화면이 타일의 `file` 과 일치하고(재추론 0회), 필터 · 그림자 제거만 바꾸면 `baseFile` 에 필터만 다시 입힌다. 기울기 · 곡면을 직접 바꿀 때만 `originalFile` 에서 다시 계산하고, `원본 되돌리기`(개별 · 일괄)는 `baseFile` · 스냅샷을 초기화한다. 기하 보정 결과 A4 정규화 캔버스는 긴 변 **2400px**(약 200 DPI · 세로 1697×2400 · 가로 2400×1697)다. **여백 없이 꽉 채우기(full-bleed fill, 2026-12-30 실기기 피드백)** — 예전에는 보정 결과를 종횡비 유지(contain)로 흰 배경 `#FFFFFF` A4 캔버스 중앙에 배치해 위아래/양옆 흰 띠가 생기고 종이가 눌려 보였다. 지금은 `warpPerspective` 가 문서 네 모서리를 A4 캔버스 네 꼭짓점 `(0,0)~(W-1,H-1)`에 직접 호모그래피 매핑(중간 캔버스 0 · 1회 리샘플)하고 `normalizeToA4` 도 `drawImage(source, 0, 0, W, H)` 로 캔버스 전체를 채운다 — 출력 크기는 세로 `1697×2400` · 가로 `2400×1697` 그대로이고 가장자리 5px 띠 `#FFFFFF` 0%다. 실측: 곡면 책 실사진 4점 보정에서 수정 전 상·하 흰 띠 9.63% → 수정 후 상·하·좌·우 0% · 3:4(2.33%) · 9:16(10.61%) · 4:3(3.38%) 합성 문서 모두 0% · 카메라 촬영 크롭(`cropCameraCaptureToA4`)도 0% |
| ADR-014 | **손가락 지우기 — 2단계 파이프라인**: ① 자동 초안 마스크 — 1차 **테두리 피부톤 휴리스틱(0KB)**(바깥 10~15% 밴드 · 외곽 변에 닿은 연결 영역 · YCbCr+HSV + 종이 배경색 대비) + 보조/대체 **MediaPipe Hand Landmarker**(수 MB, CDN 지연 로딩) + 사용자 브러시 보정(추가/빼기) → ② 인페인팅(경량 `OpenCV.js inpaint()` / 고화질 지연 로딩 **LaMa ONNX** 수십 MB+) | 인페인팅 모델 혼자서는 손가락이 어디 있는지 모르므로 마스크 생성 단계가 반드시 선행되어야 하고, 가장자리 피부톤 휴리스틱은 모델 0KB로 대부분의 사진을 처리한다. 엄지 끝 · 손끝 그림자 · 모션 블러는 자동 감지가 놓칠 수 있어 브러시 보정이 필요하다 | 항상 초안 마스크 미리보기 → 브러시 보정 → 인페인팅 순서. 노란 조명 · 인물 사진 표지 오탐 가능. 모델은 외부 CDN 전용 + `모델 준비 중… (NN% · XX / XX MB)` + 취소(ADR-013 동일 원칙). 생성형 이미지 편집 API는 비용(1K 장당 $0.0336 · 1,000장 $33.6, Paid 전용)과 문서 숫자 · 한글 왜곡(환각) 위험으로 메인 엔진에서 제외(참고 ADR로만 기록). 구 `gemini-2.5-flash-image`는 2027-03-15 종료 예정이라 배제. 삼성 갤럭시 AI 객체 지우기/생성형 편집은 외부 공개 API가 없어 연동 불가. **인페인팅 품질 개선(2026-12-30 · 살색 번짐 제거)** — ① 마스크를 이미지 크기 비례 안전 여백(6~10px)으로 한 번 더 팽창해 손가락 경계의 반투명 살색 후광(anti-aliasing · 그림자 혼합)을 완전히 삼키고, ② 마스크 밖 3~28px 근접 링에서 **피부톤 · 따뜻한 색 · 극단적으로 어두운 그림자 픽셀을 샘플링에서 완전히 제외**한 뒤 24px 블록별 **35~85% 휘도 절사 평균**으로 국소 종이색을 추정(샘플 없는 블록은 이웃 블록 확산 보간 · 블록 격자 스무딩 2회 · 양선형 보간)하고, ③ 경계 2~4px 페더링으로 블렌딩한다 — 살색을 마스크 안쪽으로 문지르지 않는다. 실측(곡면 책 + 엄지 합성 사진, 같은 마스크로 이전/현재 알고리즘 비교): **마스크 내부 잔여 살색 67.24% → 0%**, 휘도 표준편차 42.0 → 14.7(얼룩 제거), 평균 휘도 194.3 → 243.1, 마스크 밖 10px 링 살색 4.62% → 0%. **고화질 복원 `LaMa` 패치 크롭 인페인팅(2026-12-30 · `utils/lamaInpaint.ts`)** — `othytenk/lama-int4-int8` `lama_int4_int8_r4.onnx`(Apache-2.0 · 36,931,151 B · SHA-256 `4e3b78a2…9b4aaa1` · 커밋 `b52ebb642126086fe3da1524a3b1d7629ae4c6a9` 고정 URL, `Carve/LaMa-ONNX` fp32 208MB 의 int4/int8 weight-only 양자화)를 CDN 지연 로딩 + Cache API + SHA-256 + `extra: { session: { disable_quant_qdq: '1' } }` 로 실행한다. ⓪ 원본 해상도 기준 **손가락 안전 여백 팽창**(`fingerSafetyRadius` — 긴 변의 2.2% ≈ 2400px에서 **53px** · `dilateMaskBinary`) — 모델 입력 마스크와 최종 합성 마스크 모두 이 팽창 마스크를 쓴다 → ① `mask > 0` bbox → ② 컨텍스트 여백(박스 크기 1.0배 · 최소 96px · 정사각, 문서 경계 클램핑) 패치 크롭 → `512×512`(마스크 0/1 이진화 + 1칸 경계 여유) → ③ `runOrtExclusive` 추론(image `[1,3,512,512]` RGB 0..1 · mask `[1,1,512,512]` 1=지움 · output `[1,3,512,512]` RGB 0..255) → ④ 마스크 영역만 합성(바깥쪽 3px 페더링, 페더링 밖 픽셀 `maxAbsDiff = 0`). 로드 실패 · 오프라인 · 추론 오류 시 0KB `inpaintMask()` 자동 폴백. 실측(Chromium WASM 단일 스레드): 로드 약 9.5~10.2초 · 추론 약 16.9~17.9초/장 · 마스크 내부 잔여 살색 85.58% → 0% · 마스크 밖 3px 페더링 제외 `maxAbsDiff = 0` · 표선 연속성 0KB 0.13 → LaMa 1.00. **자동 감지 버그 수정(2026-12-30)** — A4 흰 여백을 '그림자'로 오인해 '외곽 변에 닿음'을 판정하지 못하고 0px 로 조용히 건너뛰던 문제(손가락이 페이지 변에서 8~17px 안쪽에서 끝남)를 **문서 영역(A4 흰 여백 제외) 기준** + **연결 영역 전체(밴드 안쪽까지)** + 문서 변 접촉 허용 오차(긴 변 1%)로 고쳐 카메라 촬영(스캔 설정 손가락 자동 제거) · 일괄 보정에서 실제로 감지 · 복원된다 |
| ADR-015 | **`UVDoc` 온디바이스 곡면 펴기**(선택) — `kittypdf/UVDoc-ONNX` `uvdoc-grid-v1.onnx`(Apache-2.0, **31,682,817 B** · SHA-256 `a3b1cbf9…56979ae6` 고정, `PaddlePaddle/UVDoc_onnx` 그리드 출력 파생)를 `onnxruntime-web` WASM으로 100% 온디바이스 실행. 4점 평면 호모그래피와 달리 **페이지 3D 곡면을 예측해 휘어진 글줄 자체를 편다**. 파이프라인은 **`원본 → UVDoc(원본 그대로 · 정규화 전) → 펴진 결과에서 DocAligner(준비 시 AI · AI 가 문서를 찾지 못하면 0KB 폴백) 4모서리 검출 → 4점 크롭(기울기 보정 ON일 때 · 배경 제거 + A4 정규화) → 손가락 지우기 → 그림자 제거 · 스캔 필터`** (2026-12-30 개편 — UVDoc ON이어도 기울기 보정 토글 · 모서리 다시 맞추기는 활성, 핸들은 곡면을 편 캔버스 위에서 조정) | 4모서리 보정만으로는 해결되지 않는 책 곡면을 별도 유료 API 없이 브라우저에서 처리한다. CDN 전용 + SHA-256 + `모델 준비 중… (NN% · XX / XX MB)` + 취소(ADR-013 동일 원칙). 실측상 `4점 → UVDoc`은 과교정(−6.7px)·좌우 5% 잘림으로 금지, 반대로 `UVDoc 단독`은 글줄은 펴지지만 배경(책상 · 손가락)이 남아 UVDoc 뒤에 4점 크롭을 이어 붙인다(`dewarpWithUvdoc(..., { normalizeA4: false })`) | 실측(2026-12-30, Chromium WASM): 추론 약 0.94~1.0초/장 · 전체 약 1.0~1.1초. 14줄 글줄 최대 y편차 13.98 → 10.36px, 처짐(sagitta) 12.3 → −1.9px. **양면 펼친 책보다 한 페이지씩 촬영했을 때 결과 우수**, 심한 접힘은 부분 보정 수준. 표 · 서식 · 줄노트는 AI 없이 선 편차 기반 **`chaxus/leaf`**(~0.53MB gzipped OpenCV.js)가 30MB 다운로드 없이 더 정확할 수 있다 |
| ADR-016 | **실시간 문서 가이드 카메라 — 구현됨**(2026-12-29 카메라 · 2026-12-30 경량 AI 테두리 감지 · EMA 스무딩 · 자동 촬영) — `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } })` + `<video>` 위 투명 `<canvas>` 오버레이. 150ms마다 저해상도(320px) 프레임을 검출해 **반투명 에메랄드 다각형 + 4코너 포인트**를 그리고, 셔터 촬영은 `ImageCapture.takePhoto()` 고화질 정지 사진 우선(미지원 · 실패 시 `<video>` 프레임 폴백)으로 캡처해 원근 보정 + 그림자 제거 | 촬영 시점에 스캔 영역을 보여 주는 가이드는 `getUserMedia()` 실시간 프리뷰가 필수다. 검출은 경량 AI **`DocAligner` lcnet100**(`kittypdf/DocAligner-ONNX` · Apache-2.0 · 4,767,987 B · SHA-256 `f4117b78…e79594e` · 커밋 고정 URL + Cache API + SHA-256 검증 · WebGPU→WASM 자동 폴백) + 0KB 폴백, **EMA 스무딩(`CornerSmoother`)** · **자동 촬영 토글**(2초 안정 유지 + 1.5초 쿨다운 + 재장전 게이트) | **HTTPS 필수**(`localhost` 제외) · 카메라 권한 허용 팝업. 2026-12-29 실시간 가이드 카메라 · 2026-12-30 DocAligner lcnet100(4.8MB · CDN · Cache API · SHA-256) · EMA 스무딩 · 자동 촬영(2초 안정 · 1.5초 쿨다운 · 재장전)으로 구현. **촬영 순간 사각 스캔 = 기본본(2026-12-30)** — 테두리가 잡힌 촬영(`cornersDetected && corners`)은 그 모서리로 `warpPerspective`(Canvas 연산만 · ORT 추론 0회 · 실측 약 0.7~1.1초)한 **A4 컬러 스캔본**을 만들어 타일의 `originalFile` 로 두고 `WorkflowFile.croppedSource = true` 로 표시한다. 따라서 타일은 추가되는 순간부터 사각 스캔이고, `원본 되돌리기` · `원본` 필터(개별 · 일괄)로도 책상이 함께 찍힌 전체 프레임이 아니라 **사각 컬러 스캔본으로 복원**된다. 이미 사각 스캔된 기본본은 일괄 큐 · 개별 모달이 **다시 자동 감지 · 재크롭하지 않고** 테두리 그대로 A4 만 맞춘다. 단 **곡면 펴기(`useUvdoc`) + 기울기 보정을 함께 켜면** UVDoc 이 이미지를 다시 휘어 놓으므로 펴진 결과(`dewarpedCanvas`)에서 DocAligner 4모서리 검출 → `warpPerspective` 재크롭을 다시 한다(일괄 큐 · 개별 모달 같은 순서 · 픽셀 일치 · 실측 `maxAbsDiff = 0`, 2026-12-31). 곡면 펴기 OFF(기울기 보정만)면 종전대로 전체 프레임 = 무크롭. 테두리를 못 잡은 촬영만 전체 프레임을 그대로 쓴다. 무거운 `UVDoc` · 배경 나눗셈 · `DocAligner` 재추론은 카메라가 열려 있는 동안 돌리지 않아 프리뷰 멈춤은 0 이다. **프리뷰 720p 경량화 + 고화질 촬영(2026-12-31)** — `getUserMedia` 프리뷰는 `width: { ideal: 1280 }, height: { ideal: 720 }`(720p 경량 스트림 · 4K 3840×2160 대비 픽셀 1/9 로 CPU · 렉 대폭 감소 · 기기 지원에 따라 자동 협상), 셔터 시 `ImageCapture.takePhoto()` 로 센서의 실제 고화질 정지 사진(기기 최대 해상도)을 우선 캡처해 결과물 화질 손해는 없고, 미지원(iOS Safari 등) · 실패 시 `<video>` 프레임 캡처로 조용히 자동 폴백한다(감지 루프는 기존 150ms · 320px 저해상도 유지 · 저조도 폴백 재시도도 실시간 · 정지 공통 기본 기준 그대로). **촬영본 비율 · EXIF 정합(2026-12-30 수정)** — `takePhoto()` 촬영본이 프리뷰와 비율(9:16 ↔ 3:4) · 방향이 다르면 프리뷰 정규화 모서리를 그대로 쓰지 않고 `cameraScan.ts` `resolveCaptureCorners` 가 EXIF 방향을 반영해 디코딩한 실제 촬영본에서 `detectDocumentCornersSmart` 로 모서리를 다시 검출하고, 실패 시 `mapPreviewCornersToCapture` 비율 역변환으로 폴백한다(`CapturedScan.previewAspect` · `UploadStep` 촬영 순서 직렬 처리). 개별 보정 모달 `모서리 다시 맞추기` 안에는 `자동 인식`(`detectDocumentCornersSmart`) 버튼 · 모서리 핸들 드래그 중 확대 돋보기(`corner-loupe` · 2.8× · 십자선 + 중심 점 · 상단 Flip · 클램프)를 둔다 |
| ADR-017 | **온디바이스 AI 실행을 전용 Web Worker 로 분리 — "페이지 응답 없음" 제거 (2026-12-31)** — `LaMa` · `UVDoc` · `DocAligner` 세 모델의 Cache API 확인 · CDN 다운로드 · RAM 세션 컴파일(`InferenceSession.create`) · 추론(`session.run`) · 전처리 · 후처리를 `frontend/src/workers/onnxWorker.ts`(Vite ES module worker · `new Worker(new URL('../workers/onnxWorker.ts', import.meta.url), { type: 'module' })`)가 **직렬 실행**한다(Worker 단일 큐 = 기존 `ortMutex.runOrtExclusive` 효과 유지). 메인 스레드는 RGBA · 마스크 버퍼를 **Transferable(`ArrayBuffer`)** 로 넘기고 결과를 `putImageData` 로 붙이기만 한다. `utils/onnxWorkerClient.ts`(Promise RPC `requestId` 매칭 · 진행률 구독 · `AbortSignal` 취소 → `cancel` 메시지 · 응답 타임아웃 시 Worker 종료 후 폴백 · Worker RAM 세션 `ready` · `provider` 미러) · `utils/onnxMath.ts`(두 경로 공용 순수 연산) · `utils/onnxModels.ts`(모델 메타) · `utils/onnxWorkerProtocol.ts`(메시지 · Transferable 타입). **Worker 미지원 · 생성 실패 · 타임아웃이면 기존 메인 스레드 구현으로 조용히 폴백**(같은 계산식 → 결과 픽셀 단위 동일). 진행 phase `checking` → `downloading`(첫 CDN 다운로드 · 캐시 미스) / `initializing`(캐시에서 꺼내거나 다운로드 후 RAM 세션 컴파일) → `running`(실제 추론) → `ready` — 화면 문구는 첫 다운로드 `처음 준비 중… (NN%)` + `다음부턴 훨씬 빨라요` · 캐시 히트 초기화 `지우기 도구 불러오는 중…` / `곡면 펴기 불러오는 중…` · 복원 `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요` 로 구분한다(기술 용어 노출 0건). 빌드는 `vite.config.ts` `worker.format = 'es'` + `worker.plugins: [ortWasmCdnFallback()]` 로 `.wasm` · `.onnx` 미포함. **실측(Chromium headless · 실제 ONNX 3종 · WASM)**: 메인 스레드 rAF 최대 간격 — DocAligner 로드 17.6ms · 추론 16.8~19ms, UVDoc 로드 29.3ms · 추론 19.5ms, LaMa 로드+추론(약 19.8초) 23.3ms · 재추론 21.9ms, 일괄 보정 모델 준비 구간 26.3~47.5ms · 개별 모달 준비 90.8ms · 추론 94ms. 같은 작업을 Worker 없이 메인 스레드에서 실행하면 rAF 최대 간격 **LaMa 20,640ms · 13,994ms · UVDoc 추론 1,162ms · DocAligner 로드 217ms**(하트비트 20,637 · 13,994 · 1,164 · 217ms) — 이 블로킹이 Chrome "페이지 응답 없음" 팝업의 원인이었다. 픽셀 동일성: LaMa 체크섬 `3805204200` · 살색 잔여 0% · 팽창 마스크 밖 `maxAbsDiff = 0` · `disable_quant_qdq: '1'` 유지, UVDoc 체크섬 `1153191208`, DocAligner 모서리 좌표 · 신뢰도 완전 일치 · 저조도 재시도 기본 `true` 유지. 다운로드 중 취소 → 즉시 `AbortError` · 다음 요청 정상 |

### 1-1. ADR-001 · 무로그인 즉시 사용 + 선택형 로그인

- 대부분의 변환(병합 · 분할 · 회전 · PDF → 이미지 · 이미지 → PDF)은 브라우저 로컬 처리(`pdf-lib`, `pdfjs-dist`)로 설계해 서버 왕복 없이 동작할 수 있다.
- 로그인의 역할은 **부가 가치**다: (1) Google Drive `drive.file`로 결과물 · 작업 공간을 기기 간 동기화, (2) Google Drive 연동을 활성화하고 Drive에 동기화한 작업의 메타 이력(`PROCESSING_LOGS`), (3) 자주 쓰는 변환 · OCR 설정 프리셋(`USER_PRESETS`).
- 그래서 로그인 화면은 "강제 관문"이 아니라 "동기화를 켤 때 거치는 선택지"로 둔다.

### 1-2. ADR-002 · 왜 Google OAuth 단일인가

- 로그인의 실질적 목적이 **Google Drive 동기화**이므로, 제공자를 여러 개 두면 "어느 드라이브에 저장되는가"라는 복잡성만 늘어난다. Google 하나로 고정한다.
- **스코프 최소화**:
  | 스코프 | 용도 | Google 분류 |
  | --- | --- | --- |
  | `openid`, `email`, `profile` | 기본 프로필 · 이메일(회원 식별) | 기본(비민감) |
  | `https://www.googleapis.com/auth/drive.file` | 앱이 만들었거나 사용자가 앱으로 연 파일만 접근 — 결과물 · 작업 파일 동기화 | **비민감(non-sensitive)** |
  | `https://www.googleapis.com/auth/drive.appdata` | 앱 전용 숨김 폴더 — BYOK 키 · 기기 설정 동기화 | **비민감(non-sensitive)** |

  두 Drive 스코프는 Google이 비민감 스코프로 분류하므로 restricted-scope 보안 평가 대상이 아니고, 이 스코프만 쓰면 공개 배포 시에도 앱 검증은 의무가 아니다(동의 화면에 앱 이름 · 로고를 표시하려면 가벼운 브랜드 검증만 별도). 전체 Drive(`drive`) · 읽기 전용 전체(`drive.readonly`) 같은 restricted 스코프는 **요청하지 않는다**.
- **서버 세션 Cookie 방식**:
  - OAuth 인가 코드 교환(Authorization Code Flow)은 서버가 수행하고, 브라우저에는 `JSESSIONID`(HttpOnly · Secure · SameSite=Lax)만 내려준다. Google 액세스 토큰은 브라우저 JS에 노출하지 않는다.
  - 프론트엔드는 `GET /api/v1/auth/me`로 로그인 상태를 확인하고, 미인증이면 로그인 버튼만 노출한다(무로그인 기본 기능은 막지 않는다).
  - 세션 저장소는 초기에는 서버 메모리(HttpSession) — 멀티 인스턴스로 확장할 때 **Spring Session JDBC**(`SPRING_SESSION`, `SPRING_SESSION_ATTRIBUTES`)로 전환한다. ERD 문서 하단 참고 섹션 참조.
- **확장 여지**: 제공자 컬럼(`PROVIDER`)과 `(PROVIDER, PROVIDER_USER_ID)` UK를 두어 나중에 다른 OAuth 제공자를 붙일 수 있다. 현재 허용 값은 `GOOGLE` 뿐이다.
- **로그인 계정과 연동 계정의 분리**: `USERS`(서비스 회원)와 `OAUTH_ACCOUNTS`(Google 연동 정보 · Drive 동기화 설정 · 부여된 스코프)를 나눈다. Google 연동을 해제해도 `USERS` 행은 Soft Delete 규칙 안에서 보존된다.

### 1-3. ADR-003 · BYOK API 키 — 왜 서버 · KMS가 아니라 `drive.appdata` + PIN E2EE인가

**결론**: BYOK API 키(Google Cloud Vision · OpenAI · Gemini 등 사용자 자신의 유료 API 키)는 **어떤 경우에도 서버 DB · Google Cloud KMS · Secret Manager에 저장하지 않는다.** 기본은 브라우저 메모리(탭을 닫으면 소멸), 원하면 `sessionStorage`, 기기 간 동기화를 원하면 **사용자 본인의 Google Drive 숨김 폴더(`drive.appdata`)** 에 저장하는데, **선택적 PIN(패스프레이즈) 기반 Web Crypto AES-GCM E2EE**를 기본 권장으로 한다.

**검토한 대안과 기각 이유**

| 대안 | 판단 | 이유 |
| --- | --- | --- |
| 서버 DB에 저장(암호화 포함) | ❌ 기각 | 서버가 뚫리면 사용자들의 유료 API 키가 한꺼번에 노출된다. "키는 서버에 저장하지 않는다"는 원칙 자체를 무너뜨린다 |
| Google Cloud **KMS**에 `user-id: key` 저장 | ❌ 기각 | KMS는 값을 보관하는 저장소가 아니라 **암 · 복호화 연산만 해 주는 서비스**다. 실제 키를 넣으려면 **Secret Manager** 같은 저장소가 따로 필요하고, 시크릿 개수(≈ 사용자 수)만큼 과금이 붙는다. 무엇보다 **개발자 클라우드 계정에 남의 유료 키가 모이는 책임 구조**가 서버 DB 저장과 똑같다 |
| 프론트 코드에 박힌 **앱 고정 키**로 암호화 | ❌ 기각 | 복호화 키가 프론트 번들에 그대로 노출되어 암호화 효과가 사실상 없다 |
| 본인 Drive `drive.appdata`에 **평문** 저장 | △ 차선 | 서버 · 개발자 클라우드에는 키가 없다(핵심 이득). 다만 Drive 계정이 침해되면 키가 그대로 보인다. → PIN E2EE를 권장 옵션으로 |
| 본인 Drive `drive.appdata` + **PIN E2EE (채택)** | ✅ 채택 | 서버에도, 개발자 클라우드에도, Google에도 키 평문이 남지 않는다. 다른 기기에서 Google 로그인만 하면 자동으로 불러와지고, 일반 드라이브 목록에는 안 보여 실수로 공유 · 삭제할 일이 적다 |

**채택 방식의 세부 규칙**

1. **기본값(로그인 없음)**: API 키는 브라우저 메모리(또는 `sessionStorage`)에만 둔다. 탭을 닫으면 사라진다. 로컬 영구 저장(`localStorage`)에 평문으로 두지 않는다.
2. **기기 간 동기화(로그인 사용자, 선택)**: `drive.appdata` 앱 숨김 폴더의 단일 JSON(예: `pdf-ocr-studio/byok-keys.json`)에 저장. 사이트 영역(appDataFolder)은 해당 OAuth 클라이언트(우리 앱)만 접근한다.
3. **PIN E2EE 권장 흐름**:
   - 사용자가 PIN(패스프레이즈)을 정하면, Web Crypto API의 **PBKDF2**(또는 Argon2 등)로 솔트 + PIN → AES-GCM 256 키를 유도한다. (정확한 반복 횟수 등 파라미터는 구현 시 결정해 데이터에 함께 기록)
   - 키 평문은 **AES-GCM**으로 암호화해 `{v, kdf, salt, iv, ciphertext}` 형태로 Drive에 올린다. 서버도, Google도 복호화할 수 없다.
   - 새 기기에서는 PIN을 한 번 입력하면 복호화해 메모리로 로드한다. **PIN을 잊으면 복구할 수 없다** — API 키는 각 제공자에서 재발급받으면 되므로 잃는 것은 크지 않다.
   - PIN을 설정하지 않은 사용자는 평문 동기화(차선)로 동작하며, UI에서 PIN 설정을 권장한다.
4. **절대 하지 않는 것**: API 키를 요청 본문에 담아 서버로 보내 저장하거나 로그에 남기기. AI OCR 호출은 사용자의 브라우저에서 제공자 API로 직접 보내는 것을 기본으로 한다(필요 시 서버 프록시는 키를 저장하지 않고 즉시 폐기하는 무상태 통과만).

### 1-4. ADR-004 · 개발자 GCP 1회 설정 구조 (사용자는 Drive API 활성화 불필요)

OAuth 클라이언트 · OAuth 동의 화면 · Drive API 할당량은 모두 **개발자의 GCP 프로젝트**에 속한다. 그래서 일반 사용자는 GCP 콘솔을 열 이유가 전혀 없고, 앱에서 "Google로 로그인 → 드라이브 접근 허용"을 한 번 누르면 끝난다.

**개발자 1회 설정 체크리스트**

1. GCP 프로젝트 생성(예: `pdf-ocr-studio`) — Google Cloud Console
2. **API 라이브러리 → Google Drive API** 사용 설정 (딱 한 번)
3. OAuth 동의 화면(Google Auth Platform → Audience/Branding):
   - User type: **External** (개인 계정 사용자 대상)
   - 앱 이름 · 사용자 지원 이메일 · 개발자 연락처 이메일 · 앱 로고/도메인(선택)
   - **개발 중에는 게시 상태 Testing** — 테스트 사용자로 등록한 Google 계정만 승인할 수 있다(최대 **100명**). Testing 상태에서는 기본 identity 스코프 외 스코프 승인이 **7일 후 만료**되므로, 개발 중에는 주기적으로 다시 로그인한다.
   - 공개 배포 시: Publish app → In production. 비민감 스코프만 쓰므로 restricted-scope 보안 평가는 대상이 아니고, 앱 이름 · 로고 표시를 원하면 브랜드 검증만 신청한다.
4. 데이터 액세스(Scopes) 등록: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive.file`, `https://www.googleapis.com/auth/drive.appdata`
5. **OAuth 2.0 클라이언트 ID(웹 애플리케이션)** 생성
   - 승인된 JavaScript 원본: `http://localhost:5173`(로컬), `https://{운영도메인}`(운영)
   - 승인된 리디렉션 URI: `http://localhost:8080/login/oauth2/code/google`(로컬), `https://{운영도메인}/login/oauth2/code/google`(운영)
     - 리디렉션은 브라우저가 아니라 **백엔드(8080)** 로 돌아온다 — Vite 프록시(`/api`) 밖의 OAuth 콜백은 Spring Boot가 받는다는 점에 주의.
6. 서버 환경 변수로만 주입(레포 커밋 금지, `.env*`는 `.gitignore` 대상):
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`(기본 `{baseUrl}/login/oauth2/code/google`)
   - 프론트: GA4 `VITE_GA_MEASUREMENT_ID` 등 공개 값만.
   - **`GOOGLE_CLIENT_SECRET`은 서버에만 둔다.** 브라우저 번들 · 프론트 환경 변수에 넣지 않는다.

**로그인 · 연동 흐름(계획)**

```
[브라우저] ── "Google로 로그인" 클릭 ──▶ GET /oauth2/authorization/google  (Spring Security OAuth2 Client)
     │
     ▼
[Google 동의 화면]  계정 선택 → (최초 1회) Drive 접근 허용
     │  redirect (code)
     ▼
[Spring Boot :8080] /login/oauth2/code/google
     ├─ code → Google token endpoint (client_secret 은 서버에서만 사용)
     ├─ id_token 검증 → sub (PROVIDER_USER_ID), email, name, picture
     ├─ OAUTH_ACCOUNTS / USERS upsert  (Soft Delete 행 복원 포함, 4-2 참고)
     ├─ USERS.LAST_LOGIN_DT 갱신, GRANTED_SCOPES 기록
     └─ 서버 세션 생성 → JSESSIONID(HttpOnly · Secure · SameSite=Lax) Set-Cookie
     │  redirect → 원래 경로(state.from) 또는 /
     ▼
[브라우저] GET /api/v1/auth/me → { user }  (프론트는 useAuth() 훅으로 확인)
     └─ Drive 동기화: 브라우저 ↔ Google Drive API(drive.file · drive.appdata)  [서버는 파일을 보관하지 않음]
```

- Spring Security OAuth2 Client · Spring Session 등 새 의존성은 아직 `build.gradle`에 없다. 현재 골격의 `/api/v1/auth` 데모 세션 스켈레톤을 교체하며 추가한다(로드맵).

### 1-5. ADR-005 · 공통 감사 컬럼 6종 + Soft Delete 규칙

- 모든 테이블은 `BaseEntity`(`@MappedSuperclass`)를 상속해 아래 6개 컬럼을 반드시 가진다.

| 컬럼 | 의미 | 채우는 방법 |
| --- | --- | --- |
| `INPUT_DT` | 등록일시 | `@CreatedDate` |
| `INPUT_USER_ID` | 등록자 ID | `@CreatedBy` (`AuditorAware`) |
| `TIME_STAMP` | 수정일시 | `@LastModifiedDate` |
| `LAST_USER_ID` | 수정자 ID | `@LastModifiedBy` (`AuditorAware`) |
| `DEL_YN` | 삭제 여부 (`N`/`Y`) | Soft Delete 플래그 (기본 `N`) |
| `COMMENTS` | 비고 | 직접 설정 |

- **Soft Delete 전용**: `DEL_YN`은 `'N'`(정상) / `'Y'`(삭제) 두 값만 쓰고 **물리 삭제(`DELETE`)는 하지 않는다.** 엔티티에 `@SQLRestriction("DEL_YN = 'N'")`과 `@SQLDelete(sql = "UPDATE ... SET DEL_YN = 'Y', TIME_STAMP = CURRENT_TIMESTAMP WHERE ... = ?")`를 붙여 Repository · JPQL 조회에서 삭제 행이 자동으로 빠지게 한다.
- `INPUT_USER_ID` / `LAST_USER_ID`는 로그인 사용자 ID(세션 기준, Google 로그인 후에는 `USERS.USER_ID` 또는 `PROVIDER_USER_ID`)를 기록하고, 무로그인 · 배치 컨텍스트에서는 `'system'`을 기록한다.
- **UK 컬럼과 Soft Delete의 충돌 규칙**: `EMAIL`(UK), `(PROVIDER, PROVIDER_USER_ID)`(UK)처럼 UNIQUE 제약이 걸린 값은 탈퇴 · 연동 해제 후에도 행이 남아 재가입 · 재연결 INSERT가 막힌다. 이때는 **삭제 행을 native query(`@SQLRestriction`은 native query에 적용되지 않음)로 조회해 `DEL_YN = 'N'`으로 복원**해 재사용한다(soft-deleted 행 revive). 자세한 내용은 [ERD 문서](spec/database/erd.md)의 "Soft Delete와 UNIQUE 제약" 절 참고.

### 1-6. ADR-006 · 서버 DB에 무엇을 저장하고, 무엇을 저장하지 않는가

| 구분 | 내용 |
| --- | --- |
| **서버 DB에 저장** | `USERS`(계정) · `OAUTH_ACCOUNTS`(Google 연동 상태 · Drive 동기화 설정 · 스코프) · `USER_PRESETS`(변환 · OCR 프리셋) · `PROCESSING_LOGS`(Google Drive 연동 활성 시 Drive에 동기화한 작업의 메타 이력만 — Drive 연동 중일 때에만 기록) |
| **서버 DB에 저장하지 않음** | **BYOK API 키**, 업로드한 파일 원문 · 원본 바이트, 변환 결과 파일, OCR 추출 텍스트, OAuth 토큰의 평문 로그, Drive 미연동 · 무로그인 작업 이력 |
| **파일이 가는 곳** | 사용자의 브라우저 메모리(로컬 처리) 또는 사용자 본인 Google Drive(`drive.file`) |
| **API 키가 가는 곳** | 브라우저 메모리/`sessionStorage` → (선택) 사용자 본인 Drive `drive.appdata`(PIN E2EE) |
| **집계** | GA4 (DAU 등 사용 지표). 서버 집계 테이블 없음 |

- `PROCESSING_LOGS`는 Google Drive 연동을 활성화(`DRIVE_SYNC_ENABLED = 'Y'`)한 사용자가 Drive에 동기화한 작업에 한해 기록한다. `SOURCE_FILE_NAME`은 파일 이름 문자열만 남기며(이력 표시용), 경로 · 내용 · 텍스트는 남기지 않는다. 원하면 이력에서도 파일명을 지울 수 있다.
- 애플리케이션 로그 · 예외 메시지 · 감사 로그에도 API 키와 파일 내용을 남기지 않는다(마스킹 · 제외 규칙을 코드 리뷰 체크 항목으로).

### 1-7. ADR-007 · DAU는 GA4 (호스팅은 ADR-011에서 확정, PWA는 후속 결정)

- DAU · 기능 사용 이벤트(변환 종류별, OCR 성공/실패 등)는 **GA4**로 수집한다. 개인 식별 정보 · 파일명 · API 키는 이벤트 파라미터로 보내지 않는다.
- 프론트 정적 자산은 현재 골격처럼 `npm run build` → `backend/src/main/resources/static` → 단일 `bootJar`로 서빙한다(3-2). **호스팅은 Oracle Cloud Always Free 단일 VM + Podman Compose로 확정**했다(ADR-011). PWA(오프라인 지원) 적용은 기능 구현 이후 결정한다.

### 1-8. ADR-008 · Word ↔ PDF 문서 변환은 1차 MVP에서 제외(후순위 보류)

- **결정**: Word → PDF, PDF → Word 변환은 1차 MVP 범위에서 제외하고 후순위로 보류한다. 1차 MVP는 **PDF ↔ 이미지 · PDF 기본 편집 · Searchable PDF OCR**에 집중한다.
- **이유**: 브라우저 JS만으로는 표 · 폰트 · 줄바꿈이 깨져 상용 PDF 도구 수준의 품질이 나오지 않는다. 품질을 우선하면 서버 쪽 무거운 변환 엔진과 파일 업로드가 필요해 ADR-006(서버에 파일 원문 미저장)과도 충돌한다.
- **향후 도입 시 검토 방향**:

  | 변환 | 1차 MVP | 향후 검토 방향 |
  | --- | --- | --- |
  | Word → PDF | 보류 | 백엔드 **LibreOffice Headless** 변환(파일 원문 무저장 · 즉시 폐기 전제) |
  | PDF → Word | 보류 | PDF에는 문단 · 표 구조가 없고 좌표만 있으므로 **AI/레이아웃 파서로 마크다운 · 표 구조를 먼저 복원**한 뒤 `.docx`로 재구성 |

### 1-9. ADR-009 · Searchable PDF · Google Cloud Vision `DOCUMENT_TEXT_DETECTION`

**결론**: OCR 결과물은 **Searchable PDF**(원본 이미지 + 정확한 Bounding Box 투명 텍스트 레이어)를 **기본 목표로 고정**하고, OCR 엔진은 **Google Cloud Vision API의 `DOCUMENT_TEXT_DETECTION`** 을 사용한다. 호출은 사용자의 브라우저에서 사용자 본인의 API 키로 **직접** 한다(BYOK, ADR-003 유지).

**왜 Google Cloud Vision `DOCUMENT_TEXT_DETECTION`인가**

| 항목 | 내용 |
| --- | --- |
| 과금 | 월 **1,000페이지(유닛) 무료**, 초과 시 1,000유닛당 **$1.50** (PDF는 페이지당 1유닛 과금) |
| 좌표 정확도 | `page → block → paragraph → word → symbol` 단위의 정확한 **Bounding Box(`boundingBox`)** 제공 |
| 호출 경로 | **브라우저 CORS 직접 호출 지원** — `POST https://vision.googleapis.com/v1/images:annotate`. 파일 원문 · 사용자 API 키가 백엔드 서버를 전혀 통과하지 않는다(ADR-006) |
| 제외한 대안 | 일반 LLM(GPT/Gemini 프롬프트 OCR)은 문맥 · 표 인식은 뛰어나지만 **픽셀 좌표 정확도가 떨어져** Searchable PDF 기본 엔진에서 제외. 향후 표 · 마크다운 요약 **보조 옵션**으로만 검토 |

**BYOK 사용자 온보딩 안내 사항** (앱 내 설정 화면 · 가이드에 노출)

1. GCP 프로젝트에 **결제 계정 연결**(무료 한도 초과분 과금은 사용자 부담)
2. **Cloud Vision API 사용 설정**
3. **API 키 발급** 후 **HTTP referrer 제한**(운영 도메인 · `localhost:5173`) 설정 권장
4. 키 보관은 기존 원칙 그대로 — 기본 브라우저 메모리/`sessionStorage`, 기기 간 동기화는 본인 Drive `drive.appdata` + 선택적 PIN E2EE(ADR-003)

**Searchable PDF 합성 파이프라인**

```
[1] PDF 페이지 → <canvas> 렌더링 (pdfjs-dist)   또는 업로드 이미지 준비
        │
        ▼
[2] Base64 인코딩 → Google Vision DOCUMENT_TEXT_DETECTION 직접 호출 (사용자 API 키)
        │   POST https://vision.googleapis.com/v1/images:annotate
        ▼
[3] 응답 fullTextAnnotation 의 boundingBox 좌표 → 페이지 · 뷰포트 비율로 매핑
        │
        ├─▶ [4] 화면 프리뷰: 원본 이미지 위 투명 SVG/HTML 오버레이 (드래그 복사 · 검색)
        │
        ▼
[5] 내보내기: pdf-lib + @pdf-lib/fontkit + NotoSansKR 로 투명 텍스트 레이어 합성
        │   → Searchable PDF 다운로드
        ▼
    (선택 · 3단계) Google Drive drive.file 로 동기화
```

- 텍스트가 이미 내장된 PDF는 2단계 Vision 호출 없이 `pdfjs-dist`의 텍스트 레이어로 바로 추출할 수 있다(불필요한 호출 · 과금을 줄인다).

### 1-10. ADR-010 · 프론트엔드 PDF · 이미지 처리 라이브러리 선정

| 라이브러리 | 역할 | 사용하는 기능 |
| --- | --- | --- |
| **`pdfjs-dist`** (Mozilla PDF.js) | **읽기 · 렌더링** | PDF → 이미지(`PNG` / `JPG` / `WEBP`, 해상도 배율 선택, ZIP 일괄 다운로드), 기존 텍스트 레이어 추출(텍스트 내장 PDF는 AI OCR 없이 추출 가능) |
| **`pdf-lib`** | **생성 · 편집** | 이미지 → PDF(순서 · 여백/용지 크기), PDF 병합 · 분할 · 회전 · 페이지 삭제, 투명 텍스트 레이어 합성으로 **Searchable PDF** 생성 |
| **`@pdf-lib/fontkit` + `NotoSansKR`** | 한글 폰트 임베딩 | Searchable PDF의 한글 투명 텍스트 레이어용 **서브셋 폰트** — **지연 로딩(`lazy import`)** 으로 초기 번들 크기 최적화 |

- 세 라이브러리 모두 브라우저에서 로컬 처리하므로 무로그인 즉시 사용(ADR-001)과 서버 무저장(ADR-006) 원칙을 그대로 지킨다.
- 한글 폰트(`NotoSansKR`)를 번들에 그대로 포함하면 수 MB가 되므로, 3단계(Searchable PDF 생성) 시점에만 필요한 서브셋 폰트를 지연 로딩한다.

### 1-11. ADR-011 · 호스팅 / 인프라 — Oracle Cloud Always Free ARM A1.Flex + Podman + Caddy

**결론**: 운영 호스팅은 **Oracle Cloud Always Free의 Ampere A1.Flex(ARM64) VM 1대**에 **Podman Compose**로 앱(`pdf-ocr-studio` 단일 `bootJar` — React `static` 포함) · DB(MariaDB/MySQL) · 리버스 프록시(**Caddy**)를 함께 올려 **비용 $0**으로 운영한다.

**리전 전략**

| 고려 사항 | 결정 |
| --- | --- |
| 서울 · 춘천을 고집하지 않는 이유 | 글로벌 · 다국어 서비스 지향이고, 무거운 PDF · 이미지 변환은 **브라우저 로컬 처리**(ADR-001)라 서버는 로그인 · 메타데이터 · 정적 자산만 서빙한다 → 서버 리전에 따른 체감 지연이 작다 |
| 홈 리전 제약 | Oracle Cloud는 **가입 시 고른 홈 리전을 평생 변경할 수 없고**, Always Free VM은 홈 리전에서만 만들 수 있다 |
| 우선 고려 리전 | ARM A1 재고 확보가 상대적으로 잘 되는 **도쿄 · 오사카(`ap-tokyo-1` · `ap-osaka-1`)** 또는 **미국 서부(산호세 · 피닉스 등 `us-west-*`)** |

**VM · 컨테이너 구성**

```
[인터넷]
   │ HTTPS (:443) · HTTP (:80 → 443 리다이렉트)
   ▼
[Caddy]  ── Let's Encrypt 인증서 자동 발급 · 갱신 ──▶ reverse_proxy pdf-ocr-studio:8080
   │  (Podman 내부 네트워크)
   ├──▶ [pdf-ocr-studio :8080]  단일 bootJar (React static 포함) · SPRING_PROFILES_ACTIVE=prod
   └──▶ [MariaDB :3306]  USERS · OAUTH_ACCOUNTS · USER_PRESETS · PROCESSING_LOGS  (호스트에 포트 노출 안 함)
```

| 구성 요소 | 내용 |
| --- | --- |
| VM | Ampere A1.Flex **ARM64**, Always Free 한도 **최대 4 OCPU / 24GB RAM** (+ 부팅 볼륨 · 블록 스토리지 무료 한도) |
| 앱 | 프론트 정적 자산이 포함된 `bootJar` 하나를 담은 OCI 이미지 (`linux/arm64`, ADR-012) |
| DB | **MariaDB/MySQL** 컨테이너 + 영속 볼륨. `prod` 프로필 · `ddl-auto: validate`. 호스트 포트는 열지 않고 Compose 네트워크 내부에서만 접근한다 |
| 리버스 프록시 | **Caddy** — 도메인이 연결되면 Let's Encrypt HTTPS 인증서를 **자동 발급 · 자동 갱신**하고 HTTP → HTTPS 리다이렉트까지 처리한다 |
| 방화벽 | Oracle Security List · VM 방화벽(`firewalld`/iptables)에서 **80 · 443**만 공개하고 **22(SSH)**는 관리 IP 제한을 권장한다. 8080 · 3306은 외부에 열지 않는다 |

- Spring Boot는 이미 `server.forward-headers-strategy: framework` 설정이라 Caddy가 넘기는 `X-Forwarded-*` 헤더를 신뢰해 `https` 기준 URL을 만든다. Google OAuth 리디렉션 URI도 `https://{운영도메인}/login/oauth2/code/google` 하나로 동작하고 `JSESSIONID`의 `Secure` 쿠키도 HTTPS에서 정상 발급된다(1-4).
- Caddy는 같은 Compose 네트워크의 서비스 이름(`pdf-ocr-studio:8080`)으로 프록시하므로 앱 컨테이너는 호스트에 포트를 발행하지 않는다.

**운영 주의사항**

- **유휴 회수 · 재고 대기**: 무료 체험(Trial) 계정은 유휴 VM 회수 대상이 될 수 있고 서울 · 춘천은 ARM 재고가 수시로 품절된다. 안정 운영을 위해 **PAYG(종량제) 업그레이드**로 전환하면 유휴 회수가 사라지고 **Always Free 한도 안에서만 쓰면 청구액은 $0**다. 단, 한도 밖 자원을 잘못 만들면 과금되므로 **예산 알림(Budget Alert)을 반드시 먼저 설정**한다.
- **도메인 · DNS**: `oxstone.com`은 RDAP 조회 결과 이미 등록 중(만료 `2027-08-23`, Azure DNS 네임서버)으로 확인됐고 본인 계정 소유 여부는 아직 확인 전이다. 본인 소유가 확인되면 **`pdf.oxstone.com`** 서브도메인으로 연결하고, 아니면 **Cloudflare Registrar**(`.com` 원가) 등에서 추후 연결한다. 도메인 연결 전까지는 IP 접속으로 내부 검증만 한다.
- **시크릿**: `GOOGLE_CLIENT_SECRET` · DB 비밀번호 같은 운영 환경 변수는 VM의 `.env` 파일(레포 커밋 금지)로 Compose에 주입하고 레포 · 이미지 · GitHub Actions 로그에는 남기지 않는다.
- **메모리**: 4 OCPU / 24GB 한도 안이면 Spring Boot + MariaDB + Caddy + 모니터링까지 여유롭다. 초기에는 1 ~ 2 OCPU / 6 ~ 12GB로 시작해도 충분하고 남은 한도를 모니터링(`uptime-kuma` 등)이나 다른 서비스로 확장할 수 있다.

**검토한 대안**

| 대안 | 판단 | 이유 |
| --- | --- | --- |
| **Oracle Cloud Always Free ARM A1.Flex**(채택) | ✅ 채택 | $0으로 Spring Boot + DB + 프록시를 상시 운영할 수 있는 사양(최대 4 OCPU / 24GB)이 나온다 |
| Cloudflare Pages · Vercel 무료 | ❌ 기각 | 정적 프론트만으로는 Google OAuth · 세션 · `PROCESSING_LOGS` 를 담당할 Spring Boot + DB 상시 서버를 돌릴 수 없다 |
| GCP Always Free `e2-micro` | △ 차선 | 1GB RAM은 Spring Boot + DB에 빠듯해 Swap이 필수이고 외부 IPv4가 유료다. 무료 리전도 미국 3곳으로 고정된다 |
| 유료 VPS(Lightsail · Tencent 등) | △ 차선 | 월 5천 ~ 1.5만 원대. 무료로 충분한 사양이 나오므로 비용 회수(광고) 전까지는 선택하지 않는다 |

### 1-12. ADR-012 · CI/CD — GitHub Actions 네이티브 ARM64 → GHCR → SSH → Podman Compose

**결론**: `main` push를 트리거로 **GitHub Actions**(`ubuntu-24.04-arm` 네이티브 ARM64 러너, Public 저장소 무료)가 프론트 · 백엔드를 빌드 · 테스트하고 **`linux/arm64` OCI 이미지**를 만들어 **GHCR**(`ghcr.io/joseph-rai/pdf-ocr-studio`)에 올린 뒤, **SSH**로 Oracle VM에 접속해 `podman pull` → `podman compose up -d` → 헬스체크까지 수행한다. 전 구간 무료다.

**파이프라인 흐름**

```
[main push · workflow_dispatch]
        │
        ▼
[GitHub Actions — ubuntu-24.04-arm (native ARM64, QEMU 없음)]
  ① Frontend   npm ci → npm run build   (vite build.outDir → backend/src/main/resources/static)
  ② Backend    ./gradlew test bootJar
  ③ Image      linux/arm64 빌드 (Dockerfile) → GHCR push
        │
        ▼
[GHCR  ghcr.io/joseph-rai/pdf-ocr-studio:<sha-커밋> + :latest]
        │
        │ appleboy/ssh-action  (ORACLE_HOST · ORACLE_USER · ORACLE_SSH_KEY · ORACLE_PORT)
        ▼
[Oracle Cloud VM — Ampere A1.Flex ARM64]
  podman pull → podman compose up -d → 헬스체크
  ├─ 성공: 배포 완료 (현재 태그 기록)
  └─ 실패: 이전 sha 태그로 podman compose up -d 롤백
```

**단계 상세**

| # | 단계 | 내용 |
| --- | --- | --- |
| 1 | Frontend 빌드 | `actions/setup-node`(Node 22, npm 캐시) → `npm ci && npm run build`. `vite.config.ts`의 `build.outDir`가 정적 산출물을 `backend/src/main/resources/static`에 직접 출력한다(별도 복사 없음) |
| 2 | Backend 테스트 · 빌드 | `actions/setup-java`(Temurin 17) + `gradle/actions/setup-gradle` 캐시 → `./gradlew test bootJar` (테스트 실패 시 배포 중단) |
| 3 | 이미지 빌드 · push | `docker/build-push-action`으로 `linux/arm64` OCI 이미지 생성 → GHCR push. 태그는 **`sha-<커밋 short SHA>`**(롤백 기준) + **`latest`**. 러너가 ARM64 네이티브라 **QEMU 에뮬레이션이 필요 없다** |
| 4 | SSH 배포 | `appleboy/ssh-action` → `podman pull ghcr.io/joseph-rai/pdf-ocr-studio:<sha>` → 배포 전 현재 태그를 파일에 기록 → `podman compose up -d` |
| 5 | 헬스체크 · 롤백 | 앱 응답 확인(예: `GET https://{운영도메인}/actuator/health` 또는 `/` 200 확인 — Actuator 의존성은 아직 `build.gradle`에 없어 추가 필요). 실패 시 4단계에서 기록한 **이전 `sha` 태그로 되돌려** `podman compose up -d`를 다시 실행한다 |

- **GHCR 인증**: push는 기본 제공 `GITHUB_TOKEN`(`permissions: packages: write`)만 쓰고 별도 PAT이 필요 없다. VM의 `podman pull`은 패키지를 public으로 두거나, VM에 read 권한만 있는 토큰으로 `podman login ghcr.io`를 1회 해 둔다(이 토큰은 GitHub Actions Secrets가 아니라 VM에만 둔다).
- **빌드 시 주입 값**: `VITE_GA_MEASUREMENT_ID` 같은 공개 프론트 환경 변수는 GitHub Actions **Variables**(비밀이 아닌 값)로 두고 빌드 시 주입한다. `GOOGLE_CLIENT_SECRET` · DB 비밀번호 같은 서버 시크릿은 **이미지에 굽지 않고** VM의 `.env`로만 주입한다.

**필요한 GitHub Actions Secrets** (값은 레포 · 문서에 쓰지 않는다)

| Secret | 용도 |
| --- | --- |
| `ORACLE_HOST` | Oracle VM의 공인 IP 또는 운영 도메인 |
| `ORACLE_USER` | SSH 접속 계정 (예: `ubuntu` 또는 배포 전용 계정) |
| `ORACLE_SSH_KEY` | SSH 개인 키(PEM · OpenSSH). 공개 키는 VM의 `~/.ssh/authorized_keys`에 등록해 둔다 |
| `ORACLE_PORT` | SSH 포트 (기본 22, 바꾼 경우 지정) |
| `ORACLE_KNOWN_HOSTS` (선택) | `appleboy/ssh-action`의 호스트 키 검증용 `known_hosts` 값 — 없으면 지문 미검증으로 동작하므로 운영에서는 등록을 권장한다 |

**아직 저장소에 없는 것 (구현 시 추가)**

- `.github/workflows/deploy.yml` (또는 `ci-cd.yml`)
- `Dockerfile`(arm64 런타임 이미지 — 예: `eclipse-temurin:17-jre`에 `bootJar` 복사) · `.dockerignore`
- `compose.yaml`(app · `mariadb` · `caddy` 3개 서비스) · `Caddyfile`
- `spring-boot-starter-actuator` 의존성(헬스체크용), 패키지 · 아티팩트명 정리(9-2)

### 1-13. ADR-013 · 선택형 온디바이스 스캔 보정 — 4모서리 감지 · 원근 보정 · 그림자 제거

**결론**: 이미 첨부한 문서 사진에 대해 사용자가 **스캔 보정 옵션을 명시적으로 켤 때만** 100% 브라우저 온디바이스로 ① 문서 4모서리 자동 감지 → ② 원근 보정(기울기 펴기) → ③ 배경 나눗셈 기반 **그림자 제거** → ④ 컬러 / 그레이 / 흑백 스캔 필터를 적용한다. 카메라 촬영 UI는 ADR-016에서 `/upload`의 `카메라 스캔`으로 구현됐고(2026-12-29 ~), 카메라 촬영본도 같은 보정 파이프라인을 탄다(촬영 순간 사각 스캔본이 `originalFile`).

**동작 원칙**

- **기본 번들 영향 0KB**: 모델 · WASM · OpenCV.js는 사용자가 옵션을 활성화하기 전까지 다운로드 · 파싱하지 않는다(동적 `import`). 활성화 시 `모델 준비 중… (NN% · XX / XX MB)` 진행률 바 + 취소 버튼을 표시한다.
- **영구 캐시**: 첫 다운로드 후 브라우저 **Cache API / IndexedDB**에 저장해 재방문 시 즉시 실행한다.
- **Web Worker + `onnxruntime-web`**: WebGPU를 우선 사용하고 미지원 환경은 WASM으로 폴백해 메인 스레드 · UI가 멈추지 않게 한다.
- **100% 온디바이스**: 이미지 · 보정 결과는 서버에 업로드하지 않는다(ADR-006 유지).
- **CDN 전용 로드 (앱 번들 · 서버 미포함)**: 모든 ONNX 모델 · WASM(`DocAligner` 4.8MB, `UVDoc` 31.7MB, `LaMa` 36.9MB, `onnxruntime-web` WASM)은 앱 정적 번들 · 서버에 포함하지 않고 **반드시 외부 CDN**(커밋 고정 Hugging Face URL · jsDelivr 버전 고정 WASM)에서 **직접 다운로드**한다. **SHA-256 해시 무결성 검증**을 적용하고, 다운로드 · 추론 실패 시 0KB 폴백으로 앱이 멈추지 않는다.
- **다운로드 진행 UI (`모델 준비 중…`)**: 30MB급 `UVDoc`을 포함한 **모든 모델 다운로드 중** `모델 준비 중… (NN% · XX / XX MB)` **진행률 바 + 취소 가능** UI를 필수로 표시한다. `ReadableStream` 스트리밍 카운트로 바이트 진행률을 계산하고, Cache API / IndexedDB 영구 캐싱이 완료된 뒤에는 캐시에서 즉시 실행한다.

**후보 라이브러리 · 처리 단계**

| 옵션 | 구성 | 판단 |
| --- | --- | --- |
| **DocAligner `lcnet100` 직접 연동** (`kittypdf/DocAligner-ONNX`, Apache-2.0 · **4,767,987 B · 4.8MB** · `utils/docAligner.ts`) | 문서 4모서리 감지 (원근 보정은 Canvas `warpPerspective` 로 직접 구현) | ✅ 채택 — `@aiif/docscan` 패키지 · OpenCV.js 없이 ONNX 모델만 CDN에서 받아 쓴다 |
| **그림자 제거 · 스캔 필터** (`utils/docScan.ts` `applyScanFilter`) | OpenCV.js 없이 Canvas 픽셀 연산 | ✅ 채택 — 추가 다운로드 0KB로 배경 나눗셈 기반 그림자 제거 · 컬러/그레이/흑백 필터를 직접 구현(경량 OpenCV.js `chaxus/leaf` 는 도입하지 않음) |

- 파이프라인: 4모서리 감지 → 호모그래피로 원근 보정 → 추정 배경을 **나눗셈(division)** 해 조명 · 그림자 제거 → 컬러 / 그레이 / 흑백 스캔 필터.

**한계**

- **4점 평면 호모그래피 기준**이므로 휘어진 글줄(곡면)은 기본 보정으로 펴지지 않는다 — 선택 옵션 **`UVDoc` 온디바이스 곡면 펴기**(ADR-015, `FR-049`)로 보완한다(경량 OpenCV.js `chaxus/leaf` 는 도입하지 않음).
- 모서리가 잘리거나 배경 대비가 낮은 사진은 자동 감지가 실패할 수 있다 → 이때는 보정을 적용하지 않고 원본을 유지한다(`모서리 다시 맞추기` — 4모서리 핸들 드래그 + 확대 돋보기 + `자동 인식` 으로 수동 보정할 수 있다).

### 1-14. ADR-014 · 손가락 지우기 — 2단계 파이프라인(마스크 생성 → 인페인팅) + 지연 로딩 ONNX

**결론**: 손가락 지우기는 **① 손가락 위치 마스크 생성 → ② 마스크 영역 배경 복원(인페인팅)** 의 2단계 파이프라인으로 설계한다. **인페인팅 모델(LaMa ONNX 등) 혼자서는 손가락 위치를 모르므로 마스크 생성 단계가 반드시 선행되어야 한다.** 모든 처리는 100% 브라우저 온디바이스(Web Worker + `onnxruntime-web`, WebGPU 우선 · WASM 폴백)에서 실행하며, 모델은 손가락 자동 제거가 켜진 보정(스캔 설정 · 보정하기 기본 ON — 2026-12-31)에서 테두리 피부톤 마스크가 잡힌 장만 외부 CDN에서 다운로드(`모델 준비 중… (NN% · XX / XX MB)` + 취소)한 뒤 Cache API / IndexedDB에 영구 캐싱한다 — 마스크 0px 인 장은 모델 요청 · 추론 없이 스킵한다(ADR-013과 같은 원칙, 기본 번들 영향 0KB).

**1단계 — 마스크 생성**

- **1차 경량 자동 감지 — 테두리 피부톤 휴리스틱 (모델 용량 0KB, `utils/fingerMask.ts` `detectEdgeSkinMask`)**: 보통 스캔 사진에서 손가락은 문서 가장자리 테두리에만 걸치므로, 탐색 기준을 **문서 영역**(A4 정규화 · 4점 원근 보정 캔버스는 2026-12-30 여백 없이 꽉 채우기로 바뀌어 보통 이미지 전체 — 순백 여백이 남은 레거시 입력만 바깥에서 이어지는 순백 행 · 열을 건너뛰어 bounding box 를 찾음)으로 잡고, **문서 영역 바깥 10~15% 테두리 밴드**에 걸친 **문서 외곽 변에 닿아 있는 연결 영역(Connected Component)**만 채택해 중앙 텍스트 · 삽화 오탐을 차단한다. 채택한 연결 영역은 **밴드 안쪽까지 뻗은 부분까지 통째로** 마스크로 잡고, 문서 변 접촉은 허용 오차(긴 변의 1% · 최소 4px — 워프 보간 · 가장자리 혼합 여유)로 판정한다. **`YCbCr` + `HSV` 피부톤 복합 임계값**에 **종이 배경색 대비**를 결합해 조명 · 그림자 · 다양한 피부톤을 보완한다. 순수 Canvas / OpenCV.js 픽셀 연산만으로 수 ms 안에 끝난다. **버그 수정(2026-12-30)**: 예전에는 이미지 캔버스의 바깥 변(`x=0` 등)에 닿아야만 채택하고 밴드 안 픽셀만 마스크로 잡아, A4 흰 여백 때문에 페이지 변에서 몇 px 안쪽에 멈춘 손가락을 0px 로 조용히 건너뛰었다(카메라 '스캔 설정 → 손가락 자동 제거'가 동작하지 않던 원인). 지금은 감지 0px 이면 일괄 큐가 `console.info` 로 기록을 남기고, 완료 안내에 '손가락은 감지되지 않아 따로 지우지 않았습니다' 를 표시한다. **인접 그림자 확장(2026-12-31)** — 손가락은 지워졌는데 그 옆에 길게 남는 어두운 그림자 띠를 함께 잡도록, 채택된 피부 마스크 경계에서만 출발하는 제한적 BFS(문서 영역 안 · 피부 마스크까지 긴 변 3.5%(2400px → 84px) 거리장 이내 · 종이 휘도 대비 0.28~0.82 로 어둡고 채도 낮은 중성 회색만 — 파란 클립보드 · 컬러 일러스트 · 빨간 도장 제외 · 3×3 이웃 6개 이상인 넓은 띠만 통과시켜 얇은 글자 잉크 획 제외 · 면적 상한 피부 마스크의 0.9배)으로 확장한다. `FingerMaskResult.shadowPixels` 로 확장 픽셀 수를 돌려준다.
- **보조 · 대체 자동 감지(계획)**: **MediaPipe Hand Landmarker**(수 MB, CDN 지연 로딩)는 후보로만 두었고 아직 코드에 없다 — 현재 자동 마스크는 0KB 테두리 피부톤 휴리스틱 하나다.
- **사용자 브러시 보정**: 자동 감지만으로는 빠지는 영역이 있다 — **엄지 끝 · 손끝 그림자 · 모션 블러**가 대표적이다. 사용자가 터치 / 마우스 브러시로 마스크를 **추가 / 빼기** 보정한 뒤 2단계로 넘긴다.
- **한계와 보완**: 노란 조명, 인물 사진 · 컬러 표지 같은 예외에서는 오탐 가능성이 있다 → **항상 초안 마스크 미리보기 + 사용자 브러시 보정(추가/빼기)** 후 인페인팅을 실행한다.
- 마스크 미리보기에서 지워질 영역을 먼저 확인한 뒤 인페인팅을 실행한다.

**2단계 — 배경 복원(인페인팅)**

| 옵션 | 엔진 | 특징 | 판단 |
| --- | --- | --- | --- |
| **경량(폴백)** | `inpaintMask()` (0KB 국소 종이색 복원) | 추가 다운로드 없음 · 순수 TS + Canvas. 단색 · 흰 종이 배경 문서에서 빠르고 가볍다 | ✅ 자동 폴백(로드 실패 · 오프라인 · 추론 오류) |
| **고화질(채택)** | **LaMa 양자화 ONNX** — `othytenk/lama-int4-int8` `lama_int4_int8_r4.onnx` (Apache-2.0 · **36,931,151 B** · SHA-256 `4e3b78a253eb4abf21896811c928ffa91214b916e5d6ced24cecdd7999b4aaa1` · 커밋 `b52ebb642126086fe3da1524a3b1d7629ae4c6a9` 고정 URL) | 질감 · 표선 · 그림자 그라데이션까지 자연스럽게 복원. **첫 1회 다운로드 · Cache API 캐싱** 후 재사용(두 번째부터 네트워크 0) | ✅ 손가락 지우기 · 선택 영역 지우기의 복원 단계 |

**구현된 인페인팅 — 살색 번짐 없는 국소 종이색 복원 (`utils/fingerMask.ts` · `inpaintMask`, 2026-12-30)**

1. **안전 여백 팽창**: 자동 감지 · 브러시 마스크를 이미지 크기 비례 6~10px(최소 6px)로 한 번 더 팽창해 손가락 경계의 반투명 살색 후광(anti-aliasing · 손끝 그림자 혼합)을 마스크 안으로 완전히 삼킨다.
2. **샘플링 경계에서 피부톤 완전 제외**: 마스크 밖 3~28px 근접 링에서 `isSkinPixel` + 넓힌 `isSkinLikeColor`(따뜻한 색 판정)로 **피부톤 · 따뜻한 색 픽셀을 샘플 후보에서 완전히 제외**하고, 종이 휘도 대비 극단적으로 어두운 그림자 픽셀도 버린다.
3. **국소 종이색(블록 보간)**: 24px 블록마다 밝은 종이 픽셀을 모아 **35~85% 휘도 절사 평균**으로 국소 종이색을 추정한다(전체 단일색이 아니라 행 · 블록별 보간이라 책상 · 조명 그라데이션이 자연스럽게 이어진다). 샘플이 없는 블록은 이웃 유효 블록에서 물결 확산으로 채우고, 블록 격자를 2회 스무딩한 뒤 픽셀별 양선형 보간 + 미세 질감 노이즈로 칠한다.
4. **2~4px 페더링**: 경계에서 뚝 끊기지 않게 블렌딩한다 — 마스크 내부에는 살색 픽셀이 남지 않고 안쪽으로 문질러지지도 않는다.

실측(곡면 책 페이지 + 엄지 합성 사진, 같은 마스크 · 이전 알고리즘 vs 현재): 마스크 내부 잔여 살색 **67.24% → 0%**, 휘도 표준편차 **42.0 → 14.7**(번짐 얼룩 제거), 평균 휘도 **194.3 → 243.1**(종이색), 마스크 밖 10px 링 살색 **4.62% → 0%**.

**구현된 고화질 인페인팅 — `LaMa` 패치 크롭 복원 (`utils/lamaInpaint.ts` · `inpaintWithLama`, 2026-12-30)**

- **모델**: `othytenk/lama-int4-int8` `lama_int4_int8_r4.onnx` — `Carve/LaMa-ONNX` `lama_fp32.onnx`(208MB)의 int4/int8 weight-only 양자화(37MB · 파일 크기 **36,931,151 B** · SHA-256 `4e3b78a253eb4abf21896811c928ffa91214b916e5d6ced24cecdd7999b4aaa1` · 커밋 `b52ebb642126086fe3da1524a3b1d7629ae4c6a9` 고정 URL · Apache-2.0). `.onnx`/`.wasm` 은 번들 · 저장소에 넣지 않고 Hugging Face CDN + jsDelivr 버전 고정 WASM 경로에서만 내려받는다(`modelLoader.fetchModelWithProgress` — Cache API · 스트리밍 진행률 · SHA-256 검증 · `AbortSignal` 취소 재사용).
- **필수 세션 옵션**: `extra: { session: { disable_quant_qdq: '1' } }` — 로드 시 `DequantizeLinear → Reshape` 가중치 체인을 fp32 로 상수 폴딩해 fp32 모델과 같은 출력을 낸다. 세션 · 추론은 WebGPU 우선 → WASM 단일 스레드(`numThreads = 1`) 자동 폴백이고 `runOrtExclusive` 로 직렬화한다.
- **입출력(모델 텐서 메타데이터 실측)**: `image` float32 `[1, 3, 512, 512]` RGB `0..1` / `mask` float32 `[1, 1, 512, 512]` (`1` = 지움, `0` = 유지) / `output` float32 `[1, 3, 512, 512]` RGB `[0, 255]`. 세션 생성 시 입출력 이름(`image`, `mask` → `output`)을 확인하고 추론 결과의 shape · 값 범위를 검사해 다르면 폴백한다.
- **패치 크롭(본문 화질 100% 보존) + 손가락 안전 여백 53px(2026-12-30 실기기 피드백)**: ⓪ 입력 마스크를 **원본 해상도 기준 안전 여백**(`FINGER_SAFETY_MARGIN_RATIO = 0.022` — 긴 변 2400px → **53px**, `fingerSafetyRadius`)만큼 팽창한다(`dilateMaskBinary` — 행/열 구간 확장 + 누적 합 O(W·H)). 예전에는 `512×512` 패치 그리드에서 12px 팽창했고 최종 합성은 원본 입력 마스크 + 3px 페더만 반영해, 실제로 지워지는 여백이 ~3px(감지 halo 포함 ~10px)뿐이라 손가락 주변 그림자 · 후광이 남았다. 이제 모델 입력 마스크와 최종 합성 마스크 모두 팽창 마스크를 쓴다 → ① `mask > 0` bounding box → ② 박스 주변 컨텍스트 여백(박스 크기의 1.0배 · 최소 96px · 정사각, 문서 경계 클램핑) → ③ 패치 크롭 → ④ `512×512` 리사이즈(마스크 0/1 이진화 + 1칸 경계 여유) → ⑤ `LaMa` 추론 → ⑥ 결과를 패치 크기로 복원해 **팽창 마스크 영역만** 원본 캔버스에 합성(경계 바깥쪽 3px 페더링). 팽창 마스크 밖 픽셀은 원본 그대로다. 실측(곡면 책 + 손가락 + 그림자 38px/후광 12px 픽스처 1697×2400 · 실제 LaMa WASM): 팽창 실측 위·좌·우 **53px** · 잔여 살색 **0%** · 그림자 띠 100% 지움 영역에 포함 · 그림자 띠 잔존 68.83% → **0.5%** (합성 픽스처 36.95% → **0%**, 팽창 링 평균 휘도 227.9 → 229.4 vs 주변 종이 228.3) · 팽창 마스크 + 3px 페더 밖 `maxAbsDiff = 0` · 먼 본문 잉크 101,368px 100% 보존 · 추론 13.0초/장
- **폴백**: 로드 실패 · 오프라인 · 추론 오류 시 0KB `inpaintMask()` 로 자동 폴백하고 `console.warn` 기록만 남긴다(에러로 멈추지 않음). 취소(`AbortSignal`)는 `AbortError` 로 전달한다.
- **연동**: `ScanEnhanceModal` 의 `선택 영역 지우기` — 세션이 없으면 `ModelProgressBar` 로 **`지우개 기능 준비 중… (NN%)`** 진행률 + 취소를 표시하고 준비 완료 즉시 `inpaintWithLama()` 를 실행한다. `useScanQueueStore` — `removeFinger === true` 이고 손가락 마스크가 잡힌 장만 세션을 준비해 `inpaintWithLama()` 를 적용하고 **마스크 0px 인 장은 모델 요청 · 추론 없이 스킵**(로그 기록 + 완료 안내), `removeFinger === false` 이면 `LaMa` 요청 0건. 화면 문구에는 `LaMa` · `ONNX` · `WASM` · `WebGPU` · `CDN` · `모델` · `37MB` 같은 기술 용어를 쓰지 않는다. **상단 고정(fixed) 진행 배너(2026-12-30 실기기 피드백 · `components/workflow/scan/FingerProgressBanner.tsx`)**: 손가락 지우기 진행 상태를 모달 스크롤 위치와 무관하게 화면 최상단에 보여 준다 — `document.body` 포털 렌더 · `finger-progress-banner` · `top-[max(0.75rem,env(safe-area-inset-top))]` · `left-1/2 -translate-x-1/2` · `z-[120]` · `pointer-events-none` · 다크 글래스(`bg-slate-900/90 backdrop-blur-md`). `fingerBusy` 일 때만 표시하며 준비 중(`fingerPreparing && fingerProgress?.phase !== 'ready'`)은 스피너 + `지우기 도구 준비 중…`(숫자 · `%` 없이) + 3px 하단 indeterminate(`w-1/2 animate-pulse`) 바, 복원 중(`phase === 'ready'` 또는 캐시된 세션)은 스피너 + `자연스럽게 지우는 중…` + `잠시 화면이 멈춘 듯 보여도 곧 마무리돼요`, 완료 직후에는 `emerald` 체크 + `손가락을 자연스럽게 지웠어요`(0KB 폴백은 `손가락 영역을 지웠어요`)를 약 1.8초 보여 주고 자동 숨김, 취소·실패는 `amber` 안내(2초 · 2.4초)다. 모달을 열기만 해서는 내려받지 않고 `지우기` 를 눌렀을 때만 준비를 시작한다. 하단 미니 툴바(`ScanPreviewCanvas`)는 `bg-slate-900/90 backdrop-blur-md p-1.5` 위 화이트 솔리드 pill `지우기`(`floating-erase-button` · `min-w-[68px]` · 툴바 안쪽 7px)로 바꿔고 모바일(`sm` 미만)은 `되돌리기`(`canvas-brush-undo` · `aria-label="되돌리기"`)를 아이콘 전용으로 줄여 390px에서 5개 버튼이 한 줄에 들어간다(잘림 · 넘침 0px · `fingerBusy` 중에는 `Loader2` 스피너만 바꿔며 폭 유지). **다운로드 진행률 0% 고정 수정(2026-12-30)** — CDN 이 CORS 로 `Content-Length` 를 노출하지 않거나 chunked/압축 전송이면 `totalBytes === 0` 이 되어 `percent` 가 0% 에 고정되던 문제를 `modelLoader.fetchModelWithProgress({ expectedTotalBytes })` 폴백으로 고쳤다: `lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts` 가 각자의 `*_MODEL_SIZE_BYTES` 상수를 넘기고(`let totalBytes = headerTotal || expectedTotalBytes || 0`), 진행률 emit 은 80ms 스로틀(마지막 99% · phase 전환 `verifying`/`caching`/`ready` 는 즉시 emit)이다. **실기기 결정으로 상단 `FingerProgressBanner` 의 준비 중 문구는 숫자(`%` · `MB`) 없이 `지우기 도구 준비 중…` + 은은한 indeterminate(`w-1/2 animate-pulse` · `aria-valuenow` 생략) 바만 보여 준다** — 계산된 `%` 는 카드의 `ModelProgressBar`(`지우개 기능 준비 중… (NN%)`)에만 쓴다. 전체 크기를 정말 모르는 단위 케이스(`expectedTotalBytes` 없음 · `totalBytes === 0`)에서도 `ModelProgressBar` 는 `0%` 대신 받은 용량을 `보정 기능 준비 중… (12.3MB)` 처럼 표시하고 진행 바는 indeterminate(`animate-pulse` · `w-1/2`, `aria-valuenow` 생략)로 그린다. `lamaInpaint.ts` · `uvdoc.ts` 도 `docAligner.ts` 처럼 `progressListeners` 로 진행 중 다운로드(`inflightSession`)를 구독해 동시 호출에도 진행률을 공유한다. 실측(Chromium · 390×844 · `Content-Length` · `Access-Control-Expose-Headers` 를 뺀 mock CDN · 3MB/s 스로틀 · 실제 LaMa): 배너는 전 구간 `지우기 도구 준비 중…` 숫자 0 · indeterminate 펄스 바, 카드 `ModelProgressBar` 는 `0% → 1% → … → 99%`(서로 다른 `%` 97개 · 최대 증가폭 4%p · `totalBytes` 36,931,151 B) · `expectedTotalBytes` 없는 단위 케이스는 `totalBytes` 0 을 유지하며 `loadedBytes` 누적(4MB/128청크 → 80ms 스로틀로 31회 emit) · `12.3MB` + indeterminate 렌더 · 콘솔/페이지 에러 0 · 금지 기술 용어 0건.
- **실측(2026-12-30 · 곡면 책 + 엄지 합성 사진, Chromium WASM 단일 스레드)**: 마스크 56,898px(1개 연결 영역 · bbox 257,1203~518,1453) · 패치 786×786([0, 814]) · 모델 로드 **약 9.5~10.2초**(36.9MB 다운로드 + 세션 생성) · 추론 **약 16.9~17.9초/장**(캐시 후 2회차 16.9초) · 마스크 내부 잔여 살색 **85.58% → 0%** · 마스크 밖(3px 페더링 제외) **`maxAbsDiff = 0`** · 표선 연속성(마스크를 가로지르는 표 선 4개) **0KB 0.13 → LaMa 1.00**.


**검토한 대안과 기각 이유**

| 대안 | 판단 | 이유 |
| --- | --- | --- |
| 생성형 이미지 편집 API (예: Gemini 이미지 편집 / Nano Banana 계열) | ❌ 메인 엔진 기각 | **비용**(1K 이미지 장당 **$0.0336**, 1,000장 **$33.6**, Paid 등급 전용)과 **문서 숫자 · 한글 왜곡(환각) 위험** — 문서 복원은 원문 픽셀이 그대로 보존되어야 한다. 필요 시 "소수 장 선택적 보조 옵션 + 원본 비교 경고" 수준으로만 참고한다. 구 `gemini-2.5-flash-image` 모델은 **2027-03-15 종료 예정**이라 배제한다 |
| 삼성 갤럭시 AI 객체 지우기 / 생성형 편집 | ❌ 연동 불가 (참고 메모) | 외부 공개 API가 없어 웹앱에서 연동할 수 없다 |

**한계**

- 손가락 아래에 **완전히 가려진 글자 · 숫자**는 어떤 인페인팅도 원문을 복원할 수 없다 — 지워진 자리는 배경 질감(종이 · 표 격자)을 채우는 수준이며, 원본과 비교 미리보기를 제공한다.
- LaMa 양자화 ONNX 모델(36,931,151 B)은 **외부 CDN에서만 직접 다운로드**하고 SHA-256으로 무결성을 검증하며, 다운로드 중 `지우개 기능 준비 중… (NN%)`(일괄 큐는 `보정 기능 준비 중… (NN%)`) 진행률 바 + 취소 UI를 표시한다(ADR-013과 동일 원칙, `FR-047` · `NFR-031`). WASM 단일 스레드(COOP/COEP 없는 배포) 추론은 실측 약 17초/장으로 느리므로, 손가락 지우기는 사용자가 마스크를 확인한 뒤 명시적으로 누를 때만 실행하고 대량 일괄 보정에서는 장당 시간이 늘어난다는 점을 감수한다.

### 1-15. ADR-015 · `UVDoc` 온디바이스 곡면 펴기 — 휘어진 글줄 보정(선택)

**결론**: 4점 평면 호모그래피(ADR-013)로 펴지지 않는 **책 페이지 곡면(휘어진 글줄)**은 선택 옵션으로 **`UVDoc`** 모델을 온디바이스 실행해 보정한다(`FR-049`). 모델은 **`kittypdf/UVDoc-ONNX` `uvdoc-grid-v1.onnx`**(Apache-2.0, **31,682,817 B**, SHA-256 `a3b1cbf9ca5216c39cd53cb63af8fbe91414e74d0f0adb1a6f1ba38f56979ae6`, `PaddlePaddle/UVDoc_onnx` 그리드 출력 파생 · 커밋 `42582ad9999324065899ab53787012784a5d4f26` 고정 URL)을 브라우저 `onnxruntime-web` WASM으로 100% 온디바이스 실행한다. 4점 평면 호모그래피와 달리 **페이지의 3D 곡면을 예측해 휘어진 글줄 자체를 펴는** 기능이다.

**동작 원칙**

- **파이프라인 순서 (2026-12-30 개편 · 실측 검증)**: **`원본 → UVDoc(원본 그대로 · `normalizeA4: false`) → 펴진 결과에서 4모서리 검출(`detectDocumentCornersSmart` — DocAligner 준비 시 AI · AI 가 문서를 찾지 못하면 0KB `detectDocumentCorners` 폴백) → 기울기 보정 ON이면 `warpPerspective(dewarped, corners)` 4점 크롭(배경 싹 제거 + A4 정규화) / OFF면 `normalizeToA4(dewarped)` → 손가락 지우기 → 그림자 제거 · 스캔 필터`**. UVDoc ON이어도 **기울기 보정 토글과 `모서리 다시 맞추기`는 막지 않고 정상 활성화**하며, 핸들은 원본이 아니라 **곡면을 편 캔버스** 위에 표시해 사용자가 배경을 직접 딱 잘라낼 수 있다. 펴진 캔버스와 검출 모서리는 캐시해 필터 · 모서리 조정 시 UVDoc을 다시 추론하지 않고 즉시 재적용한다. 일괄 보정 큐(`useScanQueueStore`)도 `useUvdoc=true`면 같은 `UVDoc → 4모서리 크롭 → A4` 순서로 처리한다(검출 실패 시 `normalizeToA4(dewarped)`). **`4점 원근 보정 → UVDoc` 순서는 금지** — 실측에서 처짐 −6.7px 과교정 + 좌우 약 5% 잘림이 확인됐다(원본에 직접 적용하면 페이지 자동 크롭 · 모서리 오차 ≤ 약 12px · 처짐 0 수준). UVDoc 단독은 글줄은 펴지지만 아래쪽 책상 · 손가락 배경이 남았고, `UVDoc → 4점 크롭`으로 배경을 제거한다.
- **입출력 규격**: 입력 `[1, 3, 712, 488]` float32 NCHW **BGR 0..1**(align_corners=true bilinear), 출력 `[1, 2, 45, 31]` 정규화 좌표 그리드(ch0=x, ch1=y, `[-1, 1]`, align_corners=true). 출력 캔버스는 원본 프레임이 아니라 **그리드가 매핑하는 페이지 bbox 크기**(업스케일 방지, 최대 변 2400px 캡)로 계산해 그리드를 align_corners=true bilinear 업샘플 후 원본 고해상도 이미지를 bilinear 리샘플링한다. 기본(`normalizeA4: true`)은 이 결과를 **표준 A4 비율 캔버스**(여백 없이 꽉 채우기 full-bleed fill · 세로 1697×2400 · 가로 2400×1697, `docScan.ts` `normalizeToA4`)로 정규화하지만, 뒤에 4점 크롭(`warpPerspective`)을 이어 붙이는 파이프라인은 `normalizeA4: false` 로 불러 펴진 캔버스를 그대로 넘겨 **이중 A4 정규화 · 이중 리샘플을 막는다**. 4점 원근 보정(`warpPerspective`)도 문서 네 모서리를 A4 캔버스 네 꼭짓점에 직접 매핑해 같은 A4 비율·여백 0%로 떨어뜨린다.
- **선택 옵션 · 기본 OFF**: 사용자가 `곡면 펴기 (UVDoc · 30MB)` 옵션을 명시적으로 켤 때만 모델을 내려받는다(기본 0KB 다운로드).
- **CDN 전용 · 지연 로딩**: 모델은 앱 정적 번들 · 서버에 포함하지 않고 **Hugging Face CDN(커밋 고정 URL)** 에서 `modelLoader.fetchModelWithProgress` 로 내려받아 **Cache API 영구 캐시 + `ReadableStream` 진행률 + SHA-256 무결성 검증 + `AbortSignal` 취소**를 적용한다. `onnxruntime-web` WASM 런타임은 동적 import로 지연 로딩하고 `.wasm` 은 **jsDelivr 버전 고정 CDN**(`ort.env.wasm.wasmPaths = https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/`, 정적 빌드에 미포함 · 단일 스레드 `numThreads = 1`)에서 받는다.
- **진행 UI**: 다운로드 중 **`모델 준비 중… (NN% · XX / XX MB)` 진행률 바 + 취소** UI를 표시한다(`ModelProgressBar`). 취소 시 토글 자동 OFF · 기존 보정 상태 유지, 실패 시 안내 + 다시 시도 버튼.

**실측 검증 (2026-12-30, Chromium + `onnxruntime-web` 1.31.1 WASM)**

| 항목 | 실측치 |
| --- | --- |
| 모델 | `kittypdf/UVDoc-ONNX` `uvdoc-grid-v1.onnx` · 31,682,817 B · SHA-256 `a3b1cbf9…56979ae6` (Hugging Face CDN 200 · jsDelivr WASM 로드 성공) |
| 추론 시간 | **WASM 추론 0.94~1.0초/장 · 전체(전처리+추론+리샘플) 1.0~1.1초** (실제 CDN 첫 로드 포함 wall 약 1.5초) · 캐시 세션 재적용 0.12초 |
| 출력 크기 | 원본 1200×1600 → 그리드 페이지 bbox **979×1351** → A4 정규화 캔버스 **1697×2400** 에 여백 없이 꽉 채워 배치 (2026-12-30 긴 변 2400px 상향 · full-bleed fill) |
| 글줄 곡률 (14줄) | 원본 최대 y편차 13.98 / 처짐 12.3px → 기존 4점+그림자 14.5 / 12.5px → **UVDoc+그림자 제거(컬러) 10.36 / −1.9px** · 흑백 10.18 / −2.0px |
| Python 기준 대비 | 브라우저 원시 UVDoc 출력 vs Python onnxruntime `uvdoc_from_original_native.png` 평균 절대차 0.92/255 (오프셋 0 · 59.6% 완전 동일) |

**한계 및 권장**

- **성능**: PC WASM 기준 장당 약 **1초**(위 실측), 저사양 모바일은 더 느림.
- **촬영 권장**: **양면 펼친 책보다 한 페이지씩 촬영했을 때 결과가 우수**하다. 심하게 접힌 부분은 **부분 보정 수준**에 그친다.
- **경량 보완(후보)**: 표 · 서식 · 줄노트는 AI 모델 없이 선 편차 기반 보정(경량 OpenCV.js `chaxus/leaf` ~0.53MB 등)이 30MB 다운로드 없이 더 정확할 수 있다 — 아직 도입하지 않은 후보로 둔다.

**채택 근거**

- 유료 스캔 앱 수준의 곡면 보정을 서버 비용 없이(무료 · 온디바이스) 제공한다. 별도 유료 API나 생성형 이미지 편집 모델(ADR-014에서 기각) 없이 원문 픽셀을 유지한 기하 보정만 수행한다.

### 1-16. ADR-016 · 실시간 문서 가이드 카메라 — 구현됨(2026-12-29 카메라 · 2026-12-30 정밀 테두리 인식 · EMA 스무딩 · 자동 촬영)

**결론**: 실시간으로 문서 영역을 잡아 주는 **촬영 UI(실시간 문서 가이드 카메라)**(`FR-050`)는 `/upload`의 `카메라 스캔`(`ScanCameraModal`)으로 구현돼 있다. 표준 브라우저 API인 `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })`로 후면 카메라 실시간 프리뷰(`<video>`)를 열고, 그 위에 투명 `<canvas>` 오버레이를 겹친다.

**동작 구조**

1. `<video>` 스트림 위에 투명 `<canvas>` 오버레이를 배치한다.
2. **150ms 주기**(감지가 끝난 뒤 다음 프레임 — 겹침 방지)로 저해상도(최대 변 320px) 프레임을 검출해 종이 4모서리 좌표를 얻는다. 검출은 카메라를 열 때 지연 로딩한 **`DocAligner` lcnet100** 이 우선하고, 준비 전 · 로드 실패 · 오프라인 · 추론 오류 시 기존 0KB `detectDocumentCorners()` 로 자동 폴백한다(앱이 멈추거나 깨지지 않는다).
3. 검출된 문서 영역에 **EMA 스무딩된 4모서리**(`CornerSmoother` · alpha 0.4 · 히스테리시스 3프레임 · 큰 변화 0.12 이상이면 리셋)로 부드러운 반투명 에메랄드 다각형 + 4코너 포인트를 그려 촬영될 범위를 보여 준다.
4. **셔터 촬영 시** 검출용 저해상도 프레임이 아니라 **원본 고해상도 `<video>` 프레임**을 캡처해 페이지로 추가한다(보정은 모달을 닫을 때 일괄로). **수동 셔터도 자동 촬영과 같은 연속 촬영 모드**로, 스트림 · 모달을 닫지 않고 다음 페이지를 이어서 촬영한다.
5. **자동 촬영 토글**(기본 OFF · 브라우저 저장소에 남기지 않는 메모리 상태): ON 이면 4모서리 모두 신뢰도 이상 + 직전 프레임 대비 최대 모서리 이동량 ≤ 0.02(화면 2% 이내)가 **2초 연속 유지**될 때 원형 진행 게이지가 차오르고 자동으로 촬영해 페이지를 추가한다. 촬영 직후 **1.5초 쿨다운** + 촬영 시점 대비 모서리 이동(또는 16×12 블록 프레임 변화 점수) ≥ 0.06 이어야 재장전되어 같은 화면을 중복 촬영하지 않는다. 수동 촬영도 `smoother.markCaptured()` · `capturedGridRef` 갱신으로 같은 쿨다운 · 재장전 게이트를 걸어 자동 촬영이 방금 수동 촬영한 페이지를 중복 촬영하지 않는다.
6. **촬영 직후 피드백 · 보정 시점 분리(2026-12-30 멈춤 수정 · 연속 스캔)**: 수동 · 자동 구분 없이 촬영 직후 0.15초 촬영 플래시(`camera-capture-flash` 키프레임)와 `N장 촬영됨 ✓ · 다음 페이지를 비추세요` 토스트(2.6초)를 띄우고, 하단에 누적 장수(수동 + 자동 통합 `capturedCount`)를 담은 `N장 촬영됨 · 완료` 배지 버튼을 표시한다. 카메라가 열려 있는 동안에는 무거운 일괄 보정(2400px 원근 보정 · DocAligner 재추론 · 그림자 제거 필터)을 시작하지 않고 촬영본을 바둑판에만 추가해 두었다가(`pendingScanIdsRef`), 모달을 닫을 때(`완료` · 닫기 · Esc · 파일 선택 전환) `UploadStep` 이 모아 둔 페이지를 처음 세팅된 `defaultOptions` 로 한꺼번에 `enqueueBatch` 로 넣는다 — 카메라 150ms 감지 루프와 보정 큐가 같은 메인 스레드 · ORT 런타임을 놓고 경합해 프리뷰가 수 초 멈추던 문제를 제거. 안전망으로 `utils/ortMutex.ts` 의 전역 promise 체인(`runOrtExclusive`)이 `docAligner.ts` · `uvdoc.ts` 의 모든 `session.run()` 을 직렬화한다.
7. **촬영 순간 사각 스캔 = 기본본(2026-12-30 · 사각 테두리를 그어 놓고 찍자마자 보정하지 않을 이유가 없다)**: 가이드가 테두리를 잡은 촬영(`capture.cornersDetected && capture.corners`)은 그 모서리로 **바로 4점 원근 크롭**(`utils/cameraScan.ts` `cropCameraCaptureToA4` → `warpPerspective`, Canvas 연산만 · ORT 추론 0회 · 실측 약 0.7~1.1초)해 **A4 컬러 스캔본**을 만들고, 그 파일을 타일의 `originalFile`(기본 원본)로 두며 `WorkflowFile.croppedSource = true` 로 표시한다. 그래서 ① 타일은 추가되는 순간부터 이미 사각 컬러 스캔이고, ② `원본 되돌리기` · `원본` 필터(개별 모달 · `보정하기` 일괄)로도 책상이 함께 찍힌 전체 프레임이 아니라 **사각 컬러 스캔본으로 복원**되며, ③ 이미 사각 스캔된 기본본은 일괄 큐 · 개별 모달이 **다시 감지 · 재크롭하지 않고**(`croppedSource` → 전체 프레임 = 무크롭) 테두리 그대로 A4 만 맞춘다. 단 **곡면 펴기 + 기울기 보정을 함께 켜면** UVDoc 이 다시 휘어 놓으므로 펴진 결과에서 4모서리 검출 → `warpPerspective` 재크롭을 한다(일괄 큐 · 개별 모달 같은 순서 · 실측 `maxAbsDiff = 0`). 테두리를 못 잡은 촬영만 전체 프레임을 그대로 쓴다. 무거운 `UVDoc` · 배경 나눗셈 · `DocAligner` 재추론은 여전히 카메라가 열려 있는 동안 돌리지 않는다(프리뷰 멈춤 0).
8. **촬영본 ↔ 프리뷰 비율 · EXIF 방향 정합(2026-12-30 수정 · 실기기 제보)**: `getUserMedia` 프리뷰(`<video>`)와 `ImageCapture.takePhoto()` 정지 사진은 기기에 따라 **종횡비 · 방향이 다르다**(예: 프리뷰 9:16 = 센서 프레임을 꽉 채워 잘라낸 화면, 고화질 사진 3:4 / EXIF Orientation 6 으로 회전 저장). 프리뷰 기준 정규화 모서리를 촬영본에 그대로 적용하면 양옆 책상이 크게 남고 문서가 잘렸다. `utils/cameraScan.ts` 의 `cropCameraCaptureToA4Detailed` · `resolveCaptureCorners` 가 ① `createImageBitmap(file, { imageOrientation: 'from-image' })` 로 **EXIF 방향을 먼저 픽셀에 반영**해 디코딩하고(실패 시 `<img>` 폴백), ② 프리뷰 비율과 2% 이상 다르거나 정밀 테두리 인식 세션이 준비돼 있으면 **실제 촬영본(축소 1024px)에서 `detectDocumentCornersSmart` 재검출**(`runOrtExclusive` 직렬화 유지)하고, ③ 재검출 실패 시 프리뷰가 촬영본을 꼭 채워 잘라낸(cover) 화면이라고 보고 `mapPreviewCornersToCapture` 로 좌표를 역변환해 폴백한다(90° 회전처럼 방향이 다르면 안쪽 4% 여백 · 비율이 같으면 프리뷰 모서리 그대로). `ScanCameraModal` 은 `CapturedScan.previewAspect`(촬영 순간 `<video>` 비율)를 넘기고 `UploadStep` 은 촬영 → 크롭 → 타일 추가를 `captureProcessingRef` 체인으로 촬영 순서대로 직렬 처리한다. 실측: 9:16 프리뷰 + 3:4 촬영본(3000×4000 · EXIF Orientation 6 포함)에서 수정 전 테두리 8% 안 나무 배경 41.5~42.8% → 수정 후 0.02%(cornerSource=`redetected`) · `<video>` 프레임 폴백 0.06%.

**모델 · 표시 규칙**

- `DocAligner` lcnet100(`kittypdf/DocAligner-ONNX` `docaligner-lcnet100.onnx` · Apache-2.0 · **4,767,987 B** · SHA-256 `f4117b78…e79594e` · 커밋 고정 URL)은 `.onnx`/`.wasm` 을 번들 · 저장소에 넣지 않고 Hugging Face CDN(커밋 고정 URL) + jsDelivr 버전 고정 WASM 경로에서만 받는다 — `modelLoader.fetchModelWithProgress`(Cache API · SHA-256 검증 · 스트리밍 진행률 · 취소) + `onnxruntime-web`(WebGPU 우선 → WASM 자동 폴백, `uvdoc.ts` 패턴) 재사용. 두 번째 호출부터는 캐시 즉시 반환(네트워크 0).
- **전처리 · 후처리(실측 검증)**: 입력 `[1, 3, 256, 256]` float32 NCHW · **BGR 0..1** · cv2 `INTER_LINEAR` 하프픽셀 스트레치(레터박스 없음) / 출력 `heatmap [1, 4, 128, 128]` 채널 순서 **`[tl, tr, br, bl]`** → 0.2 미만 0 → 8비트 Otsu 이진화 → 최대 면적 8-연결 요소 무게중심 → 정규화 `((cx+0.5)/128, (cy+0.5)/128)`. 모서리 신뢰도 = 채널 peak, 전체 신뢰도 = 4모서리 peak 최솟값.
- **저조도 보정(2026-12-31)**: 추론 직전 256×256 BGR 입력 버퍼의 휘도(Y) 256빈 히스토그램에서 평균 · 2%·98% 퍼센타일을 재서, 평균이 **110 미만**인 어두운 프레임만 **휘도 2%~98% 퍼센타일 스트레치 + 평균 기반 적응형 감마(0.5~0.7)** 를 입력 버퍼에만 적용한다(원본 ImageData · 촬영 사진 불변 · 실측 inputMutated 0건). 밝은 프레임(평균 ≥ 110)은 보정 0회 · 비용 0. 1차 추론이 `null` 이고 평균이 **110~150** 이면 보정본으로 1회만 재시도한다(밝은 프레임 실패는 재시도 없음 · 150ms 감지 주기 안에 들어와 WASM 실측 63 → 127ms). heatmap 임계값은 0.3 → **0.2** 로 낮췄으나 문서 없는 배경 9종(밝음 · 어두움 · 복잡 무늬)의 최대 peak 는 0.03 미만으로 오검출 0건. **실측(Chromium WASM · 실제 ONNX · 노이즈 포함 합성 픽스처)**: 카메라 감지 크기 320px 저조도 양성 22장 중 개선 전 검출 18(정답 16 · 평균오차 5.98px · 신뢰도 0.857) → 개선 후 검출 18(정답 18 · 평균오차 3.07px · 신뢰도 0.891), `ll20_shadow_doc`(20% + 그림자) · `ll40_colored_doc` 미검출 → 3.7px · 3.3px(full-size), `ll30/ll40_white_on_white` 39px · 29.3px 오검출 → 4.2px · 6.5px, `colored_doc`(cam320, 평균 147) null → 3.9px(폴백 재시도), `white_on_white_soft` · 극저조도 흰-위-흰은 여전히 미검출(회귀 아님). 정상 밝기 문서는 보정 0회로 개선 전과 같은 결과(오차 ±0.5px). `detectCornersWithDocAligner` · `detectDocumentCornersSmart` 에는 `allowLowLightRetry` 옵션(기본 `true`)이 있지만 **실시간 카메라 프리뷰 · 정지 촬영 · 보정 모달 모두 기본값 `true` 로 통일**해 쓰서 화면의 초록 테두리와 촬영 후 결과가 어긋나지 않는다(프리뷰만 재시도를 끄는 운용 안 함).
- 화면 문구는 기술 용어 없이 `스캔 가이드 준비 중… (NN%)` · `정밀 테두리 인식 준비됨` · `기본 테두리 안내로 동작 중` 을 쓴다(`ModelProgressBar` 의 `label` · `ariaLabel` prop 재사용).
- 일괄 스캔 보정(`useScanQueueStore`) · `ScanEnhanceModal` 의 초기 4모서리 감지도 카메라에서 정밀 테두리 인식 세션이 **이미 준비된 경우에만** 재사용한다 — 추가 다운로드 · `useUvdoc=false` 일 때 30MB UVDoc 요청 0건 원칙은 그대로다.
- **실측(2026-12-30 · Chromium WASM)**: 흰 책상(235~245) 위 흰 종이(251, 얇은 테두리 그림자)에서 기존 0KB 감지 `null`(미검출) → 정밀 인식 평균 오차 **5.0px (정규화 0.25%)** · 신뢰도 0.852. 기울어진 문서 5.5 → 2.7px, 그림자 문서 4.3 → 2.0px, 어두운 책상 4.3 → 1.9px. 추론 약 **65ms**(전처리 1ms · 후처리 1ms) · EMA 지터 −74.4%(프레임 간 44.7 → 11.5px, 2000px 대각 기준) · 자동 촬영 토글 ON 2초(2026-12-31 0.7초→3초→2초 조정) 안정 유지 후 1회 발동 · 같은 화면 중복 촬영 0회.

**필수 조건 · 제약**

- **HTTPS 필수**(`localhost` 제외, HTTP에서는 `getUserMedia`가 차단됨)와 **카메라 권한 허용 팝업**이 필요하다.
- 브라우저 카메라 프리뷰는 기기 기본 카메라 앱보다 초점 · HDR이 아쉬울 수 있다(iOS Safari 등).
- 테두리 그림자조차 없는 흰 배경 위 흰 종이(부드러운 그림자만 있는 극한 조건)는 저신뢰(0.55)로 모서리 일부가 어긋날 수 있다 — 이 한계는 실측으로 기록해 둔다.

---

### 1-17. ADR-017 · 온디바이스 AI 실행을 전용 Web Worker 로 분리 — "페이지 응답 없음" 제거

**문제(2026-12-31 · 실기기 피드백 #23438 · #23443)**: 보정을 처음 시작할 때 Chrome 이 **"페이지 응답 없음(Page Unresponsive)"** 팝업을 띄웠다. 원인은 온디바이스 AI 의 무거운 작업이 모두 **메인 스레드**에서 동기로 돌았기 때문이다 — `InferenceSession.create()` 가 30MB+ 모델(LaMa 36.9MB · UVDoc 31.7MB)을 RAM 세션으로 컴파일하고, WASM 단일 스레드 `session.run()` 이 LaMa 기준 1장 13~17초 동안 메인 스레드를 붙잡는다. 네트워크가 느린 곳 · 저사양 모바일에서는 첫 다운로드까지 겹쳐 사용자가 "오류인 줄 알고 이탈"할 수 있는 수준이었다.

**결정**: 세 모델(`LaMa` · `UVDoc` · `DocAligner`)의 **세션 준비 · 다운로드 · 추론 · 전처리/후처리를 전용 Web Worker** 로 옮긴다.

- **`frontend/src/workers/onnxWorker.ts`** — Vite **ES module worker**(`new Worker(new URL('../workers/onnxWorker.ts', import.meta.url), { type: 'module' })`). Worker 안에서 `onnxruntime-web`(`env.wasm.wasmPaths` = jsDelivr 버전 고정 CDN · `numThreads = 1` · `proxy = false` · `InferenceSession.create` · `session.run`)을 실행하고, 세 모델의 로드·캐시(`fetchModelWithProgress` · Cache API `pdf-ocr-models-v1`)·세션 보관·추론을 **하나의 promise 체인으로 직렬** 실행한다(Worker 단일 큐이므로 기존 `ortMutex` 의 직렬화 효과가 그대로 유지된다). `cancel` 메시지는 큐를 거치지 않고 진행 중인 다운로드를 즉시 중단한다.
- **Transferable** — RGBA 픽셀 · 마스크 · 추론 결과 버퍼는 `ArrayBuffer` 소유권만 넘겨 복사 오버헤드를 없앤다. 메인 스레드는 결과 버퍼를 `putImageData` 로 캔버스에 붙이기만 한다.
- **`frontend/src/utils/onnxWorkerClient.ts`** — Promise 기반 RPC(`requestId` 매칭) · 진행률 구독 · `AbortSignal`(→ `cancel` 메시지) · 요청 타임아웃(로드 15분 · LaMa 20분 · UVDoc 5분 · DocAligner 2분) 안전장치 · Worker RAM 세션 `ready`/`provider` 미러(`isDocAlignerSessionReady()` 같은 동기 확인 함수 유지) · **Worker 미지원/생성 실패/타임아웃 시 `OnnxWorkerFallbackError` 로 대기 요청을 모두 거절하고 `legacy` 모드로 전환**한다.
- **`frontend/src/utils/onnxMath.ts`** — 전처리 · 후처리 · 팽창 · 합성 등 순수 연산을 DOM 의존 없이 분리해 **Worker 와 메인 스레드 폴백이 같은 코드**를 쓴다(두 경로 결과가 픽셀 단위로 같다). `onnxModels.ts`(모델 URL · SHA-256 · 크기) · `onnxWorkerProtocol.ts`(메시지 · Transferable 타입)도 분리했다.
- **호출부 시그니처 유지** — `lamaInpaint.inpaintWithLama` · `uvdoc.loadUvdocSession`/`dewarpWithUvdoc` · `docAligner.loadDocAlignerSession`/`detectCornersWithDocAligner`/`detectDocumentCornersSmart` 는 그대로이고, 내부에서 Worker 를 쓰다 실패하면 **기존 메인 스레드 구현으로 조용히 폴백**한다(회귀 방지). `load*Session()` 이 돌려주는 값은 Worker 경로에서 불투명 핸들(실제 세션은 Worker RAM 안)이다.
- **진행 phase 구분** — `checking` → `downloading`(첫 CDN 다운로드 · 캐시 미스) → `verifying` → `caching` → `initializing`(캐시 히트이거나 다운로드 후 **RAM 세션 컴파일**) → `running`(실제 추론) → `ready`. 화면 문구(`utils/modelProgressCopy.ts` · `ModelProgressBar` · `FingerProgressBanner`)는 단계에 따라 **첫 다운로드 `처음 준비 중… (NN%)` + `다음부턴 훨씬 빨라요`**, **캐시 히트 초기화 `지우기 도구 불러오는 중…` · `곡면 펴기 불러오는 중…`**(숫자 없이 진행 바), **복원 `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요`** 로 나눠 "네트워크가 느린 것인지 앱이 멈춘 것인지" 오해를 없앤다. 기술 용어(`ONNX` · `WASM` · `WebWorker` · 모델명)는 화면에 쓰지 않는다.
- **빌드** — `vite.config.ts` 에 `worker: { format: 'es', plugins: () => [ortWasmCdnFallback()] }`. Worker 청크도 `onnxruntime-web` 을 동적 import 하므로 ES module worker 가 필요하고, 기존 `ortWasmCdnFallback` 플러그인을 Worker 번들에도 적용해야 14.8MB · 28.7MB `.wasm` 이 정적 에셋으로 복사되지 않는다. 검증: `npm run build` 산출물에 `.wasm` · `.onnx` **0건**, Worker 청크 23.5KB(`assets/onnxWorker-*.js`).

**실측(Chromium · 실제 ONNX 3종 · WASM · 로컬 mock CDN)**

| 구간 | Worker 경로 메인 스레드 rAF 최대 간격 | 같은 작업을 메인 스레드에서 (Worker 없이) |
| --- | --- | --- |
| DocAligner 로드(4.8MB 다운로드 + 세션 컴파일) | **17.6ms** | 217ms (하트비트 217ms) |
| DocAligner 추론(320px 프레임) | **16.8 ~ 19.0ms** | 17 ~ 19ms |
| UVDoc 로드(31.7MB + 세션 컴파일) | **29.3ms** | 158.9ms |
| UVDoc 추론(1200px 원본) | **19.5ms** | **1,161.7ms** |
| LaMa 첫 요청(36.9MB 다운로드 + 세션 컴파일 + 추론, 약 19.8초) | **23.3ms** | **20,640.6ms** |
| LaMa 재추론(약 12.8초) | **21.9ms** | **13,993.6ms** |
| 일괄 보정 모델 준비 구간(UI) | **26.3 ~ 47.5ms** | — |
| 개별 모달 손가락 지우기 준비 / 추론 구간(UI) | **90.8ms / 94.0ms** | — |

(유휴 상태 rAF 간격 16.9ms — Worker 경로의 모든 구간이 유휴와 같은 수준이다. 메인 스레드 실행 시 20.6초짜리 프레임 정지가 Chrome "페이지 응답 없음" 팝업의 원인이었다.)

**최종 검증 실행 재측정(2026-12-31 · 같은 조건, Chromium · 실제 ONNX 3종 · WASM)**: 메인 스레드 rAF 최대 간격 — LaMa 첫 요청 **20,666.5ms → 21.3ms** · 재추론 **14,199.8ms → 20.8ms** · UVDoc 추론 **1,122.2ms → 19.3ms** · DocAligner 로드 **222.2ms → 19.0ms** (유휴 17.3ms). 두 실행 모두 Worker 경로는 20ms대이고, 경로 간 출력 체크섬 · 모서리 좌표 · 신뢰도가 완전히 같다.

**결과 동일성**: LaMa 출력 체크섬(FNV-1a) `3805204200` 동일 · 마스크 안 잔여 살색 **0%** · 팽창 마스크 밖 `maxAbsDiff = 0` · `disable_quant_qdq: '1'` 유지, UVDoc 체크섬 `1153191208` · 크기 `649×938` 동일, DocAligner 세 프레임 모서리 좌표 · 신뢰도 · `lowLightBoosted` 완전 일치(저조도 110~150 프레임 보정 재시도 기본 `true` 유지). 다운로드 도중 취소하면 0.9초 만에 `AbortError` 로 끝나고(세션 미준비 유지) 다음 요청은 정상 완료된다 — Worker 는 취소 후에도 살아 있다.

**대안과 기각 이유**: ① `env.wasm.proxy = true`(ORT 자체 proxy worker) — 모델 로드 · 전처리 · 후처리 · 그리드 리샘플은 여전히 메인 스레드에 남고, 취소 · 진행률 · Transferable 제어가 어렵다. ② 전체 파이프라인을 Worker 로 옮기기 — `docScan.ts` · `fingerMask.ts` 가 `HTMLCanvasElement` · `ImageData` 에 의존해 대규모 이식이 필요하고, 캔버스 연산은 수백 ms 수준이라 팝업의 원인이 아니었다. ③ 서버 추론 — 무료 · 온디바이스(서버 업로드 없음) 원칙(ADR-013)과 비용에 어긋난다.

---


## 2. 프로젝트 구조

```
pdf-ocr-studio/
├── README.md                    # 프로젝트 소개만 (간결)
├── .docs/                       # 상세 문서
│   ├── architecture.md          # 이 문서 (구조 · 설정 · ADR)
│   ├── requirements/            # 요구사항 명세(FR-001~050 · NFR-001~032 · WORKFLOW-001)
│   └── spec/
│       ├── database/erd.md      # Mermaid ERD + 테이블 명세
│       ├── api/README.md        # API 명세 자리
│       └── auth/README.md       # 인증 명세 자리
├── backend/                     # Spring Boot 4.2.1 (Gradle 9.9.4, Java 17)
│   ├── build.gradle
│   ├── gradlew / gradlew.bat
│   └── src
│       ├── main
│       │   ├── java/com/example/starter
│       │   │   ├── StarterApplication.java
│       │   │   ├── aop/                 # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── config/              # WebConfig, WebDevConfig, SpaRoutingInterceptor,
│       │   │   │                        # MultiDataSourceConfig, JpaAuditConfig, SwaggerConfig
│       │   │   ├── controller/api/      # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── domain/
│       │   │   │   ├── entity/          # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   │   ├── auth/            # AuthController, AuthService, AuthSession, dto   (데모 세션 → Google OAuth 로 교체 예정)
│       │   │   │   └── sample/          # Sample, SampleRepository, SampleService, SampleController, dto (예제 골격)
│       │   │   ├── error/               # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── interceptor/         # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── log/                 # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── service/             # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── client/              # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   ├── util/                # 표준 패키지 (빈 패키지 · .gitkeep)
│       │   │   └── common/              # 스타터 공통 골격 (현행 유지 · 단계적 이관)
│       │   │       ├── entity/BaseEntity.java
│       │   │       ├── response/ApiResponse.java
│       │   │       └── exception/       # ErrorCode, BusinessException, GlobalExceptionHandler
│       │   └── resources/               # application.yml, application-dev.yml
│       └── test
│           ├── java/com/example/starter # SampleControllerTest, SampleServiceTest, SampleRepositoryTest
│           └── resources/application-test.yml
└── frontend/                    # React 19 + TypeScript + Vite
    ├── vite.config.ts           # server.proxy: /api → http://localhost:8080, build.outDir → backend static,
    │                            # ortWasmCdnFallback 플러그인(정적 .wasm 0건) · worker.format 'es' + worker.plugins
    ├── index.html
    └── src
        ├── assets/              # fonts/NotoSansKR-subset.ttf (OCR 텍스트 레이어용 한글 서브셋 폰트 · OCR 시 지연 로딩)
        ├── components/
        │   ├── ui/              # AppHeader, Button, IconButton, Logo, MobileActionBar, SegmentedControl, StepIndicator
        │   └── workflow/        # ModeStep, UploadStep, OcrStep, MergeStep, CompleteStep, ScanCameraModal, ScanEnhanceModal,
        │                        # FloatingSelectionBar, StickyActionBar, PdfPreview, ScanEnhanceSpinner, ScanQueueProgressBar,
        │                        # TextRecognitionSpinner, ModelProgressBar
        │                        # upload/ (ImageGrid, ImageTile, ImageZoomModal, SortControls, ThumbnailHoverPreview, useFileSort, useGridMultiDrag)
        │                        # scan/   (FingerProgressBanner, ScanControlPanel, ScanPreviewCanvas)
        │                        # ocr/    (OcrSettingsBar, OcrTaskGrid, OcrRetryPicker)
        ├── hooks/               # queryKeys.ts, useAuth.ts, useSamples.ts, useModalHistoryBack.ts, useUnsavedWorkGuard.ts
        ├── i18n/                # ko.ts (스텝 메타데이터 · 공통 문구)
        ├── store/               # usePdfWorkflowStore.ts (워크플로 전역 상태 · WorkflowFile 2층 캐시 — Zustand, 메모리 전용)
        │                        # useScanQueueStore.ts (일괄 스캔 보정 큐 · 기본 옵션)
        ├── routes/              # AppRoutes.tsx (/, /upload, /ocr, /merge, /complete), WorkflowLayout.tsx
        ├── utils/               # PDF · 텍스트 인식: pdfjs.ts, pdfToImages.ts, pdfEngine.ts, ocr.ts, taskQueue.ts, ocrError.ts
        │                        # 스캔 보정: docScan.ts, cameraScan.ts, docAligner.ts, cornerSmoother.ts, fingerMask.ts, lamaInpaint.ts, uvdoc.ts, inpaintProjection.ts, ortMutex.ts
        │                        # 온디바이스 AI 실행: onnxModels.ts, onnxMath.ts, onnxWorkerClient.ts, onnxWorkerProtocol.ts, modelLoader.ts, modelProgressCopy.ts
        │                        # 공통: cn.ts, format.ts, download.ts, zip.ts, imageFiles.ts, alerts.ts(SweetAlert2)
        ├── workers/             # onnxWorker.ts (전용 ES module Worker — DocAligner · UVDoc · LaMa 세션 초기화 · 추론 · 단일 큐)
        ├── api/                 # client.ts(axios + 인터셉터), auth.ts, samples.ts (스타터 · 현행 유지)
        ├── layouts/             # AuthLayout.tsx (인증 가드) (스타터 · 현행 유지)
        ├── pages/               # LoginPage.tsx, SamplePage.tsx (스타터 · 현행 유지)
        ├── App.tsx              # AppRoutes 렌더
        └── main.tsx             # QueryClientProvider + BrowserRouter
```

- 현재 코드의 `domain/sample`과 `LoginPage` 데모는 스타터에서 가져온 **골격 예제**다. `pdf-ocr-studio` 도메인(`convert`, `ocr`, `preset`, `history`, `drive`)을 추가하면서 교체 · 확장한다.
- 빈 표준 폴더는 Git이 빈 디렉터리를 추적하지 않으므로 각 폴더에 `.gitkeep`을 두었다. 실제 코드가 들어가면 `.gitkeep`은 지워도 된다.

### 2-1. 프론트엔드 표준 폴더 구조 (`frontend/src/`)

지정된 표준 폴더다. 비어 있더라도 먼저 만들어 두고(`.gitkeep`), 새 화면 · 기능은 이 폴더 경계 안에 배치한다. 스타터에서 이어받은 `api/`, `layouts/`, `pages/`는 이번 작업에서 이동 · 삭제하지 않고 **현행 유지**하며, 아래 두 번째 표에 역할을 함께 적어 오해가 없게 한다.

**표준 폴더 (생성 완료)**

| 폴더 | 역할 | 현재 상태 |
| --- | --- | --- |
| `assets/` | 이미지 · 아이콘 · 폰트(예: Searchable PDF용 `NotoSansKR` 서브셋) 등 빌드에 포함되는 정적 자원 | 사용 중 — `fonts/NotoSansKR-subset.ttf` (한글 전체 음절 + 라틴 서브셋, 2.4MB, OCR 시에만 지연 로딩) |
| `components/` | 여러 화면에서 재사용하는 UI 컴포넌트. 기본 컴포넌트(버튼 · 모달 · 입력)와 도메인 조합 컴포넌트를 분리해 둔다 | 사용 중 — `ui/` 기본 컴포넌트 7종, `workflow/` 스텝 컴포넌트 5종(Image → PDF 5단계 · PDF → Image 4단계) + `PdfPreview` + `TextRecognitionSpinner`(텍스트 인식 `T` 원형 스피너) + `ScanEnhanceSpinner`(스캔 보정 `✨` 원형 스피너) + `scan/FingerProgressBanner`(상단 fixed 손가락 지우기 진행 배너) |
| `hooks/` | TanStack Query 훅 · 브라우저 API 래퍼 등 재사용 로직 | 사용 중 — `queryKeys.ts`, `useAuth.ts`, `useSamples.ts` |
| `i18n/` | 다국어 메시지 리소스와 언어 설정. 화면 문자열은 키로 분리해 두고 언어 확장 시 여기에 연결한다 | 사용 중 — `ko.ts` (스텝 메타데이터 · 공통 액션 문구 · 경로→스텝 매핑) |
| `store/` | 여러 페이지(라우트)에 걸친 전역 클라이언트 상태 관리 — Zustand store | 사용 중 — `usePdfWorkflowStore.ts` (PDF 변환 · 텍스트 인식 워크플로 상태 · 액션, persist 미사용 · 메모리 전용) |
| `routes/` | 라우트 정의(경로 ↔ 화면 매핑, 인증 가드 라우트 구성). 현재 `App.tsx`에 있는 라우팅을 옮겨 온다 | 사용 중 — `AppRoutes.tsx`, `WorkflowLayout.tsx` (스텝 공통 레이아웃) |
| `utils/` | 도메인과 무관한 순수 유틸 함수(형식 변환 · 파일 크기 · 다운로드 · 날짜 등) | 사용 중 — `cn.ts`, `format.ts`, `download.ts`, `zip.ts`, `imageFiles.ts`, `pdfjs.ts`, `pdfToImages.ts`, `pdfEngine.ts`, `ocr.ts`, `taskQueue.ts`(5병렬 슬라이딩 윈도우 태스크 큐), `ocrError.ts`(텍스트 인식 오류 진단 분류), `docAligner.ts`(경량 AI 문서 테두리 감지 — DocAligner lcnet100 CDN 지연 로딩), `cornerSmoother.ts`(EMA 모서리 스무딩 · 안정도 판별 · 자동 촬영 게이트), `ortMutex.ts`(onnxruntime-web `session.run()` 전역 직렬화 락 — 카메라 감지 루프 · 보정 큐 동시 추론 방지), `fingerMask.ts`(0KB 테두리 피부톤 손가락 마스크 자동 감지 — 문서 영역 기준 · 국소 종이색 복원 `inpaintMask` 폴백), `lamaInpaint.ts`(LaMa 양자화 ONNX 패치 크롭 인페인팅 — CDN 지연 로딩 · Cache API · SHA-256 · `disable_quant_qdq: '1'` · WebGPU→WASM 폴백 · 0KB 자동 폴백), `inpaintProjection.ts`(손가락 지우기 결과 역투영 — `invertHomography` · `projectInpaintToSource`: 지운 영역을 호모그래피 역변환으로 작업용 원본에 덮어쓰기), `alerts.ts`(SweetAlert2 공통 알림 — 스캔 설정 · 일괄 보정 확인 · `confirmResetInpaintForOriginal` · `isAlertOpen`) · `onnxModels.ts`(모델 URL · SHA-256 · 크기) · `onnxMath.ts`(LaMa · UVDoc · DocAligner 순수 연산 — Worker · 폴백 공용) · `onnxWorkerClient.ts`(Worker RPC · 취소 · 타임아웃 · 폴백) · `onnxWorkerProtocol.ts`(Worker 메시지 타입) · `modelProgressCopy.ts`(진행 문구 단계 구분) |
| `workers/` | 전용 Web Worker 엔트리 — 메인 스레드를 막지 않는 무거운 실행(온디바이스 AI 세션 초기화 · 추론 등) | 사용 중 — `onnxWorker.ts` (Vite ES module worker · `LaMa` · `UVDoc` · `DocAligner` 세션 준비 · 추론 · 전처리/후처리를 단일 큐로 직렬 실행 · ADR-017) |

**스타터에서 이어받은 폴더 (현행 유지 · 전환 전)**
| 폴더 | 역할 | 현재 상태 |
| --- | --- | --- |
| `api/` | Axios 인스턴스(`client.ts`, 요청/응답 인터셉터)와 서버 API 호출 함수(`auth.ts`, `samples.ts`) | 현행 유지 — 호출부를 새 구조로 옮길 때 단계적 이관 |
| `layouts/` | 인증 가드 등 공통 레이아웃(`AuthLayout.tsx`) | 현행 유지 |
| `pages/` | 라우트 단위 화면(`LoginPage.tsx`, `SamplePage.tsx`) | 현행 유지 |

**PDF 변환 · 텍스트 인식 워크플로 UI — Image → PDF 5단계 · PDF → Image 4단계 (2026-12-29 추가, `FR-044` · `WORKFLOW-001`)**

- **라우트 · 동적 단계**: `/`(작업 선택, 무로그인 진입) → `/upload` → `/ocr` → `/merge` → `/complete` 다섯 라우트를 모두 `WorkflowLayout`(레퍼런스 레이아웃 라우트) 아래에 두어, 스텝을 옮겨 다녀도 전역 상태(작업 유형 · 첨부 파일 · 텍스트 인식 설정 · 변환 옵션 · 결과)가 유지된다. 파일과 API 키는 브라우저 메모리에만 두고 저장소 · 서버에 남기지 않는다. **Image → PDF 는 5단계**(`작업 선택 → 파일 첨부 → 텍스트 인식 → 변환 설정 → 완료`), **PDF → Image 는 텍스트 인식 단계 없이 4단계**(`작업 선택 → 파일 첨부 → 변환 설정 → 완료`)다. `i18n/ko.ts` 의 `stepsForMode(mode)` 가 작업 유형에 맞는 스텝 목록을 돌려주고 `StepIndicator` 가 데스크톱 라벨 · 모바일 `N / 4` · `N / 5` 와 세그먼트 바(4칸 · 5칸)를 그에 맞춰 표시한다. PDF → Image 는 `/upload` 의 `다음 단계`가 `/ocr` 를 건너뛰어 `/merge` 로 직행하고, `/ocr` 에 직접 진입하면 `/merge` 로 리다이렉트하며, `/merge` 의 `이전` 은 `/upload` 로 간다.
- **상태 관리 (Zustand)**: 여러 페이지에 걸친 워크플로 상태는 `src/store/usePdfWorkflowStore.ts` 의 Zustand store(`usePdfWorkflowStore`)가 보관한다. 이전의 React Context(`WorkflowProvider` + `useReducer`)는 Zustand 로 전환해 제거했고, `WorkflowLayout` 은 Provider 래퍼 없이 `Outlet` 만 렌더한다. 상태(`mode` · `files` · `ocrEnabled` · `ocrApiKey` · `ocrPages` · `pdfOptions` · `imageOptions` · `result`)와 액션(`setMode` · `attachFiles` · `removeFile` · `moveFilesTo` · `clearFiles` · `setApiKey` · `applyOcr` · `skipOcr` · `setPdfOptions` · `setImageOptions` · `setResult` · `reset`)을 한 store 에 둔다. `files` 의 각 항목(`WorkflowFile`)은 `kind: 'image'`(이미지 1장) 또는 `kind: 'pdf-page'`(PDF 1페이지 — 원본 `File` 인 `sourceFile` 을 같은 PDF 의 페이지 항목들이 공유하고, `sourceFileName` · `pageNumber`(원본 1-based) · `sourcePageCount` · `previewUrl`(썸네일 ObjectURL) · `width`/`height` · `size` 를 가진다)이다. 이미지 항목은 최초 첨부·촬영 시점의 컬러 원본을 `originalFile`로 스냅샷해 두고(보정 결과로 `file` · `previewUrl` 이 바뀌어도 유지), `replaceFile(id, file)` 로 보정 결과를 교체할 때 최초 보정이면 현재 `file` 을 `originalFile` 로 보관한다(이전 미리보기 `previewUrl` 의 `URL.revokeObjectURL` 은 새 미리보기로 DOM 이 바뀐 뒤로 미뤄 아직 불러오는 중인 썸네일의 콘솔 오류를 막는다). 일괄 보정 큐 · 개별 보정 모달은 항상 `originalFile ?? file` 을 입력으로 다시 보정하며 스캔 필터 `원본` 은 보정 없이 원본 파일로 되돌린다. `attachFiles(incoming, onProgress?)` 는 첨부 파일을 모드에 맞게 검증·준비하며 진행률(완료 페이지 수 / 전체 페이지 수)을 콜백으로 알려 준다. 첨부 파일 미리보기와 생성 결과 이미지의 ObjectURL 은 파일 삭제 · 전체 비우기 · `setResult` · `reset` · 작업 유형 변경 시 `URL.revokeObjectURL` 로 해제한다(페이지 항목 삭제 시 해당 페이지의 썸네일 `previewUrl` 만 해제하고, 공유 `sourceFile` 은 ObjectURL 이 아니므로 건드리지 않는다). **`persist` 미들웨어는 사용하지 않는다** — Vision API 키(`ocrApiKey`)와 파일은 브라우저 저장소(`localStorage` · `sessionStorage`)에 남기지 않는 메모리 전용이다. 텍스트 인식 상태(`ocrEnabled` · `ocrApiKey` · `ocrPages`)는 Image → PDF 경로에서만 쓴다.
- **스타터 경로 유지**: `/login`, `/samples`(`AuthLayout` 보호)는 그대로 둔다. 스타터 화면 스타일은 Tailwind preflight 와 충돌하지 않도록 `index.css` 에서 `.legacy-scope` 아래로 스코프를 좁혔다.
- **스타일**: Tailwind CSS v4 (`@tailwindcss/vite` 플러그인 + `index.css` 의 `@import "tailwindcss"`, CSS-first 설정) · `lucide-react` 아이콘. `utils/cn.ts` 는 `tailwind-merge` 로 className 을 병합해 `Button` size 의 패딩(`px-5` · `px-3`)과 호출부의 `p-0` 같은 충돌 유틸리티가 뒤에 온 값으로 덮이게 한다(아이콘 전용 `w-12` · `w-9` 버튼의 패딩 — 모바일 뒤로가기 화살표 22px · 데스크톱 20px). 데스크톱은 중앙 카드 + 상단 스텝 바, 모바일(`md` 미만)은 컴팩트 헤더 · 세그먼트 진행 바 · 하단 고정 CTA 바(`MobileActionBar`)를 사용한다.
- **2단계 파일 첨부(바둑판 그리드 — 이미지 · PDF 페이지 공통)**: 반응형 바둑판 그리드(`grid-cols-2` → `sm:grid-cols-3` → `md:grid-cols-4`) 타일(순서 배지 · 선택 체크 · 개별 삭제 · 캡션)로 표시한다. Image → PDF 는 첨부한 이미지 1장이 항목 1개이고, **PDF → Image 는 첨부한 PDF(1개 이상)의 각 페이지가 `kind: 'pdf-page'` 항목으로 즉시 펼쳐져 같은 그리드에서 순서 변경 · 다중 선택 · 삭제를 한다**. 첨부 직후 `utils/pdfToImages.ts` 의 `renderPdfThumbnails` 가 페이지별 썸네일(최대 변 480px · 최대 배율 0.8, JPG)을 만들어 바둑판 타일에 보여 주고, 렌더링 중에는 진행 상태(`페이지 불러오는 중… N / M`)를 표시한다. PDF 페이지 타일 캡션은 원본 PDF 파일명과 원본 페이지 정보(`원본 p.N / M`)를 보여 주고, 좌상단 파란 순서 배지는 **현재 출력 순서(1, 2, 3…)** 를 표시한다. 순서 변경은 Pointer Events 기반으로, 모바일은 길게 눌러(380ms) 선택 모드 진입 → 탭으로 다중 선택 → 선택 카드 다시 길게 눌러(320ms) 묶음 드래그(플로팅 스택 프리뷰 · 삽입선 · 대상 강조) → 드롭 시 상대 순서를 유지한 채 이동한다. 데스크톱은 마우스 드래그와 체크 · Shift/Ctrl 클릭 묶음 드래그, 선택 툴바(`N개 선택됨` · 전체 선택 · 앞/뒤 이동 · 선택 삭제 · 완료)를 제공한다. 상태는 `usePdfWorkflowStore` 의 `moveFilesTo`(ids · targetId · before) 액션으로 반영한다.
- **변환 설정(Image → PDF 4단계 · PDF → Image 3단계) · 내보내기 파일명**: 페이지 순서 조작은 2단계로 일원화하고, 최종 페이지 미리보기(**읽기 전용**, 현재 순서대로 `N페이지` · `순서 바꾸기` → `/upload`) · 출력 옵션 · 파일명 입력란을 둔다. Image → PDF 는 용지 · 방향 · 여백 + 내보내기 파일명(`.pdf`), PDF → Image 는 출력 포맷(PNG · JPG) · 해상도(1x · 2x) + **압축 파일명**(`.zip`, 기본값 `{첫 PDF 파일명}_images`)을 지정한다. 파일명은 `utils/format.ts` 의 `sanitizeFileNamePart` · `finalizeFileNamePart` 로 금지 문자(`\\ / : * ? " < > |`) · 제어 문자를 제거하고 중복 확장자 · 빈 값을 정리해 기본값(`PDF_OCR_Studio_YYYYMMDD-HHmmss` · `{첫 PDF 파일명}_images`)으로 폴백하며 확장자(`.pdf` / `.zip`)는 입력칸 오른쪽에 고정 표시한다. 입력한 이름은 `WorkflowResult.fileName` 으로 전달되어 `CompleteStep` 다운로드 파일명에 그대로 쓰이고, 파일은 브라우저 기본 다운로드 경로에 저장된다.
- **실제 처리(브라우저 로컬)**: Image → PDF 는 `pdf-lib` 로 페이지 크기(A4 · Letter · 원본 비율) · 방향 · 여백을 적용해 병합(`utils/pdfEngine.ts`, OCR 시 `@pdf-lib/fontkit` + 서브셋 폰트로 투명 텍스트 레이어). PDF → Image 는 내보낼 때 현재 순서의 페이지 항목에서 `sourceFile` + `pageNumber` 를 고해상도로 다시 렌더링(`utils/pdfToImages.ts` 의 `renderPdfPageRefsToImages` — 같은 원본 PDF 문서는 한 번만 열어 재사용, 1x=1.5배 · 2x=3배)해 `page-01`, `page-02` … 순번 파일명으로 무압축 ZIP 생성기(`utils/zip.ts`)에 묶는다. 진행률은 `N / M 페이지 변환 중…` 으로 표시한다. 텍스트 인식(OCR)은 Image → PDF 모드의 선택 단계에서만 쓰며, 사용자 API 키로 브라우저에서 Google Cloud Vision `DOCUMENT_TEXT_DETECTION` 을 직접 호출(`utils/ocr.ts`)해 단어 Bounding Box 위치에 투명 텍스트 레이어를 얹은 Searchable PDF 를 만든다. PDF → Image 모드에는 텍스트 인식 단계가 없고, `MergeStep` 의 텍스트 인식 상태 배지 · 최종 페이지 요약/결과 카드의 텍스트 인식 항목과 `CompleteStep` 의 텍스트 인식 행도 숨긴다.
- **완료 화면**: 생성된 PDF 는 `pdf.js` 로 다시 렌더링한 페이지 썸네일로 미리보기하고, 지정한 파일명으로 실제 Blob 다운로드 · `새 작업 시작` 을 제공한다. 데스크톱은 결과 카드 안, 모바일(`md` 미만)은 하단 고정 바에만 버튼을 표시해 중복을 없앴다. 결과 카드의 텍스트 인식 행은 Image → PDF 결과에만 표시한다.
- **화면 표기 `텍스트 인식`**: 사용자에게 보이는 문구에서는 `OCR` 대신 `텍스트 인식` 이라고 쓴다(스텝 라벨 · 제목 · 배지 · 버튼 · 안내 · 상태/결과 라벨 · 검증 메시지 · `ModeStep` 특징 칩 `텍스트 인식 (선택)`). 브랜드명 `PDF OCR Studio`(로고 · PDF 메타데이터) · 기본 파일명 `PDF_OCR_Studio_YYYYMMDD-HHmmss` · URL `/ocr` · 코드 식별자(`OcrStep`, `ocr.ts` 등)는 그대로 둔다.
- **텍스트 인식 태스크 큐 · `T` 스피너 · 오류 진단 · 선택 재시도 (2026-12-29 추가, `WORKFLOW-001`)**:
  - **태스크 큐(`utils/taskQueue.ts`)**: 텍스트 인식 POST 요청을 `{ key, url, request, timeoutMs?, parseResponse }` 형태의 `QueuedPostTask`(텍스트 인식은 `OcrQueuedTask` — `key`=파일 ID) 객체로 변수화해 큐(`tasksByKey`)에 적재하는 범용 `TaskQueue` 를 둔다. `concurrency` 기본 **5** 의 슬라이딩 윈도우로, 1개가 끝나는 즉시(성공·실패 무관) 대기 중인 다음 태스크를 바로 시작한다(`Promise.all` 청크 방식 금지). 태스크 상태 변화는 `onTaskUpdate(key, { status: 'queued' | 'running' | 'success' | 'error', error?, attempt?, result? })` 로 알리고, `retryFailed(keys?)` 는 지정한 key의 실패 태스크 **원본 객체를 그대로** 다시 큐에 투입한다(이미 성공한 태스크는 재호출하지 않음). `cancel()` · 외부 `AbortSignal` 로 페이지 이탈 · 언마운트 시 진행 중 요청과 대기 태스크를 안전하게 중단한다. API 키가 담긴 URL 이 태스크 객체에 있으므로 브라우저 메모리에서만 다루고 저장소 · 서버에 남기지 않는다(`persist` 미사용).
  - **요청 타임아웃(`utils/ocr.ts`)**: `createOcrTask(item, apiKey, language, signal?)` 이 Vision API POST 태스크(`OcrQueuedTask`)를 만들고, 큐가 `fetch(url, { ...request, signal })` 로 실행한다. `AbortController` 기반 **30초 타임아웃**을 적용하며 `parseVisionResponse` 로직은 그대로 유지한다.
  - **오류 진단(`utils/ocrError.ts`)**: 모든 실패를 `{ code, label, message, hint, httpStatus?, rawMessage?, retryable }` 구조로 분류한다 — `network`(`!navigator.onLine` · `TypeError` → `네트워크 오류`), `timeout`(`AbortError` → `응답 시간 초과`), `rate_limit`(HTTP `429` · `RESOURCE_EXHAUSTED`/`quotaExceeded` → `요청 한도 초과`), `auth`(HTTP `401`/`403` · `API_KEY_INVALID`/`PERMISSION_DENIED` → `API 키 · 권한 오류`), `bad_request`(HTTP `400`/`413` → `이미지 · 요청 오류`), `server`(HTTP `500`~`504` → `Google 서버 오류`), `unknown` → `알 수 없는 오류`. 각 코드마다 한국어 원인 설명과 구체적 해결 안내를 제공하고, 원본 HTTP 상태와 Google 응답 `error.message` 를 `rawMessage` 에 보존한다.
  - **`T` 원형 스피너(`components/workflow/TextRecognitionSpinner.tsx`)**: 가운데 `T` 타이포그래피 원형 배지 + 외곽 원형 테두리 링. `queued` 는 무채색(slate) · 회전 없음, `running` 은 녹색(emerald) `T` + 반투명 녹색 트랙 + 녹색 원호 테두리 회전(`animate-spin`), `error` 는 빨간색(red) `T` + 빨간 테두리 · 회전 없음.
  - **스캔 보정 타일 커버 · `✨` 원형 스피너 (`components/workflow/ScanEnhanceSpinner.tsx` · `upload/ImageTile.tsx`)**: 일괄 스캔 보정(`store/useScanQueueStore.ts`) 진행 중 타일 상태를 스캔 보정 전용 스피너로 표시한다 — `pending` 무채색(slate) 정지 원형 테두리 + 회색 `Sparkles` + `대기`, `processing` 인디고(indigo-500) 원호 테두리 회전(`animate-spin` 0.9s) + 인디고 `Sparkles` + `보정 중`, `error` 빨간색(red) 테두리 + 빨간 `AlertCircle` + `실패`. 이 세 상태에서는 썸네일 전체를 덮는 반투명 커버(`bg-slate-900/45 backdrop-blur-[1px]`, 실패는 `bg-red-950/50`) 위 중앙에 스피너를 배치하고, `done` 은 커버를 완전히 벗겨 내고 작은 `✓ 보정 완료` 배지만, `canceled` 는 작은 `취소됨` 배지만 남긴다. 가운데 글자를 쓰지 않아 텍스트 인식의 `T` 스피너와 색 · 아이콘으로 명확히 구분되며, 기존 `data-testid="tile-batch-status"`(`data-status` · `data-finger-pixels` · `title`) · `보정`/`삭제` 버튼 · 선택 체크박스 동작은 그대로 유지한다.
  - **`OcrStep` 라이브 바둑판 · 진행 요약 · 실패 상세 · 선택 재시도**: 실행을 시작하면 반응형 바둑판(`grid-cols-2 sm:grid-cols-3 md:grid-cols-4`)에 이미지별 상태 오버레이를 표시한다 — `queued` 연한 반투명 커버 + 무채색 `T` + `대기 중`, `running` 반투명 커버 + 녹색 회전 `T` + `인식 중…`, `success` 커버가 완전히 벗겨진 원본 + 우상단 작은 녹색 체크 배지, `error` 붉은 틴트 커버 + 빨간 `T` + 오류 라벨 배지(타일 클릭 시 아래 실패 상세 카드 강조). 상단 요약 바는 `전체 N · 진행 중 a · 대기 b · 완료 c · 실패 d` + 진행률 바(완료·실패·진행 색 구분) + `최대 5개 병렬` 안내를 보여 준다. 실패가 1건 이상일 때만 실패 상세 진단 패널(순서/파일명 · 오류 라벨 · HTTP 상태 · 원인 설명 · 해결 안내 · 접이식 원본 API 메시지)을 표시한다. `실패 항목 재시도 (N)` 은 실패한 항목만 모은 바둑판을 열어 **기본 전체 선택** 상태로 보여 주고, 타일 클릭 · `전체 선택`/`전체 해제` 로 고른 항목만 `선택한 M개 다시 시작` 으로 큐에 재투입한다(선택하지 않은 실패 항목은 실패 상태 유지, 이미 성공한 항목은 재호출하지 않음). 전 항목 성공 시 자동 이동하지 않고 `다음 단계` 버튼을 활성화하며, 실패가 남으면 `성공한 N장으로 다음 단계`(또는 텍스트 인식 없이 다음 단계)도 제공한다. 성공 결과는 기존 `applyOcr` 로 `ocrPages` 에 반영되어 Step 4(`MergeStep`)의 Searchable PDF 생성과 이어진다.
  - **스캔 보정 모달 `모서리 다시 맞추기` — `자동 인식` · 확대 돋보기(2026-12-30 추가)**: 개별 보정 모달(`ScanEnhanceModal`)의 `모서리 다시 맞추기` 모드 안에 카메라와 같은 **`자동 인식`**(`corner-auto-detect`, `Sparkles`) 버튼을 두어 현재 조정 중인 캔버스(원본 또는 `UVDoc` 으로 펴진 캔버스)를 최대 1024px 로 축소해 `detectDocumentCornersSmart`(정밀 테두리 인식 우선 · 0KB 폴백)로 다시 검출하고 4모서리 핸들을 즉시 옮긴다 — 버튼 바로 아래 `corner-auto-status` 에 `문서 모서리를 자동으로 맞췄습니다` / `자동으로 찾지 못했습니다. 점을 직접 움직여 맞춰 주세요` 를 표시한다(화면에 기술 용어 0건). 이미 사각 크롭된 `croppedSource` 기본본도 모달을 열 때 자동 재크롭하지 않는 원칙은 그대로이고, 사용자가 `자동 인식` 을 눌렀을 때만 실제 이미지에서 다시 찾는다. `ScanPreviewCanvas` 는 모서리 핸들(`tl` · `tr` · `br` · `bl`)을 마우스 · 터치로 드래그하는 동안만 **원형 확대 돋보기(`corner-loupe` · 120px · 흰 테두리 + 그림자 · `z-30` · `pointer-events-none`)** 를 표시한다 — 미리보기 캔버스를 표시 크기 기준 **2.8×** 로 확대한 돋보기 캔버스 위에 십자선 + 중심 점을 겹치고, 손가락에 가려지지 않도록 점 위쪽에 띄우며(상단 가장자리 가까우면 아래쪽으로 Flip · 스테이지 안 클램프) 드래그가 끝나거나 조정 모드를 나가면 즉시 숨긴다. 실측(Chromium · 데스크톱 1440×900 · 모바일 390×844 터치): `자동 인식` 후 4모서리 최대 오차 0.0043(문서 없음 사진은 실패 안내 · 모서리 유지) · 드래그 중 돋보기 표시 · 상단 Flip · 종료 시 숨김 · 콘솔 에러 0건.
  - **손가락 지우기 역투영 유지 · 모달 카드 정리 (2026-12-31 실기기 피드백)**: ① 개별 보정 모달 우측/하단 `ScanControlPanel` 은 **핵심 카드 3개(`기울기 보정` · `곡면 펴기` · `그림자 제거 · 스캔 필터`)만** 두고 중복이던 `손가락 지우기` 카드를 제거했다(`⚙ 스캔 설정` · `보정하기` 모달의 `손가락 자동 제거` 체크박스는 그대로). 손가락 지우기 조작은 사진 바로 아래 별도 행의 1줄 스마트 툴바(`ScanPreviewCanvas` — `canvas-brush-controls` · `mt-2.5` · 이미지 바깥이라 사진 하단 가장자리를 가리지 않는다 · 모서리 다시 맞추기 중 숨김) · 진행/완료/취소/실패는 상단 고정 배너(`FingerProgressBanner`, 준비 중엔 작은 `취소` 버튼)가 담당하고, 브러시 크기 조절은 `brushMode === 'add' | 'erase'` 일 때만 툴바 바로 밑(같은 행 아래) 얇은 다크 글래스 슬라이더 pill(`canvas-brush-size-pill` — `크기 NN` + range 10~80)로 나타난다. **브러시 컨트롤을 이미지 아래로 이동(2026-12-31 실기기 피드백 — "브러쉬 칠할 때 컨트롤이 있는 부분이 거슬려")** — 이미지 위 `absolute bottom-*` 로 떠 있던 툴바 · 슬라이더 pill 을 스테이지 바깥 아래 별도 행(`canvas-brush-controls`, 스테이지와 같은 `maxWidth`)으로 옮겨 사진 하단 가장자리까지 가리지 않고 칠할 수 있다(실측 390×844: `toolbar.top >= canvas.bottom` · 이미지 겹침 0px · 가로 넘침 0px). 2026-12-31 **`손가락 자동 제거` 기본값 ON** — `DEFAULT_SCAN_QUEUE_OPTIONS.removeFinger` · `DEFAULT_BATCH_ENHANCE_CHOICE.removeFinger` 를 `true` 로 바꿔 `⚙ 스캔 설정` · `보정하기` 모달이 기본 체크로 열린다. ② **지운 손가락의 역투영 유지**: `runPipeline` 이 기하 보정을 **작업용 원본**(`workingSourceRef` = 최초 `originalFile` 사본)에서 계산하고 `warpPerspectiveDetailed` 의 `destToSource` 호모그래피(기울기 OFF 는 A4 꽉 채우기 아핀)를 `geomMappingRef` 에 보관한다. `handleApplyInpaint` 는 인페인팅 결과의 지운 영역(안전 여백 팽창 마스크)을 `projectInpaintToSource` 로 작업용 원본에 덮어쓴 뒤(지우지 않은 픽셀 · 바깥 배경은 100% 원본 그대로) `inpaintProjectedRef = true` 로 표시한다 — 이후 모서리 안쪽/바깥 크롭 · 기울기 OFF/ON · (캐시를 버린 뒤) 곡면 펴기까지 원본에서 다시 계산해도 **재추론 0회**로 지운 손가락이 유지되고 `모서리 다시 맞추기` 화면도 지워진 작업용 원본을 보여 준다. `원본 되돌리기` 만 최초 `originalFile` 로 복원한다. 예외적으로 곡면 펴기(`UVDoc`) 중 지운 경우(비선형 — 역행렬 없음) · 저장된 보정본(base)으로 연 경우는 `needsOriginalRecompute()` 로 기하 변경 시 `confirmResetInpaintForOriginal` SweetAlert2 확인(계속 → `resetInpaintForOriginal` 후 원본 재계산 · 취소 → 유지)을 거치고, 확인 창이 열린 동안 모달 Esc 닫기는 `isAlertOpen()` 로 막는다. 부수 수정: 모서리 조정 취소/적용 뒤 미리보기 캔버스가 조정 화면으로 남던 문제를 `appliedFilterKeyRef = null` 로 필터를 한 번 다시 입혀 복원. 실측(Chromium 1440×900 · 390×844 · 실제 LaMa/UVDoc): 카드 3개(손가락 카드 0) · pill 높이 31px · 툴바 위 gap 4.4px(데스크톱) / 2.4px(모바일) · 390px 가로 넘침 0 · 잔여 살색 85,553→0 → 안쪽 크롭 373px(0.009%) · 바깥 확장 424px · 기울기 OFF(페이지 안 0) / ON 424px · UVDoc 확인 취소 시 0% 유지 / 계속 시 85,553px 재계산 · 콘솔/페이지 에러 0 · 금지 기술 용어 0 ③ **모달 하단 고정 버튼(footer · 2026-12-31)** — `ScanEnhanceModal` 루트를 `fixed inset-0 overflow-hidden` 으로, 카드를 모바일 `h-full`(뷰포트 꽉 채움) · 데스크톱 `sm:h-auto sm:max-h-[calc(100vh-3rem)]` 로 두고 헤더(`shrink-0`) · 본문(`data-testid="enhance-scroll-body"` · `min-h-0 flex-1 overflow-y-auto`) · footer(`data-testid="enhance-footer"` · `shrink-0` · `bg-white/95 backdrop-blur` · `pb-[max(0.75rem,env(safe-area-inset-bottom))]`) 3단 flex 로 바꿔 본문만 스크롤되고 `취소` · `보정 결과 저장` 버튼은 스크롤 위치와 무관하게 모달 하단에 고정된다. 실측(390×844: 본문 스크롤 342px 동안 footer `top=757·bottom=844` 불변 · 1440×600: 스크롤 77px 동안 `top=515·bottom=576` 불변 · 1440×900: `bottom=820.5`=카드 하단) — 버튼 뷰포트 안 · 겹침/잘림/가로 넘침 0px. 버튼 크기(2026-12-31)는 다른 단계의 `MobileActionBar` 와 통일해 `Button size="lg"` 기반 **높이 48px**(`취소` `h-12 px-5 shrink-0` · `보정 결과 저장` `h-12 flex-1 text-base font-semibold`)로 키우고 모바일에서 저장 버튼이 오른쪽 끝까지 차게 했다(데스크톱 `sm:flex-none sm:min-w-[220px] sm:px-6` · 실측 390×844: 취소 70px · 저장 278px · gap 10px · 오른쪽 여백 0px · footer 고정 유지).
  - **실시간 문서 가이드 카메라 · 정밀 테두리 인식 · EMA 스무딩 · 연속 촬영 (2026-12-30 추가, `FR-050` · ADR-016)**: `components/workflow/ScanCameraModal.tsx` 가 `getUserMedia` 프리뷰(`<video>`) 위에 투명 `<canvas>` 오버레이를 겹치고, 150ms 주기(감지 완료 후 다음 프레임)로 최대 변 320px 프레임을 검출한다. 카메라를 열면 **`utils/docAligner.ts`** 의 `loadDocAlignerSession(onProgress, signal)` 이 `DocAligner` lcnet100(`docaligner-lcnet100.onnx` · 4,767,987 B · SHA-256 고정 · Hugging Face CDN 커밋 고정 URL · Cache API · SHA-256 검증 · 진행률 · WebGPU→WASM 자동 폴백)을 지연 로딩해 `detectCornersWithDocAligner(imageData | canvas)` 로 정밀 검출하고, 준비 전 · 로드 실패 · 오프라인 · 추론 오류에는 기존 0KB `detectDocumentCorners()` 로 자동 폴백한다(`isDocAlignerSessionReady()` · `getActiveDocAlignerProvider()`). 전처리 `[1,3,256,256]` BGR 0..1 스트레치 · 후처리 `heatmap [1,4,128,128]` `[tl,tr,br,bl]` → Otsu 최대 연결요소 무게중심, 신뢰도 = peak 최솟값. 진행 UI 는 `ModelProgressBar` 의 `label` · `ariaLabel` prop 으로 `스캔 가이드 준비 중… (NN%)` · `정밀 테두리 인식 준비됨` · `기본 테두리 안내로 동작 중` 을 표시한다(화면에 기술 용어 0건). **`utils/cornerSmoother.ts`** 의 `CornerSmoother`(EMA alpha 0.4 · 히스테리시스 3프레임 · 큰 변화 0.12 이상 스냅 리셋)가 표시 모서리를 부드럽게 하고, 4모서리 신뢰도 ≥ 0.5 + 직전 프레임 대비 최대 모서리 이동량 ≤ 0.02 가 2초(`holdMs` = 2000ms · 2026-12-31 0.7초→3초→2초 조정) 연속 유지되면 `progress` 0→1 · `ready` 가 된다. **자동 촬영 토글**(기본 OFF · 메모리 상태 · `persist` 미사용)이 ON 이면 셔터 위 원형 게이지가 차오른 뒤 자동으로 1회 촬영해 페이지를 추가하고 모달을 유지한다. **수동 셔터도 같은 연속 촬영 모드**로 모달 · 스트림을 유지하며, 0.15초 플래시 · `N장 촬영됨 ✓` 토스트 · `N장 촬영됨 · 완료` 버튼(수동 + 자동 통합 `capturedCount`)을 갱신한다. 촬영 직후(수동 · 자동 모두) `markCaptured()` 로 1.5초 쿨다운 + 촬영 시점 대비 모서리 이동(또는 16×12 블록 프레임 변화 점수) ≥ 0.06 이어야 재장전(`armed`)되어 같은 화면을 중복 촬영하지 않는다. 촬영본은 카메라가 열려 있는 동안 `UploadStep` 의 `pendingScanIdsRef` 에 모아 두었다가 모달을 닫을 때(`완료` · 닫기 · Esc · 파일 선택 전환) 기본 스캔 설정(`defaultOptions`)으로 한꺼번에 `enqueueBatch` 된다. 일괄 스캔 보정(`useScanQueueStore`) · `ScanEnhanceModal` 의 모서리 감지도 세션이 이미 준비된 경우에만 `detectDocumentCornersSmart`/`detectCornersWithDocAligner` 로 정밀 감지를 재사용하며, `useUvdoc=false` 일 때 30MB UVDoc 을 받지 않는 원칙은 그대로다.
  - **상단 고정 손가락 지우기 진행 배너 · 하단 툴바 `지우기` 리디자인 (2026-12-30 실기기 피드백)**: 손가락 지우기 진행 상태가 미리보기 아래 `손가락 지우기` 카드에만 있어 모바일(390px)에서 사진 위가 멈춘 것처럼 보이던 문제를 `components/workflow/scan/FingerProgressBanner.tsx` 의 **화면 최상단 `fixed` 배너**(`finger-progress-banner` — `document.body` 포털 · `top-[max(0.75rem,env(safe-area-inset-top))]` · `z-[120]` · 모달 스크롤 위치 무관, `top = 12px`)로 해결했다 — 준비 중 `지우기 도구 준비 중…`(숫자 · `%` 없이) + 3px indeterminate(펄스) 바 · 복원 중 `자연스럽게 지우는 중…` + `잠시 화면이 멈춘 듯 보여도 곧 마무리돼요` · 완료 `emerald` 체크 `손가락을 자연스럽게 지웠어요`(~1.8초 자동 숨김 · 실패/취소 `amber`). 함께, `ScanPreviewCanvas` 하단 1줄 툴바의 파란 원색 `지우기` 버튼(우측 글자 잘림)을 다크 글래스와 어울리는 **화이트 솔리드 pill**(`bg-white text-slate-900 shadow-sm` · 세로 구분선 제거 · `p-1.5` · 툴바 안쪽 7px)로 바꾸고, 모바일(`sm` 미만)은 `되돌리기`를 아이콘 전용(`aria-label="되돌리기"`)으로 줄여 390px에서도 5개 버튼이 한 줄에 여유 있게 들어간다(글자 잘림 · 넘침 0px). `fingerBusy` 중에는 `Loader2` 스피너만 회전하고 텍스트 `지우기` · 폭은 그대로다. 실측(Chromium · 모바일 390×844 · 데스크톱 1440×900 · 실제 LaMa WASM · 다운로드 스로틀): 5개 버튼 1줄 · `sameRow` true · 잘림/넘침 0px · 배너가 스크롤 중에도 `top = 12px` 고정 · 진행률 0→98% 갱신 · 완료 약 1.3초 관측 뒤 자동 숨김 · 취소 `amber` · 콘솔/페이지 에러 0 · 금지 기술 용어 0건. **다운로드 진행률 0% 고정 수정(2026-12-30)**: `Content-Length` 를 뺀 mock CDN · 3MB/s 스로틀 실측에서 배너는 `지우기 도구 준비 중…` 숫자 없이 + indeterminate 펄스 바(카드 `ModelProgressBar` `0% → 1% → … → 99%` · 서로 다른 `%` 97개 · 최대 증가폭 4%p) · `totalBytes` 36,931,151 B · `expectedTotalBytes` 없는 단위 케이스 `12.3MB` + indeterminate 렌더 · 콘솔/페이지 에러 0 · 금지 기술 용어 0건.

### 2-2. 백엔드 표준 폴더 구조 (`backend/src/main/java/com/example/starter/`)

지정된 백엔드 표준 패키지다. 빈 패키지도 먼저 만들어 두고(`.gitkeep`), 새 도메인 · 기능은 이 패키지 경계에 배치한다. 스타터에서 이어받은 `common/`, `domain/auth/`, `domain/sample/`과 `config/`의 기존 파일은 이번 작업에서 이동 · 삭제하지 않고 **현행 유지**하며, 단계적 이관 대상으로 표시해 둔다.

**표준 패키지 (생성 완료)**

| 패키지 | 역할 | 현재 상태 |
| --- | --- | --- |
| `aop/` | Aspect 기반 공통 처리 — 실행 시간 측정, 메서드 로깅, 권한 · 감사 등 공통 부가 기능 | 빈 패키지 (`.gitkeep`) |
| `config/` | Spring 설정 빈 — Web, DataSource, JPA Auditing, Swagger 등 | 사용 중 — `WebConfig`, `WebDevConfig`, `SpaRoutingInterceptor`, `MultiDataSourceConfig`, `JpaAuditConfig`, `SwaggerConfig` |
| `controller/api/` | REST API 컨트롤러. `/api/v1/**` 엔드포인트의 요청 매핑 · 검증 · 응답 변환을 담당한다 | 빈 패키지 (`.gitkeep`) |
| `domain/entity/` | JPA 엔티티(테이블 매핑). 모두 `BaseEntity`를 상속해 공통 감사 컬럼 6종과 Soft Delete를 따른다 | 빈 패키지 (`.gitkeep`) |
| `error/` | 전역 예외 처리(`@RestControllerAdvice`), `ErrorCode`, 도메인 예외 클래스 | 빈 패키지 (`.gitkeep`) |
| `interceptor/` | `HandlerInterceptor` 구현 — SPA 라우팅 포워딩, 인증 · 로깅 인터셉터 등 | 빈 패키지 (`.gitkeep`) |
| `log/` | 요청 · 감사 로그 컴포넌트와 로깅 설정. API 키 · 파일 원문은 남기지 않는다(ADR-006) | 빈 패키지 (`.gitkeep`) |
| `service/` | 비즈니스 로직과 트랜잭션 경계 | 빈 패키지 (`.gitkeep`) |
| `client/` | 외부 서비스 연동 클라이언트 — Google OAuth · Drive API 등 | 빈 패키지 (`.gitkeep`) |
| `util/` | 도메인 무관 공통 유틸리티 | 빈 패키지 (`.gitkeep`) |

**스타터에서 이어받은 패키지 (현행 유지 · 단계적 이관 대상)**

| 패키지 | 역할 | 현재 상태 |
| --- | --- | --- |
| `common/` | `entity/BaseEntity`, `response/ApiResponse`, `exception/`(`ErrorCode`, `BusinessException`, `GlobalExceptionHandler`) — 스타터 공통 골격 | 현행 유지 — 향후 `entity/BaseEntity` → `domain/entity/`, 예외 클래스 → `error/`로 이관 |
| `domain/auth/` | 현재 세션 데모 인증(`AuthController`, `AuthService`, `AuthSession`, `dto/`). Google OAuth + Spring Security로 교체 예정 | 현행 유지 — 인증 구현 교체 시 `controller/api/`, `service/`, `client/` 경계로 이관 |
| `domain/sample/` | 샘플 예제(`Sample`, `SampleRepository`, `SampleService`, `SampleController`, `dto/`) | 현행 유지 — 예제 골격(실제 도메인 추가 시 교체 · 확장) |

**향후 배치 · 정리 방향 (이번 작업에서 이동하지 않음)**

- `config/SpaRoutingInterceptor.java`는 `HandlerInterceptor` 구현이므로 향후 `interceptor/`로 이동한다. 지금은 `WebConfig`의 등록 코드와 함께 `config/`에 둔다.
- `common/exception/`의 예외 클래스 3종은 `error/`로, `common/entity/BaseEntity.java`는 `domain/entity/`로 옮기는 방향으로 정리한다.
- 기존 `AuthController` · `SampleController`는 지금 위치를 유지하고, 새로 만드는 컨트롤러부터 `controller/api/`에 둔다.

### 2-3. 프레임워크 · 라이브러리 버전

`backend/build.gradle` · `backend/gradle/wrapper/gradle-wrapper.properties` · `frontend/package.json` · `frontend/package-lock.json`에서 직접 확인한 값이다. 프론트는 `package.json`의 **선언 범위**와 `package-lock.json` 기준 **실제 설치 버전**을 함께 적는다(둘이 다르면 괄호로 표시).

**백엔드**

| 항목 | 버전 | 출처 · 비고 |
| --- | --- | --- |
| Spring Boot | **4.2.1** | `backend/build.gradle` — `org.springframework.boot` 플러그인 `4.2.1` |
| Java | **17** | `backend/build.gradle` — Gradle toolchain `JavaLanguageVersion.of(17)` |
| Gradle Wrapper | **9.9.4** | `backend/gradle/wrapper/gradle-wrapper.properties` — `gradle-9.9.4-bin.zip` |
| springdoc-openapi (Swagger UI) | **3.3.1** | `backend/build.gradle` — `org.springdoc:springdoc-openapi-starter-webmvc-ui:3.3.1` |
| Spring MVC · Validation · Data JPA | Spring Boot BOM(4.2.1) 관리 | `backend/build.gradle` — 버전 명시 없음. `platform(SpringBootPlugin.BOM_COORDINATES)`로 관리하며 `spring-boot-starter-webmvc`, `spring-boot-starter-validation`, `spring-boot-starter-data-jpa`를 사용 |
| Lombok · H2(로컬/테스트) | Spring Boot BOM(4.2.1) 관리 | `backend/build.gradle` — 버전 명시 없음 |
| 테스트 | Spring Boot BOM(4.2.1) 관리 | `spring-boot-starter-webmvc-test`, `spring-boot-starter-data-jpa-test`, `junit-platform-launcher` |

**프론트엔드 (`frontend/package.json` / `frontend/package-lock.json`)**

| 항목 | 선언 버전 | 실제 설치 버전 | 비고 |
| --- | --- | --- | --- |
| React / React DOM | `^19.3.0` | 19.3.1 / 19.3.1 | `react`, `react-dom` |
| TypeScript | `~5.9.3` | 5.9.3 | |
| Vite | `^7.3.8` | 7.3.8 | `build.outDir` → `backend/src/main/resources/static` |
| React Router DOM | `^7.18.8` | 7.18.8 | |
| TanStack Query (`@tanstack/react-query`) | `^5.59.16` | 5.108.11 | lockfile 기준 5.x 최신 설치 |
| Axios | `^1.7.7` | 1.23.0 | lockfile 기준 1.x 최신 설치 |
| `@vitejs/plugin-react` | `^5.2.0` | 5.2.0 | |
| Tailwind CSS / `@tailwindcss/vite` | `^4.3.5` / `^4.3.5` | 4.3.5 / 4.3.5 | Tailwind v4 CSS-first, `index.css` 의 `@import "tailwindcss"` |
| `lucide-react` | `^1.96.0` | 1.96.0 | 아이콘 |
| `tailwind-merge` | `^3.7.3` | 3.7.3 | `src/utils/cn.ts` 에서 Tailwind 유틸리티 충돌(Button size 의 `px-*` vs 호출부 `p-0` 등)을 뒤에 온 값으로 덮어쓰기 |
| `zustand` | `^5.1.1` | 5.1.1 | 여러 라우트에 걸친 워크플로 전역 상태 (`src/store/usePdfWorkflowStore.ts`, persist 미사용 · 메모리 전용) |
| `pdf-lib` / `@pdf-lib/fontkit` | `^1.17.1` / `^1.1.1` | 1.17.1 / 1.1.1 | Image → PDF 생성 · 한글 OCR 텍스트 레이어 |
| `pdfjs-dist` | `^6.5.438` | 6.5.438 | PDF → Image · PDF 미리보기 (보안 패치된 v6로 설치) |
| `sweetalert2` | `^11.27.0` | 11.27.0 | 알림 · 확인 모달(스캔 설정 · ZIP 파일명 · 원본 되돌리기 등, `src/utils/alerts.ts`) |
| `onnxruntime-web` | `1.31.1` | 1.31.1 | 온디바이스 AI 런타임 — 동적 import · `.wasm`은 jsDelivr 버전 고정 CDN(`ortWasmCdnFallback`) · 전용 Worker(`workers/onnxWorker.ts`) 안에서 실행 |
| `@types/react` / `@types/react-dom` | `^19.3.4` / `^19.3.0` | 19.3.4 / 19.3.0 | |
| Node.js (`engines`) | `^20.19.0 \|\| >=22.12.0` | — | Vite 7 요구사항 |

> `^` · `~` 선언은 범위이므로 `npm install` 시점에 선언 범위 안의 최신 버전이 해석될 수 있다. 실제 설치 상태의 기준은 `frontend/package-lock.json`이다.

---

## 3. 요청 흐름

### 3-1. 로컬 개발 (프록시 + 개발 CORS)

```
[브라우저] ──(http://localhost:5173)──▶ [Vite dev server]
        │                                  │  /api/**  → proxy (changeOrigin: true)
        │                                  ▼
        └──── 정적 자산/HTML ◀──── [Vite]   [Spring Boot :8080]
                                            ├─ /api/v1/**       → Controller → Service → Repository
                                            ├─ /swagger-ui.html → Swagger UI
                                            └─ WebDevConfig(@Profile("dev")): CORS 허용
```

- 브라우저는 **항상 5173(Vite) 같은 출처**로 요청하고, Vite가 `/api` 요청을 `http://localhost:8080`으로 프록시한다. 그래서 로컬 개발에서는 사실상 CORS가 필요 없다.
- `WebDevConfig`는 `@Profile("dev")`에서만 활성화되며 `http://localhost:5173`, `http://127.0.0.1:5173` 출처를 허용한다. 프록시 없이 프론트를 띄우거나 다른 도구에서 8080을 직접 호출할 때를 위한 개발 편의 설정이다. **운영 환경에는 CORS 설정이 포함되지 않는다.**
- OAuth 리디렉션 URI(`/login/oauth2/code/google`)는 Vite 프록시 대상(`/api`)이 아니므로 Spring Boot 8080으로 직접 돌아온다(1-4 참고).

### 3-2. 단일 서버 배포 (SPA 포워딩)

```
[브라우저] ──(http://서버:8080)──▶ [Spring Boot jar (8080)]
   │                                   ├─ /api/v1/**, /swagger-ui/**, /v3/api-docs/**  → API / 문서
   │                                   ├─ /assets/**, 확장자가 있는 정적 파일           → static 리소스
   │                                   └─ 그 외 GET 요청 (예: /, /samples, /login)
   │                                        → SpaRoutingInterceptor: forward:/index.html
   └──── index.html + JS/CSS ◀──────────────┘  (브라우저 URL 유지, 200 응답)
                └─ React Router 가 화면 전환 담당
```

- `cd frontend && npm run build` → Vite `build.outDir` 설정으로 `backend/src/main/resources/static/`에 **직접 출력**(`emptyOutDir: true`로 이전 해시 파일 정리) → `cd backend && ./gradlew bootJar` → 별도 복사 없이 **jar 하나**에 정적 자산이 들어간다. (`backend/src/main/resources/static/`은 빌드 산출물이라 `.gitignore` 대상이다.)
- 운영에서는 프론트와 API가 같은 출처(8080)라 **CORS 설정이 필요 없다.**
- `SpaRoutingInterceptor`는 `GET` 요청 중 아래를 제외하고 `forward:/index.html` 처리한다.
  - 제외 경로: `/api/**`, `/swagger-ui/**`, `/v3/api-docs/**`, `/actuator/**`, `/error`
  - 제외 확장자: `.js`, `.mjs`, `.css`, `.png`, `.jpg`, `.svg`, `.ico`, `.json`, `.woff2`, `.html` 등 정적 확장자
  - **redirect 대신 forward**를 쓰는 이유: 주소창 URL이 바뀌지 않고(예: `/samples` 그대로) 응답도 한 번(200)으로 끝나기 때문이다. `.html` 확장자도 제외 목록에 있어 포워딩된 요청이 다시 인터셉터를 타도 무한 루프가 나지 않는다.
- `/assets/**`는 해시가 붙은 Vite 산출물이므로 1년 캐시(immutable), `index.html` 등 나머지는 `no-cache`로 설정했다.

### 3-3. 운영 요청 흐름 (Oracle VM · Caddy → Podman)

```
[브라우저] ──(https://pdf.oxstone.com)──▶ [Caddy :443]  Let's Encrypt TLS 자동 발급 · 갱신
                                              │  reverse_proxy pdf-ocr-studio:8080
                                              ▼
                                   [pdf-ocr-studio 컨테이너 :8080]  (단일 bootJar)
                                     ├─ /api/v1/**  → Controller → Service → Repository
                                     ├─ 정적 자산(/assets/** · index.html) → React 빌드 산출물
                                     ├─ 그 외 GET → forward:/index.html (SpaRoutingInterceptor)
                                     └─ /actuator/health (헬스체크 · 추가 예정)
                                              │
                                              ▼
                                   [MariaDB 컨테이너 :3306]  (Compose 내부 네트워크 전용)
```

- 브라우저 → Google Vision · Drive 호출(BYOK OCR · Drive 동기화)은 이 서버를 거치지 않고 사용자 브라우저에서 직접 나간다(ADR-003 · ADR-006 · ADR-009).
- TLS는 Caddy가 종료하고 뒤쪽 컨테이너에는 HTTP(8080)로 넘긴다. `X-Forwarded-Proto` 등 헤더는 Spring Boot의 `forward-headers-strategy: framework`가 처리한다.

---

## 4. 공통 골격 설계 (스타터에서 이어받은 내용)

### 4-1. `BaseEntity` + JPA Auditing — 공통 감사 컬럼 6종

| 컬럼 | 의미 | 채우는 방법 |
| --- | --- | --- |
| `INPUT_DT` | 등록일시 | `@CreatedDate` |
| `INPUT_USER_ID` | 등록자 ID | `@CreatedBy` (`AuditorAware`) |
| `TIME_STAMP` | 수정일시 | `@LastModifiedDate` |
| `LAST_USER_ID` | 수정자 ID | `@LastModifiedBy` (`AuditorAware`) |
| `DEL_YN` | 삭제 여부 (`N`/`Y`) | Soft Delete 플래그 (기본 `N`) |
| `COMMENTS` | 비고 | 직접 설정 |

- 실무(한국 SI/사내 시스템)에서 자주 쓰는 감사 컬럼 6종을 `@MappedSuperclass`로 한 곳에 모았다. 도메인 엔티티는 `BaseEntity`만 상속하면 된다.
- `JpaAuditConfig`의 `AuditorAware<String>`은 현재 **HttpSession의 로그인 사용자**(`AUTH_USER`)를 꺼내고, 요청이 없는 배치/스케줄러 컨텍스트에서는 `"system"`을 기록한다. Google OAuth(Spring Security)로 옮기면 같은 빈에서 `SecurityContextHolder`를 조회하도록 바꾸면 된다(코드에 주석 예시 포함).
- `@EnableJpaAuditing`은 `StarterApplication`이 아니라 별도 `@Configuration`(`JpaAuditConfig`)에 두었다. 메인 클래스에 두면 슬라이스 테스트(`@WebMvcTest` 등)에서 JPA 관련 빈이 없어 실패하는 흔한 문제를 피할 수 있다.

### 4-2. Soft Delete — `@SQLRestriction` + `@SQLDelete` (`@Where`가 아닌 이유)

```java
@Entity
@SQLRestriction("DEL_YN = 'N'")
@SQLDelete(sql = "UPDATE SAMPLE SET DEL_YN = 'Y', TIME_STAMP = CURRENT_TIMESTAMP WHERE ID = ?")
public class Sample extends BaseEntity { ... }
```

- **`@SQLRestriction`**: Hibernate 6.3부터 기존 `@Where`는 deprecated 되었고 `@SQLRestriction`이 공식 대체다(Hibernate 7.4 = Spring Boot 4.2). 모든 SELECT에 `DEL_YN = 'N'` 조건이 자동으로 붙어, Repository 파생 쿼리/JPQL 어디서든 삭제된 행이 조회되지 않는다.
- **`@SQLDelete`**: `repository.delete(entity)` 호출 시 실제 `DELETE` 대신 `UPDATE ... SET DEL_YN = 'Y'`를 실행한다. 조회 쿼리를 하나하나 신경 쓰지 않아도 Soft Delete가 일관되게 동작한다.
- **주의할 점**
  - `@SQLRestriction`은 **native query에는 적용되지 않는다.** 삭제된 행까지 조회해야 하는 관리 화면 · UK 재사용(행 복원) 등에서는 native query 또는 별도 쿼리를 사용한다.
  - `@SQLDelete`의 UPDATE 문에는 감사 컬럼 자동 갱신이 없다. 수정자까지 남기고 싶다면 `BaseEntity.softDelete()` + JPA 변경 감지를 쓰거나 UPDATE 문에 컬럼을 추가한다.
  - 상속 관계에서 `@SQLRestriction`은 하위 엔티티에도 그대로 상속된다.

### 4-3. 멀티 DataSource — Primary / Secondary 분리 스켈레톤

- `MultiDataSourceConfig`에서 `spring.datasource.primary.*`, `spring.datasource.secondary.*` 설정으로 각각 `HikariDataSource`를 만든다. Primary에 `@Primary`를 붙여 JPA auto-configuration이 기본으로 Primary를 사용한다.
- Secondary DataSource는 빈으로 등록만 해 두었고, 실제로 JPA/MyBatis를 연결할 때 필요한 절차(Secondary 전용 `EntityManagerFactory`/`JpaTransactionManager`/`@EnableJpaRepositories`, Primary 쪽 명시적 빈 정의, 트랜잭션 매니저 이름 지정)는 클래스 주석에 확장 가이드로 정리했다.
- 두 DB를 한 트랜잭션으로 묶는 분산 트랜잭션은 범위 밖이다(Spring Boot 3에서 `ChainedTransactionManager` 제거됨).
- `pdf-ocr-studio` 초기에는 Primary 하나(H2 로컬 → 운영 DB)만 쓴다. Secondary는 확장 여지로 남겨 둔다.

### 4-4. 공통 응답 + 전역 예외

- 모든 API는 `ApiResponse<T>`로 감싸 내려준다. 성공 시 `success: true, data, message: "OK"`, 실패 시 `success: false, data: null, message, code`.
- 비즈니스 예외는 `BusinessException(ErrorCode)`를 던지면 `GlobalExceptionHandler`가 `ErrorCode`의 HTTP 상태와 코드로 변환한다.
- `@Valid` 검증 실패(`MethodArgumentNotValidException`), `ConstraintViolationException`, JSON 파싱 실패(`HttpMessageNotReadableException`), 예상치 못한 예외(`Exception`)도 모두 같은 형식으로 변환한다.
- 프론트의 Axios 응답 인터셉터(`src/api/client.ts`)도 이 형식을 전제로 에러를 `ApiError`로 정규화한다.

### 4-5. API 버저닝 + Swagger

- 모든 API 경로는 `/api/v1/**`로 시작한다. 향후 호환성 깨지는 변경이 있으면 `/api/v2`를 병행한다.
- SpringDoc OpenAPI 3(`springdoc-openapi-starter-webmvc-ui:3.3.1`)로 Swagger UI를 `/swagger-ui.html`에서 제공한다. 컨트롤러에는 `@Tag`, `@Operation`, DTO에는 `@Schema`로 문서를 붙였다.

### 4-6. 인증 스켈레톤 (현재: 세션 기반 데모 → Google OAuth로 교체 예정)

- 현재 골격: `POST /api/v1/auth/login` → 세션에 로그인 사용자 저장, `GET /api/v1/auth/me` → 세션 사용자 반환(없으면 401), `POST /api/v1/auth/logout` → 세션 무효화. **데모 계정** `demo` / `demo1234` (`AuthService`의 placeholder).
- `pdf-ocr-studio`에서는 이 자리를 **Google OAuth2 로그인 + 서버 세션**으로 교체한다(1-2 · 1-4). `UserRepository` + `PasswordEncoder` 대신 `USERS`/`OAUTH_ACCOUNTS` 리포지토리로 사용자를 upsert하고, API 계약(`/api/v1/auth/me`, `logout`)과 프론트 훅은 유지한다.
- 프론트
  - `useMe()`로 현재 사용자 조회 → `AuthLayout`이 로딩/미인증(→ `/login` 리다이렉트, 원래 경로는 `state.from`에 보관)/인증됨(`<Outlet context={{ user }} />`)을 처리한다.
  - `useLogin()`은 성공 시 `queryKeys.auth.me()` 캐시를 채우고, `useLogout()`은 `queryClient.clear()`로 캐시를 비운다.
  - 401 응답은 Axios 인터셉터가 `/login`으로 보낸다(로그인 요청 자체의 401은 제외해 "아이디/비밀번호 오류" 메시지를 그대로 보여준다).
  - `pdf-ocr-studio`에서는 **기본 변환 · OCR 화면은 `AuthLayout` 밖(무로그인 접근)** 에 두고, 동기화 · 이력 · 프리셋 화면만 `AuthLayout` 아래에 둔다.
- **주의(스켈레톤 범위)**: 현재 백엔드 API(`/api/v1/samples` 등)에는 서버 측 인증 가드가 없다. 화면은 `AuthLayout`으로 보호되지만, 운영에 나가기 전에는 Spring Security 등으로 API 접근을 반드시 보호해야 한다(로드맵 참고).

### 4-7. TanStack Query — 키 분리와 무효화

- `src/hooks/queryKeys.ts`에 `auth`, `samples` 키 팩토리를 모아 두었다. 무효화 범위를 한 곳에서 관리한다.
  - 생성/삭제 성공 → `invalidateQueries({ queryKey: queryKeys.samples.all })`
  - 수정 성공 → 목록(`lists()`) + 해당 상세(`detail(id)`)만 무효화
- 커서 페이지네이션은 `useInfiniteQuery`로 구현했다. API의 `nextCursor`/`hasNext`를 `getNextPageParam`에 그대로 연결해 `fetchNextPage()`("더 보기")로 이어서 불러온다.

### 4-8. 테스트 전략

| 계층 | 도구 | 이유 |
| --- | --- | --- |
| Controller | `MockMvcBuilders.standaloneSetup` | `@WebMvcTest`보다 가볍고 빠르다. 컨트롤러 + `GlobalExceptionHandler`만 명시적으로 등록해 HTTP 계층(매핑·검증·직렬화·상태코드)만 검증한다. 시큐리티 필터·JPA·DataSource 등 무관한 컨텍스트가 끌려오지 않는다. |
| Service | `mock()` + `new` 생성자 주입 | Spring 컨텍스트 없이 의존성을 직접 갈아끼워 비즈니스 규칙(커서 계산, size 정규화, 예외)만 빠르게 검증한다. |
| Repository | `@DataJpaTest` + H2 | 엔티티 매핑, 감사 컬럼 자동 채움, `@SQLRestriction`/`@SQLDelete` 동작을 실제 SQL로 검증한다. `@Import(JpaAuditConfig.class)`로 Auditing을 활성화하며, Secondary DataSource용 **커스텀 테스트 애노테이션** 확장 방법은 `SampleRepositoryTest` 주석에 정리했다. |

### 4-9. Spring Boot 4.2 · Gradle 9 · React 19 업그레이드 메모

- 현재 선언 · 실제 설치 버전 전체 표는 2-3을 따른다.

- **Spring Boot 4 모듈화**: `spring-boot-starter-web` → `spring-boot-starter-webmvc`로 이름이 바뀌었고, 테스트는 기술별 test starter(`spring-boot-starter-webmvc-test`, `spring-boot-starter-data-jpa-test`)를 쓴다. `@DataJpaTest`는 `org.springframework.boot.data.jpa.test.autoconfigure`, `DataSourceProperties`는 `org.springframework.boot.jdbc.autoconfigure` 패키지로 이동했다.
- **Gradle 9.9.4 + 네이티브 BOM**: Spring Boot 4.2는 Gradle 8.14+ 또는 9.x를 요구한다. `io.spring.dependency-management` 플러그인은 Gradle 9.x를 지원하지 않아(1.1.7 = 8.x까지) 제거하고, `platform(SpringBootPlugin.BOM_COORDINATES)`로 Spring Boot BOM을 가져와 의존성 버전을 관리한다.
- **Jackson 3**: Spring Boot 4의 기본 JSON 라이브러리는 Jackson 3(`tools.jackson`)다. 날짜/시간 직렬화 설정은 `spring.jackson.datatype.datetime.write-dates-as-timestamps`으로 옮겨졌다(기본값 `false` = ISO-8601 문자열).
- **SpringDoc 3.3.x**: `springdoc-openapi-starter-webmvc-ui:3.3.1`은 Spring Boot 4.2.x 호환 라인이다(swagger-core 3.0 / Jackson 3).
- **React 19.3**: `react`/`react-dom` `^19.3.0`, `@types/react` `^19.3.4`, `@types/react-dom` `^19.3.0`. 기존 컴포넌트·훅 코드는 변경 없이 typecheck/build를 통과한다.

---

## 5. 설정 (`application.yml` · 프로필)

| 파일 | 내용 |
| --- | --- |
| `backend/src/main/resources/application.yml` | 공통 설정 — `server.port: 8080`, `forward-headers-strategy: framework`, `spring.profiles.default: dev`, Jackson 날짜 ISO-8601, `jpa.open-in-view: false`, `format_sql`, `default_batch_fetch_size: 100`, multipart `max-file-size: 10MB` / `max-request-size: 20MB`, springdoc 경로, 로그 레벨 |
| `backend/src/main/resources/application-dev.yml` | 로컬 개발 — H2 인메모리 DB 2개(Primary `starter` / Secondary `starter-secondary`, `MODE=MySQL`), `ddl-auto: create-drop`, SQL 로그 |
| `backend/src/test/resources/application-test.yml` | 테스트 — H2, 테스트 전용 프로필 |
| 운영(`prod`) | 환경 변수로 주입. DB 접속 정보 · `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `SPRING_JPA_HIBERNATE_DDL_AUTO=validate` 등. **시크릿은 레포에 넣지 않는다** |

- `spring.servlet.multipart.max-file-size: 10MB` — PDF · 이미지 업로드 한도를 정한다. 필요하면 운영 환경 변수로 조정한다.
- 운영(`prod`) 환경 변수는 Oracle VM의 `.env`(레포 커밋 금지)로 Podman Compose에 주입한다. GitHub Actions Secrets에는 SSH 접속 정보만 두고, 앱 시크릿 · API 키는 이미지에 굽지 않는다(ADR-012).

---

## 6. 실행 방법

### 사전 요구사항

- JDK 17 이상 (Spring Boot 4.2 요구사항: Java 17 ~ 27)
- Node.js 20.19 이상 (또는 22.12 이상, Vite 7 요구사항) · npm 포함
- Gradle은 저장소에 포함된 wrapper(9.9.4)로 자동 다운로드된다.

### 6-1. 백엔드 실행 (로컬 개발)

```bash
cd backend
./gradlew bootRun
```

- 프로필을 지정하지 않으면 `spring.profiles.default: dev`로 동작한다. (H2 인메모리 DB 2개 + 개발용 CORS)
- API 서버: <http://localhost:8080>
- Swagger UI: <http://localhost:8080/swagger-ui.html>
- API 문서 JSON: <http://localhost:8080/v3/api-docs>

### 6-2. 프론트엔드 실행 (로컬 개발)

```bash
cd frontend
npm install
npm run dev
```

- <http://localhost:5173> 접속 → 현재 골격의 데모 계정 `demo` / `demo1234`로 로그인 (Google OAuth로 교체 예정)
- `/api` 요청은 `vite.config.ts`의 `server.proxy`로 `http://localhost:8080`에 전달된다.
- 프록시에서 `ECONNREFUSED ::1:8080` 오류가 나면(Node 17+가 `localhost`를 IPv6 `::1`로 먼저 해석하는 경우), `vite.config.ts`의 `target`을 `http://127.0.0.1:8080`으로 바꾼다.

### 6-3. 테스트 / 빌드 검증

```bash
# 백엔드 테스트 (Controller / Service / Repository)
cd backend
./gradlew test

# 프론트엔드 타입 체크 + 프로덕션 빌드
cd frontend
npm run typecheck
npm run build
```

### 6-4. 단일 서버 배포 (frontend + backend 한 번에 · 수동 절차)

```bash
# 1) 프론트 빌드 — Vite 가 backend/src/main/resources/static 으로 직접 출력한다
cd frontend
npm run build

# 2) 정적 리소스가 포함된 실행 가능한 jar 빌드 (별도 복사 태스크 없음)
cd ../backend
./gradlew bootJar

# 3) 운영 프로필로 실행 (DB 접속 정보는 환경 변수 또는 application-prod.yml 로 주입)
java -jar build/libs/springboot-react-starter-backend-0.1.0.jar --spring.profiles.active=prod
```

운영 환경 설정은 환경 변수로 주입할 수 있다. (예)

```bash
SPRING_PROFILES_ACTIVE=prod
SPRING_DATASOURCE_PRIMARY_URL=jdbc:mysql://db-primary:3306/app?useSSL=false
SPRING_DATASOURCE_PRIMARY_USERNAME=app
SPRING_DATASOURCE_PRIMARY_PASSWORD=****
SPRING_DATASOURCE_PRIMARY_DRIVER_CLASS_NAME=com.mysql.cj.jdbc.Driver
SPRING_DATASOURCE_SECONDARY_URL=jdbc:mysql://db-secondary:3306/app
SPRING_DATASOURCE_SECONDARY_USERNAME=app
SPRING_DATASOURCE_SECONDARY_PASSWORD=****
SPRING_JPA_HIBERNATE_DDL_AUTO=validate
GOOGLE_CLIENT_ID=****.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=****
```

> 운영 DB 드라이버(예: `com.mysql:mysql-connector-j`)는 `backend/build.gradle`의 `runtimeOnly`에 추가한다. 레포에는 로컬/테스트용 `com.h2database:h2`만 들어 있다.

- **실제 운영 배포는 이 수동 절차 대신 자동 파이프라인**을 쓴다: `main` push → GitHub Actions(빌드 · 테스트 · ARM64 이미지) → GHCR → SSH로 Oracle VM에서 `podman compose up -d` → 헬스체크(ADR-012 · 3-3). VM에는 `compose.yaml` · `Caddyfile` · `.env`만 두고 앱 이미지는 GHCR에서 받아 실행한다. 위 `java -jar` 절차는 로컬 · VM 단독 점검용으로 남긴다.

---

## 7. API 요약 (현재 골격)

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | 로그인 (데모 세션 — Google OAuth로 교체 예정) |
| POST | `/api/v1/auth/logout` | 로그아웃 (세션 무효화) |
| GET | `/api/v1/auth/me` | 현재 로그인 사용자 (미인증 시 401) |
| GET | `/api/v1/samples?cursor={nextCursor}&size=20` | 샘플 목록 (커서 페이지네이션, 예제) |
| GET | `/api/v1/samples/{id}` | 샘플 단건 조회 |
| POST | `/api/v1/samples` | 샘플 생성 (201) |
| PUT | `/api/v1/samples/{id}` | 샘플 수정 |
| DELETE | `/api/v1/samples/{id}` | 샘플 삭제 (Soft Delete) |

> `pdf-ocr-studio` 도메인 API 명세는 `.docs/spec/api/README.md`, 인증 흐름은 `.docs/spec/auth/README.md`에 작성한다.

**공통 응답 예시**

```json
{
  "success": true,
  "data": {
    "content": [
      { "id": 2, "title": "첫 번째 샘플", "content": "본문", "inputDt": "2026-01-01T12:00:00", "timeStamp": "2026-01-01T12:00:00" }
    ],
    "nextCursor": 2,
    "hasNext": true,
    "size": 20
  },
  "message": "OK",
  "code": null,
  "timestamp": "2026-01-01T12:00:00"
}
```

**오류 응답 예시**

```json
{
  "success": false,
  "data": null,
  "message": "샘플을 찾을 수 없습니다. id=999",
  "code": "COMMON_404",
  "timestamp": "2026-01-01T12:00:00"
}
```

---

## 8. 새로운 도메인 추가하기 (체크리스트)

1. `domain/<name>/` 아래에 `Entity`(BaseEntity 상속 + `@SQLRestriction("DEL_YN = 'N'")` + `@SQLDelete`), `Repository`, `Service`, `Controller`, `dto/`를 만든다.
2. 컨트롤러 경로는 `/api/v1/<name>`으로 시작하고 응답은 `ApiResponse.ok(...)`로 감싼다.
3. 비즈니스 예외는 `ErrorCode`에 항목을 추가하고 `BusinessException`을 던진다. (`GlobalExceptionHandler`가 자동 변환)
4. 테스트 3종(Controller standaloneSetup / Service mock()+new / Repository @DataJpaTest)을 같은 패턴으로 추가한다.
5. 프론트: `src/api/<name>.ts` → `src/hooks/queryKeys.ts`에 키 추가 → `src/hooks/use<Name>.ts` 훅 → `src/pages/` 화면 → `src/App.tsx` 라우트 등록(무로그인 화면은 `AuthLayout` 밖, 로그인 필요 화면은 `AuthLayout` 하위). 표준 폴더(`components/`, `routes/`, `utils/`, `i18n/`, `assets/`)는 2-1을 따른다.
6. 새 테이블은 `.docs/spec/database/erd.md`에 **공통 감사 컬럼 6종**과 함께 반드시 반영한다.
7. 로그 · 응답에 API 키 · 파일 원문을 남기지 않는지 리뷰 체크리스트로 확인한다.

---

## 9. 향후 로드맵

### 9-1. 1차 MVP 3단계 구현 로드맵

| 단계 | 범위 | 로그인 · 과금 |
| --- | --- | --- |
| **1단계** | **PDF ↔ 이미지 & 기본 편집** — `pdfjs-dist`로 PDF → 이미지(`PNG` / `JPG` / `WEBP`, 해상도 배율 선택, ZIP 일괄 다운로드), `pdf-lib`로 이미지 → PDF(순서 · 여백/용지 크기) · PDF 병합 · 분할 · 회전 · 페이지 삭제 | **무로그인 즉시**, 무료 |
| **2단계** | **Google Vision OCR + 투명 텍스트 위치 오버레이** — 브라우저 → Vision `DOCUMENT_TEXT_DETECTION` 직결, 응답 `boundingBox`로 원본 이미지 위 투명 SVG/HTML 오버레이(드래그 복사 · 검색) | **BYOK**(사용자 Vision API 키), 월 1,000페이지 무료 |
| **3단계** | **Searchable PDF 생성 및 Google Drive 동기화** — `pdf-lib` + `@pdf-lib/fontkit` + `NotoSansKR`로 투명 텍스트 레이어 합성 → Searchable PDF 다운로드, Google Drive(`drive.file`) 동기화 연동 | 다운로드는 무로그인, Drive 동기화는 **Google 로그인(선택)** |

- **Word ↔ PDF 변환은 1차 MVP에서 제외**(ADR-008) — 위 3단계가 끝난 뒤 별도 검토한다.
- 단계별 설계 배경은 ADR-008(Word 보류) · ADR-009(Searchable PDF · Google Vision) · ADR-010(프론트 PDF 라이브러리) 참고.
- **인프라 · 배포**: 1단계부터 Oracle Cloud Always Free VM + Podman Compose + Caddy 위에 올리고(ADR-011), `main` push 시 GitHub Actions → GHCR → SSH로 자동 배포한다(ADR-012). 구현 전까지는 위 수동 빌드 · 실행(6-4)으로 로컬에서 검증한다.

### 9-2. 공통 과제 (체크리스트)

- [ ] 패키지 · 아티팩트명을 `pdf-ocr-studio` 기준으로 정리 (`com.example.starter` → `com.example.pdfocrstudio`, `springboot-react-starter-backend` → `pdf-ocr-studio-backend`)
- [ ] `USERS` · `OAUTH_ACCOUNTS` · `USER_PRESETS` · `PROCESSING_LOGS` 엔티티 · 리포지토리 · 서비스 구현
- [ ] Spring Security OAuth2 Client + Google 로그인 · 서버 세션 Cookie, `AuditorAware`를 `SecurityContext` 연동으로 변경
- [ ] Spring Session JDBC 도입 검토(멀티 인스턴스 배포 시)
- [ ] PDF 변환 · 이미지 내보내기 도메인 (병합 · 분할 · 회전 · PDF → 이미지 · 이미지 → PDF)
- [ ] BYOK AI OCR 도메인 + 키 보관(메모리/`sessionStorage` → `drive.appdata` + PIN E2EE)
- [ ] Google Drive 동기화(`drive.file` · `drive.appdata`) 프론트 연동
- [ ] GA4 이벤트(DAU · 기능별 사용) 연동
- [ ] Secondary DataSource에 실제 JPA/MyBatis 연결 예제 추가(필요 시)
- [ ] 공통 코드/페이징 외 검색 조건(QueryDSL) 예제 추가
- [ ] `@ControllerAdvice` 기반 에러 코드 문서 자동화 및 OpenAPI에 보안 스킴 적용
- [ ] Testcontainers(MySQL) 기반 Repository 통합 테스트 추가
- [ ] CI/CD 파이프라인 구현 — `.github/workflows/deploy.yml`(`ubuntu-24.04-arm`), `Dockerfile`(arm64), `compose.yaml`(app · MariaDB · Caddy), `Caddyfile`, Actuator 헬스체크 (설계: ADR-012)
- [ ] 프론트 폼 검증(react-hook-form + zod), 다국어(i18n) 예제
- [x] 호스팅 방식 결정 — Oracle Cloud Always Free ARM A1.Flex + Podman Compose + Caddy (ADR-011)
- [ ] 선택형 온디바이스 스캔 보정(원근 보정 · 그림자 제거 · 스캔 필터) · 곡면 펴기(`UVDoc` 30MB, 선택) · 손가락 지우기(테두리 피부톤 마스크 0KB + 브러시 보정 → 인페인팅) 구현 — 외부 CDN 전용 로드 · `모델 준비 중… (NN% · XX / XX MB)` 진행률 + 취소 · SHA-256 무결성 검증 · Cache API/IndexedDB · Web Worker (설계: ADR-013 ~ ADR-015, FR-045 ~ FR-049) **전용 Web Worker 구현됨(ADR-017)** — 세 모델의 세션 초기화 · 추론을 `workers/onnxWorker.ts` 로 분리해 "페이지 응답 없음" 0건(메인 스레드 rAF 최대 간격 17.6~47.5ms vs 메인 스레드 실행 시 20.6초 정지).
- [x] 실시간 문서 가이드 카메라(`getUserMedia` + `<canvas>` 오버레이 · 150ms 저해상도 320px 검출 · 고해상도 프레임 캡처 · `DocAligner` lcnet100 CDN 지연 로딩 + 0KB 폴백 · EMA 스무딩 `CornerSmoother` · 자동 촬영 토글 2초 안정 게이지 + 1.5초 쿨다운 + 재장전 · 수동 · 자동 연속 촬영 + 완료 시 일괄 보정) — HTTPS · 카메라 권한 (ADR-016, FR-050, 2026-12-29 ~ 2026-12-30)
- [ ] Oracle Cloud 가입(홈 리전 선택) · VM 생성 · 예산 알림 설정 · 도메인/DNS 연결(`pdf.oxstone.com` 또는 대체 도메인)
- [ ] PWA 적용 여부 결정


## 10. 최근 UI 마감 개편 (2026-12-31)

- **온디바이스 AI 전용 Web Worker(ADR-017)**: 손가락 지우기 · 곡면 펴기 · 테두리 인식의 세션 초기화(30MB+ 모델 컴파일)와 추론을 `frontend/src/workers/onnxWorker.ts` 로 옮겨 보정 시작 시 뜨던 Chrome "페이지 응답 없음" 팝업을 없앴다(실측: 메인 스레드 rAF 최대 간격 LaMa 20,640ms → 23ms). 진행 문구도 첫 다운로드 `처음 준비 중… (NN%) · 다음부턴 훨씬 빨라요` / 캐시 히트 `지우기 도구 불러오는 중…` · `곡면 펴기 불러오는 중…` / 복원 `자연스럽게 지우는 중… · 잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요` 로 구분하고, Worker 미지원 · 실패 환경은 기존 메인 스레드 경로로 조용히 폴백한다.
- **PDF → Image 흐름 개편**: 변환 설정(`MergeStep`)에서 ZIP 파일명 입력칸을 없애고 주 버튼을 `이미지로 변환`으로 통일한다. 변환은 페이지별 이미지만 만들어 `WorkflowResult.images`(`blob: null`, 파일명 `{원본 PDF명}_p01.png` …)로 넘기고, **완료 화면(`CompleteStep`)** 이 전체 페이지 바둑판 그리드(체크 선택 · `전체 선택`)와 하단 다운로드 액션을 맡는다 — 선택 0장 `전체 다운로드 (ZIP)` · 1장은 모달 없이 즉시 다운로드 · 2장 이상은 `선택한 N장 다운로드 (ZIP)`. **ZIP 다운로드 때만** SweetAlert2 ZIP 파일명 모달(`alerts.ts` `promptZipFileName`, 기본값 `{원본명}_images`)을 띄우고 `createZip` 으로 묶는다.
- **PDF 돋보기 고해상도 렌더링**: 2단계 바둑판 타일은 480px 썸네일 유지. 모바일 확대(`ImageZoomModal`)가 열릴 때만 `pdfToImages.ts` `renderPdfPageHighRes(원본 PDF, 페이지, 긴 변 최대 1800px)` 로 즉석 렌더링해 교체하고 해상도 배지(`고해상도 · W×H`)를 실제 렌더링 크기로 표시, 닫을 때 ObjectURL 해제.
- **공용 하단 다크 글래스 플로팅 선택 바(`components/workflow/FloatingSelectionBar.tsx`)**: 2단계(파일 첨부) · 4단계(변환 설정) · 5단계(완료)가 같은 컴포넌트를 쓴다. 1장 이상 선택하면 `fixed` 바가 뜨고(레이아웃 밀림 0), 구성은 `×`(선택 전체 해제) · `N장 선택` · `전체 선택` · 액션(2·4단계: `보정` · `원본` · `삭제`, 완료: `다운로드`). 2·4단계 모바일에서는 기본 `이전/다음` 하단 바 자리를 교체하고(겹침 0px), 완료 화면은 커진 `새로 시작` + `전체 다운로드 (ZIP)` 기본 바 위에 겹치지 않게 띄운다(`raisedOnMobile`).
- **모바일 하단 고정 단계 이동 바(`components/ui/MobileActionBar.tsx`, `< md`)**: 각 단계(`UploadStep` · `OcrStep` · `MergeStep` · `CompleteStep`)의 이전/주 액션 버튼을 `fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t` 로 옮겼다 — 왼쪽 `←` 작게(`shrink-0 w-12`) · 오른쪽 주 액션 크게(`flex-1 h-12`: `다음 단계 →` / `텍스트 인식 실행` / `이미지로 변환` / `다운로드`). 데스크톱(`md:`)은 기존 상단 `StickyActionBar` 유지, 페이지 컨테이너는 `pb-28 md:pb-16`.
- **2단계 기본 액션 줄 정리**: `[파일 추가]`(화이트 아웃라인) · `[카메라 스캔]`(인디고 액센트) · `[⚙]`(아이콘 전용, `aria-label="스캔 설정"`). 별도 보라색 `보정하기` 바와 그리드 바깥 `전체 삭제` 버튼을 제거(삭제는 선택 바의 `전체 선택 → 삭제`로 일원화, `SelectionToolbar.tsx` · `ClearAllButton.tsx` 삭제). 파일이 있을 때 뜨는 컴팩트 드롭존 배너는 `hidden md:flex` 로 모바일에서 숨김. 첫 화면(`ModeStep`) 카드 우측 상단 중복 화살표 제거.
- **`ScanQueueProgressBar` 재구성**: `document.body` 포털 `fixed` 배너로 전환해 본문을 밀지 않는다(0px). 진행 중 · 모델 준비 중은 헤더 아래 상단 슬림 플로팅 배너, 전부 성공 완료는 `emerald` 토스트 약 2.5초 후 자동 숨김, 실패가 1장 이상일 때만 실패 건수 + `실패한 N장 다시 시도`(`useScanQueueStore.retryFailed`) + `닫기` 배너 유지.
- **텍스트 인식 설정 단순화**: `OcrSettingsBar` 의 `고급 설정 ▾` 토글 · 인식 언어 힌트 선택 UI 를 제거해 API 키 입력 + 실행만 남긴다. `usePdfWorkflowStore` 의 `ocrLanguage` · `setOcrLanguage` 를 제거하고 `utils/ocr.ts` 는 항상 `imageContext` 없이(자동 인식) 요청한다 — 상단 요약은 `N장 · 텍스트 인식`.
- **손가락 자동 감지 인접 그림자 확장**: 위 ADR-013 항목 참고(`fingerMask.ts` `detectEdgeSkinMask` · `shadowPixels`).
