# 온디바이스 스캔 · 변환 엔진 매뉴얼 (허브)

`pdf-ocr-studio`의 **카메라 촬영 · 스캔 보정 파이프라인 · PDF 변환/텍스트 인식 · 전용 Web Worker 실행 런타임**을 라이브러리별로 정리한 매뉴얼의 입구다. 이 허브에서는 **전체 아키텍처 · 사용자 사용 순서에 맞춘 라이브러리 매핑 · 공통 데이터 구조**만 한눈에 보고, 라이브러리별 세부 상수 · 임계값 · 시퀀스 · 워크플로우 · FAQ 는 **`.docs/engines/` 의 5편**으로 나눠 두었다.

- **기준**: `origin/main` 커밋 `9be4960`(2027-01-02)의 `frontend/src` 코드. 이 허브와 5편의 파일명 · 함수명 · 상수 · 수치는 모두 해당 소스에서 직접 확인했다. (설계 배경 전체는 [`.docs/architecture.md`](architecture.md), 특히 ADR-009 · ADR-010 · ADR-013 ~ ADR-017 참고. 사용 방법은 [`README.md`](../README.md).)
- **표기 원칙**: **"구현됨"** = 코드에 있는 동작. **"예정 · 미구현"** = 설계 문서에만 있고 코드에 없는 항목은 [5절](#5-예정--미구현-현재-코드에-없음)에 따로 모아 명시한다.
- **문서 지도**

| 편 | 문서 | 라이브러리 · 모듈 | 다루는 것 |
| --- | --- | --- | --- |
| 허브 | **이 문서** (`scan-engine-manual.md`) | — | 전체 아키텍처, 사용자 사용 순서 ↔ 라이브러리 매핑, 공통 데이터 · 저장소 요약 |
| 01 | [카메라 문서 인식 & 자동 촬영](engines/01-camera-docaligner.md) | `DocAligner` ONNX · `cornerSmoother` · `cameraScan` · `cameraQuality` · `ScanCameraModal` | 단일 고해상도 `<video>` 스트림(화질 3단계 `1080p`/`2K`/`4K`) 직접 캡처, 실시간 테두리 감지, 저조도 보정, EMA · 2초 안정 자동 촬영, 촬영본 WYSIWYG 정합 |
| 02 | [곡면 문서 펴기 & 재크롭](engines/02-uvdoc-dewarp.md) | `UVDoc` ONNX · `docScan`(호모그래피 · A4 · 그림자 · 필터) · `useScanQueueStore` · `ScanEnhanceModal` | 보정 파이프라인 ①~⑥, `UVDoc → 4모서리 크롭` 순서, `croppedSource` 재크롭 스킵, 기본값, 일괄 큐 vs 개별 모달 |
| 03 | [손가락 지우기](engines/03-lama-inpaint.md) | `fingerMask` · `LaMa` ONNX · `inpaintProjection` | 0KB 테두리 피부톤 마스크, 512 패치 인페인팅, 0KB `inpaintMask` 폴백, `H⁻¹` 역투영 유지 규칙과 예외 |
| 04 | [ONNX Runtime Web · Web Worker · Cache API](engines/04-onnx-worker-cache.md) | `onnxruntime-web` · `onnxWorker` · `onnxMath` · `onnxWorkerClient` · `modelLoader` · `onnxModels` | Worker 직렬 실행, RPC · Transferable · 타임아웃, WebGPU → WASM, Cache API `pdf-ocr-models-v1` · RAM 세션, 이미지 3층 저장 구조 |
| 05 | [PDF 렌더링 · 조립 & 텍스트 인식 OCR](engines/05-pdf-ocr-pipeline.md) | `pdfjs-dist` · `pdf-lib` · `@pdf-lib/fontkit` · `zip.ts` · `PaddleOCR PP-OCRv5 ONNX`(무료 AI 로컬) · Google Cloud Vision · `TaskQueue` | PDF 썸네일 · 돋보기 · 내보내기 렌더, PDF 조립 · Searchable PDF, ZIP 다운로드, 무료 AI 로컬 OCR(PP-OCRv5 ONNX · 검색 가능한 단일 언어 콤보 40개 · 순차 큐 `concurrency = 1` · Cache API `pdf-ocr-paddle-v1` · WebGPU/WASM) · Google API 5병렬 큐 · 오버레이 편집기 · 재시도 |

---

## 0. 30초 요약 (두괄식)

> **스캔 보정 AI(세션 컴파일 · 추론 · 전처리/후처리)는 전용 Web Worker `onnxWorker.ts` 한 곳에서 직렬로 실행하고, 무료 텍스트 인식 AI(PP-OCRv5 검출 · 인식)는 별도의 전용 Worker `paddleOcrWorker.ts` 안에서 돌며, 메인 스레드는 React · Zustand · Canvas 보정 · PDF/OCR 파이프라인을 맡는다. 이미지 작업물은 RAM(Zustand + Canvas)에만 두고, 보정 모델 파일(약 73.4MB)은 Cache API `pdf-ocr-models-v1`에, 무료 OCR 모델(검출 공용 + 언어 그룹별 인식, 약 12~20MB)은 Cache API `pdf-ocr-paddle-v1`에 캐시한다. IndexedDB · sessionStorage는 쓰지 않는다. 텍스트 인식은 API 키 없이 브라우저 안 PP-OCRv5 ONNX Worker(검색 가능한 단일 언어 콤보 40개 중 언어 하나 · 한 장씩 순서대로 `concurrency = 1` · 단일 warm 세션 재사용 · 데스크톱 Chromium WebGPU 우선 → WASM 폴백)로 도는 무료 방식과, 사용자 본인 키로 브라우저가 Google Cloud Vision 에 직접 호출하는 Google API(5병렬) 중 고르고, PDF 읽기 · 렌더링은 `pdfjs-dist`, PDF 생성은 `pdf-lib`, ZIP 은 자체 무압축 생성기(`zip.ts`)로 만든다. 어느 AI 단계든 실패하면 0KB Canvas/TS 폴백(또는 무료 OCR 실패 배지 · 선택 재시도 · Google API 전환)으로 앱이 멈추지 않는다.**

| 질문 | 한 줄 답 | 코드 | 상세 |
| --- | --- | --- | --- |
| 카메라 | 단일 `<video>` 스트림을 화질 3단계(`1080p` / `2K`(기본) / `4K`, 모두 `ideal`)로 열어 150ms · 최대 320px 프레임을 `DocAligner`로 검출 → EMA 0.4 스무딩 → 2초 안정 시 자동 촬영(기본 OFF). 셔터는 `takePhoto()` 없이 같은 `<video>` 프레임을 원본 해상도 그대로 캡처 | `components/workflow/ScanCameraModal.tsx`, `utils/cameraQuality.ts`, `utils/cornerSmoother.ts`, `utils/cameraScan.ts` | [01편](engines/01-camera-docaligner.md) |
| 보정 순서 | ① 원본 → ② 곡면 펴기(UVDoc, 기본 OFF) → ③ DocAligner 4모서리 크롭(호모그래피 A4 2400px) → ④ 손가락 제거(LaMa 512 패치) → ⑤ 그림자 제거 → ⑥ 스캔 필터 | `store/useScanQueueStore.ts`, `components/workflow/ScanEnhanceModal.tsx` | [02편](engines/02-uvdoc-dewarp.md) |
| 손가락 유지 | 지운 픽셀을 `H⁻¹` 역투영(`projectInpaintToSource`)으로 **작업용 원본**에 덮어써 모서리 · 기울기 변경에도 유지. `원본 되돌리기` 때만 복원 | `utils/inpaintProjection.ts`, `ScanEnhanceModal.tsx` | [03편](engines/03-lama-inpaint.md) |
| 이미지 저장 | RAM에 3층: `originalFile`(최초 원본) / `baseFile`(기하 + 손가락까지 끝난 컬러본) / `file`(최종본). `persist` 미사용 | `store/usePdfWorkflowStore.ts` | [04편 §11](engines/04-onnx-worker-cache.md#11-이미지-3층-데이터-모델과-저장소--수명) |
| 모델 저장 | Cache API `pdf-ocr-models-v1` (Hugging Face 커밋 고정 URL 3종 + SHA-256 검증). **IndexedDB 없음** | `utils/modelLoader.ts`, `utils/onnxModels.ts` | [04편 §11](engines/04-onnx-worker-cache.md#11-이미지-3층-데이터-모델과-저장소--수명) |
| AI 실행 | `workers/onnxWorker.ts` 단일 promise 큐 + `Transferable(ArrayBuffer)` 제로카피. WebGPU 우선 → WASM 폴백 | `workers/onnxWorker.ts`, `utils/onnxWorkerClient.ts` | [04편](engines/04-onnx-worker-cache.md) |
| PDF · OCR | `pdfjs-dist` 렌더 · `pdf-lib`(+fontkit) 조립 · 자체 `zip.ts` 다운로드 · **무료 AI 로컬 OCR**(PP-OCRv5 ONNX · 검색 가능한 단일 언어 콤보 40개 · 순차 큐 `concurrency = 1` · 300초 · 모델 캐시 `pdf-ocr-paddle-v1` · WebGPU 우선/WASM 폴백 · 이탈 주의 배너) · **Google Cloud Vision** `5병렬` `TaskQueue`(30초) · BYOK · 전체화면 오버레이 편집기(기본 4배 · 핀치 줌 · 원문 보기 · 박스 편집) | `utils/pdfEngine.ts`, `pdfToImages.ts`, `ocr.ts`, `localOcr.ts`, `localOcrLanguages.ts`, `paddleOcrCore.ts`, `paddleOcrModels.ts`, `workers/paddleOcrWorker.ts`, `taskQueue.ts`, `zip.ts` | [05편](engines/05-pdf-ocr-pipeline.md) |
| 외부 호출 | 모델: Hugging Face CDN(스캔 보정 모델 3종 + PP-OCRv5 ONNX 7종 · 커밋 고정 URL · SHA-256) · jsDelivr(`onnxruntime-web@1.31.1`). 무료 OCR: 모델을 처음 한 번만 Hugging Face 에서 내려받아 Cache API `pdf-ocr-paddle-v1` 에 보관. Google API: 사용자 본인 키로 Google Cloud Vision 직접 호출 | `utils/onnxModels.ts`, `utils/paddleOcrModels.ts`, `utils/localOcr.ts`, `utils/ocr.ts` | [04편](engines/04-onnx-worker-cache.md) · [05편](engines/05-pdf-ocr-pipeline.md) |

### 목차

1. [전체 아키텍처 한눈에](#1-전체-아키텍처-한눈에)
2. [사용자 사용 순서 ↔ 기능 ↔ 라이브러리](#2-사용자-사용-순서--기능--라이브러리)
3. [공통 데이터 구조 · 저장소 요약](#3-공통-데이터-구조--저장소-요약)
4. [엔진별 문서 목차 표](#4-엔진별-문서-목차-표)
5. [예정 · 미구현 (현재 코드에 없음)](#5-예정--미구현-현재-코드에-없음)

---

## 1. 전체 아키텍처 한눈에

### 1.1 결론

- **파일 원문은 브라우저를 떠나지 않는다.** 카메라 촬영 · 스캔 보정 · PDF 변환과 무료 텍스트 인식은 100% 브라우저 안에서 실행되고, 서버는 정적 자산(`index.html` · JS/CSS)만 서빙한다. Google API 텍스트 인식만 사용자 본인 API 키로 브라우저가 Google Cloud Vision 에 직접 POST 한다(서버 미경유 · 키 서버 미저장).
- **AI 세션과 추론은 메인 스레드 밖(Worker)** 에 있다. `DocAligner`(4.8MB) · `UVDoc`(31.7MB) · `LaMa`(36.9MB) 세 모델의 다운로드 · 캐시 · SHA-256 · 세션 컴파일 · 전처리/후처리 · 추론이 모두 `workers/onnxWorker.ts` 안에서 하나의 큐로 직렬 실행된다.
- **메인 스레드**는 UI(React 19 · Tailwind) · 전역 상태(Zustand 5) · Canvas 보정(`warpPerspective` · `applyScanFilter` · `detectEdgeSkinMask` · `projectInpaintToSource`) · 결과 캔버스 `putImageData`/JPEG 인코딩 · PDF 렌더링/조립(`pdfjs-dist` · `pdf-lib`) · OCR 큐(`TaskQueue`) · 다운로드(`zip.ts`)를 맡는다.
- **저장소는 두 곳뿐**이다. ① 모델 바이트 → Cache API `pdf-ocr-models-v1`(보정 3종) · `pdf-ocr-paddle-v1`(무료 OCR 검출 + 언어 그룹별 인식), ② 작업물 · 옵션 · API 키 → RAM(휘발성). IndexedDB · sessionStorage는 코드에 없다.

### 1.2 전체 구성도

```mermaid
flowchart TB
  subgraph BROWSER["브라우저 — 파일 원문은 여기를 떠나지 않습니다"]
    direction TB
    UI["React 19 UI · components/workflow<br/>ModeStep · UploadStep · ScanCameraModal · ScanEnhanceModal · OcrStep · MergeStep · CompleteStep"]
    STORE["Zustand RAM 상태<br/>usePdfWorkflowStore · useScanQueueStore<br/>originalFile / baseFile / file 3층 · 옵션 · API 키"]
    CANVAS["메인 스레드 Canvas · PDF · OCR 파이프라인<br/>docScan · cameraScan · fingerMask · inpaintProjection · applyScanFilter<br/>pdfjs-dist · pdf-lib(+fontkit) · zip.ts · taskQueue"]
    CLIENT["utils/onnxWorkerClient.ts<br/>Promise RPC · 진행률 · AbortSignal · 타임아웃 · 폴백"]
    WORKER["전용 ES module Worker · workers/onnxWorker.ts<br/>DocAligner · UVDoc · LaMa<br/>Cache 확인 → 다운로드 → SHA-256 → RAM 세션 → 추론 (단일 직렬 큐)"]
    MATH["utils/onnxMath.ts<br/>DOM 없는 순수 전처리 · 후처리 · 합성 (Worker와 메인 폴백이 공용)"]
    PWORKER["무료 OCR 전용 Worker · workers/paddleOcrWorker.ts<br/>PP-OCRv5 ONNX 검출 + 그룹별 인식 (단일 warm 세션 · 순차 1장씩)<br/>DBNet 후처리 · 회전 박스 크롭 · CTC greedy · 한국어 후처리 · 2단 읽기 순서"]

    UI --> STORE
    STORE --> CANVAS
    CANVAS --> CLIENT
    CANVAS -->|"RGBA Transferable · recognize"| PWORKER
    PWORKER -->|"줄별 텍스트 · bbox · 진행률"| CANVAS
    CLIENT -->|"Transferable ArrayBuffer<br/>RGBA · 마스크"| WORKER
    WORKER -->|"Transferable ArrayBuffer<br/>복원 RGBA · 펴진 RGBA"| CLIENT
    CLIENT --> CANVAS
    WORKER -.-> MATH
    CANVAS -.-> MATH
  end

  HF["Hugging Face CDN — 커밋 고정 URL<br/>docaligner-lcnet100.onnx · uvdoc-grid-v1.onnx · lama_int4_int8_r4.onnx"]
  JSD["jsDelivr CDN — 버전 고정<br/>onnxruntime-web@1.31.1 dist (WASM · WebGPU 번들)"]
  CACHE[("Cache API · pdf-ocr-models-v1<br/>보정 모델 바이트 3종 (약 73.4MB)")]
  PCACHE[("Cache API · pdf-ocr-paddle-v1<br/>PP-OCRv5 검출 공용 + 그룹별 인식 6종 (그룹당 약 12~20MB)")]
  VISION["Google Cloud Vision API<br/>DOCUMENT_TEXT_DETECTION · 사용자 본인 키"]
  SERVER["Spring Boot 4.2.1 단일 bootJar<br/>정적 자산 서빙 · SpaRoutingInterceptor<br/>(로그인 · Drive 동기화 API는 예정)"]

  WORKER -->|"캐시 미스 시 다운로드 · SHA-256 검증"| HF
  WORKER -->|"동적 import"| JSD
  WORKER --> CACHE
  PWORKER -->|"동적 import"| JSD
  CANVAS -->|"무료 OCR 모델: 미캐시 시 다운로드 · SHA-256 검증 (단일 비행)"| HF
  CANVAS --> PCACHE
  CANVAS -->|"텍스트 인식: 브라우저에서 직접 호출"| VISION
  BROWSER -.->|"정적 자산 요청"| SERVER
```

### 1.3 레이어와 책임

| 계층 | 위치 | 책임 | 실행 스레드 |
| --- | --- | --- | --- |
| 화면 | `components/workflow/` (`UploadStep` · `ScanCameraModal` · `ScanEnhanceModal` · `scan/*` · `ScanQueueProgressBar` · `ModelProgressBar` · `ScanEnhanceSpinner` · `OcrStep` · `ocr/*` · `MergeStep` · `CompleteStep` · `PdfPreview`) | 카메라 프리뷰, 보정 모달, 진행 배너, OCR 진행 · 필터 · 재시도, 변환 설정, 다운로드 | 메인 |
| 워크플로 상태 | `store/usePdfWorkflowStore.ts` | 파일 목록(`WorkflowFile`), 3층 이미지 캐시, `replaceFile` · `restoreOriginalFiles` · `markCroppedSource`, 옵션, Vision API 키(메모리), OCR 결과(`ocrPages`), 결과(`result`) | 메인 |
| 일괄 보정 큐 | `store/useScanQueueStore.ts` | 모듈 레벨 **단일 순차 루프**(동시 실행 1), `DEFAULT_SCAN_QUEUE_OPTIONS`, `defaultOptions`, `enqueueBatch` · `cancelBatch` · `retryFailed` | 메인 |
| 보정 연산 | `utils/docScan.ts` · `cameraScan.ts` · `fingerMask.ts` · `inpaintProjection.ts` | 0KB 모서리 감지, 4점 호모그래피 크롭, A4 정규화, 손가락 마스크, 그림자 · 필터, 역투영. `cornerSmoother.ts`(EMA · 자동 촬영 게이트) | 메인 |
| AI 래퍼 | `utils/docAligner.ts` · `uvdoc.ts` · `lamaInpaint.ts` | 공개 API 시그니처 유지. 기본은 Worker 위임, Worker 불가 시 같은 `onnxMath.ts`로 메인 스레드 폴백 | 메인(오케스트레이션) |
| AI 런타임 | `workers/onnxWorker.ts` · `utils/onnxWorkerClient.ts` · `onnxWorkerProtocol.ts` · `onnxMath.ts` · `onnxModels.ts` · `modelLoader.ts` · `modelProgressCopy.ts` · `ortMutex.ts` | 세션 준비 · 추론 · 전송 프로토콜 · 진행 문구 · 직렬화 락 | Worker(+클라이언트는 메인) |
| 무료 OCR AI 런타임 | `workers/paddleOcrWorker.ts` · `utils/paddleOcrCore.ts` · `paddleOcrModels.ts` · `paddleOcrWorkerProtocol.ts` · `utils/localOcr.ts` · `paddleDicts/*.ts` | PP-OCRv5 ONNX 검출 + 그룹별 인식 세션 · DBNet 후처리 · 회전 박스 크롭 · CTC greedy · 한국어 후처리 · 읽기 순서 — 단일 warm Worker(`concurrency = 1`) · Cache API `pdf-ocr-paddle-v1` · WebGPU 우선/WASM 폴백 | Worker(+클라이언트는 메인) |
| PDF · 텍스트 인식 | `utils/pdfEngine.ts` · `pdfToImages.ts` · `pdfjs.ts` · `ocr.ts` · `localOcr.ts` · `localOcrLanguages.ts` · `paddleOcrModels.ts` · `paddleOcrCore.ts` · `taskQueue.ts` · `ocrError.ts` · `ocrTextEdit.ts` · `zip.ts` · `download.ts` | PDF 페이지 렌더링(썸네일 · 고해상도 돋보기 · 내보내기 · 미리보기), 이미지 → PDF 조립 · Searchable PDF 투명 텍스트 레이어, 무료 AI 로컬 OCR(PP-OCRv5 ONNX · 검색 가능한 단일 언어 콤보 40개 · 순차 큐 `concurrency = 1` · Cache API `pdf-ocr-paddle-v1`), Google Vision OCR 5병렬 태스크 큐 · 오류 분류, 이미지 위 편집기, ZIP 생성 · 다운로드 | 메인(+pdf.js 자체 워커, PP-OCRv5 Worker, Vision 은 네트워크) |

### 1.4 실행 위치 경계 — 한 표로

| 작업 | 어디서 | 비고 |
| --- | --- | --- |
| 카메라 프리뷰 · 오버레이 · 자동 촬영 판정 | 메인 | 150ms 루프, 320px 프레임 |
| DocAligner 전처리 · 저조도 보정 · 추론 · heatmap 후처리 | **Worker** | `handleDocAlignerRun` |
| UVDoc 전처리 · 추론 · 그리드 리샘플 | **Worker** | `handleUvdocRun`, 결과 RGBA는 Transferable |
| LaMa 안전 여백 팽창 · 패치 크롭 · 전처리 · 추론 · 합성 | **Worker** | `handleLamaRun`, 결과 RGBA는 Transferable |
| 호모그래피 · A4 정규화 · 그림자 · 필터 · 손가락 마스크 · 역투영 · JPEG 인코딩 | 메인 | [04편 §10](engines/04-onnx-worker-cache.md#10-메인-스레드에-남아-있는-구간-사실-그대로) 참고 |
| PDF 렌더링(`pdfjs-dist`) · PDF 조립(`pdf-lib`) · ZIP(`zip.ts`) | 메인 (+ pdf.js 자체 워커) | [05편](engines/05-pdf-ocr-pipeline.md) |
| 무료 텍스트 인식(PP-OCRv5 검출 · 그룹별 인식 · 순차 1장씩) | 메인 → 브라우저 안 `workers/paddleOcrWorker.ts`(단일 warm 세션 · 데스크톱 Chromium WebGPU 우선/WASM 폴백) | 모델(검출 공용 + 그룹별 인식 6종)만 Hugging Face → Cache API `pdf-ocr-paddle-v1` (SHA-256 · 단일 비행) · 서버 미경유 |
| Google API 텍스트 인식 요청(`fetch`, 최대 5병렬) | 메인 → Google Cloud Vision | 서버 미경유 · 사용자 본인 키 |

---

## 2. 사용자 사용 순서 ↔ 기능 ↔ 라이브러리

사용자가 실제로 밟는 순서(촬영 → 문서 인식 → 곡면 펴기 → 재크롭/정렬 → 손가락 · 그림자 지우기 → 필터 → PDF 변환/조립 → OCR → 다운로드)에 맞춘 매핑이다.

| # | 사용자 사용 순서 (화면) | 기능명 | 담당 라이브러리 | 담당 모듈 · 핵심 함수 | 역할 | 상세 문서 |
| --- | --- | --- | --- | --- | --- | --- |
| ① | 작업 선택 · 파일 첨부 (`/`, `/upload`) | 이미지 · PDF 첨부, PDF 페이지 펼치기 | `pdfjs-dist` 6.5.438 · 브라우저 Canvas | `ModeStep`, `UploadStep`, `imageFiles.prepareFiles`, `pdfToImages.renderPdfThumbnails`, `pdfjs.loadPdfDocument` | 이미지 크기 · 종류 검증, PDF 를 480px 썸네일 페이지 타일로 분해 | [05편 §3](engines/05-pdf-ocr-pipeline.md) |
| ② | 카메라 촬영 (`ScanCameraModal`) | 실시간 테두리 안내 · 자동 촬영 · 화질 3단계 · 사각 스캔본 촬영 | `onnxruntime-web` 1.31.1 — `DocAligner` ONNX 4.8MB | `ScanCameraModal`, `cameraQuality`, `docAligner.detectCornersWithDocAligner`, `cornerSmoother.CornerSmoother`, `cameraScan.cropCameraCaptureToA4` | 화질 3단계 스트림 → 150ms · 320px 검출 → EMA 0.4 → 2초 안정 시 자동 촬영 → `<video>` 프레임 원본 해상도 캡처 → A4 2400px 4점 크롭 | [01편](engines/01-camera-docaligner.md) |
| ③ | 문서 인식 — 4모서리 감지 (촬영 · 보정 공통) | 4모서리 감지 · 저조도 보정 | `onnxruntime-web` — `DocAligner` + 0KB TS 휴리스틱 | `docAligner.detectDocumentCornersSmart`, `docScan.detectDocumentCorners`, `onnxMath.postprocessDocAlignerHeatmap`, `boostDocAlignerLowLight` | heatmap `[1,4,128,128]`(`[tl,tr,br,bl]`) → 모서리 · 신뢰도. 실패 · 미검출 시 0KB 폴백(1차 Otsu 2전략 밝은 종이 마스크 → 2차 `edgeQuadDetector` 범용 에지 · 사각형) | [01편 §4](engines/01-camera-docaligner.md) |
| ④ | 곡면 펴기 — 보정 모달 · `곡면 펴기` 토글 (기본 OFF) | 곡면 문서 펴기 | `onnxruntime-web` — `UVDoc` ONNX 31.7MB | `uvdoc.dewarpWithUvdoc`, `onnxMath.preprocessUvdocInput`, `resampleUvdocOutput`, `handleUvdocRun` | BGR 712×488 → 그리드 `[1,2,45,31]` → 최대 변 2400px 리샘플. 정규화 전 캔버스에 적용 | [02편 §2.3](engines/02-uvdoc-dewarp.md) |
| ⑤ | 재크롭 · 기울기 정렬 — 보정 모달 · 일괄 보정 · `기울기 보정` 토글 (기본 ON) | 4점 호모그래피 크롭 · A4 정규화 | Canvas 2D + 순수 TS (`docScan.ts`, 0KB) | `warpPerspectiveDetailed`, `normalizeToA4`, `computeA4Layout`, `useScanQueueStore.processScanQueueItem`, `ScanEnhanceModal` | 문서 네 모서리 ↔ A4 2400px(1697×2400) 1회 리샘플 full-bleed. `cropWanted = usePerspective && (!croppedSource \|\| useUvdoc)` | [02편 §2.4](engines/02-uvdoc-dewarp.md) |
| ⑥ | 손가락 지우기 — 자동(기본 ON) · 모달 브러시 | 테두리 손가락 감지 · 패치 인페인팅 | `onnxruntime-web` — `LaMa` int4/int8 ONNX 36.9MB + 0KB `fingerMask` | `fingerMask.detectEdgeSkinMask` · `inpaintMask`, `lamaInpaint.inpaintWithLama`, `inpaintProjection.projectInpaintToSource`, `handleLamaRun` | 0KB 마스크 → 53px(2.2%) 팽창 → 512 패치 → 마스크 영역(+3px 페더)만 합성. `H⁻¹` 역투영으로 작업용 원본에 유지 | [03편](engines/03-lama-inpaint.md) |
| ⑦ | 그림자 제거 · 스캔 필터 — 모달 · 일괄 (기본 ON · `'color'`) | 배경 나눗셈 그림자 제거 · 컬러/그레이/흑백 | Canvas 2D + 순수 TS (`docScan.ts`, 0KB) | `applyScanFilter`, `computeShadowGain` | 블록 75백분위 배경 이득(0.7~3.2) → `original` · `color` · `gray` · `bw` | [02편 §2.6](engines/02-uvdoc-dewarp.md) |
| ⑧ | (공통) AI 실행 런타임 | 세션 컴파일 · 추론 직렬화 · 모델 캐시 | `onnxruntime-web@1.31.1`(WebGPU → WASM) · Cache API | `workers/onnxWorker.ts`, `onnxWorkerClient`, `onnxMath`, `modelLoader`, `onnxModels` | 단일 promise 큐, `Transferable`, `pdf-ocr-models-v1` 캐시 + SHA-256, 첫 다운로드 / 캐시 히트 문구, 0KB 폴백 | [04편](engines/04-onnx-worker-cache.md) |
| ⑨ | 텍스트 인식 (`/ocr`, 선택) | OCR — Searchable PDF 용 텍스트 (무료 AI 로컬 · Google API) | 무료: `PaddleOCR PP-OCRv5 ONNX`(전용 Worker + Cache API `pdf-ocr-paddle-v1` · 순차 큐 `concurrency = 1` · 단일 warm 세션) / Google API: Cloud Vision API(BYOK) + 자체 `TaskQueue` | `localOcr.createLocalOcrTask`, `localOcrLanguages`, `paddleOcrCore`, `paddleOcrModels`, `workers/paddleOcrWorker`, `ocr.createOcrTask`, `taskQueue.TaskQueue`, `ocrError.classifyOcrError`, `OcrStep`, `OcrEngineCards`, `LocalOcrPanel`, `OcrLanguageCombo`, `OcrToolPrepareToast`, `OcrSettingsBar`, `OcrOverlayEditor` | 엔진 카드 추천 한 줄 + Google API 카드의 작은 회색 여러 언어 안내 · 무료 검색 가능한 단일 언어 콤보 40개(라벨은 언어 이름만, 아래 한 줄 영어 기본 안내) · 한 장씩 순서대로(`concurrency = 1`) · 300초 · 단일 비행 모델 다운로드(실제 MB/% 준비 토스트) · SHA-256 · WebGPU 우선/WASM 폴백 · 이탈 주의 배너 · Google API `DOCUMENT_TEXT_DETECTION` 5병렬 · 30초 · 실패 항목 선택 재시도(실패 필터 전환 · live) · 이미지 위 편집기(기본 4배 · 핀치 줌 · 원문 보기 · 박스 편집) | [05편 §7](engines/05-pdf-ocr-pipeline.md) |
| ⑩ | PDF 변환 · 조립 (`/merge`) | 이미지 → PDF · PDF → 이미지 | `pdf-lib` 1.17.1 + `@pdf-lib/fontkit` 1.1.1 (+ `NotoSansKR-subset.ttf`), `pdfjs-dist` 6.5.438 | `pdfEngine.buildPdfFromImages`, `loadOcrFont`, `drawInvisibleTextLayer`, `pdfToImages.renderPdfPageRefsToImages`, `renderPdfPageHighRes` | 용지 · 방향 · 여백 조립 + 투명 텍스트 레이어(Searchable PDF) / 1x 1.5배 · 2x 3배 재렌더 | [05편 §3~§5](engines/05-pdf-ocr-pipeline.md) |
| ⑪ | 다운로드 (`/complete`) | PDF · 이미지 ZIP 저장 | 자체 `zip.ts`(무압축 STORE) · `download.ts` · SweetAlert2 | `createZip`, `downloadBlob`, `CompleteStep.downloadZip`, `promptZipFileName` | PDF 는 Blob 그대로, 이미지는 선택 0장 전체 ZIP · 1장 즉시 · 2장 이상 ZIP + 파일명 입력 | [05편 §6](engines/05-pdf-ocr-pipeline.md) |

### 2.1 라이브러리 한눈에

| 라이브러리 · 모델 | 버전 · 크기 | 역할 | 사용 위치 | 상세 |
| --- | --- | --- | --- | --- |
| `onnxruntime-web` | `1.31.1` (package.json 고정 · jsDelivr CDN 지연 import) | ONNX 세션 컴파일 · 추론 (WebGPU → WASM 폴백, `numThreads = 1`) | `onnxWorker.ts`, `*Legacy` 폴백 | [04편](engines/04-onnx-worker-cache.md) |
| `DocAligner` lcnet100 | 4,767,987 B (SHA `f4117b78`) | 문서 4모서리 heatmap 감지(카메라 실시간 · 보정) | `docAligner.ts`, `ScanCameraModal` | [01편](engines/01-camera-docaligner.md) |
| `UVDoc` | 31,682,817 B (SHA `a3b1cbf9`) | 곡면 문서 펴기(선택 · 기본 OFF) | `uvdoc.ts`, `ScanEnhanceModal`, `useScanQueueStore` | [02편](engines/02-uvdoc-dewarp.md) |
| `LaMa` int4/int8 | 36,931,151 B (SHA `4e3b78a2`) | 손가락 · 선택 영역 패치 인페인팅 | `lamaInpaint.ts`, `handleLamaRun` | [03편](engines/03-lama-inpaint.md) |
| Canvas 2D + 순수 TS | 0KB (의존성 0) | 0KB 모서리 감지(밝은 종이 마스크 · 범용 에지 사각형 `edgeQuadDetector` 2차 폴백) · 호모그래피 크롭 · A4 정규화 · 손가락 마스크 · `inpaintMask` · 그림자 · 필터 · 역투영 | `docScan.ts`, `edgeQuadDetector.ts`, `fingerMask.ts`, `inpaintProjection.ts`, `cameraScan.ts` | [02편](engines/02-uvdoc-dewarp.md) · [03편](engines/03-lama-inpaint.md) |
| `pdfjs-dist` | `6.5.438` | PDF 읽기 · 페이지 렌더링(썸네일 · 돋보기 · 내보내기 · 완료 미리보기) | `pdfjs.ts`, `pdfToImages.ts`, `PdfPreview.tsx` | [05편](engines/05-pdf-ocr-pipeline.md) |
| `pdf-lib` + `@pdf-lib/fontkit` + `NotoSansKR-subset.ttf` | `1.17.1` / `1.1.1` / 서브셋 폰트 | 이미지 → PDF 조립 · Searchable PDF 투명 텍스트 레이어(폰트는 OCR 시에만 지연 로딩) | `pdfEngine.ts`, `MergeStep` | [05편](engines/05-pdf-ocr-pipeline.md) |
| `PaddleOCR PP-OCRv5` mobile ONNX | 검출 4.8MB(4,826,518 B) + 그룹별 인식 6종(ko 13.4MB · en 7.8MB · latin 8.0MB · cjk 16.5MB · eslav 7.9MB · vi 8.1MB) · 모두 Apache-2.0 · Hugging Face 커밋 고정 URL · SHA-256 · Cache API `pdf-ocr-paddle-v1` | 무료(기본 품질) AI 로컬 텍스트 인식 — 검출 공용 + 언어 그룹별 인식 · 검색 가능한 단일 언어 콤보 40개 · 순차 큐 `concurrency = 1` · 단일 warm Worker/ONNX 세션 · `onnxruntime-web@1.31.1` (데스크톱 Chromium WebGPU 우선 → WASM 폴백, 모바일 · Safari WASM 단일 스레드) | `localOcr.ts`, `localOcrLanguages.ts`, `paddleOcrModels.ts`, `paddleOcrCore.ts`, `workers/paddleOcrWorker.ts` | [05편 §7.0.1](engines/05-pdf-ocr-pipeline.md) |
| Google Cloud Vision API | — | `DOCUMENT_TEXT_DETECTION` 텍스트 인식(BYOK · 브라우저 직접 호출 · 5병렬) | `ocr.ts` | [05편](engines/05-pdf-ocr-pipeline.md) |
| 자체 `TaskQueue` · `zip.ts` | TS (의존성 0) | 슬라이딩 윈도우 태스크 큐(Google API 5병렬 · 무료 AI 로컬 순차 `concurrency = 1`) / 무압축 STORE ZIP 생성기(외부 ZIP 라이브러리 없음) | `taskQueue.ts`, `zip.ts`, `CompleteStep` | [05편](engines/05-pdf-ocr-pipeline.md) |
| `sweetalert2` | `11.27.0` | 확인 · 안내 · ZIP 파일명 입력 모달 | `alerts.ts`, `ScanEnhanceModal`, `CompleteStep` | [05편 §6](engines/05-pdf-ocr-pipeline.md) |

---

## 3. 공통 데이터 구조 · 저장소 요약

### 3.1 보정 파이프라인 한 줄 순서

> **① 원본(`originalFile ?? file`) → ② 곡면 펴기(UVDoc, `useUvdoc`일 때만 · 정규화 전) → ③ DocAligner 4모서리 크롭 + A4 2400px 정규화 → ④ 손가락 자동 제거(LaMa 512 패치, 마스크 있을 때만) → ⑤ 그림자 제거 → ⑥ 스캔 필터(원본 · 컬러 · 그레이 · 흑백) → A4 full-bleed 최종본(긴 변 2400px).**
> 일괄 큐와 개별 모달은 같은 옵션 4종 · 같은 필터 4종 · 같은 함수를 같은 순서로 쓴다. 단계별 상수 · 분기 · 시퀀스는 [02편](engines/02-uvdoc-dewarp.md), 손가락 · 역투영은 [03편](engines/03-lama-inpaint.md).

### 3.2 이미지 3층 데이터 모델 개요 (`WorkflowFile`)

| 층 | 필드 | 의미 |
| --- | --- | --- |
| 최초 원본 | `originalFile?: File` | 첨부 원본. 카메라 촬영본은 **촬영 순간 사각 크롭된 A4 컬러 스캔본**(`croppedSource = true`). 첫 `replaceFile` 때 `target.originalFile ?? target.file`로 스냅샷하며 이후 보정으로 바뀌지 않는다. |
| 1층 캐시 | `baseFile?: File` + `lastScanOptions?` | 기울기 · 곡면 · 손가락 지우기까지 끝난 **필터 · 그림자 전 컬러 기하 보정본**(`{baseName}_기본본.jpg`). 필터 · 그림자만 바뀌면 여기에 다시 입혀 재추론 0회. |
| 최종본 | `file: File` (+ `previewUrl`, `width`, `height`, `size`) | 그림자 · 필터까지 끝난 결과(`{baseName}_보정.jpg`, 긴 변 2400px). 타일 · 미리보기 · PDF 내보내기 입력. |
| 촬영 원본 표시 | `croppedSource?: boolean` | `true`면 `originalFile` 이 이미 사각 크롭된 스캔본 → `useUvdoc=false` 일 때 재크롭 스킵. |

- `usePdfWorkflowStore` 는 **`persist` 미들웨어를 쓰지 않는다** — 파일 · 옵션 · Vision API 키(`ocrApiKey`) 모두 RAM 전용, 새로고침 시 소실. 전체 필드 · `replaceFile` · `restoreOriginalFiles` · 모달 `원본 되돌리기` 규칙은 [04편 §11.1](engines/04-onnx-worker-cache.md#11-이미지-3층-데이터-모델과-저장소--수명).

### 3.3 저장소 요약

| 저장소 | 무엇을 | 수명 | 상세 |
| --- | --- | --- | --- |
| **Cache API `pdf-ocr-models-v1`** | 모델 바이트 3종 (합계 **73,381,955 B ≈ 70.0 MiB · 약 73.4 MB**) — 커밋 고정 URL + SHA-256 | 탭 닫기 · 새로고침 · 재배포에도 유지. 브라우저 데이터 삭제 시 사라짐 | [04편 §11.2~11.3](engines/04-onnx-worker-cache.md) |
| **Cache API `pdf-ocr-paddle-v1`** | 무료 OCR 모델 — 검출 공용 4.8MB + 그룹별 인식 6종(그룹당 7.5~15.8MB · 처음 쓰는 그룹만 · 합계 12.1~20.4MB) — Hugging Face 커밋 고정 URL · SHA-256 · 단일 비행 다운로드 | 위와 같이 브라우저에 유지. IndexedDB 미사용 | [05편 §7.0.1](engines/05-pdf-ocr-pipeline.md) |
| **RAM — Zustand** `usePdfWorkflowStore` · `useScanQueueStore` | 3층 File · `previewUrl` ObjectURL · 옵션 · `ocrApiKey` · `ocrPages` · `result` · 큐 상태 · `modelProgress` | 새로고침 · 탭 닫기 시 사라짐(SPA 라우트 이동은 유지) | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **RAM — 모달 로컬** | `workingSource` · `geomCanvas` · `currentCanvas`(최대 1697×2400 RGBA ≈ 16.3MB/장) · UVDoc 캐시 · 마스크 · Undo 스택(최대 20) | 모달이 열려 있는 동안 | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **RAM — Worker 세션** | `sessions: Map<OnnxModelId, SessionEntry>` · `webgpuBlocked` · 메인 미러(`readyProviders` · `SESSION_HANDLES` · `pending`) | Worker 종료 · 새로고침 시 사라져 **재컴파일**(네트워크 0, `initializing`) | [04편 §11.4](engines/04-onnx-worker-cache.md) |
| **HTTP 브라우저 캐시** | `onnxruntime-web` JS 청크 · jsDelivr `.wasm`(버전 고정 URL) | 브라우저 설정에 따름. Cache API 아님 | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **IndexedDB** | **없음** (코드 전체 grep 0건) | — | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **sessionStorage** | **없음** (코드 전체 사용 0건) | — | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **localStorage** | 스타터 인증 골격의 `accessToken` **읽기**만(`api/client.ts`). 스캔 엔진 · OCR 은 읽지도 쓰지도 않음 | — | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **서버** | 스캔 이미지 · 보정 결과 · OCR 텍스트 **전송 안 함**. 정적 자산(HTML/JS/CSS)만 서빙 | — | [04편 §11.3](engines/04-onnx-worker-cache.md) |
| **Google Cloud Vision** | Google API 텍스트 인식만, 사용자 API 키로 브라우저가 직접 POST. 파일 저장 없음 | — | [05편 §7](engines/05-pdf-ocr-pipeline.md) |

### 3.4 Web Worker 비차단 실행 요약

- 세 모델의 로드 · 캐시 · 컴파일 · 전처리 · 추론 · 후처리를 **전용 ES module Worker** `workers/onnxWorker.ts` 한 곳에서 **단일 promise 큐**로 직렬 실행한다. `cancel` 메시지만 큐를 거치지 않고 진행 중 다운로드를 즉시 중단한다.
- 메인 스레드는 **`Transferable` `ArrayBuffer`** 로 픽셀 소유권만 주고받는다(복사 0~1회). `utils/onnxMath.ts` 는 Worker 와 메인 스레드 폴백이 **같은 코드**를 쓴다.
- 요청 타임아웃: 로드 **15분** · LaMa **20분** · UVDoc **5분** · DocAligner **2분**. 만료 · `onerror` · `onmessageerror` 시 `fallbackToLegacy` → Worker 종료 · 대기 요청 `OnnxWorkerFallbackError` · `legacy`(메인 스레드) 모드.
- 폴백 사다리: Worker 실패 → 메인 스레드 `*Legacy`(같은 `onnxMath.ts`, `runOrtExclusive`) → 모델 로드 · 추론 실패 · 미검출 시 0KB 폴백(`detectDocumentCorners` = 밝은 종이 마스크 → 범용 에지 사각형 `edgeQuadDetector` · `inpaintMask`). UVDoc 만 0KB 폴백 없이 오류 표시.
- 프로토콜 표 · `Transferable` 흐름 · WebGPU → WASM 폴백표 · 배너 대조 · 남은 메인 스레드 구간은 [04편](engines/04-onnx-worker-cache.md)에 있다.

---

## 4. 엔진별 문서 목차 표

| 문서 | 라이브러리 · 핵심 심볼 | 주요 절 | 대표 상수 · 수치 |
| --- | --- | --- | --- |
| [01. 카메라 문서 인식 & 자동 촬영](engines/01-camera-docaligner.md) | `DocAligner` · `docAligner.ts` · `cornerSmoother.ts` · `cameraScan.ts` · `cameraQuality.ts` · `ScanCameraModal.tsx` | 촬영 전체 흐름(시퀀스) · 화질 3단계 `<video>` 스트림 · DocAligner 입출력 · 저조도 전처리 · 0KB 폴백 · EMA 스무딩 · 자동 촬영 게이트 · `resolveCaptureCorners` WYSIWYG 정합 · 연속 촬영 → 일괄 큐 · 진행 표시 · 트레이드오프 · FAQ Q1 · Q3 | `DETECT_INTERVAL_MS = 150` · `DETECTION_MAX_SIDE = 320` · `HEATMAP_THRESHOLD = 0.2` · 저조도 `110` / `150` · 감마 `0.5~0.7` · `HOLD_MS = 2000` · `COOLDOWN_MS = 1500` · `ALPHA = 0.4` · 화질 `1920×1080` / `2560×1440` / `3840×2160` · `A4` 2400px JPEG 0.92 |
| [02. 곡면 문서 펴기 & 재크롭](engines/02-uvdoc-dewarp.md) | `UVDoc` · `uvdoc.ts` · `docScan.ts` · `useScanQueueStore.ts` · `ScanEnhanceModal.tsx` | 파이프라인 ①~⑥ 상세 표 · A4 정규화 · 호모그래피 · UVDoc 입출력 · `cropWanted` 분기(흐름도) · 모달 실행 순서(시퀀스) · 그림자 · 필터 · `DEFAULT_SCAN_QUEUE_OPTIONS` · 일괄 큐 vs 모달 · 진행 표시 · 트레이드오프 · FAQ Q4 · Q5 · Q10 | `UVDOC_INPUT 712×488` · 그리드 `[1,2,45,31]` · `UVDOC_MAX_OUTPUT_SIDE = 2400` · `A4_LONG_SIDE = 2400` · `A4_SHORT_SIDE = 1697` · `useUvdoc` 기본 `false` · 그림자 이득 `0.7~3.2` · 필터 `'color'` |
| [03. 손가락 지우기](engines/03-lama-inpaint.md) | `fingerMask.ts` · `lamaInpaint.ts` · `inpaintProjection.ts` · `LaMa` · `FingerProgressBanner.tsx` | 0KB 마스크 `detectEdgeSkinMask` · LaMa 패치 워크플로우 ⓪~④ · 0KB 폴백 `inpaintMask` · 진행 표시 · `H⁻¹` 역투영 규칙과 예외(흐름도) · 트레이드오프 · FAQ Q2 | `borderRatio = 0.14` · `fingerHaloRadius` 6~10px · `FINGER_SAFETY_MARGIN_RATIO = 0.022`(2400px에서 53px) · `LAMA_INPUT_SIZE = 512` · `FEATHER_RADIUS = 3` · `disable_quant_qdq: '1'` |
| [04. ONNX Runtime Web · Web Worker · Cache API](engines/04-onnx-worker-cache.md) | `onnxWorker.ts` · `onnxMath.ts` · `onnxWorkerClient.ts` · `onnxWorkerProtocol.ts` · `onnxModels.ts` · `modelLoader.ts` · `modelProgressCopy.ts` · `ortMutex.ts` | 파일 분리 · 메시지 흐름(시퀀스) · 프로토콜 · 타임아웃 표 · Worker 내부 구조 · WebGPU → WASM 폴백표 · `Transferable` 흐름 · 타임아웃 · 취소 · 폴백 · 첫 다운로드 vs 캐시 히트 배너 · 남은 메인 스레드 구간 · 이미지 3층 데이터 모델 · 모델 3종 · Cache API · 저장소 수명 매트릭스 · RAM 세션 stateDiagram · 트레이드오프 · FAQ Q6 ~ Q9 | `pdf-ocr-models-v1` · 73,381,955 B · SHA-256 · `LOAD 15분` · `LAMA 20분` · `UVDOC 5분` · `DOCALIGNER 2분` · `PROGRESS_EMIT_INTERVAL_MS = 80` · `numThreads = 1` |
| [05. PDF 렌더링 · 조립 & 텍스트 인식 OCR](engines/05-pdf-ocr-pipeline.md) | `pdfjs-dist` · `pdf-lib` · `@pdf-lib/fontkit` · `zip.ts` · `download.ts` · `localOcr.ts` · `localOcrLanguages.ts` · `paddleOcrModels.ts` · `paddleOcrCore.ts` · `paddleOcrWorkerProtocol.ts` · `paddleDicts/*.ts` · `workers/paddleOcrWorker.ts` · `ocr.ts` · `taskQueue.ts` · `ocrError.ts` · `ocrTextEdit.ts` · `OcrStep.tsx` · `ocr/*` · `MergeStep.tsx` · `CompleteStep.tsx` · `PdfPreview.tsx` | 전체 흐름(흐름도) · `pdfjs-dist` 렌더 · `pdf-lib` 조립 · PDF → Image 변환 · 완료 · 다운로드 · 무료 AI 로컬 OCR(엔진 카드 추천 가이드 · 검색 가능한 단일 언어 콤보 40개 · 모델 7종 · DBNet 후처리 · CTC greedy · 한국어 후처리 · `COLUMN_SPLIT_RATIO = 1.5` · 순차 큐 `concurrency = 1` · 단일 비행 캐시 · 실제 MB/% 준비 토스트 · 이탈 주의 · 실측 벤치마크) · Google API Vision OCR(BYOK · `TaskQueue` · 오류 분류) · 화면 표시(실패 필터 재시도 · 전체화면 이미지 위 편집기) · 트레이드오프 · 예정 · 미구현 · FAQ | `RENDER_SCALE 1.5 / 3` · `THUMBNAIL_MAX_DIM = 480` · `ZOOM_HIGH_RES_MAX_DIM = 1800` · `LOCAL_OCR_LANGUAGE_CATALOG = 40` · `PADDLE_DET_MODEL` 4,826,518 B + `PADDLE_REC_MODELS` 6종 · `DET_LIMIT_SIDE = 960` · `REC_HEIGHT = 48` · `CTC_DROP_SCORE = 0.5` · `COLUMN_SPLIT_RATIO = 1.5` · `LOCAL_OCR_TASK_TIMEOUT_MS = 300_000` · `INIT_TIMEOUT_MS = 240_000` · `pdf-ocr-paddle-v1` · `ZOOM_STEPS [100..400]`(기본 400%) · `OCR_MAX_CONCURRENCY = 5` · `OCR_REQUEST_TIMEOUT_MS = 30_000` |

---

## 5. 예정 · 미구현 (현재 코드에 없음)

아래 항목은 [`.docs/architecture.md`](architecture.md)의 설계 문서 또는 로드맵에만 있으며 **이 매뉴얼의 기준 커밋 `9be4960` 코드에는 구현되어 있지 않다.** 문서를 읽을 때 "구현됨"으로 오해하지 않도록 명시한다.

| 항목 | 상태 | 비고 |
| --- | --- | --- |
| Google OAuth 로그인 · Google Drive `drive.appdata` 동기화 | **부분 구현 — 프론트 전용 Google OAuth(GIS)** | API 키 `drive.appdata` 동기화 · 완성 PDF `drive.file` 저장은 프론트에 구현됐다(실계정 실사용 테스트는 예정). 백엔드 세션(`domain/auth`)은 스타터 골격만 있고, 스캔 엔진은 로그인을 쓰지 않는다 |
| 서버 회원 · 작업 메타 · `PROCESSING_LOGS` 저장 | **예정** | 서버 DB · API 스켈레톤만 있음. 스캔 이미지는 서버로 보내지 않는다 |
| Oracle Cloud Always Free + Podman Compose + Caddy 배포, GitHub Actions → GHCR CI/CD | **예정** | 프론트는 Cloudflare Pages(`main` push 자동 배포 · `pdf.oxstone.net`)에 공개됐고, Oracle VM(`pdf-ocr-server`)은 용량 대기 중이다 |
| PWA · 서비스 워커 오프라인 캐시 | **구현됨** | `vite-plugin-pwa@2.0.0`(`registerType: 'prompt'`) · 앱 셸 precache(모델 · `.wasm` 제외 — 무료 OCR 모델은 Cache API `pdf-ocr-paddle-v1` 이 직접 관리) |
| Word ↔ PDF 변환 | **미구현(1차 MVP 제외)** | `FR-004` |
| MediaPipe Hand Landmarker 손 감지 | **미검토 후보 · 코드 없음** | 현재 손가락 자동 마스크는 0KB `detectEdgeSkinMask` 하나뿐 |
| 선 편차 기반 곡면 보정(경량 OpenCV.js 등) | **후보 · 코드 없음** | 현재 곡면 보정은 UVDoc 단독 |
| `@aiif/docscan` 패키지 · OpenCV.js | **미도입** | 모서리 감지는 DocAligner + 0KB TS |
| IndexedDB 기반 저장 | **없음** | 작업물 · 옵션 모두 RAM 전용 · 무료 OCR 모델은 Cache API `pdf-ocr-paddle-v1` |
| LLM OCR 보조 | **미구현** | 요구사항 `FR-020` |
| 기존 텍스트 내장 PDF 의 텍스트 레이어 추출 · PDF 병합 · 분할 · 회전 편집 | **미구현** | OCR 오버레이 보기 · 편집은 2027-01-01 구현됐다(`OcrOverlayEditor`). [05편 §9](engines/05-pdf-ocr-pipeline.md) 참고 |
| 광고 · 월 구독 수익화 | **보류** | 무료 공개 유지 |

---

### 관련 문서

- [`.docs/architecture.md`](architecture.md) — 전체 아키텍처 · ADR-001 ~ ADR-017 · 배포 · 설정
- [`README.md`](../README.md) — 사용자 가이드(사용 방법 · FAQ · 스크린샷)
- [`.docs/requirements/WORKFLOW-001.md`](requirements/WORKFLOW-001.md) — 5단계 화면과 동작 명세
- [`.docs/requirements/README.md`](requirements/README.md) — 기능(FR) · 비기능(NFR) 요구사항 목록
- 엔진별 상세: [01 카메라 · DocAligner](engines/01-camera-docaligner.md) · [02 UVDoc · 재크롭](engines/02-uvdoc-dewarp.md) · [03 LaMa · 역투영](engines/03-lama-inpaint.md) · [04 Worker · Cache API](engines/04-onnx-worker-cache.md) · [05 PDF · OCR](engines/05-pdf-ocr-pipeline.md)
