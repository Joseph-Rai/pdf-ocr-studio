# 📄 pdf-ocr-studio

**파일이 서버로 전송되지 않는 무료 PDF 변환 · Searchable PDF 텍스트 인식 웹앱**

유료 PDF 변환 · 텍스트 인식 도구의 무료 대체를 목표로 만든 웹앱입니다. PDF ↔ 이미지 변환과 카메라 스캔 보정은 **100% 브라우저 안에서** 실행되고, 텍스트 인식은 **사용자 본인의 Google Cloud Vision API 키(BYOK)** 로 브라우저에서 Google API를 직접 호출합니다. 로그인 없이, 워터마크 없이, 무료로 쓸 수 있습니다.

`React 19 · TypeScript · Zustand · Tailwind CSS 4 · onnxruntime-web · pdf-lib · pdfjs-dist · Vite 7` / `Spring Boot 4.2.1 · Java 17 · Gradle 9.9.4`

## 핵심 가치

- **파일은 서버로 가지 않습니다** — 첨부한 PDF · 이미지와 변환 결과는 브라우저 메모리에서만 처리되고 서버에 저장되지 않습니다. 온디바이스 AI(테두리 감지 · 곡면 펴기 · 손가락 지우기)도 모델만 CDN에서 받아 브라우저 안에서 돌립니다.
- **무료 · 로그인 없이 바로** — 회원가입도, 체험 횟수 제한도, 워터마크도 없습니다. 로그인은 Google Drive 동기화(예정)를 위한 선택 기능입니다.
- **바로 쓸 수 있는 스캔 품질** — 카메라로 찍는 순간 문서 테두리를 잡아 사각 스캔본으로 만들고, 기울기 · 그림자 · 손가락 · 곡면을 AI로 보정합니다. 브라우저 첫 실행만으로 충분한 기본값이 적용됩니다.
- **BYOK Searchable PDF** — 내 Google Cloud Vision API 키로 이미지 위에 투명 텍스트 레이어를 얹어 검색 · 복사가 되는 PDF를 만듭니다. 월 1,000페이지까지 무료 한도이며, 키는 서버에 저장하지 않습니다.

## 주요 기능 한눈에 보기

| 기능 | 내용 |
| --- | --- |
| 🖼 **Image → PDF** | 여러 장의 이미지를 원하는 순서로 합쳐 하나의 PDF로. 용지(A4 · Letter · 원본 비율) · 방향(세로 · 가로 · 자동) · 여백(없음 · 좁게 · 보통)과 내보낼 파일명 지정. 선택 단계로 **텍스트 인식(Searchable PDF)**. |
| 📑 **PDF → Image** | PDF의 각 페이지를 PNG · JPG 이미지로(1x · 2x 배율). 480px 바둑판 썸네일로 순서 확인 · 선택 후 원하는 페이지만 다운로드하거나 ZIP으로 한 번에 받기. |
| 📷 **카메라 스캔** | `getUserMedia` 720p 경량 프리뷰 위에 실시간 테두리 가이드. **2초 안정 유지 시 자동 촬영**(토글) · `takePhoto()` 고화질 정지 사진 · 촬영 순간 사각 스캔본 생성 · 연속 촬영. |
| ✨ **스캔 보정 (온디바이스 AI)** | ① 기울기 보정(4모서리 크롭) → ② 곡면 펴기 → ③ 손가락 자동 제거 → ④ 그림자 제거 → 스캔 필터(원본 · 컬러(추천) · 그레이 · 흑백). 개별 모달에서 모서리 다시 맞추기 · 브러시(추가/지우개) · 선택 영역 지우기 · 원본 되돌리기. |
| 🔍 **텍스트 인식 (Searchable PDF)** | Google Cloud Vision `DOCUMENT_TEXT_DETECTION`. 최대 5개 병렬 처리, 실패 항목만 골라 재시도, 실패 원인 진단(키 · 한도 · 네트워크 · 시간 초과). |

### 5단계 워크플로우

| 단계 | 경로 | Image → PDF | PDF → Image |
| --- | --- | --- | --- |
| 1 작업 선택 | `/` | ✔ | ✔ |
| 2 파일 첨부 | `/upload` | ✔ (파일 추가 · 카메라 스캔 · ⚙ 스캔 설정) | ✔ (PDF 첨부 → 페이지별 타일) |
| 3 텍스트 인식 | `/ocr` | ✔ (선택 · 건너뛰기 가능) | — (건너뜀) |
| 4 변환 설정 | `/merge` | ✔ (용지 · 방향 · 여백 · 파일명 → `PDF 합치기`) | ✔ (포맷 · 해상도 → `이미지로 변환`) |
| 5 완료 | `/complete` | ✔ (PDF 다운로드) | ✔ (페이지 선택 다운로드 · `전체 다운로드 (ZIP)`) |

## 🏗 현재 아키텍처

> 기준: 2026-12-31 · `origin/main` **`03caf44`**

```mermaid
flowchart TB
  subgraph BROWSER["브라우저 — 파일 원문은 여기를 떠나지 않습니다"]
    direction TB
    UI["React 19 · TypeScript · Zustand · Tailwind CSS 4<br/>5단계 워크플로 UI"]
    STORE["usePdfWorkflowStore · useScanQueueStore<br/>originalFile / baseFile / file 2층 캐시"]
    CANVAS["Canvas 파이프라인<br/>docScan · cameraScan · fingerMask · pdfEngine · pdfToImages"]
    WORKER["전용 Web Worker · workers/onnxWorker.ts<br/>DocAligner · UVDoc · LaMa — 세션 초기화 + 추론 직렬 큐"]
    UI --> STORE --> CANVAS
    CANVAS -->|"RGBA · 마스크 (Transferable)"| WORKER
    WORKER -->|"복원 RGBA · 모서리 좌표"| CANVAS
  end

  CDN["외부 CDN — 커밋 고정 URL<br/>Hugging Face 모델 · jsDelivr onnxruntime-web 1.31.1"]
  CACHE[("Cache API · pdf-ocr-models-v1")]
  VISION["Google Cloud Vision API<br/>DOCUMENT_TEXT_DETECTION · 사용자 본인 키"]
  SERVER["Spring Boot 4.2.1 — 단일 bootJar<br/>정적 자산 서빙 · SPA 포워딩<br/>로그인 · Drive 동기화 API (예정)"]

  WORKER -->|"모델 다운로드 + SHA-256 검증"| CDN
  WORKER --> CACHE
  CANVAS -->|"텍스트 인식: 브라우저에서 직접 호출"| VISION
  BROWSER -.->|"정적 자산 요청"| SERVER
```

**프론트엔드** — React 19.3 · TypeScript 5.9 · Vite 7.3 · Zustand 5.1(워크플로 상태, 메모리 전용 · `persist` 미사용) · Tailwind CSS 4.3 · TanStack Query 5 · React Router 7 · lucide-react · SweetAlert2 · pdf-lib 1.17(+`@pdf-lib/fontkit`, `NotoSansKR` 서브셋 폰트 지연 로딩) · pdfjs-dist 6.5 · onnxruntime-web 1.31

**온디바이스 AI 3종** — 모두 앱 번들에 넣지 않고 **외부 CDN(커밋 고정 URL)** 에서만 내려받으며, Cache API `pdf-ocr-models-v1` 에 캐싱하고 SHA-256으로 검증합니다. 첫 다운로드 전 기본 번들 영향은 0KB입니다.

| 모델 | 용도 | 크기 | 실행 |
| --- | --- | --- | --- |
| **DocAligner** `lcnet100` | 실시간 문서 테두리 감지 · 촬영본 · 보정 모달의 4모서리 검출 | 4.8 MB (4,767,987 B) | WebGPU 우선 → WASM 폴백 · 저조도 보정(`allowLowLightRetry: true`) |
| **UVDoc** `uvdoc-grid-v1` | 곡면 펴기(휘어진 책 페이지의 글줄 보정) · 기본 OFF | 31.7 MB (31,682,817 B) | WebGPU 우선 → WASM 폴백 · WASM 약 1초/장 |
| **LaMa** `int4/int8` | 손가락 지우기 — 마스크 영역만 512px 패치 인페인팅 | 36.9 MB (36,931,151 B) | WASM 단일 스레드 · 약 13~17초/장 · 마스크 0px이면 요청 0건 |

**파일 2층 구조 (`WorkflowFile`)** — 보정을 다시 계산하지 않도록 이미지 한 장을 세 겹으로 들고 있습니다.

| 층 | 필드 | 내용 |
| --- | --- | --- |
| 최초 원본 | `originalFile` | 첨부한 원본 파일. 카메라 촬영본은 촬영 순간 사각 크롭된 **컬러 스캔본**이 `originalFile` 이 됩니다(`croppedSource = true`). `원본 되돌리기` 는 여기로 돌아갑니다. |
| 1층 캐시 | `baseFile` + `lastScanOptions` | 기울기 · 곡면 · 손가락 지우기까지 끝난 **필터 · 그림자 전 컬러본**과 옵션 스냅샷. 모달을 다시 열면 즉시 같은 화면으로 이어지고, 필터 · 그림자만 바꾸면 재추론 0회로 다시 입힙니다. |
| 최종본 | `file` | 그림자 제거 · 스캔 필터까지 끝난 결과. 타일 · 미리보기 · 내보내기에 사용합니다. |

**백엔드 · 배포** — Spring Boot 4.2.1 · Java 17 · Gradle 9.9.4 · JPA · H2(로컬/테스트). 현재는 프론트 빌드 산출물(`backend/src/main/resources/static`)을 단일 `bootJar` 로 서빙하고, `SpaRoutingInterceptor` 가 SPA 경로를 `forward:/index.html` 로 넘깁니다. 운영 배포는 **Oracle Cloud Always Free(Ampere A1.Flex ARM64) + Podman Compose + Caddy HTTPS**, CI/CD는 GitHub Actions → GHCR(`linux/arm64`) → SSH 자동 배포로 예정돼 있습니다(아래 로드맵).

## 🚀 사용 방법

### 1) 작업 선택

첫 화면(`/`)에서 **Image → PDF** 또는 **PDF → Image** 를 고릅니다. 로그인 없이 바로 시작합니다.

### 2) 파일 첨부 — 파일 추가 · 카메라 스캔 · ⚙ 스캔 설정

- **파일 추가** — 이미지(Image → PDF) 또는 PDF(PDF → Image)를 끌어다 놓거나 선택합니다. 파일 첨부는 원본을 그대로 두고 보정하지 않습니다. PDF는 첨부 즉시 페이지별 타일로 펼쳐집니다.
- **카메라 스캔** — 문서 테두리를 실시간 가이드로 보여 주는 촬영 화면이 열립니다.
  - 프리뷰는 **720p 경량 스트림**, 셔터는 `ImageCapture.takePhoto()` 로 기기 최대 해상도의 고화질 정지 사진을 받습니다(미지원 기기는 프레임 캡처로 자동 폴백).
  - **자동 촬영**(기본 OFF)을 켜면 테두리가 **2초** 안정 유지될 때 자동으로 찍힙니다(촬영 후 1.5초 쿨다운).
  - 촬영 순간 문서 테두리를 잡으면 바로 사각 크롭한 **A4 컬러 스캔본**을 타일로 추가합니다. 카메라를 닫으면(완료 · 닫기 · Esc) 모아 둔 촬영본을 `⚙ 스캔 설정` 기본값으로 한 번에 자동 보정합니다.
- **⚙ 스캔 설정** — 카메라 촬영과 자동 보정에 쓸 기본값. 개별 보정 모달 · 일괄 `보정` 과 같은 기본값입니다.

  | 항목 | 기본값 | 설명 |
  | --- | --- | --- |
  | 기울기 보정 (테두리 자르기) | **ON** | 기울어진 문서의 모서리를 찾아 배경을 잘라 냅니다 |
  | 곡면 펴기 | **OFF** | 휘어진 책 페이지와 기울기를 반듯하게 폅니다 (켤 때만 31.7 MB 준비) |
  | 손가락 자동 제거 | **ON** | 가장자리에 잡힌 손가락을 자동으로 지웁니다 (감지된 장만 복원) |
  | 그림자 제거 | **ON** | 어두운 그늘과 조명을 밝고 균일하게 폅니다 |
  | 스캔 필터 | **컬러 (추천)** | 원본 · 컬러 · 그레이 · 흑백 |

- **바둑판 타일** — 길게 눌러(모바일 380ms) 선택 모드 진입 · 묶음 드래그로 순서 변경 · 정렬(직접 · 이름순 · 날짜순) · 1초 호버 미리보기 · 모바일 확대. 선택하면 하단 선택 바에서 **보정** · **원본 되돌리기** · **삭제** 를 실행합니다.

### 3) 개별 보정 — 타일을 눌러 보정 모달 열기

- **기울기 보정** — 문서 4모서리로 원근 보정 + A4 정규화(긴 변 2400px). `모서리 다시 맞추기` 를 펼치면 파란 핸들 4개를 직접 움직이거나 **`자동 인식`** 버튼으로 다시 찾습니다(핸들 드래그 중에는 확대 돋보기 표시).
- **곡면 펴기** — 켜면 곡면을 편 이미지에서 모서리를 찾아 배경을 잘라냅니다. 처음 한 번만 모델을 준비합니다.
- **손가락 지우기** — 자동으로 잡힌 손가락 영역(붉은 마스크)을 확인하고, 사진 **아래** 툴바의 브러시(추가) · 지우개로 보정한 뒤 **`지우기`** 로 복원합니다. 지운 부분은 이후 모서리를 바꾸거나 기울기 보정을 껐다 켜도 유지됩니다.
- **그림자 제거 · 스캔 필터** — 필터(원본 · 컬러 · 그레이 · 흑백)만 바꾸면 이미 계산된 결과에 바로 입혀져 재추론이 없습니다.
- **원본 되돌리기** — 모든 보정을 지우고 최초 원본(카메라 촬영본은 사각 스캔본)으로 되돌립니다.

### 4) 텍스트 인식 (선택 · Image → PDF)

1. **Google Cloud Vision API 키 발급** — Google Cloud Console에서 결제 계정을 연결하고 **Cloud Vision API**(`vision.googleapis.com`)를 사용 설정한 뒤 API 키를 만듭니다. 이름이 비슷한 *Vision AI API* 와 다른 서비스이니 주의하세요.
2. **키 입력 → `텍스트 인식 실행`** — 키는 **브라우저 세션 메모리에만** 보관되고 서버로 전송 · 저장되지 않습니다. 탭을 닫으면 사라집니다. 최대 **5개 병렬**로 요청하며, 30초 타임아웃이 있습니다.
3. **결과** — 원본 이미지 위 투명 텍스트 레이어를 얹은 **Searchable PDF** 용 결과가 만들어집니다. 실패한 항목은 커버 배지로 표시되고, **실패 항목 재시도** 에서 골라 다시 실행할 수 있습니다. 텍스트 인식이 필요 없으면 `건너뛰고 다음으로` 로 넘어가면 됩니다.

> Google Cloud Vision은 월 **1,000페이지 무료**, 초과 시 1,000유닛당 $1.50가 사용자 본인 키로 과금됩니다.

### 5) 변환 설정 · 완료 · 다운로드

- **Image → PDF** — 용지 · 방향 · 여백 · 내보내기 파일명을 확인하고 `PDF 합치기`. 완료 화면 미리보기에서 `다운로드` 로 PDF를 저장합니다.
- **PDF → Image** — 출력 포맷(PNG · JPG) · 해상도(1x 108 DPI · 2x 216 DPI)를 고르고 `이미지로 변환`. 완료 화면 바둑판에서 원하는 페이지를 고르지 않으면 **`전체 다운로드 (ZIP)`**, 1장이면 즉시 다운로드, 2장 이상이면 **`선택한 N장 다운로드 (ZIP)`** 으로 저장합니다. ZIP 파일명은 다운로드할 때 모달에서 지정합니다(기본값 `{원본 PDF명}_images`).

## 💻 로컬 실행

**사전 요구사항** — Node.js 20.19 이상(또는 22.12 이상) · JDK 17 이상.

```bash
# 프론트엔드 — http://localhost:5173 ( /api 요청은 http://localhost:8080 으로 프록시 )
cd frontend
npm install
npm run dev

# 백엔드 — http://localhost:8080 ( Swagger UI: /swagger-ui.html )
cd backend
./gradlew bootRun

# 검증
cd frontend && npm run typecheck && npm run build
cd backend && ./gradlew test
```

- 카메라 스캔(`getUserMedia`)은 **HTTPS 또는 `localhost`** 에서만 동작합니다. 일반 HTTP IP 접속에서는 카메라 버튼이 동작하지 않습니다.
- 백엔드 없이 프론트만 띄워도 변환 · 스캔 보정 · 텍스트 인식은 그대로 동작합니다(서버 API가 필요한 화면만 `/api` 를 호출).
- `npm run build` 결과는 Vite 설정(`build.outDir`)으로 `backend/src/main/resources/static` 에 바로 출력됩니다.

### 안드로이드 폰 실기기 테스트 (Termux)

카메라 · 온디바이스 AI를 실제 폰에서 확인할 때 쓰는 방법입니다. 폰 브라우저에서 `http://localhost:5173` 은 HTTPS 없이도 카메라(`getUserMedia`)와 WebGPU가 허용됩니다.

```bash
pkg install git nodejs-lts
git clone https://github.com/Joseph-Rai/pdf-ocr-studio.git
cd pdf-ocr-studio/frontend
npm install --include=dev --no-audit --no-fund
node node_modules/vite/bin/vite.js
```

- `npm run dev` 가 `vite: not found` 로 실패하면 `npm install --include=dev` 로 devDependencies까지 설치하고, 그래도 `.bin` 링크가 없으면 위처럼 `node node_modules/vite/bin/vite.js` 로 직접 실행합니다.
- `pkg` 미러 오류가 나면 `termux-change-repo` 로 저장소를 바꾼 뒤 다시 시도합니다.
- 결과물 · 모델은 폰 메모리와 브라우저 Cache API에만 남습니다.

## 🛠 핵심 기술 하이라이트 (실측)

### 1) 전용 Web Worker로 "페이지 응답 없음" 제거 — `workers/onnxWorker.ts`

세션 초기화(30 MB+ 모델 RAM 컴파일)와 추론(LaMa 1장 13~17초)이 메인 스레드에서 돌면 Chrome **"페이지 응답 없음"** 팝업이 떴습니다. 세 모델의 다운로드 · 세션 컴파일 · 추론 · 전처리/후처리를 **전용 ES module Worker** 로 옮겨 단일 큐로 직렬 실행하고, 대용량 픽셀 버퍼는 **Transferable(`ArrayBuffer`)** 로 주고받습니다. 메인 스레드는 결과를 `putImageData` 로 붙이기만 합니다.

| 구간 | 메인 스레드 실행(이전) | 전용 Web Worker(현재) |
| --- | --- | --- |
| LaMa 첫 요청 (36.9 MB 다운로드 + 세션 컴파일 + 추론, 약 20초) | **20,666.5 ms** | **21.3 ms** |
| LaMa 재추론 (약 14초) | **14,199.8 ms** | **20.8 ms** |
| UVDoc 추론 | **1,122.2 ms** | **19.3 ms** |
| DocAligner 로드 (4.8 MB + 세션 컴파일) | 222.2 ms | 19.0 ms |

메인 스레드 rAF 최대 간격 실측(Chromium · 실제 ONNX 3종 · WASM · 유휴 17.3 ms). 두 경로는 같은 `onnxMath.ts` 연산을 써서 결과가 픽셀 단위로 같습니다(LaMa 체크섬 `3805204200` · UVDoc `1153191208` · 모서리 좌표 · 신뢰도 일치 · 잔여 살색 0% · 마스크 밖 `maxAbsDiff = 0`). Worker 미지원 · 생성 실패 · 타임아웃이면 기존 메인 스레드 경로로 조용히 폴백합니다.

### 2) `H⁻¹` 호모그래피 역투영 — 지운 손가락이 다시 살아나지 않게

손가락을 지운 결과의 지운 영역(안전 여백 팽창 마스크)을 `destToSource` 호모그래피의 **역행렬(`invertHomography`)로 작업용 원본에 덮어씁니다**(`projectInpaintToSource`). 그래서 모서리를 안쪽/바깥으로 다시 크롭하거나 기울기 보정을 껐다 켜도 **재추론 0회**로 지운 손가락이 유지됩니다. 최초 `originalFile` 은 건드리지 않으며 `원본 되돌리기` 때만 돌아갑니다. 곡면 펴기(UVDoc)는 비선형이라 역행렬이 없어 예외적으로 확인 후 재계산합니다.

- 실측: 손가락 지운 뒤 안쪽 크롭 373 px · 바깥 확장 424 px · 기울기 OFF/ON 모두 잔여 살색 **0%**, `원본 되돌리기` 때만 복원.
- 살색 번짐 제거: 마스크 안전 여백(긴 변 2.2% ≈ 2400px에서 53 px) + 피부톤 샘플 제외 + 국소 종이색 복원 → 마스크 내부 잔여 살색 **67.24% → 0%**, 마스크 밖 `maxAbsDiff = 0`.

### 3) `originalFile` / `baseFile` / `file` 2층 분리 — 필터 전환 재추론 0회

`baseFile`(기하 + 손가락 보정까지 끝난 필터 · 그림자 전 컬러본)과 `lastScanOptions` 스냅샷을 함께 저장해, 보정 모달을 다시 열면 즉시 같은 상태로 이어지고 필터 · 그림자 제거만 바꿀 때는 이 캔버스에 다시 입히기만 합니다(`LaMa` · `UVDoc` · `DocAligner` 재추론 0회). 기하 옵션을 바꿀 때만 `originalFile` 에서 다시 계산합니다.

- 일괄 보정과 개별 모달이 같은 함수(`normalizeToA4` · `warpPerspective` · `detectDocumentCornersSmart` · `detectEdgeSkinMask` · `inpaintMask` · `applyScanFilter`)를 써서 **같은 입력 · 같은 옵션이면 결과가 픽셀 단위로 같습니다**(실측 `maxAbsDiff = 0`).
- A4 정규화 캔버스는 긴 변 2400px, 여백 없이 꽉 채웁니다(가장자리 흰 띠 0%).

### 4) 720p 경량 프리뷰 + `takePhoto()` 고화질 촬영 + 저조도 `DocAligner` 보정

- 프리뷰는 `width: { ideal: 1280 }, height: { ideal: 720 }`(4K 3840×2160 대비 픽셀 **1/9** → CPU · 발열 · 렉 감소), 셔터는 `ImageCapture.takePhoto()` 로 기기 최대 해상도 정지 사진을 캡처해 결과물 화질은 그대로입니다. 미지원(iOS Safari 등) · 실패 시 `<video>` 프레임으로 자동 폴백합니다.
- 촬영본의 비율 · EXIF 방향이 프리뷰와 다르면 실제 촬영본에서 모서리를 다시 검출합니다(`resolveCaptureCorners` → `detectDocumentCornersSmart`, 실패 시 비율 역변환 폴백).
- 150 ms 주기 · 320 px 저해상도 프레임 검출 + EMA 스무딩(`CornerSmoother` alpha 0.4) → 자동 촬영은 **2초 안정 유지** + **1.5초 쿨다운** + 재장전 게이트.
- 저조도 보정: 입력 버퍼 평균 휘도가 **110 미만**이면 퍼센타일 스트레치 + 적응형 감마(0.5~0.7), 첫 추론이 실패하고 평균이 110~150이면 보정본으로 1회 재시도(`allowLowLightRetry: true` — 카메라 프리뷰 · 정지 촬영 · 보정 모달 모두 기본값). 실측: 저조도 양성 22장 중 정답 **16 → 18장**, 평균 오차 **5.98 → 3.07 px**.

### 5) `ortWasmCdnFallback` — 번들에 `.wasm` · `.onnx` 0건

`onnxruntime-web` 1.31.1 내부의 `new URL("ort-wasm-simd-threaded*.wasm", import.meta.url)` 을 Vite가 정적 에셋으로 판단해 14.8~28.7 MB `.wasm` 을 빌드 산출물에 복사하는 것을 막기 위해, `vite.config.ts` 플러그인이 URL을 jsDelivr 버전 고정 CDN 절대경로로 바꿉니다. 같은 플러그인을 **`worker.plugins`** 에도 적용해 Worker 번들에도 `.wasm` 이 끼지 않습니다.

- `npm run build` 산출물에 `.wasm` · `.onnx` **0건**. Worker 청크는 `assets/onnxWorker-*.js` (약 23.5 KB).
- 모든 모델은 `onnxModels.ts` 에 커밋 고정 URL · SHA-256 · 크기를 두고 `modelLoader.fetchModelWithProgress`(스트리밍 진행률 · 취소 · Cache API · SHA-256 검증)로 내려받습니다.
- 로드 실패 · 오프라인 · 추론 오류 시 **0KB 폴백**(테두리 피부톤 마스크 · 국소 종이색 복원 · 경량 테두리 감지)으로 앱이 멈추지 않습니다.

### 6) 검증 습관

`typecheck` · `build` · `npm audit` 0건 · Playwright 실측 · 콘솔 에러 0건을 매 변경마다 확인했습니다. 화면에는 기술 용어(`ONNX` · `WASM` · `WebGPU` · `CDN` · 모델명) 대신 동작 이름만 쓰고(`곡면 펴기` · `손가락 자동 제거` · `그림자 제거`), 알림 · 확인 모달은 SweetAlert2로 통일했습니다.

## 📌 현재 상태 · 로드맵

| 구분 | 상태 |
| --- | --- |
| 프론트엔드 기능 · UX | ✅ 완료 — 5단계 워크플로우, 카메라 스캔, 온디바이스 AI 보정 3종, 텍스트 인식 큐, Web Worker 전환 |
| 호스팅 | 🚧 진행 중 — Oracle Cloud Always Free(Ampere A1.Flex ARM64) + Podman Compose + Caddy HTTPS. GitHub Actions → GHCR(`linux/arm64`) → SSH 자동 배포 예정(워크플로 · Dockerfile · compose 파일은 아직 미생성) |
| 로그인 · 동기화 | 🔜 예정 — Google OAuth 단일 로그인 + Google Drive 동기화(작업 이력 · 프리셋). BYOK 키는 본인 Drive `drive.appdata` + 선택적 PIN E2EE로 동기화 |
| 백엔드 도메인 | 🔜 예정 — 현재는 스타터 골격(정적 자산 서빙 · SPA 포워딩 · 인증 데모). 회원 · 프리셋 · 이력 테이블과 API는 로드맵에 따라 추가 |
| 그 밖에 | 🔜 Word ↔ PDF 변환, PDF 분할 · 회전, PWA, GA4 이벤트 |

자세한 설계 결정(ADR-001 ~ ADR-017)과 실측 기록은 [`.docs/architecture.md`](.docs/architecture.md)에 있습니다.

## 📚 문서

- [아키텍처 · 설계 결정 (ADR)](.docs/architecture.md) — 현재 구조 요약 · ADR · 실측 · 로드맵
- [요구사항 명세](.docs/requirements/README.md) — 기능(FR-001 ~ 050) · 비기능(NFR-001 ~ 032) · [워크플로우 명세](.docs/requirements/WORKFLOW-001.md)
- [데이터베이스 ERD](.docs/spec/database/erd.md)
- [API 명세](.docs/spec/api/README.md) · [인증 명세](.docs/spec/auth/README.md)

## 📁 폴더 구조

```
pdf-ocr-studio/
├── .docs/                    # 아키텍처(ADR) · 요구사항 · ERD · API/인증 명세
├── backend/                  # Spring Boot 4.2.1 · Java 17 · Gradle 9.9.4
│   └── src/main/java/com/example/starter/
│       ├── config/           # WebConfig · WebDevConfig · SpaRoutingInterceptor · MultiDataSourceConfig · JpaAuditConfig · SwaggerConfig
│       ├── domain/auth/      # 세션 인증 스켈레톤 → Google OAuth로 교체 예정
│       ├── domain/sample/    # 스타터 예제 골격
│       └── common/           # BaseEntity(감사 컬럼 6종 · Soft Delete) · ApiResponse · 예외 처리
└── frontend/                 # React 19 · TypeScript · Vite 7
    ├── vite.config.ts        # /api → :8080 프록시 · build.outDir → backend static · ortWasmCdnFallback · ES module worker
    └── src/
        ├── workers/          # onnxWorker.ts — 전용 Web Worker (DocAligner · UVDoc · LaMa)
        ├── store/            # usePdfWorkflowStore.ts (워크플로 상태 · 2층 파일 캐시) · useScanQueueStore.ts (일괄 보정 큐)
        ├── components/
        │   ├── ui/           # AppHeader · Button · IconButton · Logo · MobileActionBar · SegmentedControl · StepIndicator
        │   └── workflow/     # ModeStep · UploadStep · OcrStep · MergeStep · CompleteStep
        │                     # ScanCameraModal · ScanEnhanceModal · FloatingSelectionBar · StickyActionBar · PdfPreview · 스피너
        │                     # upload/ (ImageGrid · ImageTile · ImageZoomModal · SortControls · ThumbnailHoverPreview)
        │                     # scan/   (FingerProgressBanner · ScanControlPanel · ScanPreviewCanvas)
        │                     # ocr/    (OcrSettingsBar · OcrTaskGrid · OcrRetryPicker)
        ├── utils/            # pdfEngine · pdfToImages · pdfjs · ocr · taskQueue · ocrError
        │                     # docScan · cameraScan · docAligner · cornerSmoother · fingerMask · lamaInpaint · uvdoc · inpaintProjection · ortMutex
        │                     # modelLoader · onnxModels · onnxMath · onnxWorkerClient · onnxWorkerProtocol · modelProgressCopy
        │                     # alerts · zip · download · format · imageFiles · cn
        ├── routes/           # AppRoutes.tsx (5단계 라우트) · WorkflowLayout.tsx
        ├── hooks/            # useModalHistoryBack · useUnsavedWorkGuard · useAuth · useSamples · queryKeys
        ├── i18n/             # ko.ts (스텝 메타데이터 · 공통 문구)
        ├── assets/           # fonts/NotoSansKR-subset.ttf (Searchable PDF 투명 텍스트 레이어용)
        ├── api/ · layouts/ · pages/   # 스타터 골격 (인증 · 샘플 데모)
        └── App.tsx · main.tsx
```
