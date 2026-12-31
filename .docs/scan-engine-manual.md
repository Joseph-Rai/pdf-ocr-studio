# 온디바이스 스캔 엔진 & 런타임 아키텍처 매뉴얼

`pdf-ocr-studio`의 **카메라 촬영 · 스캔 보정 파이프라인 · 3층 이미지 저장 구조 · 전용 Web Worker 실행 런타임**을 실제 코드 기준으로 정리한 엔지니어링 매뉴얼이다.

- **기준**: `origin/main` 커밋 `e58d585`의 `frontend/src` 코드. 이 문서의 파일명 · 함수명 · 상수 · 수치는 모두 해당 소스에서 직접 확인했다. (설계 배경 전체는 [`.docs/architecture.md`](architecture.md), 특히 ADR-013 ~ ADR-017 참고. 사용 방법은 [`README.md`](../README.md).)
- **표기 원칙**: **"구현됨"** = 코드에 있는 동작. **"예정 · 미구현"** = 설계 문서에만 있고 코드에 없는 항목은 5.10 절에 따로 모아 명시한다.
- 이 문서는 스캔 엔진 범위만 다룬다. 텍스트 인식(`utils/ocr.ts` · `taskQueue.ts`)과 PDF 변환(`pdfEngine.ts` · `pdfToImages.ts`)은 [`.docs/architecture.md`](architecture.md)를 본다.

---

## 0. 30초 요약 (두괄식)

> **스캔 엔진의 모든 무거운 AI(세션 컴파일 · 추론 · 전처리/후처리)는 전용 Web Worker `onnxWorker.ts` 한 곳에서 직렬로 실행하고, 메인 스레드는 React · Zustand · Canvas 보정만 맡는다. 이미지 작업물은 RAM(Zustand + Canvas)에만 두고, 모델 파일(약 73.4MB)만 Cache API `pdf-ocr-models-v1`에 캐시한다. IndexedDB · sessionStorage는 쓰지 않는다. 어느 단계든 실패하면 0KB Canvas/TS 폴백으로 앱이 멈추지 않는다.**

| 질문 | 한 줄 답 | 코드 |
| --- | --- | --- |
| 카메라 | 프리뷰는 1280×720(ideal), 150ms · 최대 320px 프레임을 `DocAligner`로 검출 → EMA 0.4 스무딩 → 2초 안정 시 자동 촬영(기본 OFF). 셔터는 `ImageCapture.takePhoto()` 고화질 정지 사진 | `components/workflow/ScanCameraModal.tsx`, `utils/cornerSmoother.ts`, `utils/cameraScan.ts` |
| 보정 순서 | ① 원본 → ② 곡면 펴기(UVDoc, 기본 OFF) → ③ DocAligner 4모서리 크롭(호모그래피 A4 2400px) → ④ 손가락 제거(LaMa 512 패치) → ⑤ 그림자 제거 → ⑥ 스캔 필터 | `store/useScanQueueStore.ts`, `components/workflow/ScanEnhanceModal.tsx` |
| 이미지 저장 | RAM에 3층: `originalFile`(최초 원본) / `baseFile`(기하 + 손가락까지 끝난 컬러본) / `file`(최종본). `persist` 미사용 | `store/usePdfWorkflowStore.ts` |
| 모델 저장 | Cache API `pdf-ocr-models-v1` (Hugging Face 커밋 고정 URL 3종 + SHA-256 검증). **IndexedDB 없음** | `utils/modelLoader.ts`, `utils/onnxModels.ts` |
| AI 실행 | `workers/onnxWorker.ts` 단일 promise 큐 + `Transferable(ArrayBuffer)` 제로카피. WebGPU 우선 → WASM 폴백 | `workers/onnxWorker.ts`, `utils/onnxWorkerClient.ts` |
| 손가락 유지 | 지운 픽셀을 `H⁻¹` 역투영(`projectInpaintToSource`)으로 **작업용 원본**에 덮어써 모서리 · 기울기 변경에도 유지. `원본 되돌리기` 때만 복원 | `utils/inpaintProjection.ts`, `ScanEnhanceModal.tsx` |
| 외부 호출 | 모델: Hugging Face CDN · jsDelivr(`onnxruntime-web@1.31.1`). 텍스트 인식: 사용자 본인 키로 Google Cloud Vision 직접 호출 | `utils/onnxModels.ts`, `utils/ocr.ts` |

### 목차

1. [전체 아키텍처 한눈에](#1-전체-아키텍처-한눈에)
2. [카메라 촬영 & 보정 실행 순서](#2-카메라-촬영--보정-실행-순서)
3. [어디에 무엇이 어떻게 저장되는가](#3-어디에-무엇이-어떻게-저장되는가)
4. [Web Worker 비차단 실행 & 통신 구조](#4-web-worker-비차단-실행--통신-구조)
5. [주요 설계 트레이드오프 & FAQ](#5-주요-설계-트레이드오프--faq)

---

## 1. 전체 아키텍처 한눈에

### 1.1 결론

- **파일 원문은 브라우저를 떠나지 않는다.** 카메라 촬영 · 스캔 보정 · PDF 변환은 100% 브라우저 안에서 실행되고, 서버는 정적 자산(`index.html` · JS/CSS)만 서빙한다.
- **AI 세션과 추론은 메인 스레드 밖(Worker)** 에 있다. `DocAligner`(4.8MB) · `UVDoc`(31.7MB) · `LaMa`(36.9MB) 세 모델의 다운로드 · 캐시 · SHA-256 · 세션 컴파일 · 전처리/후처리 · 추론이 모두 `workers/onnxWorker.ts` 안에서 하나의 큐로 직렬 실행된다.
- **메인 스레드**는 UI(React 19 · Tailwind) · 전역 상태(Zustand 5) · Canvas 보정(`warpPerspective` · `applyScanFilter` · `detectEdgeSkinMask` · `projectInpaintToSource`) · 결과 캔버스 `putImageData`/JPEG 인코딩을 맡는다.
- **저장소는 두 곳뿐**이다. ① 모델 바이트 → Cache API `pdf-ocr-models-v1`, ② 작업물 · 옵션 · API 키 → RAM(휘발성). IndexedDB · sessionStorage는 코드에 없다.

### 1.2 전체 구성도

```mermaid
flowchart TB
  subgraph BROWSER["브라우저 — 파일 원문은 여기를 떠나지 않습니다"]
    direction TB
    UI["React 19 UI · components/workflow<br/>ModeStep · UploadStep · ScanCameraModal · ScanEnhanceModal · OcrStep · MergeStep · CompleteStep"]
    STORE["Zustand RAM 상태<br/>usePdfWorkflowStore · useScanQueueStore<br/>originalFile / baseFile / file 3층 · 옵션 · API 키"]
    CANVAS["메인 스레드 Canvas 파이프라인<br/>docScan · cameraScan · fingerMask · inpaintProjection<br/>applyScanFilter · projectInpaintToSource · toBlob(JPEG)"]
    CLIENT["utils/onnxWorkerClient.ts<br/>Promise RPC · 진행률 · AbortSignal · 타임아웃 · 폴백"]
    WORKER["전용 ES module Worker · workers/onnxWorker.ts<br/>DocAligner · UVDoc · LaMa<br/>Cache 확인 → 다운로드 → SHA-256 → RAM 세션 → 추론 (단일 직렬 큐)"]
    MATH["utils/onnxMath.ts<br/>DOM 없는 순수 전처리 · 후처리 · 합성 (Worker와 메인 폴백이 공용)"]

    UI --> STORE
    STORE --> CANVAS
    CANVAS --> CLIENT
    CLIENT -->|"Transferable ArrayBuffer<br/>RGBA · 마스크"| WORKER
    WORKER -->|"Transferable ArrayBuffer<br/>복원 RGBA · 펴진 RGBA"| CLIENT
    CLIENT --> CANVAS
    WORKER -.-> MATH
    CANVAS -.-> MATH
  end

  HF["Hugging Face CDN — 커밋 고정 URL<br/>docaligner-lcnet100.onnx · uvdoc-grid-v1.onnx · lama_int4_int8_r4.onnx"]
  JSD["jsDelivr CDN — 버전 고정<br/>onnxruntime-web@1.31.1 dist (WASM · WebGPU 번들)"]
  CACHE[("Cache API · pdf-ocr-models-v1<br/>모델 바이트 3종 (약 73.4MB)")]
  VISION["Google Cloud Vision API<br/>DOCUMENT_TEXT_DETECTION · 사용자 본인 키"]
  SERVER["Spring Boot 4.2.1 단일 bootJar<br/>정적 자산 서빙 · SpaRoutingInterceptor<br/>(로그인 · Drive 동기화 API는 예정)"]

  WORKER -->|"캐시 미스 시 다운로드 · SHA-256 검증"| HF
  WORKER -->|"동적 import"| JSD
  WORKER --> CACHE
  CANVAS -->|"텍스트 인식: 브라우저에서 직접 호출"| VISION
  BROWSER -.->|"정적 자산 요청"| SERVER
```

### 1.3 레이어와 책임

| 계층 | 위치 | 책임 | 실행 스레드 |
| --- | --- | --- | --- |
| 화면 | `components/workflow/` (`UploadStep` · `ScanCameraModal` · `ScanEnhanceModal` · `scan/*` · `ScanQueueProgressBar` · `ModelProgressBar` · `ScanEnhanceSpinner`) | 카메라 프리뷰, 보정 모달, 진행 배너, 타일 상태 표시 | 메인 |
| 워크플로 상태 | `store/usePdfWorkflowStore.ts` | 파일 목록(`WorkflowFile`), 3층 이미지 캐시, `replaceFile` · `restoreOriginalFiles` · `markCroppedSource`, 옵션, Vision API 키(메모리) | 메인 |
| 일괄 보정 큐 | `store/useScanQueueStore.ts` | 모듈 레벨 **단일 순차 루프**(동시 실행 1), `DEFAULT_SCAN_QUEUE_OPTIONS`, `defaultOptions`, `enqueueBatch` · `cancelBatch` · `retryFailed` | 메인 |
| 보정 연산 | `utils/docScan.ts` · `cameraScan.ts` · `fingerMask.ts` · `inpaintProjection.ts` | 0KB 모서리 감지, 4점 호모그래피 크롭, A4 정규화, 손가락 마스크, 그림자 · 필터, 역투영. `cornerSmoother.ts`(EMA · 자동 촬영 게이트) | 메인 |
| AI 래퍼 | `utils/docAligner.ts` · `uvdoc.ts` · `lamaInpaint.ts` | 공개 API 시그니처 유지. 기본은 Worker 위임, Worker 불가 시 같은 `onnxMath.ts`로 메인 스레드 폴백 | 메인(오케스트레이션) |
| AI 런타임 | `workers/onnxWorker.ts` · `utils/onnxWorkerClient.ts` · `onnxWorkerProtocol.ts` · `onnxMath.ts` · `onnxModels.ts` · `modelLoader.ts` · `modelProgressCopy.ts` · `ortMutex.ts` | 세션 준비 · 추론 · 전송 프로토콜 · 진행 문구 · 직렬화 락 | Worker(+클라이언트는 메인) |

### 1.4 스캔 엔진 파일 지도

| 파일 | 핵심 심볼 | 역할 |
| --- | --- | --- |
| `utils/docScan.ts` | `detectDocumentCorners`, `warpPerspective`, `warpPerspectiveDetailed`, `normalizeToA4`, `computeA4Layout`, `applyScanFilter`, `A4_LONG_SIDE`, `insetCorners` | 0KB 모서리 감지(2전략: Otsu · 국소 배경 나눗셈 Otsu), 4점 호모그래피 원근 보정(1회 리샘플, full-bleed A4), 그림자 · 필터 |
| `utils/cameraScan.ts` | `resolveCaptureCorners`, `cropCameraCaptureToA4`, `mapPreviewCornersToCapture` | 촬영본 EXIF 반영 디코딩 → 모서리 정합(재검출 · 비율 역변환) → A4 사각 스캔본 JPG |
| `utils/cornerSmoother.ts` | `CornerSmoother`, `DEFAULT_SMOOTHER_*` | EMA 스무딩, 안정도 판정(`holdMs` 2000), 쿨다운(`1500`) · 재장전 게이트 |
| `utils/docAligner.ts` | `loadDocAlignerSession`, `detectCornersWithDocAligner`, `detectDocumentCornersSmart`, `DOCALIGNER_*` | DocAligner lcnet100 래퍼 + Worker/폴백 분기 |
| `utils/uvdoc.ts` | `loadUvdocSession`, `dewarpWithUvdoc`, `UvdocDewarpOptions.normalizeA4` | UVDoc 곡면 펴기 래퍼 |
| `utils/lamaInpaint.ts` | `loadLamaSession`, `inpaintWithLama`, `LamaInpaintResult` | LaMa 패치 인페인팅 래퍼, 0KB `inpaintMask` 폴백 |
| `utils/onnxMath.ts` | `preprocessDocAlignerPixels`, `boostDocAlignerLowLight`, `postprocessDocAlignerHeatmap`, `preprocessUvdocInput`, `resampleUvdocOutput`, `dilateMaskBinary`, `findLamaPatchRect`, `preprocessLamaPatch`, `composeLamaOutput` | DOM · ORT 의존 0인 순수 연산. **Worker와 메인 폴백이 같은 코드** |
| `utils/onnxModels.ts` | `ONNX_MODEL_SPECS`, `ONNX_ORT_VERSION`, `ONNX_ORT_WASM_PATH` | 모델 URL · SHA-256 · 크기 · ORT 버전 상수 |
| `utils/modelLoader.ts` | `fetchModelWithProgress`, `DEFAULT_MODEL_CACHE_NAME`, `ModelLoadPhase`, `isModelPreparePhase` | Cache API + 스트리밍 진행률 + SHA-256 + AbortSignal |
| `utils/onnxWorkerProtocol.ts` | `OnnxWorkerRequest`, `OnnxWorkerResponse`, `WorkerLoadResult`, `WorkerLamaRunResult` … | 메시지 · Transferable 타입 계약 |
| `utils/onnxWorkerClient.ts` | `loadModelInWorker`, `runLamaInWorker`, `runUvdocInWorker`, `runDocAlignerInWorker`, `OnnxWorkerFallbackError` | 요청 id 매칭 RPC, 진행률 구독, 타임아웃, `legacy` 전환 |
| `workers/onnxWorker.ts` | `ensureSession`, `createSessionEntry`, `handleLamaRun`, `handleUvdocRun`, `handleDocAlignerRun` | 세션 · 추론 단일 큐 실행 |
| `utils/fingerMask.ts` | `detectEdgeSkinMask`, `inpaintMask`, `fingerHaloRadius` | 0KB 테두리 피부톤 마스크, 0KB 국소 종이색 복원 폴백 |
| `utils/inpaintProjection.ts` | `invertHomography`, `projectInpaintToSource` | `H⁻¹` 역투영으로 지운 영역을 작업용 원본에 덮어쓰기 |
| `utils/ortMutex.ts` | `runOrtExclusive` | 메인 스레드 폴백 경로에서 `session.run()` 전역 직렬화 |
| `utils/modelProgressCopy.ts` | `modelProgressLabel`, `THING_LABEL` | 캐시 히트(`불러오는 중…`) vs 첫 다운로드(`처음 준비 중…`) 문구 |

### 1.5 실행 위치 경계 — 한 표로

| 작업 | 어디서 | 비고 |
| --- | --- | --- |
| 카메라 프리뷰 · 오버레이 · 자동 촬영 판정 | 메인 | 150ms 루프, 320px 프레임 |
| DocAligner 전처리 · 저조도 보정 · 추론 · heatmap 후처리 | **Worker** | `handleDocAlignerRun` |
| UVDoc 전처리 · 추론 · 그리드 리샘플 | **Worker** | `handleUvdocRun`, 결과 RGBA는 Transferable |
| LaMa 안전 여백 팽창 · 패치 크롭 · 전처리 · 추론 · 합성 | **Worker** | `handleLamaRun`, 결과 RGBA는 Transferable |
| 호모그래피 · A4 정규화 · 그림자 · 필터 · 손가락 마스크 · 역투영 · JPEG 인코딩 | 메인 | 4.9 절 참고 |

---

## 2. 카메라 촬영 & 보정 실행 순서

### 2.1 카메라: 프리뷰(720p) → 촬영(`takePhoto`) → 사각 스캔본 → 일괄 보정 큐

**결론**: 프리뷰는 **1280×720(ideal)** 의 가벼운 스트림으로만 받아 150ms · 320px 프레임으로 테두리를 추적하고, **셔터 순간에만** `ImageCapture.takePhoto()`로 기기 최대 해상도 정지 사진을 받는다. 촬영본은 즉시 4점 원근 크롭(A4 2400px, JPEG 0.92)되어 타일의 `originalFile`(사각 컬러 스캔본)이 되고, 카메라가 열려 있는 동안에는 보정 큐를 돌리지 않는다. 모달을 닫을 때 모아 둔 촬영본이 `defaultOptions`로 한꺼번에 `enqueueBatch`된다.

```mermaid
sequenceDiagram
  autonumber
  participant U as 사용자
  participant CAM as ScanCameraModal
  participant W as onnxWorker (DocAligner)
  participant SM as CornerSmoother
  participant UP as UploadStep
  participant CS as cameraScan
  participant Q as useScanQueueStore

  U->>CAM: 카메라 스캔 열기
  CAM->>CAM: getUserMedia 1280x720 ideal, facingMode environment
  CAM->>W: loadDocAlignerSession (백그라운드, Cache API → 없으면 CDN)
  loop 150ms 주기 (감지 완료 후 다음 프레임)
    CAM->>CAM: video 프레임 → 최대 변 320px Canvas → ImageData
    CAM->>CAM: computeFrameGrid 16x12 로 프레임 변화 점수 계산
    alt DocAligner 세션 준비됨
      CAM->>W: detectCornersWithDocAligner(canvas) (BGR 256x256, 저조도 보정)
      W-->>CAM: corners, confidence, cornerConfidences
    else 세션 없음 또는 추론 오류
      CAM->>CAM: 0KB detectDocumentCorners(imageData) 폴백
    end
    CAM->>SM: update(detection, now, frameShift)
    SM-->>CAM: smoothed corners, progress, ready, armed
    CAM->>CAM: overlay Canvas 에 반투명 에메랄드 다각형 + 4코너 점
    alt 자동 촬영 ON && ready && armed && 촬영 중 아님
      CAM->>CAM: performCapture(true)
    end
  end
  U->>CAM: 셔터 (또는 자동 촬영)
  CAM->>CAM: markCaptured(now) — 1.5초 쿨다운 + 재장전 게이트, 프레임 그리드 저장
  CAM->>CAM: ImageCapture.takePhoto() 우선, 실패 시 video 프레임 toBlob JPEG 0.95
  CAM-->>UP: onCaptured(file, corners, previewAspect) — 촬영 순서대로 직렬 처리
  UP->>CS: cropCameraCaptureToA4(file, corners, previewAspect)
  CS->>CS: decodeToCanvas (EXIF from-image) → resolveCaptureCorners → warpPerspective 2400px → JPEG 0.92
  CS-->>UP: 사각 컬러 스캔본 (실패 시 촬영 원본 그대로)
  UP->>UP: attachFiles([scanFile]) → markCroppedSource(id) → pendingScanIdsRef 에 적립
  U->>CAM: 완료 / 닫기 / Esc
  CAM-->>UP: onClose → flushPendingScanCaptures
  UP->>Q: enqueueBatch(바둑판 순서, defaultOptions)
```

#### 2.1.1 실시간 프리뷰(`1280×720`) vs 실제 촬영(`takePhoto`)

| 구분 | 프리뷰 · 실시간 검출 | 실제 촬영 |
| --- | --- | --- |
| 요청 | `getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })` | `new ImageCapture(track).takePhoto()` → 실패 · 미지원(iOS Safari 등) 시 `<video>` 프레임을 원본 해상도 Canvas로 그려 `toBlob('image/jpeg', 0.95)` |
| 해상도 | 기기 협상에 따라 720p 수준 | 기기 센서의 최대 해상도 정지 사진 |
| 용도 | 150ms 주기 감지(`DETECT_INTERVAL_MS = 150`) · 최대 변 320px(`DETECTION_MAX_SIDE = 320`) | 4점 원근 크롭(A4 2400px)의 입력 |
| 코드 | `ScanCameraModal.tsx` · `DETECT_INTERVAL_MS` · `DETECTION_MAX_SIDE` | `capturePhotoWithImageCapture`, `performCapture` |

- 루프는 `runDetectionFrame()`이 **끝난 뒤** `Math.max(0, 150 - elapsed)` 만큼 기다려 다음 프레임을 찍는다(겹침 방지).
- 카메라를 열면 `loadDocAlignerSession`이 백그라운드로 시작된다. 모달을 닫아도 다운로드는 이어지고, 다음에 열 때는 모듈 캐시(RAM 세션 미러 · Cache API)에서 즉시 재사용한다.
- 자동 촬영 토글(`autoCapture`)은 **기본 OFF**, 메모리 상태(store에 저장 안 함)다.
- 카메라 권한 오류 · 비보안 컨텍스트(HTTPS 아님)는 `describeCameraError`로 구분해 안내 화면을 띄운다.

#### 2.1.2 DocAligner 검출 · 저조도 전처리

**입출력 규격** (`utils/onnxMath.ts`, `utils/docAligner.ts`):

- 입력 `[1, 3, 256, 256]` float32 NCHW, **BGR 0..1**. cv2 `INTER_LINEAR`와 같은 하프픽셀 중심 매핑으로 **스트레치** 리사이즈(레터박스 없음).
- 출력 `heatmap [1, 4, 128, 128]` — 채널 순서 `[tl, tr, br, bl]`.
- 후처리: 채널별 `DOCALIGNER_HEATMAP_THRESHOLD = 0.2` 미만은 0 → 8비트 → Otsu 이진화 → 최대 면적 8-연결 요소 무게중심 → 정규화 좌표 `((cx + 0.5) / 128, (cy + 0.5) / 128)`. 모서리 신뢰도 = 채널 peak, 전체 신뢰도 = 4모서리 peak의 최솟값.

**저조도 전처리** — *추론 입력 버퍼에만* 적용하고 촬영 사진 · 원본 픽셀은 건드리지 않는다:

| 상수 | 값 | 의미 |
| --- | --- | --- |
| `DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD` | `110` | 256×256 입력의 평균 휘도가 이 값 **미만**이면 저조도로 보고 보정 적용 |
| `DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD` | `150` | 1차 추론이 null이고 아직 보정 전일 때, 평균이 이 값 미만이면 **1회만** 보정본으로 재시도 |
| `DOCALIGNER_LOWLIGHT_GAMMA_MIN` / `MAX` | `0.5` / `0.7` | `lowLightGammaForMean(mean)` = `t = clamp((mean - 20) / 90, 0, 1)` 선형 보간(어두울수록 밝게) |
| `DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT` / `HIGH_PCT` | `2` / `98` | 휘도 2% · 98% 퍼센타일 스트레치(채널 비율 유지) |
| `DOCALIGNER_LOWLIGHT_MIN_RANGE` | `0.08` | 스트레치 구간이 이보다 좁으면 이 폭으로 벌려 노이즈 폭주 방지 |

- 보정 함수 `analyzeDocAlignerLuminance(input)` → `boostDocAlignerLowLight(input, stats)`(1024단계 LUT로 감마 적용, 제자리 변환).
- `allowLowLightRetry`는 옵션 기본값 **`true`**(`options?.allowLowLightRetry !== false`) — 실시간 프리뷰 · 정지 촬영 재검출(`cameraScan.ts` → `detectDocumentCornersSmart`) · 모달 `자동 인식` 모두 같은 기준을 쓴다.
- 세션이 없거나 추론이 오류 · 미검출이면 0KB `detectDocumentCorners(imageData)`로 폴백한다(`maxDimension` 320, `minConfidence` 0.35). 이 0KB 감지는 중성(저채도 · 비피부톤) 픽셀의 Otsu(A)와 국소 배경 나눗셈 후 Otsu(B) 두 전략 중 신뢰도가 높은 사각형을 고른다.

#### 2.1.3 EMA 코너 스무딩 & 자동 촬영 `2,000ms` 게이트

`utils/cornerSmoother.ts`의 `CornerSmoother` — 모든 좌표는 정규화(0~1) `DocCorners`다.

| 상수 | 값 | 동작 |
| --- | --- | --- |
| `DEFAULT_SMOOTHER_ALPHA` | `0.4` | EMA 계수. 새 검출이 크게 바뀌면(`maxShift > resetShift`) EMA를 리셋하고 새 모서리로 스냅 |
| `DEFAULT_SMOOTHER_MIN_CONFIDENCE` | `0.5` | 4모서리 각각의 신뢰도가 모두 이 값 이상이어야 유효 프레임 |
| `DEFAULT_SMOOTHER_HYSTERESIS_FRAMES` | `3` | 미검출이 1~3프레임이면 직전 모서리 유지, 3프레임 초과 시 숨김 |
| `DEFAULT_SMOOTHER_MOVE_THRESHOLD` | `0.02` | 직전 프레임 대비 최대 모서리 이동량 ≤ 화면 2% 를 "안정"으로 판정 |
| `DEFAULT_SMOOTHER_HOLD_MS` | `2000` | 안정 상태가 **2초 연속** 유지되면 `ready = true` → 자동 촬영 |
| `DEFAULT_SMOOTHER_COOLDOWN_MS` | `1500` | 촬영(`markCaptured`) 직후 1.5초 잠금 |
| `DEFAULT_SMOOTHER_REARM_SHIFT` | `0.06` | 쿨다운 후에도 촬영 시점과 비교해 모서리 이동 **또는** 프레임 변화 점수(`frameShift`)가 이 값 이상이어야 `armed` |
| `DEFAULT_SMOOTHER_RESET_SHIFT` | `0.12` | 이 이상 크게 움직이면 새 문서로 보고 EMA 스냅 |

- `frameShift`는 `computeFrameGrid`(16×12 = 192셀 평균 휘도)로 만든 현재 프레임 그리드와 **촬영 시점 그리드**를 `compareFrameGrid`(셀 차이 임계 `FRAME_CELL_DELTA = 18`)로 비교한 변화 점수다.
- 수동 셔터도 `performCapture(false)`에서 `smootherRef.current?.markCaptured(performance.now())`를 호출해 같은 쿨다운 · 재장전 게이트를 공유한다.
- 자동 촬영 토글을 켜면 `resetStability()`로 안정 타이머를 0부터 다시 시작한다.

#### 2.1.4 촬영본 좌표 정합 → `originalFile` (사각 스캔본)

프리뷰(예: 9:16)와 `takePhoto()` 정지 사진(예: 3:4, EXIF Orientation 6)은 비율 · 방향이 다를 수 있다. 그래서 `UploadStep.processCameraCapture` → `cropCameraCaptureToA4(file, corners, { previewAspect })`가 다음 순서로 1:1 정합을 맞춘다(`utils/cameraScan.ts`):

1. **디코딩** — `decodeToCanvas(file)`: `createImageBitmap(file, { imageOrientation: 'from-image' })`로 EXIF 방향을 픽셀에 먼저 반영(실패 시 `<img>` 폴백).
2. **`resolveCaptureCorners(source, previewCorners, { previewAspect })`**
   - `ASPECT_MISMATCH_TOLERANCE = 0.02`(2% 이상 차이) 또는 세로/가로 방향 불일치, 또는 `isDocAlignerSessionReady()`이면 → 최대 변 `REDETECT_MAX_SIDE = 1024`로 축소한 캔버스에서 `detectDocumentCornersSmart` 재검출 → 성공하면 `cornerSource = 'redetected'`.
   - 재검출 실패 시 비율이 다르면 `mapPreviewCornersToCapture`로 프리뷰 모서리를 촬영본 좌표로 역변환(카메라 스트림이 정지 사진을 꽉 채워 잘라낸 cover 화면이라고 가정: 좁은 축을 가운데로 모아 스케일 `k`), 실패하면 90° 회전 등으로 보고 `insetCorners(0.04)` 안쪽 사각형 → `'mapped'`.
   - 비율이 같고 재검출하지 않았거나 실패하면 프리뷰 모서리를 그대로 사용 → `'preview'`.
   - 유효성: `isValidCorners`(면적 ≥ `MIN_PLAUSIBLE_AREA = 0.02`, 최종 크롭은 0.005).
3. **크롭** — `warpPerspective(source, resolved.corners, CAMERA_SCAN_MAX_SIDE = 2400)` → 표준 A4 full-bleed(세로 1697×2400 · 가로 2400×1697) → `toBlob('image/jpeg', CAMERA_SCAN_JPEG_QUALITY = 0.92)` → 파일명 `camera-scan-<timestamp>.jpg` (크롭 실패 시 촬영 원본을 그대로 사용).
4. **타일 등록** — `attachFiles([scanFile])` 후 크롭이 성공했으면 `markCroppedSource(id)`로 `WorkflowFile.croppedSource = true`를 붙인다.
   - `WorkflowFile.originalFile`은 **아직 없다.** `originalFile`은 첫 `replaceFile`(첫 보정) 시점에 `target.originalFile ?? target.file`(= 이 사각 스캔본)으로 스냅샷된다. 즉 카메라 촬영본은 **촬영 순간의 사각 컬러 스캔본이 최초 원본**이 된다.
   - 테두리를 못 잡은 촬영(`cornersDetected = false`)만 전체 프레임이 원본이 된다.

#### 2.1.5 연속 촬영 → 모달 닫을 때 일괄 보정

- 촬영 → 크롭 → 타일 추가는 `captureProcessingRef` promise 체인으로 **촬영 순서대로 직렬** 처리한다(`handleCameraCaptured`).
- 카메라가 열려 있는 동안(`cameraOpenRef.current === true`)에는 추가된 타일 id를 `pendingScanIdsRef`에 쌓아 두기만 한다. 카메라의 150ms 감지 루프가 같은 ORT 런타임 · 메인 스레드를 쓰기 때문에, 열려 있는 동안 무거운 일괄 보정(UVDoc · LaMa · DocAligner 재추론)을 시작하면 프리뷰가 멈추기 때문이다.
- 모달을 닫으면(`handleCameraClose` = 완료 · 닫기 · Esc · 파일 선택 전환) `flushPendingScanCaptures()`가 바둑판 순서대로 `enqueueBatch(targets, defaultOptions)`를 호출한다.
- 파일 첨부(`attachFiles`)로 추가한 이미지는 자동 보정하지 않고 원본 그대로 둔다(사용자가 `보정`을 누를 때만 파이프라인 실행).

### 2.2 보정 파이프라인 — 정확한 실행 순서

**결론 (일괄 큐 · 개별 모달 공통)**

> **① 원본(`originalFile ?? file`) → ② 곡면 펴기(UVDoc, `useUvdoc`일 때만 · 정규화 전) → ③ DocAligner 4모서리 크롭 + A4 2400px 정규화 → ④ 손가락 자동 제거(LaMa 512 패치, 마스크 있을 때만) → ⑤ 그림자 제거 → ⑥ 스캔 필터(원본 · 컬러 · 그레이 · 흑백) → A4 full-bleed 최종본(긴 변 2400px).**
> 큐와 모달은 같은 옵션 4종 · 같은 필터 4종 · 같은 함수를 같은 순서로 쓴다.

#### 2.2.1 공통 단계 표

| 단계 | 옵션 키 | 함수 | 입력 → 출력 | 실패 · 미검출 시 |
| --- | --- | --- | --- | --- |
| ① 원본 | — | `fileToCanvas(file, 2400)` / `decodeFileToCanvas` | `File` → 최대 변 2400px Canvas | 이미지 로드 실패 → 항목 오류 |
| ② 곡면 펴기 | `useUvdoc`(기본 **OFF**) | `dewarpWithUvdoc(src, session, { normalizeA4 })` | RGBA → 펴진 RGBA(그리드 `[1,2,45,31]` 업샘플 · 최대 변 2400px 캡) | 세션 로드 실패 → 큐는 대기 항목을 오류 처리(`곡면 펴기 기능을 준비하지 못했습니다.`), 모달은 오류 문구 · 토글 유지 |
| ③기울기 크롭 | `usePerspective`(기본 **ON**) | `detectCornersForScan` / `detectDocumentCornersSmart` → `warpPerspective`(A4 2400) | Canvas → A4 Canvas + `destToSource` 호모그래피(모달) | 검출 실패 → `normalizeToA4`(UVDoc 뒤 크롭이면 `FULL_FRAME_CORNERS`로 4점 크롭) |
| ③′ 크롭 없음 | `usePerspective=false` 또는 `croppedSource && !useUvdoc` | `normalizeToA4` | Canvas → A4 1697×2400 / 2400×1697 full-bleed | — |
| ④ 손가락 제거 | `removeFinger`(기본 **ON**) | `detectEdgeSkinMask` → `inpaintWithLama`(LaMa) | 기하 보정본 RGBA + 마스크 → 복원 RGBA | 마스크 0px → 모델 요청 · 추론 **0건** 스킵. 로드 · 추론 실패 → 0KB `inpaintMask` |
| ⑤ 그림자 제거 | `removeShadow`(기본 **ON**) | `applyScanFilter(canvas, { mode, removeShadow })` 내부 `computeShadowGain` | 컬러본 → 이득(gain) 곱한 Canvas | 필터 단계라 실패 폴백 없음(순수 연산) |
| ⑥ 스캔 필터 | `filter`(기본 `'color'`) | `applyScanFilter` | → 최종 `file` | — |

- **A4 정규화(full-bleed)**: `warpPerspectiveDetailed`는 A4 캔버스 네 꼭짓점 `(0,0)~(W-1,H-1)` ↔ 문서 네 모서리(`tl,tr,br,bl`) 호모그래피를 가우스 소거(`solveHomography`)로 풀고, dest 픽셀마다 `H`로 source 좌표를 구해 양선형 샘플링한다(1회 리샘플). 결과는 A4 캔버스를 여백 없이 꽉 채운다. `normalizeToA4`는 `drawImage(source, 0, 0, W, H)`로 단순 신축한다.
- **UVDoc 입출력**: 입력 `[1, 3, 712, 488]` float32 NCHW **BGR 0..1**(align_corners bilinear), 출력 `[1, 2, 45, 31]` 정규화 좌표 그리드(`[-1, 1]`). `resampleUvdocOutput`이 그리드가 매핑하는 페이지 bbox 크기(최대 변 `UVDOC_MAX_OUTPUT_SIDE = 2400`)로 원본을 리샘플한다.
- **모델 3종·CDN·검증** (`utils/onnxModels.ts`):

| 모델 | ID | 파일 · 크기 | SHA-256(앞 8자) | 용도 |
| --- | --- | --- | --- | --- |
| DocAligner lcnet100 | `docaligner` | `docaligner-lcnet100.onnx` · 4,767,987 B | `f4117b78` | 4모서리 감지(카메라 · 보정) |
| UVDoc | `uvdoc` | `uvdoc-grid-v1.onnx` · 31,682,817 B | `a3b1cbf9` | 곡면 펴기(선택) |
| LaMa (int4/int8) | `lama` | `lama_int4_int8_r4.onnx` · 36,931,151 B | `4e3b78a2` | 손가락 · 선택 영역 인페인팅 |

  URL은 모두 Hugging Face 커밋 해시 고정 경로이고, `onnxruntime-web`은 `ONNX_ORT_VERSION = '1.31.1'`의 jsDelivr 버전 고정 경로(`ONNX_ORT_WASM_PATH`)에서만 동적 import 한다. 모델 3종 합계 **73,381,955 B ≈ 70.0 MiB(약 73.4 MB)**.

#### 2.2.2 기하 분기 — `cropWanted` 규칙 (일괄 큐)

`useScanQueueStore.ts`의 `processScanQueueItem`:

```ts
const alreadyCropped = target.croppedSource === true;
const cropWanted = options.usePerspective && (!alreadyCropped || options.useUvdoc);
```

| `useUvdoc` | `usePerspective` | `croppedSource` | 실행 (일괄 큐) |
| --- | --- | --- | --- |
| `true` | `true` | `false` | UVDoc(`normalizeA4: false`) → 펴진 캔버스에서 4모서리 검출 → `warpPerspective`(검출 실패 시 `FULL_FRAME_CORNERS`) |
| `true` | `true` | `true` | **위와 같은 재크롭.** 이미 사각 크롭된 스캔본이어도 UVDoc이 다시 휘어 놓으므로 펴진 결과에서 4모서리를 다시 찾아 크롭한다 |
| `true` | `false` | 무관 | UVDoc(`normalizeA4: true`)만 — 크롭 없이 A4 정규화 |
| `false` | `true` | `false` | 원본에서 4모서리 검출 → `warpPerspective` (검출 실패 시 `normalizeToA4`) |
| `false` | `true` | `true` | **재크롭 스킵** — `cropWanted = false` → `normalizeToA4`만 |
| `false` | `false` | 무관 | `normalizeToA4`만 |

**왜 `useUvdoc` OFF + `croppedSource = true`일 때 재크롭을 스킵하는가**

- `croppedSource = true`의 `originalFile`은 이미 촬영 순간 문서 테두리로 4점 원근 크롭된 **A4 사각 컬러 스캔본**이다. 여기서 다시 모서리를 찾아 자르면 "문서 안의 사각형"을 이중으로 잘라 내용이 잘리거나 테두리를 배경으로 오인할 수 있다.
- `useUvdoc`을 켜면 UVDoc 입력이 반드시 원본 그대로(정규화 전)여야 하고(`4점 크롭 → UVDoc` 순서는 과교정 · 좌우 잘림으로 금지), UVDoc 출력은 다시 휘어진 프레임이므로 4모서리 재검출 → 크롭이 필요하다. 그래서 `!alreadyCropped || options.useUvdoc`이면 크롭한다.

```mermaid
flowchart TD
  S["보정 시작 · originalFile ?? file"] --> UV{"useUvdoc ?"}
  UV -- "true" --> DW["UVDoc 곡면 펴기<br/>normalizeA4: false (정규화 전 캔버스)"]
  DW --> CW{"usePerspective ?"}
  CW -- "true" --> DT["펴진 캔버스에서 4모서리 검출<br/>detectDocumentCornersSmart → 0KB 폴백"]
  DT -->|"검출 성공"| WP["warpPerspective 4점 크롭<br/>A4 2400px full-bleed"]
  DT -->|"검출 실패"| WF["FULL_FRAME_CORNERS 로 warpPerspective<br/>잘라내지 않고 전체를 A4 로"]
  CW -- "false" --> NA1["normalizeToA4<br/>펴진 결과를 A4 로"]
  UV -- "false" --> CR{"usePerspective && !croppedSource ?"}
  CR -- "true" --> DT2["원본에서 4모서리 검출<br/>DocAligner(준비 시) → 0KB"]
  DT2 -->|"검출 성공"| WP2["warpPerspective 4점 크롭"]
  DT2 -->|"검출 실패"| NA2["normalizeToA4"]
  CR -- "false" --> NA3["normalizeToA4 만<br/>croppedSource 는 재크롭 생략"]
  WP --> FG["④ 손가락 제거<br/>detectEdgeSkinMask → 마스크 있으면 inpaintWithLama"]
  WF --> FG
  NA1 --> FG
  WP2 --> FG
  NA2 --> FG
  NA3 --> FG
  FG --> SH["⑤ 그림자 제거 · ⑥ 스캔 필터<br/>applyScanFilter"]
  SH --> OUT["baseFile (필터 전 컬러본) + file (최종본)<br/>replaceFile + lastScanOptions 스냅샷"]
```

- **큐의 모서리 검출** `detectCornersForScan(canvas)`: `detectDocumentCornersSmart`(DocAligner 세션 준비 시 AI, 아니면 0KB) → `null`이거나 예외면 0KB `detectDocumentCorners`를 한 번 더 시도한다(모달과 같은 순서).
- **큐는 항상 `originalFile ?? file`에서 시작**한다. 자동 필터로 이미 회색이 된 파일을 다시 보정해도 컬러가 사라지지 않는다.
- **큐는 중간 캔버스를 즉시 해제**한다(`releaseCanvas` → `width = 0; height = 0`).

#### 2.2.3 개별 보정 모달(`ScanEnhanceModal`)의 실행 순서

**결론**: 모달은 ① `baseFile + lastScanOptions`가 있으면 그 **1층 캐시로 즉시 열고**(재추론 0회), 필터 · 그림자만 바뀌면 `baseFile` 캔버스에 필터만 다시 입힌다. 기하 옵션(기울기 · 곡면 · 모서리)이 바뀔 때만 **작업용 원본**(`workingSourceRef` = 최초 `originalFile` 사본, 손가락 지운 픽셀이 역투영되어 있을 수 있음)에서 기하를 다시 계산하고, 그 뒤 **필터**를 입힌다. 손가락 지우기는 기하 보정본(필터 전)에서 `지우기` 버튼으로 실행된다.

```mermaid
sequenceDiagram
  autonumber
  participant M as ScanEnhanceModal
  participant P as runPipeline (60ms 디바운스)
  participant W as onnxWorker
  participant F as applyScanFilter

  M->>M: 모달 열기 — source.file 디코딩 (최대 변 2400)
  alt baseFile && lastScanOptions 있음
    M->>M: baseCanvas + resultCanvas 디코딩 → geomCanvasRef / currentCanvasRef
    M->>M: 옵션 · 모서리 · inpainted 복원, inpaintProjectedRef = false, geomMappingRef = null
    M->>M: appliedGeomKeyRef = BASE_GEOM_KEY → 원본 재계산 건너뜀
  else 최초 보정
    M->>M: croppedSource 면 FULL_FRAME_CORNERS, 아니면 0KB detectDocumentCorners
    M->>W: (DocAligner 준비 시) detectCornersWithDocAligner 비동기 보정
  end

  loop 옵션 변경 (geomKey · filterKey)
    M->>P: 60ms 디바운스 후 runPipeline
    alt 기하 변경 (geomKey 다름, base 모드면 기하 변경 시 해제)
      alt uvdocActive
        P->>W: dewarpWithUvdoc(workingSource, normalizeA4: false) — 결과 캐시
        P->>W: 펴진 캔버스에서 4모서리 검출 — 결과 캐시
        P->>P: warpPerspective 또는 normalizeToA4, geomMappingRef = null
      else perspectiveOn
        P->>P: warpPerspectiveDetailed(workingSource, corners) → destToSource 보관
      else
        P->>P: normalizeToA4(workingSource) → a4FillMapping 아핀 보관
      end
      P->>P: 적용 키 갱신 · 마스크 · Undo 스택 초기화
      P->>P: 미역투영 inpaintedRef 가 남아 있으면 초기화 안내
    else 필터만 변경
      P->>P: geomCanvasRef(base) 그대로 사용 — 재추론 0회
    end
    P->>F: applyScanFilter(base, { mode: filterMode, removeShadow })
    P->>M: commitResultCanvas(필터 결과) — preview + currentCanvasRef
  end

  M->>W: 손가락 지우기 — inpaintWithLama(geomCanvas, mask)
  W-->>M: 복원 RGBA → cleaned
  M->>M: projectInpaintToSource(workingSource, cleaned, safetyMask, geomMapping)
  M->>M: geomCanvasRef = cleaned · inpaintedRef = true · baseDirtyRef = true
  M->>F: applyScanFilter(cleaned) → commitResultCanvas
  M->>M: 저장 — current.toBlob JPEG 0.92 (file) + geom.toBlob JPEG 0.92 (baseFile)
```

- **재실행 트리거**: `geomKey = ${uvdocActive ? 'uvdoc' : 'plain'}|${perspectiveOn ? 'p' : 'o'}|${cornersKey}`, `filterKey = ${removeShadow ? 1 : 0}|${filterMode}`. 둘 중 하나가 `appliedGeomKeyRef` · `appliedFilterKeyRef`와 다를 때만 파이프라인이 돈다.
- **UVDoc 캐시**: `uvdocResultRef`(펴진 캔버스) · `uvdocDetectRef`(펴진 캔버스 기준 검출 모서리) · `uvdocAutoCornersRef`를 캐시해, 모서리 조정 · 필터 · 그림자 변경 시 UVDoc을 다시 추론하지 않는다. 손가락을 지워 작업용 원본이 바뀌면 `disposeUvdocCache()`로 버린다.
- **모서리 기준 전환**: UVDoc ON/OFF 시 `uvdocToggleBackupRef` · `uvdocDetectRef`로 모서리 좌표계(원본 ↔ 펴진 캔버스)를 서로 바꿔 끼운다. `모서리 다시 맞추기`는 UVDoc ON이면 **펴진 캔버스** 위에서, OFF면 작업용 원본 위에서 조정한다.
- **보정본 복원 후 기하 변경**: `baseModeRef`가 켜진 상태에서 기울기 · 곡면 · 모서리가 바뀌면 base 모드를 벗어나 원본에서 다시 계산한다. 이때 `inpaintedRef && !inpaintProjectedRef`면 `confirmResetInpaintForOriginal` SweetAlert2 확인을 받고(취소하면 유지), 확인 창이 열린 동안에는 `isAlertOpen()`으로 Esc 닫기를 막는다.
- **저장**(`handleSave`):
  - `filterMode === 'original' && !uvdocActive && !perspectiveOn && !removeShadow && !inpaintedRef` → 보정 내용이 없으므로 **재압축 없이** `source.file`을 그대로 `onSave(source.file, source, null)`(1층 캐시 해제).
  - 그 외 → `current.toBlob('image/jpeg', 0.92)` = `{baseName}_보정.jpg`(`file`), `geom.toBlob('image/jpeg', 0.92)` = `{baseName}_기본본.jpg`(`baseFile`, base 모드에서 geom을 바꾸지 않았으면 받은 `source.baseFile` 재사용). `lastScanOptions = { usePerspective: perspectiveOn, useUvdoc: uvdocActive, removeShadow, filter: filterMode, inpainted: inpaintedRef.current }`.

#### 2.2.4 손가락 자동 제거 (④) — 0KB 마스크 → LaMa 패치 인페인팅

**결론**: 마스크는 모델 없이(0KB) `detectEdgeSkinMask(imageData, { borderRatio: 0.14 })`가 만들고, 마스크가 **1픽셀이라도 있을 때만** LaMa 세션을 지연 다운로드해 512×512 패치로 복원한다. 마스크 0px인 장은 모델 요청 · 추론 0건으로 스킵한다.

1. **마스크 생성** (`utils/fingerMask.ts` `detectEdgeSkinMask`)
   - 문서 영역(`findContentBounds`) 기준 바깥 **14%**(기본 `borderRatio = 0.14`) 테두리 밴드에 걸친 피부톤 **연결 요소** 중 **문서 외곽 변에 닿아 있는 덩어리만** 채택한다(허용 오차: 긴 변 1% · 최소 4px). 채택하면 밴드 안쪽까지 뻗은 부분까지 통째로 마스크에 넣는다. 최소 면적 `max(48, floor(W×H×0.0004))`.
   - 피부톤 판정: YCbCr + HSV 복합 임계값 + 종이 배경색 대비. 손가락 경계의 어두운 그림자 띠는 피부 마스크에서 출발하는 제한적 BFS로 함께 포함(`shadowPixels`).
   - 크기 비례 안전 여백 `fingerHaloRadius` = `clamp(round(maxSide × 0.005), 6, 10)` px로 팽창.
2. **LaMa 패치 인페인팅** (`utils/lamaInpaint.ts` `inpaintWithLama` → Worker `handleLamaRun`)
   - ⓪ 안전 여백: `fingerSafetyRadius(width, height)` = `max(1, round(maxSide × 0.022))` → 2400px에서 **53px**. 마스크를 `dilateMaskBinary`로 이 반경만큼 팽창한 `workMask`를 모델 입력 · 최종 합성에 모두 쓴다.
   - ① `findLamaPatchRect`: `mask > 0` bbox + 컨텍스트 여백(박스 크기의 1.0배, 최소 96px, 정사각) → 패치 크롭.
   - ② `preprocessLamaPatch`: 패치 RGBA → `512×512` 리사이즈(`LAMA_INPUT_SIZE = 512`), RGB 0..1(`image`), 마스크 0/1(`mask`, 바이너리 + 512 그리드에서 1칸 추가 팽창 `MASK_GRID_EDGE_DILATE = 1`).
   - ③ 추론: `session.run({ image: [1,3,512,512], mask: [1,1,512,512] })` → 출력 `[1,3,512,512]` RGB 0..255(최댓값 > 1.5 검사).
   - ④ `composeLamaOutput`: `512×512` 출력을 패치 크기로 되돌리며 **팽창 마스크 영역(+바깥 3px 페더링 `FEATHER_RADIUS = 3`)만** 원본에 합성. 마스크 밖 픽셀은 원본 그대로.
   - 세션 옵션: `extra: { session: { disable_quant_qdq: '1' } }` (양자화 int4/int8 모델을 fp32와 같은 출력으로). 입력 이름 `image` · `mask`, 출력 `output`인지 `validateSession`으로 확인.
3. **0KB 폴백** (`inpaintMask`) — 로드 실패 · 오프라인 · 추론 오류 시. 마스크를 `clamp(round(maxSide × 0.0035), 4, 8)` px 더 팽창하고, 마스크 바깥 3~28px 근접 링에서 피부톤 · 따뜻한 색 · 어두운 그림자 픽셀을 제외한 밝은 종이 픽셀만으로 24px 블록별 35~85% 휘도 절사 평균 → 국소 종이색을 추정해 2~4px 페더링으로 칠한다.
4. **일괄 큐에서의 진행 표시**: `inpaintWithLama`의 `onProgress`에서 `phase === 'running'`이면 `modelProgress`를 `null`로 내려 `스캔 보정 중 (i / total)` 진행 바로 넘기고, 다운로드 · 초기화 단계는 `{ ...progress, model: 'lama' }`를 `modelProgress`에 넣어 `ModelProgressBar`로 보여 준다.
5. **모달에서의 진행 표시**: 상단 고정 `FingerProgressBanner` — 첫 다운로드 `처음 준비 중…`(+ `다음부턴 훨씬 빨라요`), 캐시 히트 초기화 `지우기 도구 불러오는 중…`, 복원 중 `자연스럽게 지우는 중…`, 완료 `손가락을 자연스럽게 지웠어요`(약 1.8초 자동 숨김).

#### 2.2.5 그림자 제거 (⑤) · 스캔 필터 (⑥)

`applyScanFilter(canvas, { mode, removeShadow })` (`utils/docScan.ts`):

- **그림자 제거(배경 나눗셈)** `computeShadowGain(lum, width, height)`: 블록 크기 `max(8, round(max(W,H) / 28))`, 블록별 휘도 **75백분위**(`targetCount = count × 0.75`, 최소 40) → 3×3 박스 블러 2회 → 쌍선형 보간한 배경 `bg` → `gain = clamp(250 / max(bg, 32), 0.7, 3.2)`. RGB에 **같은 이득**을 곱해 빨간 도장 같은 색 비율을 보존한다.
- **필터 모드**
  - `original`: 색감 · 명암 필터 없음. `removeShadow === false`면 **픽셀 그대로** 반환. `removeShadow === true`면 조명 균일화(이득 곱)만 적용.
  - `color`: 배경 나눗셈 컬러(원본 색감 + 그림자 제거).
  - `gray`: 이득 적용 휘도 → 2% · 98% 백분위 스트레치(`span = max(32, hi - lo)`).
  - `bw`: 이득 적용 휘도 → Otsu 임계값을 `[70, 205]`로 클램프 → 이진화 → 8-이웃 중 검은 점 1개 이하인 고립 점 제거 → 흑/백.
- 전부 Canvas 2D + 순수 TS다. 추가 다운로드 0KB, OpenCV.js 없음.

#### 2.2.6 기본값 (`DEFAULT_SCAN_QUEUE_OPTIONS`)

`useScanQueueStore.ts` · `⚙ 스캔 설정`(`defaultOptions`) · 일괄 · 개별 모달 초기값 공통.

| 옵션 | 키 | 기본값 | 비고 |
| --- | --- | --- | --- |
| 기울기 보정 (테두리 자르기) | `usePerspective` | **`true`** | 4모서리 크롭 + A4 정규화. `croppedSource` + `useUvdoc=false`면 재크롭 생략 · A4만 |
| 곡면 펴기 | `useUvdoc` | **`false`** | 켤 때만 UVDoc 31.7MB CDN 다운로드 |
| 손가락 자동 제거 | `removeFinger` | **`true`** | 마스크 0px인 장은 LaMa 요청 · 추론 0건 |
| 그림자 제거 | `removeShadow` | **`true`** | |
| 스캔 필터 | `filter` | **`'color'`** | `'original'` · `'color'` · `'gray'` · `'bw'` |
| 카메라 자동 촬영 | `ScanCameraModal`의 `autoCapture` | `false` | 메모리 상태 · 2초 안정 + 1.5초 쿨다운 |
| 저조도 재시도 | `allowLowLightRetry` | `true` | 프리뷰 · 정지 촬영 · 모달 공통 |

---

## 3. 어디에 무엇이 어떻게 저장되는가

### 3.1 이미지 3층 데이터 모델 (`WorkflowFile`)

**결론**: 이미지 한 장은 `originalFile` → `baseFile`(+`lastScanOptions`) → `file`의 **3층**으로 RAM에만 들고 있다. 기하는 `originalFile`에서 다시 계산하고, 필터 · 그림자만 바뀌면 `baseFile`에 다시 입히며(재추론 0회), 타일 · 미리보기 · 내보내기는 `file`을 쓴다.

| 층 | 필드 | 의미 · 내용 | 생성 · 갱신 시점 | 되돌리기 · 초기화 |
| --- | --- | --- | --- | --- |
| 최초 원본 | `originalFile?: File` | 첨부한 원본 파일. 카메라 촬영본은 **촬영 순간 사각 크롭된 A4 컬러 스캔본**(`croppedSource = true`). | 첫 `replaceFile` 때 `target.originalFile ?? target.file`로 스냅샷. 이후 보정으로는 바뀌지 않는다. | 목록 `원본 되돌리기`(`restoreOriginalFiles`)는 `file` · `previewUrl`을 여기로 되돌린다. 모달 `원본 되돌리기`(`handleResetOriginal`)는 작업용 원본을 이 파일의 사본으로 다시 만든다. |
| 1층 캐시 | `baseFile?: File` + `lastScanOptions?: ScanOptionsSnapshot` | 기울기 · 곡면 · 손가락 지우기까지 끝난 **필터 · 그림자 전 컬러 기하 보정본**(`{baseName}_기본본.jpg`, JPEG 0.92). 스냅샷은 `{ usePerspective, useUvdoc, removeShadow, filter, inpainted }`. | 일괄 큐: ④ 뒤 ⑤⑥ 전에 `canvasToJpegBlob(geomCanvas)`로 저장 → `replaceFile(id, enhanced, { baseFile, lastScanOptions })`. 모달: `handleSave`에서 geom을 바꿨거나 새로 열었을 때 생성(base 모드 그대로면 기존 파일 재사용). | `restoreOriginalFiles` → `delete baseFile; delete lastScanOptions`. 모달에서 보정 없음 저장(`untouchedOriginal`) → `onSave(source.file, source, null)`로 초기화. |
| 최종본 | `file: File` (+ `previewUrl`, `width`, `height`, `size`) | 그림자 제거 · 스캔 필터까지 끝난 결과(`{baseName}_보정.jpg`, JPEG 0.92, 긴 변 2400px A4). 타일 · 미리보기 · 내보내기 입력. | `replaceFile`(identity·순서 유지, 이전 `previewUrl`은 새 DOM 반영 후 1초 뒤 revoke). | `removeFile` · `clearFiles` · `reset` 시 ObjectURL 해제. |
| 촬영 원본 표시 | `croppedSource?: boolean` | `true`면 `originalFile`이 이미 사각 크롭된 스캔본 → `useUvdoc=false`일 때 재크롭 스킵. | `markCroppedSource(id)` — `cropCameraCaptureToA4` 성공 시에만. | `replaceFile`이 기존 값을 이어받는다. |

- `replaceFile(id, file, meta?)` 규칙: `meta`를 넘기면 `baseFile` · `lastScanOptions`를 바꾸고, 생략하면 기존 값을 유지한다. `meta`가 `null`/`undefined`인 값이면 초기화한다.
- `usePdfWorkflowStore`는 **`persist` 미들웨어를 쓰지 않는다.** 파일 · 옵션 · Vision API 키(`ocrApiKey`) 모두 RAM에만 있다. 새로고침하면 사라진다.
- 형식 · 명명: 최대 작업 변 `MAX_WORK_SIDE = 2400`, JPEG 품질 `0.92`(촬영 크롭 · 큐 저장 · 모달 저장), A4 캔버스 `A4_LONG_SIDE = 2400` · `A4_SHORT_SIDE = 1697`(세로 1697×2400 · 가로 2400×1697).
- `원본 되돌리기` 두 갈래:
  - **목록 단위** `restoreOriginalFiles(ids)` — `originalFile !== undefined && file !== originalFile`인 이미지 항목을 `originalFile`로 되돌리고 `baseFile` · `lastScanOptions`를 지운다. 순서 · id · `originalFile` · `croppedSource` 유지.
  - **모달 안** `handleResetOriginal()` — UVDoc 중지 · 캐시 해제, `perspectiveOn=false`, `removeShadow=false`, `filterMode='original'`, `workingSourceRef = cloneCanvas(sourceCanvas)`, `geomMappingRef = 항등 행렬`, `geomCanvasRef = original`, `commitResultCanvas(original)`. 즉 모달 안에서는 모든 보정을 지우고 최초 `originalFile`로 돌아간다.

### 3.2 `H⁻¹` 호모그래피 역투영 규칙

**결론**: 모달에서 손가락을 지우면 인페인팅 결과의 **지운 영역만** `destToSource` 호모그래피의 역행렬로 **작업용 원본**(`workingSourceRef`)에 덮어쓴다. 그래서 모서리를 바꾸거나 기울기 보정을 껐다 켜도 작업용 원본에서 다시 계산하면 지운 손가락이 그대로 유지된다(재추론 0회). 최초 `originalFile`은 건드리지 않는다.

- **작업용 원본**: 모달 초기화 시 `workingSourceRef.current = cloneCanvas(sourceCanvas)`. 기하 보정은 항상 이 캔버스(또는 UVDoc 결과)에서 계산한다.
- **매핑(`geomMappingRef: InpaintMapping | null`)의 3가지 출처**
  | 상황 | `destToSource` | 결과 |
  | --- | --- | --- |
  | 기울기 보정 ON(4점 크롭) | `warpPerspectiveDetailed`가 돌려준 호모그래피 `[h0..h7, 1]` (dest A4 픽셀 중심 = index + 0.5 → 원본 픽셀) | 역투영 가능 |
  | 기울기 보정 OFF(`normalizeToA4`) | `a4FillMapping(sw, sh, dw, dh)` = `[sw/dw, 0, 0, 0, sh/dh, 0, 0, 0, 1]` 아핀 | 역투영 가능 |
  | 모달 `원본 되돌리기` | 항등 행렬 `[1,0,0, 0,1,0, 0,0,1]` | 역투영 가능 |
  | UVDoc 곡면 펴기 ON | `null` (비선형이라 역행렬이 없다) | **역투영 불가** |
  | `baseFile`로 연 상태 | `null` (저장된 보정본이라 작업용 원본과의 호모그래피가 없다) | **역투영 불가** |
- **쓰기**(`handleApplyInpaint` → `projectInpaintToSource(working, cleaned, safetyMask, mapping, dilateMaskBinary, 4)`)
  1. `safetyMask` = 선택 마스크를 `fingerSafetyRadius(geom.width, geom.height)`(긴 변 2.2%)만큼 팽창한 마스크. `projectInpaintToSource`가 여기에 `dilatePx = 4`를 더 팽창한다.
  2. `invertHomography(h)`: 3×3 행렬의 수반행렬 / 행렬식(`|det| < 1e-12`면 `null`), 마지막 원소를 1로 정규화.
  3. source 픽셀 중심 `(x+0.5, y+0.5)`을 `H⁻¹`로 dest 좌표 `(u, v)`로 매핑 → 팽창 마스크 안이면 `cleaned`를 양선형 샘플링해 source 픽셀을 덮어쓴다. 마스크 밖 · 배경은 원본 그대로. `cleaned` 크기가 `mapping.destWidth/Height`와 다르면 아무것도 하지 않고 `null`.
  4. `projected = writeBack !== null && writeBack.pixels > 0` → `inpaintProjectedRef = true`. `projected`면 `disposeUvdocCache()`(UVDoc 캐시는 손가락 지우기 이전 원본으로 계산된 것이라).
- **예외 · 확인 창**: `needsOriginalRecompute() = inpaintedRef.current && !inpaintProjectedRef.current`가 참일 때, 기하를 바꾸는 모든 조작(기울기 토글 · 곡면 토글 · 모서리 적용)은 `confirmResetInpaintForOriginal(kind)` SweetAlert2 확인을 받는다.
  - 계속 → `resetInpaintForOriginal()`: `inpaintedRef = false`, `inpaintProjectedRef = false`, base 모드 해제, `appliedGeomKeyRef = null` → 원본에서 다시 계산하며 지운 손가락이 다시 나타난다(상단 배너 `지운 손가락이 다시 나타났어요. 다시 지워 주세요.`).
  - 취소 → 조작을 수행하지 않고 현재 화면 유지.
  - 어느 경우냐면: ① **UVDoc이 켜진 상태에서 지운 경우**(비선형 · `geomMappingRef = null`), ② **`baseFile`로 연 상태에서 지운 경우**(`geomMappingRef = null`).
- 기하가 바뀌는데 `inpaintedRef && !inpaintProjectedRef`인 예외 상태에서 `runPipeline`이 도는 경우(예: UVDoc 중 지움 · 캐시에서 연 경우)는 지우기 결과를 초기화하고 `원본에서 다시 계산해 손가락 지우기 결과가 초기화되었습니다.` 메시지를 남긴다.

### 3.3 저장소 · 수명 · 용량 매트릭스

| 저장소 | 무엇을 | 키 · 크기 | 탭 닫기 | 새로고침 | 재배포(같은 origin) | 브라우저 데이터 삭제 | 코드 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Zustand RAM** `usePdfWorkflowStore` | `files`(3층 File · `previewUrl` ObjectURL · `croppedSource`), `mode`, `ocrApiKey`, `pdfOptions`, `result` 등 | 작업 이미지 수 × 수 MB(JPEG 0.92) + RGBA 캔버스 임시 | ✗ 사라짐 | ✗ 사라짐 | ✗ 새 문서 로드 시 사라짐 | ✗ | `store/usePdfWorkflowStore.ts` (persist 없음) |
| **Zustand RAM** `useScanQueueStore` + 모듈 루프 | 큐 항목 상태 · `options` · `defaultOptions` · `modelProgress`, 루프 변수(`loopActive`, `cancelRequested`, `abortController`) | 수 KB | ✗ | ✗ | ✗ (라우트 이동은 SPA라 유지) | ✗ | `store/useScanQueueStore.ts` |
| **모달 로컬 RAM** | `sourceCanvas` · `workingSource` · `geomCanvas` · `currentCanvas`(최대 1697×2400 RGBA ≈ 16.3MB/장), UVDoc 펴진 캔버스 · 검출 캐시, 마스크 · Undo 스택(최대 20), `uvdocSessionRef` | 수십 MB(모달 열려 있는 동안) | ✗ | ✗ | ✗ | ✗ | `ScanEnhanceModal.tsx` |
| **Worker RAM 세션** | `sessions: Map<OnnxModelId, SessionEntry>` — `{ provider, session, bytes }`(모델 바이트 보관 포함) · `webgpuBlocked` | 세션 컴파일 메모리 + 모델 바이트 4.8 / 31.7 / 36.9MB | ✗ Worker 종료 | ✗ 사라짐(재컴파일) | ✗ 사라짐 | ✗ | `workers/onnxWorker.ts` |
| **메인 스레드 미러** | `readyProviders: Map<OnnxModelId, OnnxProvider>` · `SESSION_HANDLES`(불투명 핸들) · `pending` 요청 맵 | 수 KB | ✗ | ✗ | ✗ | ✗ | `utils/onnxWorkerClient.ts` |
| **Cache API** `pdf-ocr-models-v1` | 모델 바이트 3종 (`cache.match(url)` / `cache.put(url, Response(octet-stream))`) | URL = Hugging Face 커밋 고정 URL · 합계 **73,381,955 B (≈ 70.0 MiB, 약 73.4 MB)** | ✓ 유지 | ✓ 유지 | ✓ 유지(URL 불변) | ✗ 지워짐 → 다음에 재다운로드 | `utils/modelLoader.ts` · `onnxWorker.ts` |
| **HTTP 브라우저 캐시** | `onnxruntime-web` JS 청크(동적 import) · jsDelivr `.wasm`(`wasmPaths`) | 버전 고정 URL | 브라우저 설정에 따름 | ✓(캐시 있으면) | **번들 해시가 바뀌면 JS 청크는 새로 받음** · jsDelivr URL은 불변 | ✗ | `onnxModels.ts` · `vite.config.ts` |
| **IndexedDB** | **없음** (코드 전체 grep 0건) | — | — | — | — | — | — |
| **sessionStorage** | **없음** (코드 전체 사용 0건) | — | — | — | — | — | — |
| **localStorage** | 스타터 인증 골격의 `accessToken` **읽기**만 (`client.interceptors.request`의 Authorization 헤더) — 스캔 엔진은 읽지도 쓰지도 않음 | 문자열 1키 | ✓ 유지 | ✓ 유지 | ✓ 유지 | ✗ | `api/client.ts` |
| **서버** | 스캔 이미지 · 보정 결과 **전송 안 함**. 정적 자산(HTML/JS/CSS)만 서빙 | — | — | — | 배포 시 교체 | — | `backend/` (`SpaRoutingInterceptor`) |
| **Google Cloud Vision** | 텍스트 인식만, 사용자 API 키로 브라우저가 직접 POST. 파일 저장 없음 | 월 1,000페이지 무료(사용자 계정 과금) | — | — | — | — | `utils/ocr.ts` |

> **재배포(같은 origin) 시 살아남는 것**: Cache API의 모델 바이트(`pdf-ocr-models-v1`)만 살아남는다. 모델 URL이 커밋 해시 고정이라 앱 JS가 바뀌어도 URL이 같기 때문이다. 앱 번들(JS/CSS)은 새 해시 파일명으로 교체되고, Worker와 RAM 세션 · 작업 파일은 모두 새로 시작된다.

### 3.4 RAM ONNX 세션 상주 — 왜 새로고침 · 재배포 후 첫 실행 때 "불러오는 중…"이 뜨는가

**결론**: 모델 **바이트**는 Cache API에 남지만, **컴파일된 `InferenceSession`은 직렬화할 수 없어** RAM에만 있다. 새로고침 · 새 탭 · 재배포(새 Worker) 뒤 그 모델을 처음 쓸 때는 네트워크 요청 0으로 Cache API에서 바이트를 읽어 **WASM(또는 WebGPU) 세션을 다시 컴파일**한다. 이 구간이 `phase: 'initializing'`이고, 화면에 `곡면 펴기 불러오는 중…` / `지우기 도구 불러오는 중…` / `스캔 가이드 준비 중…`이 잠깐 뜨는 이유다. **"네트워크가 느린 것"이 아니라 "세션 컴파일"이다.**

```mermaid
stateDiagram-v2
  state "checking · 준비 시작" as checking
  state "downloading · 첫 CDN 다운로드 (NN%)" as downloading
  state "verifying · SHA-256 검증" as verifying
  state "caching · Cache API 저장" as caching
  state "initializing · RAM 세션 컴파일 (네트워크 0)" as initializing
  state "running · 추론" as running
  state "ready · 준비 완료" as ready

  [*] --> checking
  checking --> downloading: 캐시 미스
  checking --> initializing: Cache API 히트 (네트워크 0)
  downloading --> verifying: 다운로드 100%
  verifying --> caching: SHA-256 일치
  caching --> initializing
  initializing --> running: 요청이 추론이면
  initializing --> ready: load 요청 완료
  running --> ready
```

| 구간 | 트리거 | 화면 문구 (기술 용어 없음) | 숫자 표시 |
| --- | --- | --- | --- |
| 첫 다운로드 | Cache API 미스 → CDN 스트리밍 | `처음 준비 중… (NN%)` + `다음부턴 훨씬 빨라요` → `거의 다 됐어요…` → `마지막 정리 중…` | 확정 진행 바 · % (`ModelProgressBar`) |
| 캐시 히트 · 세션 컴파일 | Cache API 히트 · RAM 세션 없음(새로고침 · 새 탭 · Worker 재생성) | `곡면 펴기 불러오는 중…` · `지우기 도구 불러오는 중…` · `스캔 가이드 준비 중…` + `거의 다 됐어요…` | **숫자 없음**(indeterminate 펄스 바). `ModelProgressBar`의 `showPercent`가 `initializing`을 제외 |
| 추론 | `phase: 'running'` | 모달 손가락: `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요`. 일괄 큐: `스캔 보정 중 (i / total)` 진행 바로 전환 | 진행 바 |

- 문구 매핑은 `utils/modelProgressCopy.ts`의 `modelProgressLabel(model, phase)`와 `ModelProgressBar`의 `PHASE_LABEL`이 맡는다(`THING_LABEL`: `lama` → `지우기 도구`, `uvdoc` → `곡면 펴기`, `docaligner` → `스캔 가이드`). `utils/modelLoader.ts`의 `isModelPreparePhase(phase)`는 `checking` · `downloading` · `verifying` · `caching` · `initializing`을 준비 단계로 본다.
- 캐시 히트로 세션을 만들면 `loadModelInWorker`의 결과 `cacheHit: true`(Worker `ensureSession`의 `!sawNetwork`)로 구분된다.
- 세션은 모델별로 Worker `sessions`에 **영구 보관**된다(한 번 만든 뒤 메모리 해제하는 코드는 없다). Worker는 `instance.onerror` · `onmessageerror` · 응답 타임아웃 · `terminateOnnxWorker()`(HMR dispose) 때만 종료된다.
- `loadUvdocSession` · `loadLamaSession` · `loadDocAlignerSession`의 메인 스레드 래퍼는 Worker가 없거나 실패하면 같은 모델을 메인 스레드 `cachedSession`에 만든다(경로별로 세션이 따로 상주).
- `.onnx` · `.wasm` 정적 파일은 저장소 · 빌드 산출물에 **0개**다. `vite.config.ts`의 `ortWasmCdnFallback` 플러그인이 `onnxruntime-web` 내부의 `new URL("ort-wasm-simd-threaded*.wasm", import.meta.url)`을 jsDelivr 절대 URL로 바꿔(Worker 번들에도 `worker.plugins`로 적용) 거대 `.wasm`이 정적 에셋으로 복사되지 않게 한다.

---

## 4. Web Worker 비차단 실행 & 통신 구조

### 4.1 결론과 파일 분리

**결론**: `onnxruntime-web` 세션 컴파일과 단일 스레드 WASM 추론(LaMa 1장 13~17초)을 메인 스레드에서 돌리면 Chrome "페이지 응답 없음"이 뜨기 때문에, 세 모델의 로드 · 캐시 · 컴파일 · 전처리 · 추론 · 후처리를 전부 **전용 ES module Worker**로 옮겼다. 메인 스레드는 `Transferable` 버퍼로 픽셀 소유권만 주고받는다.

| 파일 | 실행 위치 | 책임 |
| --- | --- | --- |
| `workers/onnxWorker.ts` | Worker | ORT 동적 import · `env.wasm` 설정 · Cache API/다운로드 · SHA-256 · 세션 생성(WebGPU → WASM) · 추론 · 전처리/후처리(`onnxMath.ts` 호출) · 단일 promise 큐 |
| `utils/onnxMath.ts` | Worker **및** 메인 스레드 | DOM · Canvas · ORT 의존 0인 순수 픽셀 연산. Worker와 메인 폴백이 **같은 코드**를 써서 결과가 픽셀 단위로 같다 |
| `utils/onnxWorkerClient.ts` | 메인 | Worker 지연 생성(`new Worker(new URL('../workers/onnxWorker.ts', import.meta.url), { type: 'module', name: 'onnx-worker' })`), `id` 매칭 RPC, 진행률 구독, `AbortSignal` → `cancel`, 타임아웃, `legacy` 폴백 |
| `utils/onnxWorkerProtocol.ts` | 공용 타입 | 요청 · 응답 · 결과 메시지 타입 |
| `utils/onnxModels.ts` | 공용 | 모델 URL · SHA-256 · 크기 · ORT 버전 |
| `utils/lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts` | 메인 | 기존 공개 API 유지. Worker 우선 → `OnnxWorkerFallbackError`면 메인 스레드 폴백 |

### 4.2 메시지 흐름

```mermaid
sequenceDiagram
  autonumber
  participant C as 메인 스레드 · onnxWorkerClient
  participant W as 전용 Worker · onnxWorker
  participant K as Cache API pdf-ocr-models-v1
  participant N as CDN (Hugging Face · jsDelivr)

  C->>W: { type: 'load', id, model: 'uvdoc' } (진행률 콜백 연결)
  W->>W: 단일 promise 큐에 추가 (직렬 실행)
  W->>K: cache.match(modelUrl)
  alt 캐시 히트
    K-->>W: ArrayBuffer (네트워크 0)
    W-->>C: progress { phase: 'initializing', percent: 100 }
  else 캐시 미스
    W->>N: fetch(modelUrl, { signal })
    N-->>W: ReadableStream (80ms 스로틀 progress downloading)
    W-->>C: progress { phase: 'downloading', percent 0..99, loadedBytes, totalBytes }
    W->>W: SHA-256 검증
    W-->>C: progress verifying → caching
    W->>K: cache.put(url, Response(octetBuffer))
    W-->>C: progress { phase: 'initializing', percent: 100 }
  end
  W->>W: InferenceSession.create(bytes) — WebGPU 우선, 실패 시 WASM
  W->>W: sessions.set(model, { provider, session, bytes })
  W-->>C: result { ok: true, value: { model, provider, cacheHit } }
  C->>C: setReadyProvider(model, provider) — 미러 갱신

  C->>W: { type: 'run-lama', id, width, height, rgba, mask } Transferable [rgba, mask]
  W-->>C: progress { phase: 'running' }
  W->>W: 안전 여백 팽창 → 패치 크롭 → 512 전처리 → session.run → 마스크 영역 합성
  W-->>C: result { ok: true, value: { rgba, provider, maskPixels, patch, inferenceMs } } Transferable [rgba]

  C->>W: { type: 'cancel', id } — 큐를 거치지 않고 즉시 처리
  W->>W: 진행 중 다운로드 AbortController.abort() (또는 cancelledIds 에 적립)
  W-->>C: result { ok: false, error: { name: 'AbortError', ... } }
```

### 4.3 프로토콜 · 타임아웃 표

| 요청 (`OnnxWorkerRequest`) | 페이로드 | Transferable(요청) | 응답 value | 클라이언트 타임아웃 |
| --- | --- | --- | --- | --- |
| `load` | `{ model: 'docaligner' \| 'uvdoc' \| 'lama' }` | — | `WorkerLoadResult { model, provider, cacheHit }` | `LOAD_TIMEOUT_MS` = 15분 |
| `run-lama` | `{ width, height, rgba: ArrayBuffer, mask: ArrayBuffer }` | `[rgba, mask]` | `WorkerLamaRunResult { rgba, provider, maskPixels, patch, inferenceMs }` | `LAMA_RUN_TIMEOUT_MS` = 20분 |
| `run-uvdoc` | `{ width, height, rgba }` | `[rgba]` | `WorkerUvdocRunResult { rgba, width, height, provider, preprocessMs, inferenceMs, resampleMs }` | `UVDOC_RUN_TIMEOUT_MS` = 5분 |
| `run-docaligner` | `{ width, height, rgba, allowLowLightRetry }` | `[rgba]` | `WorkerDocAlignerRunResult { result: DocAlignerWorkerDetection \| null }` | `DOCALIGNER_RUN_TIMEOUT_MS` = 2분 |
| `cancel` | `{ id }` | — | (응답 없음 — 해당 요청이 `AbortError`로 거절됨) | 즉시 |

- 응답(`OnnxWorkerResponse`)은 `progress`(같은 `id`의 `onProgress`로 전달) · `result`(성공 `{ ok: true, value }` / 실패 `{ ok: false, error: { name, message } }`)뿐이다. 오류는 `deserializeError`로 `AbortError`를 `DOMException`으로 복원한다.
- `request()`는 `AbortSignal`이 이미 aborted면 즉시 `AbortError`로 거절하고, 응답 전에 abort되면 `pending`에서 지우고 `{ type: 'cancel', id }`를 보낸 뒤 `AbortError`로 거절한다.

### 4.4 Worker 내부 구조

1. **ORT 설정** `configureOrt(ort)` — `ort.env.wasm.wasmPaths = ONNX_ORT_WASM_PATH`(jsDelivr `onnxruntime-web@1.31.1/dist/`), `numThreads = 1`(COOP/COEP 없이 동작하는 단일 스레드), `proxy = false`, `logLevel = 'error'`. `import('onnxruntime-web/wasm')` · `import('onnxruntime-web/webgpu')`를 지연 동적 import하고, 실패하면 캐시된 promise를 비운다(`loadWasmOrt` · `loadWebgpuOrt`).
2. **세션 보관** — `sessions: Map<OnnxModelId, SessionEntry>`. `SessionEntry = { provider, session, bytes }`이며 `bytes`는 WebGPU → WASM 재생성용으로 RAM에 남긴다. `webgpuBlocked: Set<OnnxModelId>` — 한 번 WebGPU가 실패한 모델은 다음 세션부터 WASM으로 바로 시작한다.
3. **세션 옵션** `sessionOptions(model, eps)` — LaMa만 `extra: { session: { disable_quant_qdq: '1' } }`. 공통 `logSeverityLevel: 3`. LaMa는 `validateSession`으로 입력 이름 `image` · `mask`, 출력 `output`을 검증한다.
4. **`ensureSession(model, requestId, signal, reportProgress)`**
   - `sessions`에 있으면 즉시 반환(`cacheHit: true`).
   - `fetchModelWithProgress({ url, expectedSha256, expectedTotalBytes: spec.sizeBytes, signal, onProgress })` — `phase === 'ready'`는 무시하고(`initializing`으로 넘김) `downloading`을 보면 `sawNetwork = true`.
   - `phase: 'initializing'` 전송 → `createSessionEntry`(WebGPU → WASM) → **`sessions.set`을 abort 검사보다 먼저** 해 둔다(세션 자체는 유효하므로 취소됐어도 다음 요청은 캐시 히트) → abort면 `AbortError` → 아니면 `ready` 전송.
   - `reportProgress`는 `load` 요청에서만 true다. `run-*` 요청은 내부적으로 `ensureSession(..., false)`를 불러 세션만 확보한다(공개 래퍼가 먼저 `loadModelInWorker`로 진행률을 보여 준다).
5. **단일 직렬 큐** — `queue: Promise<void>` 체인. `scope.onmessage` → `enqueueRequest(request)`:
   - `cancel`은 **큐에 넣지 않는다.** `loadControllers.get(id)`가 있으면 `controller.abort()`, 없으면 `cancelledIds.add(id)`(큐 차례에 `AbortError`로 응답).
   - 그 외 요청은 `queue = queue.then(async () => { ... switch (req.type) ... })`. 요청 간 세션 · ORT 런타임이 겹치지 않는다(기존 `ortMutex` 직렬화 효과가 Worker 안에서 그대로 유지). 실패는 `postError(id, error)`로 그 요청만 거절하고 체인은 이어진다.
6. **핸들러**
   - `handleLamaRun`: `countMaskPixels` 0이면 Worker 추론 없이 원래 RGBA 버퍼를 그대로 돌려준다. 아니면 `ensureSession('lama')` → `fingerSafetyRadius` 팽창 → `findLamaPatchRect` → `extractPatchRgba` · `buildLamaPatchMask` · `preprocessLamaPatch` → `running` progress → `session.run({ image, mask })` → `composeLamaOutput` → 결과 RGBA transfer.
   - `handleUvdocRun`: `preprocessUvdocInput` → `[1,3,712,488]` Tensor → `session.run` → 그리드 검증 → `resampleUvdocOutput` → 결과 RGBA transfer.
   - `handleDocAlignerRun`: `preprocessDocAlignerPixels`(256×256 BGR) → `analyzeDocAlignerLuminance` → 평균 < 110이면 `boostDocAlignerLowLight` → `session.run` → `postprocessDocAlignerHeatmap` → 1차 `null` + 미보정 + 평균 < 150 + `allowLowLightRetry`면 보정본으로 **1회만** 재시도 → 결과 좌표 + `frameLuminance` · `lowLightBoosted` · `provider`.
7. **에러 구분** — `AbortError`는 `console.warn` 없이 조용히, 그 외는 `console.warn('[onnxWorker] ...')` 후 `postError`. 메인 클라이언트는 `OnnxWorkerFallbackError`만 "Worker 경로 불가"로 보고 폴백, 일반 오류는 호출부로 전파한다.

### 4.5 WebGPU 우선 → WASM 폴백

| 단계 | Worker (`onnxWorker.ts`) | 메인 스레드 폴백 (`lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts`) |
| --- | --- | --- |
| WebGPU 감지 | `detectWebGpuSupport()` — `navigator.gpu.requestAdapter()` (결과 캐시) | 같은 이름의 함수로 `navigator.gpu` 확인(모듈별 캐시) |
| 세션 생성 | `webgpuOrt.InferenceSession.create(bytes, { executionProviders: ['webgpu', 'wasm'], ... })` | 같은 옵션으로 메인 스레드에서 세션 생성 |
| 생성 실패 | `webgpuBlocked.add(model)` + `console.warn` → `wasmOrt.InferenceSession.create(bytes, { executionProviders: ['wasm'], ... })` | `webgpuFailed = true` → WASM 세션 생성 |
| 추론 실패 | `provider === 'webgpu'`이고 `session.run`이 던지면 `rebuildWasmEntry(model, entry)`(보관한 `bytes`로 WASM 세션 재생성) 후 **1회 재시도** | `rebuildWasmSession()` 후 1회 재시도 |
| 결과 보고 | 응답 `provider`에 실제 백엔드 포함. 클라이언트 `noteWorkerProvider(model, provider)`가 미러 갱신 | 반환값 `provider` · `setActiveProvider` |
| 직렬화 | Worker 단일 큐 | `runOrtExclusive(() => session.run(...))` (`utils/ortMutex.ts` 전역 promise 체인) |

### 4.6 `Transferable` 제로카피 흐름

| 단계 | 버퍼 | 전송 방식 | 복사가 일어나는 곳 |
| --- | --- | --- | --- |
| LaMa 요청 | `imageData.data.buffer`(RGBA) + `mask.slice(0, w*h).buffer` | `postMessage(msg, [rgba, mask])` | 마스크 사본 1회(`mask.slice`, 호출부 마스크 보존용). RGBA는 `getImageData` 결과 버퍼 소유권을 그대로 넘김 |
| LaMa 응답 | `rgba.buffer` | `postMessage(..., [rgba.buffer])` | 없음. 메인에서 `rgbaBufferToCanvas(buffer, w, h)` → `new Uint8ClampedArray(buffer)`(뷰, 복사 0) → `putImageData` 1회 |
| UVDoc 요청 | `srcImage.data.buffer`(RGBA) | `[rgba]` | 없음 |
| UVDoc 응답 | `out.rgba.buffer` | `[out.rgba.buffer]` | 없음. `rgbaBufferToCanvas` → (필요 시) `normalizeToA4` 1회 |
| DocAligner 요청 | `imageData.data.slice().buffer` | `[rgba]` | 사본 1회(`data.slice()` — 호출부 `ImageData`를 0KB 폴백에 그대로 쓰기 위해) |
| DocAligner 응답 | 좌표 · 신뢰도 객체 | 복사 | 버퍼 없음 |
| Cache API 저장 | 모델 바이트 | `Response(buffer.slice(0))` | `slice(0)` 1회(세션 컴파일에 쓰는 바이트와 분리) |

### 4.7 타임아웃 · 취소 · 폴백

- **타임아웃**: 요청별 타이머가 만료되면 해당 `id`를 `pending`에서 지우고 `fallbackToLegacy('백그라운드 실행 응답 시간이 초과되어 기본 방식으로 전환합니다.')` → Worker `terminate()` · `readyProviders.clear()` · 대기 중인 모든 요청을 `OnnxWorkerFallbackError`로 거절 · `mode = 'legacy'`. 이후 호출은 메인 스레드 경로로 간다.
- **Worker 스크립트 오류**(`onerror` · `onmessageerror`): 같은 `fallbackToLegacy` 경로.
- **취소**: `AbortSignal` abort → 클라이언트가 즉시 `AbortError`로 거절 + `cancel` 메시지 → Worker가 진행 중 다운로드 `AbortController.abort()`(다운로드 중이면 `fetch` · `ReadableStream` 즉시 중단) 또는 `cancelledIds`에 적립. 세션 생성이 이미 끝난 경우 세션은 `sessions`에 보관된다.
- **`mode` 상태**: `'unknown'`(Worker 있음, 아직 안 씀) → `'worker'` → 필요 시 `'legacy'`. `Worker`가 없는 환경은 처음부터 `'legacy'`.
- **폴백 사다리**: Worker 실패 → 메인 스레드 `*Legacy`(같은 `onnxMath.ts`, `runOrtExclusive`) → 모델 로드 · 추론 실패 시 0KB 폴백(`detectDocumentCorners` / `inpaintMask`). UVDoc은 0KB 폴백이 없으므로 호출부가 오류를 표시한다(모달: `곡면 펴기 처리 중 문제가 발생했습니다. 다시 시도해 주세요.`, 큐: `곡면 펴기 기능을 준비하지 못했습니다.`).

### 4.8 첫 다운로드 vs 캐시 히트 상태 배너

| 화면 | 첫 다운로드(캐시 미스) | 캐시 히트(네트워크 0 · 세션 컴파일만) | 복원(추론) |
| --- | --- | --- | --- |
| 일괄 큐 UVDoc | `ScanQueueProgressBar` → `ModelProgressBar` · `처음 준비 중… (NN%)` · 부제 `다음부턴 훨씬 빨라요` | `곡면 펴기 불러오는 중…` · indeterminate 바 · `거의 다 됐어요…` | `스캔 보정 중 (i / total)` |
| 일괄 큐 LaMa | `처음 준비 중… (NN%)` → `거의 다 됐어요…` → `마지막 정리 중…` | `지우기 도구 불러오는 중…` → 추론 `running`은 큐 진행 바로 전환 | `스캔 보정 중` |
| 모달 UVDoc | `ScanControlPanel`의 `ModelProgressBar` · `modelProgressLabel('uvdoc', phase)` · `처음 준비 중… (NN%)` · 취소 버튼 | `곡면 펴기 불러오는 중…` · 취소 버튼 | `곡면을 펴는 중…` |
| 모달 손가락 | 상단 고정 `FingerProgressBanner` · `처음 준비 중…` + `다음부턴 훨씬 빨라요` · 취소 | `지우기 도구 불러오는 중…` · 취소 | `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요` |
| 카메라 DocAligner | 모달 안 `ModelProgressBar` · `스캔 가이드 준비 중…` + `다음부턴 훨씬 빨라요` · % | 같은 라벨에 indeterminate 바(`initializing`이면 % 없음) | 매 프레임 추론은 배너 없이 오버레이만 |

- 진행률은 `ModelProgressBar`가 `phase`별로 확정(indeterminate) · 퍼센트 표시를 바꾼다: `showPercent = phase !== 'checking' && phase !== 'initializing' && phase !== 'running'`. 화면에는 용량(MB)을 쓰지 않는다(`formatModelMegabytes`는 내부 계산용).
- `fetchModelWithProgress`는 진행률 콜백 최소 간격 `PROGRESS_EMIT_INTERVAL_MS = 80`ms, `percent`는 99에서 상한하고 마지막 99%는 즉시 emit, `Content-Length`를 CORS로 못 읽으면 `expectedTotalBytes`(모델 크기 상수)로 폴백한다.

### 4.9 메인 스레드에 남아 있는 구간 (사실 그대로)

모든 것을 Worker로 옮긴 것은 아니다. `docScan.ts` · `fingerMask.ts` · `inpaintProjection.ts`는 `HTMLCanvasElement` · `ImageData`에 의존해 메인 스레드에서 돈다. 이 연산들은 **AI 추론처럼 수 초를 붙잡는 수준은 아니라고 판단해 남겼지만**, 아래 구간은 실제로 메인 스레드를 잠깐씩 사용한다:

| 구간 | 위치 | 대략적 비용 |
| --- | --- | --- |
| 파일 → Canvas 디코딩(`HTMLImageElement`/`ImageBitmap`) | `fileToCanvas`, `decodeFileToCanvas`, `decodeToCanvas` | 수십~수백 ms |
| `warpPerspectiveDetailed` · `normalizeToA4`(1697×2400 ≈ 407만 픽셀 양선형 루프) | `docScan.ts` | 수백 ms 수준의 픽셀 루프 |
| `detectDocumentCorners`(0KB, 320px 축소) · `detectEdgeSkinMask`(전체 이미지 BFS) | `docScan.ts`, `fingerMask.ts` | 수십~수백 ms |
| `applyScanFilter`(그림자 이득장 + 필터) | `docScan.ts` | 407만 픽셀 순회 |
| `projectInpaintToSource`(`H⁻¹` 역투영 · 양선형 샘플링) | `inpaintProjection.ts` | 지운 영역 bbox 만큼 |
| `inpaintMask` 0KB 폴백 | `fingerMask.ts` | 마스크 주변 블록 추정 |
| **후처리 캔버스 합성 · JPEG 인코딩** — `rgbaBufferToCanvas`의 `putImageData` 1회, `canvas.toBlob('image/jpeg', 0.92)`(큐: `baseFile` + `file`, 모달 저장: `baseFile` + `file`) | `onnxWorkerClient.ts`, `useScanQueueStore.ts`, `ScanEnhanceModal.tsx` | JPEG 인코딩은 수십~수백 ms |
| 미리보기 캔버스 렌더 · 모서리 핸들 돋보기 오버레이 | `ScanPreviewCanvas.tsx`, `ScanEnhanceModal.tsx` | 매 프레임 소량 |

- 반대로 **Worker로 옮겨진 것**: DocAligner 전처리 · 저조도 보정 · 추론 · heatmap 후처리, UVDoc 전처리 · 추론 · 그리드 리샘플(`resampleUvdocOutput`), LaMa 안전 여백 팽창(`dilateMaskBinary`) · 패치 크롭 · 전처리 · 추론 · 합성(`composeLamaOutput`), 세션 컴파일, 모델 다운로드 · SHA-256.
- 그래서 일괄 보정 큐는 한 장이 끝날 때마다(동시 실행 1) 메인 스레드에 짧은 Canvas 구간을 남긴다 — `peakConcurrency`는 항상 1이다.

---

## 5. 주요 설계 트레이드오프 & FAQ

### 5.1 트레이드오프 한눈에

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| 카메라 프리뷰 | 1280×720(ideal) + `ImageCapture.takePhoto()` | `takePhoto` 미지원 · 실패 시 `<video>` 프레임 해상도로 폴백. 프리뷰 · 촬영본 비율 차이는 재검출 · 역변환으로 보정 | `ScanCameraModal.tsx`, `cameraScan.ts` |
| 프리뷰 검출 | DocAligner 단독 + 0KB 폴백, 150ms · 320px | 150ms 주기라 매우 빠른 이동에는 약함. 세션 준비 전 · 오프라인에서는 0KB 감지 품질 | `docAligner.ts`, `docScan.ts` |
| 자동 촬영 | 2초 연속 안정 + 1.5초 쿨다운 + 화면 변화(모서리 · 프레임 그리드) 재장전 | 손이 흔들리면 게이지가 0으로 리셋. 자동 촬영 기본 OFF | `cornerSmoother.ts`, `ScanCameraModal.tsx` |
| 기하 순서 | UVDoc(정규화 전) → 4모서리 크롭. `4점 크롭 → UVDoc` 금지 | UVDoc 켜면 UVDoc 비용(~1초/장 · 31.7MB) 발생. 한 장씩 찍은 사진에서 결과가 더 좋다 | `useScanQueueStore.ts`, `ScanEnhanceModal.tsx` |
| 손가락 마스크 | 0KB 테두리 피부톤 휴리스틱(`borderRatio 0.14`) | 중앙 삽화 · 손끝 그림자 · 모션 블러는 놓칠 수 있음 → 브러시 · 지우개로 보정 후 `지우기` | `fingerMask.ts` |
| 인페인팅 | LaMa 36.9MB int4/int8 패치 인페인팅 + 0KB `inpaintMask` 폴백 | WASM 단일 스레드에서 장당 13~17초 수준. 손가락에 완전히 가려진 글자는 복원 불가 | `lamaInpaint.ts`, `onnxWorker.ts` |
| 손가락 유지 | `H⁻¹` 역투영으로 작업용 원본에 덮어쓰기 | UVDoc · `baseFile`로 연 상태에서는 역행렬이 없어 기하 변경 시 확인 창 후 재계산 | `inpaintProjection.ts`, `ScanEnhanceModal.tsx` |
| 3층 이미지 캐시 | `originalFile` / `baseFile`(+스냅샷) / `file` | RAM 사용량 증가(장당 JPEG 2~3벌 + 캔버스). `persist` 안 하므로 새로고침 시 소실 | `usePdfWorkflowStore.ts` |
| 모델 저장 | Cache API + CDN 커밋 고정 URL + SHA-256, 번들 0KB | 첫 다운로드에 73.4MB. Cache API는 사용자가 사이트 데이터를 지우면 사라짐 | `modelLoader.ts`, `onnxModels.ts` |
| AI 격리 | 전용 Web Worker + Transferable, WebGPU → WASM 폴백 | Worker 없는 환경은 메인 스레드 폴백(같은 결과, UI 블로킹 가능) | `onnxWorker.ts`, `onnxWorkerClient.ts` |
| 실패 격리 | 모든 AI 단계에 0KB 폴백 · 조용한 폴백 | 품질이 낮아질 수 있으나 앱이 멈추지 않는다. UVDoc만 0KB 폴백 없음(오류 표시) | 각 래퍼 |

### 5.2 FAQ

**Q1. 왜 4K 프리뷰 대신 720p + `takePhoto()`인가?**
프리뷰는 150ms마다 Canvas로 복사 · 320px 축소 · 오버레이를 그리므로 해상도가 곧 CPU · 발열 · 렉이다. 3840×2160은 1280×720 대비 픽셀 수가 9배다. 반면 결과물 화질에 필요한 것은 **셔터 순간의 정지 사진** 한 장뿐이므로, 셔터에서만 `ImageCapture.takePhoto()`(미지원 · 실패 시 `<video>` 프레임)로 기기 최대 해상도를 받는다. 프리뷰와 촬영본의 비율 · EXIF 방향이 달라도 `resolveCaptureCorners`가 비율 차이를 감지해 실제 촬영본에서 다시 검출(최대 변 1024px)하거나 `mapPreviewCornersToCapture`로 역변환하고, 그래도 안 되면 `insetCorners(0.04)`로 안전하게 크롭한다. 결과 품질 손해 없이 프리뷰 비용만 1/9로 줄인 선택이다.

**Q2. 왜 손가락 지우기를 모달 토글(옵션)이 아니라 `H⁻¹` 역투영으로 작업 원본에 영구 반영하는가?**
손가락 지우기는 LaMa 추론으로 장당 수 초~수십 초가 걸린다. 모달에서 `지우기`를 눌러 지운 뒤 모서리를 안쪽 · 바깥으로 다시 맞추거나 기울기 보정을 껐다 켤 때마다 원본에서 다시 계산하면, **지웠던 손가락이 되살아나고 LaMa를 또 돌려야 한다**. 그래서 인페인팅 결과 중 **지운 영역(팽창 마스크)만** `destToSource`의 역행렬 `H⁻¹`로 작업용 원본(`workingSourceRef`)에 덮어쓴다. 지운 영역 밖 · 배경은 원본 그대로다. 그러면 이후 기하를 어떻게 바꿔도 작업용 원본에서 다시 계산하기만 하면 되고(재추론 0회), `모서리 다시 맞추기` 화면도 지워진 작업용 원본을 보여 준다. 최초 `originalFile`은 건드리지 않으므로 `원본 되돌리기`를 누르면 손가락까지 그대로 돌아온다.
예외는 두 가지다. ① **UVDoc 곡면 펴기**는 비선형 변환이라 역행렬이 없다(`geomMappingRef = null`). ② **`baseFile`로 연 상태**는 저장된 보정본과 원본 사이의 호모그래피가 없다. 이 두 경우에서 지운 뒤 기하를 바꾸면 `confirmResetInpaintForOriginal`로 "지운 손가락이 다시 나타난다"는 확인을 먼저 받는다.

**Q3. 왜 `DocAligner` 단독 유지인가? 범용 에지 검출 폴백을 모델로 두지 않은 이유는?**
카메라 실시간 감지(150ms · 320px)와 보정 모서리 검출은 **문서 사각형의 4모서리**만 필요하다. DocAligner lcnet100은 4.8MB로 가볍고 `[tl, tr, br, bl]` heatmap을 직접 주며, 저조도 보정과 0.2 임계값 · Otsu · 무게중심 후처리로 실제 문서 사진에서 동작한다. 범용 에지 검출 모델(Canny · HED · DexiNed 등)을 하나 더 두면 추가 다운로드 · 추론 비용(매 프레임) · 바깥 배경의 강한 직선(책상 모서리 · 타일 줄눈)에 대한 오탐 · 별도 후처리(직선 검출 · 사각형 탐색)가 필요해지는데, 그 이득이 4모서리 정확도에서 DocAligner를 넘지 못한다고 판단해 채택하지 않았다.
그래도 **세션이 준비되지 않았거나 추론이 실패 · 미검출일 때**는 0KB `detectDocumentCorners`(중성 픽셀 Otsu 두 전략 + 신뢰도 0.35)가 폴백으로 남아 있다. 이것은 별도 모델이 아니라 수 KB TS 휴리스틱이며, `detectDocumentCornersSmart`가 "DocAligner 우선 → 준비 안 됨/실패 시 0KB" 순으로 부른다. OpenCV.js · `@aiif/docscan` 패키지 · 선 편차 기반 곡면 보정은 도입하지 않았다(후자는 로드맵 후보).

**Q4. 왜 `4점 크롭 → UVDoc`이 아니라 `UVDoc → 4점 크롭`인가?**
4점 원근 보정을 먼저 하면 페이지가 이미 A4로 눌린 상태에서 UVDoc이 다시 기하를 왜곡해 과교정 · 좌우 잘림이 생긴다. 그래서 UVDoc에는 **원본을 그대로**(`normalizeA4: false`) 넣고, 펴진 캔버스에서 4모서리를 검출해 `warpPerspective`로 A4 크롭 · 정규화한다(이중 A4 정규화 · 이중 리샘플 방지). 검출에 실패하면 배경을 억지로 자르지 않고 `FULL_FRAME_CORNERS`로 펴진 프레임 전체를 A4로 만든다. UVDoc만 켜고 기울기 보정을 끄면 `normalizeA4: true`로 펴진 결과만 A4 정규화한다.

**Q5. 왜 `baseFile` 1층 캐시가 필요한가?**
모달을 다시 열었을 때 `file`(최종본)만 있으면 필터 · 그림자를 풀거나 바꾸려 할 때 기하 · LaMa · UVDoc을 다시 계산해야 한다. `baseFile`(필터 · 그림자 전 컬러본)과 `lastScanOptions`를 함께 저장하면 ① 모달을 열자마자 `baseFile` + 타일 최종본으로 이전 화면을 복원하고, ② 필터 · 그림자만 바뀌면 `baseFile`에 `applyScanFilter`만 다시 입히며(재추론 0회), ③ 기하 옵션이 바뀔 때만 `originalFile`에서 다시 계산한다. 큐 저장(`replaceFile`)도 같은 `baseFile` + 스냅샷을 남겨 일괄 보정 뒤 모달을 열어도 재추론이 없다.

**Q6. 왜 0KB 폴백이 많은가?**
무료 · 온디바이스 · 앱이 멈추지 않는 것을 최우선으로 두었기 때문이다. 모델 다운로드 · SHA-256 검증 · 오프라인 · Worker 미지원 · 저사양 추론 오류 등 어느 지점에서 실패해도: 모서리 감지 → `detectDocumentCorners`, 손가락 복원 → `inpaintMask`, AI 실행 → 메인 스레드 `*Legacy`(같은 `onnxMath.ts`). UVDoc만 대체 연산이 없어 오류를 화면에 표시하고 토글을 유지한다. 폴백 결과는 품질이 낮을 수 있지만, 실패한 상태로 작업을 계속 이어 갈 수 있다.

**Q7. 왜 보정 파이프라인 전체를 Worker로 옮기지 않았나?**
`docScan.ts` · `fingerMask.ts` · `inpaintProjection.ts`가 `HTMLCanvasElement` · `ImageData` · `document.createElement('canvas')`에 의존해 Worker로 옮기려면 OffscreenCanvas · 전용 ImageData 구현으로 대규모 이식이 필요하다. 반면 실측상 "페이지 응답 없음"의 원인은 **세션 컴파일(30MB+ 모델)과 WASM 단일 스레드 추론(LaMa 1장 13~17초 · UVDoc ~1초)** 이었고, Canvas 연산은 수백 ms 수준이었다. 그래서 DOM 의존이 없는 순수 픽셀 연산(`onnxMath.ts`)만 Worker로 옮기고 메인 스레드 폴백과 공유한다. 남은 메인 스레드 구간은 4.9 절에 그대로 적어 두었다.

**Q8. 인터넷이 없어도 어디까지 동작하나?**
한 번 모델 3종을 받아 Cache API에 저장한 뒤에는 스캔 · 보정(기울기 · 손가락 · 그림자 · 필터)이 오프라인에서 동작한다. 단 `onnxruntime-web` JS 청크와 jsDelivr `.wasm`은 Cache API가 아니라 브라우저 HTTP 캐시에 의존하므로, 브라우저 캐시가 비어 있으면 오프라인에서 Worker 경로가 시작되지 않고 0KB 폴백(모서리 · 손가락 `inpaintMask`) 또는 UVDoc 오류로 내려간다. 텍스트 인식(Google Vision)과 첫 모델 다운로드는 인터넷이 필요하다. 서비스 워커 · PWA 오프라인 캐시는 아직 없다(PWA는 미구현 요구사항).

**Q9. Worker가 없는 환경(또는 Worker 오류 · 타임아웃)에서는?**
`onnxWorkerClient`가 `OnnxWorkerFallbackError`를 던지고, `lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts`의 공개 함수(`load*Session`, `inpaintWithLama`, `dewarpWithUvdoc`, `detectCornersWithDocAligner`)가 메인 스레드 `*Legacy` 구현으로 조용히 폴백한다. 같은 `onnxMath.ts` · 같은 상수 · 같은 모델 URL · 같은 Cache API를 쓰므로 결과는 픽셀 단위로 같고, 메인 스레드 경로에서는 `runOrtExclusive`로 `session.run()`을 직렬화한다. 다만 UI가 추론 동안 멈출 수 있다.

**Q10. 보정 옵션을 바꾸면 왜 곧바로(60ms 뒤) 결과가 바뀌나?**
모달은 `geomKey` · `filterKey`가 바뀔 때만 60ms 디바운스 후 `runPipeline`을 실행한다. 필터 · 그림자 변경은 `geomCanvasRef`(기하 + 손가락 결과)에 `applyScanFilter`만 다시 입히므로 즉시 반영된다. 기하 변경은 UVDoc · DocAligner 캐시가 있으면 그 캐시로, 없으면 작업용 원본에서 다시 계산한다. 옵션 변경 없이 모서리 조정에서 돌아온 경우에는 기존 `currentCanvasRef`를 그대로 다시 표시한다.

### 5.10 예정 · 미구현 (현재 코드에 없음) — 추측과 구현의 구분

아래 항목은 [`.docs/architecture.md`](architecture.md)의 설계 문서 또는 로드맵에만 있으며 **이 매뉴얼의 기준 커밋 `e58d585` 코드에는 구현되어 있지 않다.** 문서를 읽을 때 "구현됨"으로 오해하지 않도록 명시한다.

| 항목 | 상태 | 비고 |
| --- | --- | --- |
| Google OAuth 로그인 · Google Drive `drive.appdata` 동기화(선택적 PIN E2EE) | **예정** | 백엔드는 스타터 데모 세션(`domain/auth`) 골격만 있다. 스캔 엔진은 로그인을 쓰지 않는다 |
| 서버 회원 · 작업 메타 · `PROCESSING_LOGS` 저장 | **예정** | 서버 DB · API 스켈레톤만 있음. 스캔 이미지는 서버로 보내지 않는다 |
| Oracle Cloud Always Free + Podman Compose + Caddy 배포, GitHub Actions → GHCR CI/CD | **예정** | `.github/workflows` · `Dockerfile` · `compose.yaml` · `Caddyfile` 미생성 |
| PWA · 서비스 워커 오프라인 캐시 | **미구현** | 요구사항 `FR-040` |
| Word ↔ PDF 변환 | **미구현(1차 MVP 제외)** | `FR-004` |
| MediaPipe Hand Landmarker 손 감지 | **미검토 후보 · 코드 없음** | 현재 손가락 자동 마스크는 0KB `detectEdgeSkinMask` 하나뿐 |
| 선 편차 기반 곡면 보정(경량 OpenCV.js 등) | **후보 · 코드 없음** | 현재 곡면 보정은 UVDoc 단독 |
| `@aiif/docscan` 패키지 · OpenCV.js | **미도입** | 모서리 감지는 DocAligner + 0KB TS |
| IndexedDB 기반 저장 | **없음** | 작업물 · 옵션 모두 RAM 전용 |
| LLM OCR 보조 | **미구현** | 요구사항 `FR-020` |
| 광고 · 월 구독 수익화 | **보류** | 무료 공개 유지 |

---

### 관련 문서

- [`.docs/architecture.md`](architecture.md) — 전체 아키텍처 · ADR-001 ~ ADR-017 · 배포 · 설정
- [`README.md`](../README.md) — 사용자 가이드(사용 방법 · FAQ · 스크린샷)
- [`.docs/requirements/WORKFLOW-001.md`](requirements/WORKFLOW-001.md) — 5단계 화면과 동작 명세
- [`.docs/requirements/README.md`](requirements/README.md) — 기능(FR) · 비기능(NFR) 요구사항 목록
