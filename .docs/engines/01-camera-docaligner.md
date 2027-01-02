# 01. 카메라 문서 인식 & 자동 촬영 — `DocAligner` ONNX · `CornerSmoother` · `cameraScan`

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **다음 편**: [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md)
>
> 이 문서는 `pdf-ocr-studio`의 **카메라 촬영(2단계 파일 첨부 → 카메라 스캔)** 구간을 실제 코드 기준으로 정리한다. 세부 상수 · 시퀀스 · 트레이드오프 · FAQ 는 이 문서가 기준이다.

- **기준**: `origin/main` 커밋 `1fce941`(2027-01-02 단일 `<video>` 직접 캡처 · 화질 3단계)의 `frontend/src` 코드. 파일명 · 함수명 · 상수 · 수치는 해당 소스에서 직접 확인했다.
- **다루는 파일**: `components/workflow/ScanCameraModal.tsx`, `utils/docAligner.ts`, `utils/cornerSmoother.ts`, `utils/cameraScan.ts`, `utils/onnxMath.ts`(DocAligner 부분), `workers/onnxWorker.ts`(`handleDocAlignerRun`), `components/workflow/UploadStep.tsx`(촬영본 처리), `components/workflow/ModelProgressBar.tsx`.
- **표기 원칙**: **"구현됨"** = 코드에 있는 동작. 설계 문서에만 있는 항목은 허브의 [예정 · 미구현](../scan-engine-manual.md#5-예정--미구현-현재-코드에-없음) 절에 모아 두었다.
- 설계 배경 전체는 [`../architecture.md`](../architecture.md)(특히 ADR-013 ~ ADR-017), 사용 방법은 [`../../README.md`](../../README.md)를 본다.

---

## 1. 30초 요약

> **단일 고해상도 `<video>` 스트림(화질 3단계: `1080p` / `2K`(기본) / `4K`)을 `getUserMedia`의 `ideal` 제약으로 처음부터 열어 150ms · 최대 320px 프레임을 `DocAligner`(ONNX 4.8MB)로 검출하고, EMA 0.4 스무딩 → `2,000ms` 안정 시 자동 촬영(기본 OFF)한다. 셔터 순간에는 `ImageCapture.takePhoto()` 없이 그 `<video>` 현재 프레임을 `videoWidth × videoHeight` 원본 해상도 그대로 JPEG 0.95로 캡처해 4점 원근 크롭(A4 2400px, JPEG 0.92)으로 타일의 `originalFile`(사각 컬러 스캔본)로 붙인다. 프리뷰와 촬영본이 같은 프레임이라 화각 · 비율이 구조적으로 100% 일치한다(WYSIWYG). 카메라가 열려 있는 동안에는 보정 큐를 돌리지 않고, 모달을 닫을 때 촬영본을 `defaultOptions`로 한꺼번에 `enqueueBatch`한다.**

| 단계 | 핵심 | 코드 |
| --- | --- | --- |
| 프리뷰 · 스트림 | `getUserMedia` 화질 3단계(`standard` 1920×1080 · `high` 2560×1440(기본) · `max` 3840×2160, 모두 `ideal`) · `facingMode: { ideal: 'environment' }` · `OverconstrainedError` → `{ facingMode: 'environment' }` 폴백 | `ScanCameraModal.tsx`, `cameraQuality.ts` |
| 화질 UI · 저장 | 모달 상단 화질 칩 `1080p` / `2K` / `4K` + 실제 열린 해상도 배지(`videoWidth×videoHeight`) · `localStorage` 키 `pdf-ocr-studio:camera-quality` · 전환 시 이전 트랙 `stop()` → 새 제약으로 재시작 | `ScanCameraModal.tsx`, `cameraQuality.ts` |
| 실시간 검출 | `150ms` 주기 · `320px` 프레임 · `DocAligner` 256×256 BGR → heatmap `[1,4,128,128]`(`[tl, tr, br, bl]`) | `ScanCameraModal.tsx`, `docAligner.ts`, `onnxMath.ts` |
| 저조도 보정 | 평균 `< 110` → 감마 `0.5~0.7` + 2%/98% 스트레치, 실패 시 `< 150` 이면 1회 재시도 | `onnxMath.ts`, `handleDocAlignerRun` |
| 스무딩 · 자동 촬영 | EMA `0.4` · 신뢰도 `0.5` · 안정 이동 `0.02` · `2,000ms` 유지 · `1,500ms` 쿨다운 · 재장전 이동 `0.06` | `cornerSmoother.ts` |
| 촬영 | `<video>` 현재 프레임을 `videoWidth × videoHeight` 그대로 Canvas에 복사 → `toBlob('image/jpeg', 0.95)` ( `ImageCapture.takePhoto()` 제거) | `ScanCameraModal.tsx` |
| 촬영본 정합 | 동일 프레임이라 비율 · 방향 같음 → 프리뷰 모서리 그대로(`cornerSource: 'preview'`, 재검출 0회, 오차 0px) → `warpPerspective` A4 2400px JPEG 0.92. `cameraScan.ts`의 비율 역변환(`mapped`) · 회전 매칭 · 재검출은 비율 · 방향이 다른 촬영본을 위한 방어 폴백으로 유지 | `cameraScan.ts`, `UploadStep.tsx` |
| 연속 촬영 | 촬영 순서대로 직렬 크롭 · 타일 추가 → 카메라 닫을 때 `flushPendingScanCaptures()` → `enqueueBatch` | `UploadStep.tsx` |

---

## 2. 촬영 전체 흐름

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
  CAM->>CAM: getUserMedia 화질 3단계 ideal(기본 2K 2560×1440), facingMode ideal environment
  CAM->>CAM: 실제 열린 videoWidth×videoHeight 를 해상도 배지로 표시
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
  CAM->>CAM: video 프레임을 videoWidth×videoHeight 그대로 Canvas 복사 → toBlob JPEG 0.95 (takePhoto 없음)
  CAM-->>UP: onCaptured(file, corners, previewAspect) — 촬영 순서대로 직렬 처리
  UP->>CS: cropCameraCaptureToA4(file, corners, { previewAspect })
  CS->>CS: decodeToCanvas (EXIF from-image) → resolveCaptureCorners → warpPerspective 2400px → JPEG 0.92
  CS-->>UP: 사각 컬러 스캔본 (실패 시 촬영 원본 그대로)
  UP->>UP: attachFiles([scanFile]) → markCroppedSource(id) → pendingScanIdsRef 에 적립
  U->>CAM: 완료 / 닫기 / Esc
  CAM-->>UP: onClose → flushPendingScanCaptures
  UP->>Q: enqueueBatch(바둑판 순서, defaultOptions)
```

---

## 3. 단일 `<video>` 스트림(화질 3단계) — 프리뷰 = 촬영

| 구분 | 프리뷰 · 실시간 검출 | 실제 촬영 |
| --- | --- | --- |
| 요청 | `getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false })` (기본 2K • `cameraQuality.ts` `buildCameraConstraints`) | 같은 `<video>` 스트림의 현재 프레임을 `videoWidth × videoHeight` 그대로 Canvas에 복사 → `toBlob('image/jpeg', 0.95)` • `takePhoto()` 호출 0회 |
| 화질 선택 | `standard` 1080p(1920×1080) · `high` 2K(2560×1440, 기본) · `max` 4K(3840×2160) — 모두 `ideal`만 사용하고 화질 칩으로 즉시 스트림을 재시작 | `localStorage` 키 `pdf-ocr-studio:camera-quality` 에 기기별로 저장 |
| 해상도 표시 | 실제 열린 `videoWidth × videoHeight` 를 모달 상단 배지로 표시(예: `1440×2560`) | - |
| 용도 | 150ms 주기 감지(`DETECT_INTERVAL_MS = 150`) · 최대 변 320px(`DETECTION_MAX_SIDE = 320`) — `DocAligner`가 내부에서 256×256으로 줄이므로 스트림을 2K · 4K로 열어도 감지 속도는 같다 | 4점 원근 크롭(A4 2400px)의 입력 |
| 코드 | `ScanCameraModal.tsx` · `cameraQuality.ts` · `DETECT_INTERVAL_MS` · `DETECTION_MAX_SIDE` | `captureVideoFrame`, `performCapture` · 촬영 순간 `previewAspect` 전달 |

- `OverconstrainedError` · `ConstraintNotSatisfiedError` · `TypeError` 가 나면 `{ facingMode: 'environment' }` 최소 제약으로 한 번 더 시도해 카메라 오픈 자체가 실패하지 않게 한다.
- 화질 칩을 바꾸면 `quality` 상태가 바뀌고 effect 정리가 이전 트랙을 `stop()` 한 뒤 새 제약으로 `getUserMedia` 를 연다(셔터 순간 `applyConstraints()` 해상도 전환은 깜빡임 · 화각 점프 위험으로 쓰지 않는다).
- 루프는 `runDetectionFrame()`이 **끝난 뒤** `Math.max(0, 150 - elapsed)` 만큼 기다려 다음 프레임을 찍는다(겹침 방지).
- 카메라를 열면 `loadDocAlignerSession`이 백그라운드로 시작된다. 모달을 닫아도 다운로드는 이어지고, 다음에 열 때는 모듈 캐시(RAM 세션 미러 · Cache API)에서 즉시 재사용한다.
- 자동 촬영 토글(`autoCapture`)은 **기본 OFF**, 메모리 상태(store에 저장 안 함)다.
- 카메라 권한 오류 · 비보안 컨텍스트(HTTPS 아님)는 `describeCameraError`로 구분해 안내 화면을 띄운다.

---

## 4. `DocAligner` 검출 · 저조도 전처리

### 4.1 입출력 규격

`utils/onnxMath.ts`, `utils/docAligner.ts` 기준:

- 입력 `[1, 3, 256, 256]` float32 NCHW, **BGR 0..1**. cv2 `INTER_LINEAR`와 같은 하프픽셀 중심 매핑으로 **스트레치** 리사이즈(레터박스 없음). (`DOCALIGNER_INPUT_SIZE = 256`)
- 출력 `heatmap [1, 4, 128, 128]` — 채널 순서 `[tl, tr, br, bl]`. (`DOCALIGNER_HEATMAP_SIZE = 128`)
- 후처리: 채널별 `DOCALIGNER_HEATMAP_THRESHOLD = 0.2` 미만은 0 → 8비트 → Otsu 이진화 → 최대 면적 8-연결 요소 무게중심 → 정규화 좌표 `((cx + 0.5) / 128, (cy + 0.5) / 128)`. 모서리 신뢰도 = 채널 peak, 전체 신뢰도 = 4모서리 peak의 최솟값.

### 4.2 저조도 전처리

*추론 입력 버퍼에만* 적용하고 촬영 사진 · 원본 픽셀은 건드리지 않는다:

| 상수 | 값 | 의미 |
| --- | --- | --- |
| `DOCALIGNER_LOWLIGHT_MEAN_THRESHOLD` | `110` | 256×256 입력의 평균 휘도가 이 값 **미만**이면 저조도로 보고 보정 적용 |
| `DOCALIGNER_LOWLIGHT_FALLBACK_MEAN_THRESHOLD` | `150` | 1차 추론이 null이고 아직 보정 전일 때, 평균이 이 값 미만이면 **1회만** 보정본으로 재시도 |
| `DOCALIGNER_LOWLIGHT_GAMMA_MIN` / `MAX` | `0.5` / `0.7` | `lowLightGammaForMean(mean)` = `t = clamp((mean - 20) / 90, 0, 1)` 선형 보간(어두울수록 밝게) |
| `DOCALIGNER_LOWLIGHT_STRETCH_LOW_PCT` / `HIGH_PCT` | `2` / `98` | 휘도 2% · 98% 퍼센타일 스트레치(채널 비율 유지) |
| `DOCALIGNER_LOWLIGHT_MIN_RANGE` | `0.08` | 스트레치 구간이 이보다 좁으면 이 폭으로 벌려 노이즈 폭주 방지 |

- 보정 함수 `analyzeDocAlignerLuminance(input)` → `boostDocAlignerLowLight(input, stats)`(1024단계 LUT로 감마 적용, 제자리 변환).
- `allowLowLightRetry`는 옵션 기본값 **`true`**(`options?.allowLowLightRetry !== false`) — 실시간 프리뷰 · 정지 촬영 재검출(`cameraScan.ts` → `detectDocumentCornersSmart`) · 모달 `자동 인식` 모두 같은 기준을 쓴다.

### 4.3 0KB 폴백 감지 — 밝은 종이 마스크 → 범용 에지 · 사각형 2차 폴백

세션이 없거나 추론이 오류 · 미검출이면 0KB `detectDocumentCorners(imageData)`로 폴백한다(`maxDimension` 320, `minConfidence` 0.35).

1. **1차 — 밝은 종이 마스크**: 중성(저채도 · 비피부톤) 픽셀의 Otsu(A)와 국소 배경 나눗셈 후 Otsu(B) 두 전략 중 신뢰도가 높은 사각형을 고른다. 밝은 종이 문서는 여기서 끝나므로 기존 결과 · 비용 그대로다(신뢰도 0.55 이상이면 2차를 아예 돌리지 않는다).
2. **2차 — 범용 에지 · 사각형(`utils/edgeQuadDetector.ts`, 순수 TS · 0KB)**: 1차 결과가 없거나 신뢰도 0.55 미만일 때만 실행한다. 색 · 밝기 · 채도 가정 없이 에지만으로 **어두운 모니터 · 태블릿 화면, 진한 유색 상자, 액자, 간판, 어두운 명함** 같은 종이가 아닌 사각형을 찾는다.
   - 처리: 320px 이하 RGB 박스 다운샘플 → 채널별 3×3 이항 블러 → **R·G·B 각각 Sobel 중 가장 강한 채널의 그래디언트**(휘도가 같고 색만 다른 경계도 잡음) → NMS → Otsu 적응 임계값 → Hough 직선(θ 1°) → **PCA 재적합**(부화소 정밀도) → 상위 직선 14개 중 4개 조합(`C(14,4)=1001`)으로 사각형 후보.
   - 오탐 방어: 면적 8~90% · 볼록 · 4내각 40~140° · 변 길이 균형(가장 긴/짧은 변 ≤ 10배, 마주 보는 변 ≤ 3배) · **4변 에지 지지율**(변별 ≥ 0.55 · 평균 ≥ 0.68, 변의 법선과 정렬된 그래디언트만) · **안팎 색 대비 ≥ 8**(타일 격자 같은 허수 사각형 배제).
   - 합성 9종 양성(종이 · 어두운 화면 · 빨강/파랑/초록 상자 · 나무 액자 · 어두운 명함 · 원근 사각형 2종)에서 오차 평균 0.20% 대각선(약 0.7px@320) · 신뢰도 0.98, 음성 4종에서 신규 오탐 0. 브라우저 실측 평균 13.6ms · 최대 27ms(150ms 주기 안).
`detectDocumentCornersSmart`가 "DocAligner 우선 → 준비 안 됨/오류/미검출 시 0KB(종이 마스크 → 에지 사각형)" 순으로 부르고, 실시간 프리뷰(`ScanCameraModal`)도 DocAligner 미검출 시 같은 0KB 경로로 내려온다.

### 4.4 모델·Worker 프로토콜에서의 `DocAligner`

- **모델**: `docaligner` — `docaligner-lcnet100.onnx` · 4,767,987 B · SHA-256 앞 8자 `f4117b78` · Apache-2.0 · Hugging Face `kittypdf/DocAligner-ONNX` 커밋 `b5bcc39f…` 고정 URL.
- **요청/응답** (`OnnxWorkerRequest` · `OnnxWorkerResponse`, 상세 프로토콜 표는 [04편](04-onnx-worker-cache.md#4-프로토콜--타임아웃-표)):

| 요청 | 페이로드 | Transferable | 응답 value | 클라이언트 타임아웃 |
| --- | --- | --- | --- | --- |
| `load` | `{ model: 'docaligner' }` | — | `WorkerLoadResult { model, provider, cacheHit }` | `LOAD_TIMEOUT_MS` = 15분 |
| `run-docaligner` | `{ width, height, rgba, allowLowLightRetry }` | `[rgba]` | `WorkerDocAlignerRunResult { result: DocAlignerWorkerDetection \| null }` | `DOCALIGNER_RUN_TIMEOUT_MS` = 2분 |

- **`handleDocAlignerRun`** (Worker): `preprocessDocAlignerPixels`(256×256 BGR) → `analyzeDocAlignerLuminance` → 평균 `< 110` 이면 `boostDocAlignerLowLight` → `session.run` → `postprocessDocAlignerHeatmap` → 1차 `null` + 미보정 + 평균 `< 150` + `allowLowLightRetry`면 보정본으로 **1회만** 재시도 → 결과 좌표 + `frameLuminance` · `lowLightBoosted` · `provider`.
- **메인 스레드 폴백**: Worker가 없거나 실패하면 `docAligner.ts`의 `*Legacy` 구현이 같은 `onnxMath.ts`로 실행된다(같은 결과). `run-*` 요청은 내부적으로 `ensureSession(..., false)`를 불러 세션만 확보한다.
- 첫 다운로드 · 캐시 히트 진행 문구는 `스캔 가이드 준비 중…`(`THING_LABEL.docaligner = '스캔 가이드'`)이며, 매 프레임 추론은 배너 없이 오버레이만 그린다(표는 [04편](04-onnx-worker-cache.md#9-첫-다운로드-vs-캐시-히트-상태-배너)).

---

## 5. EMA 코너 스무딩 & 자동 촬영 `2,000ms` 게이트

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
- `ScanCameraModal.tsx`의 같은 값 상수: `FRAME_GRID_W = 16` · `FRAME_GRID_H = 12` · `FRAME_CELL_DELTA = 18` · `AUTO_REARM_SHIFT = 0.06` · `AUTO_COOLDOWN_MS = 1500`.
- 수동 셔터도 `performCapture(false)`에서 `smootherRef.current?.markCaptured(performance.now())`를 호출해 같은 쿨다운 · 재장전 게이트를 공유한다.
- 자동 촬영 토글을 켜면 `resetStability()`로 안정 타이머를 0부터 다시 시작한다.

---

## 6. 촬영본 좌표 정합 → `originalFile`(사각 스캔본)

촬영본은 프리뷰와 **같은 `<video>` 프레임**을 그대로 캡처하므로 비율 · 방향이 항상 같아 `UploadStep.processCameraCapture` → `cropCameraCaptureToA4(file, corners, { previewAspect })` 가 `resolveCaptureCorners` 에서 재검출 · 역매핑 없이 **가이드 모서리를 그대로** 쓴다(`cornerSource = 'preview'` · 재검출 0회 · 오차 0px). 아래 매핑 · 재검출 분기는 비율 · 방향이 다른 촬영본(과거 `takePhoto()` 경로 · 외부 파일 등 예외)을 위한 방어 폴백으로 남아 있다(`utils/cameraScan.ts` · 2027-01-02 방법 B).

1. **디코딩** — `decodeToCanvas(file)`: `createImageBitmap(file, { imageOrientation: 'from-image' })`로 EXIF 방향을 픽셀에 먼저 반영(실패 시 `<img>` 폴백).
2. **`resolveCaptureCorners(source, previewCorners, { previewAspect, previewGrid })`** — 반환 `{ corners, cornerSource, reliable }`
   - **비율 · 방향이 같고(`!aspectMismatch && !orientationMismatch`) 프리뷰 모서리가 유효하면** AI 세션이 준비돼 있어도 재검출하지 않고 `previewCorners` 를 그대로 신뢰한다 → `cornerSource = 'preview'`. (셔터 순간 흔들림 · 초점 변화로 가이드와 다른 모서리가 나오는 어긋남 방지)
   - **비율이나 방향이 다르더라도 프리뷰 모서리가 유효하면 촬영본에서 재검출하지 않는다 — WYSIWYG 역매핑이 최우선**이다 → `cornerSource = 'mapped'`. 화면에 안 보이던 옆 페이지까지 넓은 `takePhoto()` 사진 전체에서 검출해 삼키는 것(#31624: 프리뷰엔 오른쪽 악보만 보였는데 결과가 양쪽 펼침으로 잘리던 버그)을 원천 차단한다.
     - **비율만 다르면(같은 방향)** `mapPreviewCornersToCapture(corners, previewAspect, captureAspect)` — 카메라 스트림이 정지 사진을 꽉 채워 잘라낸 cover 화면이라고 보고 좁은 축을 가운데로 모아 스케일 `k`로 역변환한다.
     - **90° 방향이 다르면** `matchCaptureRotation(source, previewAspect, previewGrid)` 가 프리뷰 프레임의 16×12 휘도 그리드(`previewGrid`, `ScanCameraModal` 이 촬영 순간 `computeFrameGrid` 결과를 넘김 · 없으면 `<video>` 프레임에서 같은 형식으로 계산)와 촬영본을 90° CW/90° CCW 로 회전한 뒤의 cover 영역 그리드(`sampleAlignedCoverGrid` · 4×4 슈퍼샘플)를 제로평균 정규화 상관계수로 비교해 회전 방향을 확정한다(최적 상관 < `0.5` 이거나 차선과 차이 < `0.12` 면 확정하지 않음). 확정되면 `mapPreviewCornersToCapture(..., rotationDeg)` 로 역변환(90°: `(u,v)=(y′,1−x′)` · 270°: `(u,v)=(1−y′,x′)`), 확정할 수 없으면 `cornerSource = 'unresolved'`, `reliable: false` → `cropCameraCaptureToA4Detailed` 가 `null` 을 반환해 `UploadStep` 이 **촬영 원본을 그대로 타일로** 넣는다.
   - **프리뷰 모서리가 없거나 퇴화됐을 때만** 최대 변 `REDETECT_MAX_SIDE = 1024`로 축소한 캔버스에서 `detectDocumentCornersSmart` 재검출(에지 · 사각형 2차 폴백 포함) → 성공하면 `cornerSource = 'redetected'`. 재검출도 실패하면 예전처럼 `insetCorners(0.04)`로 억지 크롭하지 않고 `cornerSource = 'unresolved'`, `reliable: false` 로 돌려준다.
   - 유효성: `isValidCorners`(면적 ≥ `MIN_PLAUSIBLE_AREA = 0.02`, 최종 크롭은 0.005).
3. **크롭** — `warpPerspective(source, resolved.corners, CAMERA_SCAN_MAX_SIDE = 2400)` → 표준 A4 full-bleed(세로 1697×2400 · 가로 2400×1697) → `toBlob('image/jpeg', CAMERA_SCAN_JPEG_QUALITY = 0.92)` → 파일명 `camera-scan-<timestamp>.jpg` (크롭 실패 시 촬영 원본을 그대로 사용).
4. **타일 등록** — `attachFiles([scanFile])` 후 크롭이 성공했으면 `markCroppedSource(id)`로 `WorkflowFile.croppedSource = true`를 붙인다.
   - `WorkflowFile.originalFile`은 **아직 없다.** `originalFile`은 첫 `replaceFile`(첫 보정) 시점에 `target.originalFile ?? target.file`(= 이 사각 스캔본)으로 스냅샷된다. 즉 카메라 촬영본은 **촬영 순간의 사각 컬러 스캔본이 최초 원본**이 된다.
   - 테두리를 못 잡은 촬영(`cornersDetected = false`)만 전체 프레임이 원본이 된다.

---

## 7. 연속 촬영 → 모달 닫을 때 일괄 보정

- 촬영 → 크롭 → 타일 추가는 `captureProcessingRef` promise 체인으로 **촬영 순서대로 직렬** 처리한다(`handleCameraCaptured`).
- 카메라가 열려 있는 동안(`cameraOpenRef.current === true`)에는 추가된 타일 id를 `pendingScanIdsRef`에 쌓아 두기만 한다. 카메라의 150ms 감지 루프가 같은 ORT 런타임 · 메인 스레드를 쓰기 때문에, 열려 있는 동안 무거운 일괄 보정(UVDoc · LaMa · DocAligner 재추론)을 시작하면 프리뷰가 멈추기 때문이다.
- 모달을 닫으면(`handleCameraClose` = 완료 · 닫기 · Esc · 파일 선택 전환) `flushPendingScanCaptures()`가 바둑판 순서대로 `enqueueBatch(targets, defaultOptions)`를 호출한다. 실제 보정 파이프라인은 [02편](02-uvdoc-dewarp.md), 일괄 큐와 모달의 차이는 [02편 3절](02-uvdoc-dewarp.md#3-일괄-큐-vs-개별-보정-모달)을 본다.
- 파일 첨부(`attachFiles`)로 추가한 이미지는 자동 보정하지 않고 원본 그대로 둔다(사용자가 `보정`을 누를 때만 파이프라인 실행).

---

## 8. 카메라 관련 진행 표시

| 화면 | 첫 다운로드(캐시 미스) | 캐시 히트(네트워크 0 · 세션 컴파일만) | 추론 |
| --- | --- | --- | --- |
| 카메라 `DocAligner` | 모달 안 `ModelProgressBar` · `스캔 가이드 준비 중…` + `다음부턴 훨씬 빨라요` · % | 같은 라벨에 indeterminate 바(`initializing`이면 % 없음) | 매 프레임 추론은 배너 없이 오버레이만 |

- 진행률은 `ModelProgressBar`가 `phase`별로 확정(indeterminate) · 퍼센트 표시를 바꾼다: `showPercent = phase !== 'checking' && phase !== 'initializing' && phase !== 'running'`. 화면에는 용량(MB)을 쓰지 않는다(`formatModelMegabytes`는 내부 계산용).
- 모델 다운로드 · 캐시 · 진행 문구의 공통 규칙은 [04편](04-onnx-worker-cache.md)의 9절을 본다.

---

## 9. 트레이드오프 한눈에

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| 카메라 스트림 · 화질 | 단일 `<video>` 스트림을 화질 3단계(`1080p` / `2K`(기본) / `4K`, `ideal`)로 열고 셔터 순간 같은 프레임을 원본 해상도 그대로 캡처 · `localStorage` 저장 · `OverconstrainedError` 폴백 | 1080p 대비 2K · 4K는 CPU · 메모리 · 배터리 사용이 크므로 기기 성능에 따라 사용자가 고른다(기본 2K) · 화질 전환 때 스트림을 재시작해 잠깐 `카메라를 준비하는 중…` 이 보인다 | `ScanCameraModal.tsx`, `cameraQuality.ts` |
| 프리뷰 검출 | DocAligner 우선 + 0KB 폴백(밝은 종이 마스크 → 범용 에지 사각형 2차 폴백), 150ms · 320px | 150ms 주기라 매우 빠른 이동에는 약함. 세션 준비 전 · 오프라인 · AI 미검출 프레임에서는 0KB 감지(평균 14ms · 최대 27ms) | `docAligner.ts`, `docScan.ts`, `edgeQuadDetector.ts` |
| 자동 촬영 | 2초 연속 안정 + 1.5초 쿨다운 + 화면 변화(모서리 · 프레임 그리드) 재장전 | 손이 흔들리면 게이지가 0으로 리셋. 자동 촬영 기본 OFF | `cornerSmoother.ts`, `ScanCameraModal.tsx` |

---

## 10. FAQ

**Q1. 왜 `takePhoto()` 대신 단일 `<video>` 스트림 직접 캡처이고, 화질이 3단계인가?**
`ImageCapture.takePhoto()` 는 `<video>` 프리뷰(EIS 동영상 모드의 줌인 · 잘린 화각)와 화각 · 비율이 달라, 실기기에서 초록 가이드보다 사방으로 10~15% 넓게(책상 · 옆 페이지까지) 찍히는 문제가 있었다. 프리뷰와 촬영본을 같은 프레임으로 만들면 이런 어긋남이 구조적으로 사라진다(WYSIWYG 100%). 실시간 검출은 150ms마다 최대 320px로 줄여 `DocAligner` 256×256에 넣으므로 스트림 해상도가 커도 감지 루프 비용은 거의 같다. 다만 기기별 배터리 · 발열 · 메모리 차이가 있어 `1080p` / `2K`(기본) / `4K` 를 모두 `ideal` 제약으로 두고 그대로 열린 해상도를 배지로 보여 준다. 지원하지 않는 해상도는 브라우저가 가능한 최고치로 협상하고, `OverconstrainedError` 면 `{ facingMode: 'environment' }` 로 폴백해 카메라 오픈 자체는 실패하지 않는다. `cameraScan.ts` 의 `resolveCaptureCorners` · `mapPreviewCornersToCapture` · `matchCaptureRotation` 은 비율 · 방향이 다른 촬영본을 위한 방어 폴백으로 남아 있다.

**Q3. 왜 `DocAligner` 단독 유지인가? 범용 에지 검출 폴백을 모델로 두지 않은 이유는?**
카메라 실시간 감지(150ms · 320px)와 보정 모서리 검출은 **문서 사각형의 4모서리**만 필요하다. DocAligner lcnet100은 4.8MB로 가볍고 `[tl, tr, br, bl]` heatmap을 직접 주며, 저조도 보정과 0.2 임계값 · Otsu · 무게중심 후처리로 실제 문서 사진에서 동작한다. 범용 에지 검출 모델(Canny · HED · DexiNed 등)을 하나 더 두면 추가 다운로드 · 추론 비용(매 프레임) · 바깥 배경의 강한 직선(책상 모서리 · 타일 줄눈)에 대한 오탐 · 별도 후처리(직선 검출 · 사각형 탐색)가 필요해지는데, 그 이득이 4모서리 정확도에서 DocAligner를 넘지 못한다고 판단해 채택하지 않았다.
그래도 **세션이 준비되지 않았거나 추론이 실패 · 미검출일 때**는 0KB `detectDocumentCorners`(중성 픽셀 Otsu 두 전략 + 신뢰도 0.35 → 실패/저신뢰 시 `edgeQuadDetector` 범용 에지 · 사각형 2차 폴백)가 폴백으로 남아 있다. 이것은 별도 모델이 아니라 수 KB TS 휴리스틱이며, `detectDocumentCornersSmart`가 "DocAligner 우선 → 준비 안 됨/오류/미검출 시 0KB" 순으로 부른다. OpenCV.js · `@aiif/docscan` 패키지 · 선 편차 기반 곡면 보정은 도입하지 않았다(후자는 로드맵 후보).

---

### 관련 문서

- [허브 — 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md)
- [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md) — 촬영본이 들어가는 보정 파이프라인 순서
- [03. 손가락 · 그림자 지우기](03-lama-inpaint.md)
- [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md) — `run-docaligner` 프로토콜 · 타임아웃 · 진행 배너
- [05. PDF 렌더링 · 조립 & Google Cloud Vision OCR](05-pdf-ocr-pipeline.md)
- [`.docs/architecture.md`](../architecture.md) — ADR-013 ~ ADR-017 · 배포 · 설정
- [`README.md`](../../README.md) — 사용자 가이드
