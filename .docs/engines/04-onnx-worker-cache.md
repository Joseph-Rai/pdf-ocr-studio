# 04. ONNX Runtime Web · Web Worker · Cache API — 실행 런타임과 저장소

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **이전 편**: [03. 손가락 · 그림자 지우기](03-lama-inpaint.md) · **다음 편**: [05. PDF 렌더링 · 조립 & Google Vision OCR](05-pdf-ocr-pipeline.md)
>
> 이 문서는 세 ONNX 모델(`DocAligner` · `UVDoc` · `LaMa`)을 실행하는 **런타임(`onnxruntime-web`) · 전용 Web Worker(`onnxWorker.ts`) · 메시지 RPC(`onnxWorkerClient.ts`) · 모델 다운로드/Cache API(`modelLoader.ts`, `onnxModels.ts`) · 이미지 3층 저장 구조와 저장소 수명**을 실제 코드 기준으로 정리한다.

- **기준**: `origin/main` 커밋 `e58d585`의 `frontend/src` 코드.
- **다루는 파일**: `workers/onnxWorker.ts`, `utils/onnxWorkerClient.ts`, `utils/onnxWorkerProtocol.ts`, `utils/onnxMath.ts`, `utils/onnxModels.ts`, `utils/modelLoader.ts`, `utils/modelProgressCopy.ts`, `utils/ortMutex.ts`, `utils/docAligner.ts` · `uvdoc.ts` · `lamaInpaint.ts`(메인 스레드 폴백 경로), `store/usePdfWorkflowStore.ts`, `components/workflow/ModelProgressBar.tsx`.
- 각 모델의 알고리즘 · 임계값은 [01편](01-camera-docaligner.md) · [02편](02-uvdoc-dewarp.md) · [03편](03-lama-inpaint.md)에 있다.

---

## 1. 30초 요약

> **`onnxruntime-web` 세션 컴파일과 단일 스레드 WASM 추론(LaMa 1장 13~17초)을 메인 스레드에서 돌리면 Chrome "페이지 응답 없음"이 뜨기 때문에, 세 모델의 로드 · 캐시 · 컴파일 · 전처리 · 추론 · 후처리를 전부 전용 ES module Worker로 옮겼다. Worker는 단일 promise 큐로 직렬 실행하고, 메인 스레드는 `Transferable` 버퍼로 픽셀 소유권만 주고받는다. 모델 바이트(약 73.4MB)만 Cache API `pdf-ocr-models-v1`에 캐시하고, 컴파일된 세션 · 작업 이미지 · 옵션 · API 키는 RAM에만 둔다(IndexedDB · sessionStorage 없음).**

---

## 2. 파일 분리

| 파일 | 실행 위치 | 책임 |
| --- | --- | --- |
| `workers/onnxWorker.ts` | Worker | ORT 동적 import · `env.wasm` 설정 · Cache API/다운로드 · SHA-256 · 세션 생성(WebGPU → WASM) · 추론 · 전처리/후처리(`onnxMath.ts` 호출) · 단일 promise 큐 |
| `utils/onnxMath.ts` | Worker **및** 메인 스레드 | DOM · Canvas · ORT 의존 0인 순수 픽셀 연산. Worker와 메인 폴백이 **같은 코드**를 써서 결과가 픽셀 단위로 같다 |
| `utils/onnxWorkerClient.ts` | 메인 | Worker 지연 생성(`new Worker(new URL('../workers/onnxWorker.ts', import.meta.url), { type: 'module', name: 'onnx-worker' })`), `id` 매칭 RPC, 진행률 구독, `AbortSignal` → `cancel`, 타임아웃, `legacy` 폴백 |
| `utils/onnxWorkerProtocol.ts` | 공용 타입 | 요청 · 응답 · 결과 메시지 타입 |
| `utils/onnxModels.ts` | 공용 | 모델 URL · SHA-256 · 크기 · ORT 버전 (`ONNX_ORT_VERSION = '1.31.1'`, `ONNX_ORT_WASM_PATH`) |
| `utils/modelLoader.ts` | 공용 | Cache API + 스트리밍 진행률 + SHA-256 + `AbortSignal` (`DEFAULT_MODEL_CACHE_NAME = 'pdf-ocr-models-v1'`, `PROGRESS_EMIT_INTERVAL_MS = 80`) |
| `utils/lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts` | 메인 | 기존 공개 API 유지. Worker 우선 → `OnnxWorkerFallbackError`면 메인 스레드 폴백. 메인 경로는 `utils/ortMutex.ts` `runOrtExclusive`로 `session.run()`을 전역 직렬화 |

---

## 3. 메시지 흐름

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

---

## 4. 프로토콜 · 타임아웃 표

| 요청 (`OnnxWorkerRequest`) | 페이로드 | Transferable(요청) | 응답 value | 클라이언트 타임아웃 |
| --- | --- | --- | --- | --- |
| `load` | `{ model: 'docaligner' \| 'uvdoc' \| 'lama' }` | — | `WorkerLoadResult { model, provider, cacheHit }` | `LOAD_TIMEOUT_MS` = 15분 |
| `run-lama` | `{ width, height, rgba: ArrayBuffer, mask: ArrayBuffer }` | `[rgba, mask]` | `WorkerLamaRunResult { rgba, provider, maskPixels, patch, inferenceMs }` | `LAMA_RUN_TIMEOUT_MS` = 20분 |
| `run-uvdoc` | `{ width, height, rgba }` | `[rgba]` | `WorkerUvdocRunResult { rgba, width, height, provider, preprocessMs, inferenceMs, resampleMs }` | `UVDOC_RUN_TIMEOUT_MS` = 5분 |
| `run-docaligner` | `{ width, height, rgba, allowLowLightRetry }` | `[rgba]` | `WorkerDocAlignerRunResult { result: DocAlignerWorkerDetection \| null }` | `DOCALIGNER_RUN_TIMEOUT_MS` = 2분 |
| `cancel` | `{ id }` | — | (응답 없음 — 해당 요청이 `AbortError`로 거절됨) | 즉시 |

- 응답(`OnnxWorkerResponse`)은 `progress`(같은 `id`의 `onProgress`로 전달) · `result`(성공 `{ ok: true, value }` / 실패 `{ ok: false, error: { name, message } }`)뿐이다. 오류는 `deserializeError`로 `AbortError`를 `DOMException`으로 복원한다.
- `request()`는 `AbortSignal`이 이미 aborted면 즉시 `AbortError`로 거절하고, 응답 전에 abort되면 `pending`에서 지우고 `{ type: 'cancel', id }`를 보낸 뒤 `AbortError`로 거절한다.
- 클라이언트 공개 함수: `loadModelInWorker`, `runLamaInWorker`, `runUvdocInWorker`, `runDocAlignerInWorker`, `terminateOnnxWorker`, `rgbaBufferToCanvas`(결과 `ArrayBuffer` → `Uint8ClampedArray` 뷰 → `putImageData` 1회), `OnnxWorkerFallbackError`.

---

## 5. Worker 내부 구조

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

---

## 6. WebGPU 우선 → WASM 폴백

| 단계 | Worker (`onnxWorker.ts`) | 메인 스레드 폴백 (`lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts`) |
| --- | --- | --- |
| WebGPU 감지 | `detectWebGpuSupport()` — `navigator.gpu.requestAdapter()` (결과 캐시) | 같은 이름의 함수로 `navigator.gpu` 확인(모듈별 캐시) |
| 세션 생성 | `webgpuOrt.InferenceSession.create(bytes, { executionProviders: ['webgpu', 'wasm'], ... })` | 같은 옵션으로 메인 스레드에서 세션 생성 |
| 생성 실패 | `webgpuBlocked.add(model)` + `console.warn` → `wasmOrt.InferenceSession.create(bytes, { executionProviders: ['wasm'], ... })` | `webgpuFailed = true` → WASM 세션 생성 |
| 추론 실패 | `provider === 'webgpu'`이고 `session.run`이 던지면 `rebuildWasmEntry(model, entry)`(보관한 `bytes`로 WASM 세션 재생성) 후 **1회 재시도** | `rebuildWasmSession()` 후 1회 재시도 |
| 결과 보고 | 응답 `provider`에 실제 백엔드 포함. 클라이언트 `noteWorkerProvider(model, provider)`가 미러 갱신 | 반환값 `provider` · `setActiveProvider` |
| 직렬화 | Worker 단일 큐 | `runOrtExclusive(() => session.run(...))` (`utils/ortMutex.ts` 전역 promise 체인) |

---

## 7. `Transferable` 제로카피 흐름

| 단계 | 버퍼 | 전송 방식 | 복사가 일어나는 곳 |
| --- | --- | --- | --- |
| LaMa 요청 | `imageData.data.buffer`(RGBA) + `mask.slice(0, w*h).buffer` | `postMessage(msg, [rgba, mask])` | 마스크 사본 1회(`mask.slice`, 호출부 마스크 보존용). RGBA는 `getImageData` 결과 버퍼 소유권을 그대로 넘김 |
| LaMa 응답 | `rgba.buffer` | `postMessage(..., [rgba.buffer])` | 없음. 메인에서 `rgbaBufferToCanvas(buffer, w, h)` → `new Uint8ClampedArray(buffer)`(뷰, 복사 0) → `putImageData` 1회 |
| UVDoc 요청 | `srcImage.data.buffer`(RGBA) | `[rgba]` | 없음 |
| UVDoc 응답 | `out.rgba.buffer` | `[out.rgba.buffer]` | 없음. `rgbaBufferToCanvas` → (필요 시) `normalizeToA4` 1회 |
| DocAligner 요청 | `imageData.data.slice().buffer` | `[rgba]` | 사본 1회(`data.slice()` — 호출부 `ImageData`를 0KB 폴백에 그대로 쓰기 위해) |
| DocAligner 응답 | 좌표 · 신뢰도 객체 | 복사 | 버퍼 없음 |
| Cache API 저장 | 모델 바이트 | `Response(buffer.slice(0))` | `slice(0)` 1회(세션 컴파일에 쓰는 바이트와 분리) |

---

## 8. 타임아웃 · 취소 · 폴백

- **타임아웃**: 요청별 타이머가 만료되면 해당 `id`를 `pending`에서 지우고 `fallbackToLegacy('백그라운드 실행 응답 시간이 초과되어 기본 방식으로 전환합니다.')` → Worker `terminate()` · `readyProviders.clear()` · 대기 중인 모든 요청을 `OnnxWorkerFallbackError`로 거절 · `mode = 'legacy'`. 이후 호출은 메인 스레드 경로로 간다.
- **Worker 스크립트 오류**(`onerror` · `onmessageerror`): 같은 `fallbackToLegacy` 경로.
- **취소**: `AbortSignal` abort → 클라이언트가 즉시 `AbortError`로 거절 + `cancel` 메시지 → Worker가 진행 중 다운로드 `AbortController.abort()`(다운로드 중이면 `fetch` · `ReadableStream` 즉시 중단) 또는 `cancelledIds`에 적립. 세션 생성이 이미 끝난 경우 세션은 `sessions`에 보관된다.
- **`mode` 상태**: `'unknown'`(Worker 있음, 아직 안 씀) → `'worker'` → 필요 시 `'legacy'`. `Worker`가 없는 환경은 처음부터 `'legacy'`.
- **폴백 사다리**: Worker 실패 → 메인 스레드 `*Legacy`(같은 `onnxMath.ts`, `runOrtExclusive`) → 모델 로드 · 추론 실패 시 0KB 폴백(`detectDocumentCorners` / `inpaintMask`). UVDoc은 0KB 폴백이 없으므로 호출부가 오류를 표시한다(모달: `곡면 펴기 처리 중 문제가 발생했습니다. 다시 시도해 주세요.`, 큐: `곡면 펴기 기능을 준비하지 못했습니다.`).

---

## 9. 첫 다운로드 vs 캐시 히트 상태 배너

| 화면 | 첫 다운로드(캐시 미스) | 캐시 히트(네트워크 0 · 세션 컴파일만) | 복원(추론) |
| --- | --- | --- | --- |
| 일괄 큐 UVDoc | `ScanQueueProgressBar` → `ModelProgressBar` · `처음 준비 중… (NN%)` · 부제 `다음부턴 훨씬 빨라요` | `곡면 펴기 불러오는 중…` · indeterminate 바 · `거의 다 됐어요…` | `스캔 보정 중 (i / total)` |
| 일괄 큐 LaMa | `처음 준비 중… (NN%)` → `거의 다 됐어요…` → `마지막 정리 중…` | `지우기 도구 불러오는 중…` → 추론 `running`은 큐 진행 바로 전환 | `스캔 보정 중` |
| 모달 UVDoc | `ScanControlPanel`의 `ModelProgressBar` · `modelProgressLabel('uvdoc', phase)` · `처음 준비 중… (NN%)` · 취소 버튼 | `곡면 펴기 불러오는 중…` · 취소 버튼 | `곡면을 펴는 중…` |
| 모달 손가락 | 상단 고정 `FingerProgressBanner` · `처음 준비 중…` + `다음부턴 훨씬 빨라요` · 취소 | `지우기 도구 불러오는 중…` · 취소 | `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요` |
| 카메라 DocAligner | 모달 안 `ModelProgressBar` · `스캔 가이드 준비 중…` + `다음부턴 훨씬 빨라요` · % | 같은 라벨에 indeterminate 바(`initializing`이면 % 없음) | 매 프레임 추론은 배너 없이 오버레이만 |

- 진행률은 `ModelProgressBar`가 `phase`별로 확정(indeterminate) · 퍼센트 표시를 바꾼다: `showPercent = phase !== 'checking' && phase !== 'initializing' && phase !== 'running'`. 화면에는 용량(MB)을 쓰지 않는다(`formatModelMegabytes`는 내부 계산용).
- `fetchModelWithProgress`는 진행률 콜백 최소 간격 `PROGRESS_EMIT_INTERVAL_MS = 80`ms, `percent`는 99에서 상한하고 마지막 99%는 즉시 emit, `Content-Length`를 CORS로 못 읽으면 `expectedTotalBytes`(모델 크기 상수)로 폴백한다.
- 문구 매핑은 `utils/modelProgressCopy.ts`의 `modelProgressLabel(model, phase)`와 `ModelProgressBar`의 `PHASE_LABEL`이 맡는다(`THING_LABEL`: `lama` → `지우기 도구`, `uvdoc` → `곡면 펴기`, `docaligner` → `스캔 가이드`). `isModelPreparePhase(phase)`는 `checking` · `downloading` · `verifying` · `caching` · `initializing`을 준비 단계로 본다.
- 캐시 히트로 세션을 만들면 `loadModelInWorker`의 결과 `cacheHit: true`(Worker `ensureSession`의 `!sawNetwork`)로 구분된다.

---

## 10. 메인 스레드에 남아 있는 구간 (사실 그대로)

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

## 11. 이미지 3층 데이터 모델과 저장소 · 수명

### 11.1 이미지 3층 데이터 모델 (`WorkflowFile`)

**결론**: 이미지 한 장은 `originalFile` → `baseFile`(+`lastScanOptions`) → `file`의 **3층**으로 RAM에만 들고 있다. 기하는 `originalFile`에서 다시 계산하고, 필터 · 그림자만 바뀌면 `baseFile`에 다시 입히며(재추론 0회), 타일 · 미리보기 · 내보내기는 `file`을 쓴다.

| 층 | 필드 | 의미 · 내용 | 생성 · 갱신 시점 | 되돌리기 · 초기화 |
| --- | --- | --- | --- | --- |
| 최초 원본 | `originalFile?: File` | 첨부한 원본 파일. 카메라 촬영본은 **촬영 순간 사각 크롭된 A4 컬러 스캔본**(`croppedSource = true`). | 첫 `replaceFile` 때 `target.originalFile ?? target.file`로 스냅샷. 이후 보정으로는 바뀌지 않는다. | 목록 `원본 되돌리기`(`restoreOriginalFiles`)는 `file` · `previewUrl`을 여기로 되돌린다. 모달 `원본 되돌리기`(`handleResetOriginal`)는 작업용 원본을 이 파일의 사본으로 다시 만든다. |
| 1층 캐시 | `baseFile?: File` + `lastScanOptions?: ScanOptionsSnapshot` | 기울기 · 곡면 · 손가락 지우기까지 끝난 **필터 · 그림자 전 컬러 기하 보정본**(`{baseName}_기본본.jpg`, JPEG 0.92). 스냅샷은 `{ usePerspective, useUvdoc, removeShadow, filter, inpainted }`. | 일괄 큐: ④ 뒤 ⑤⑥ 전에 `canvasToJpegBlob(geomCanvas)`로 저장 → `replaceFile(id, enhanced, { baseFile, lastScanOptions })`. 모달: `handleSave`에서 geom을 바꿨거나 새로 열었을 때 생성(base 모드 그대로면 기존 파일 재사용). | `restoreOriginalFiles` → `delete baseFile; delete lastScanOptions`. 모달에서 보정 없음 저장(`untouchedOriginal`) → `onSave(source.file, source, null)`로 초기화. |
| 최종본 | `file: File` (+ `previewUrl`, `width`, `height`, `size`) | 그림자 제거 · 스캔 필터까지 끝난 결과(`{baseName}_보정.jpg`, JPEG 0.92, 긴 변 2400px A4). 타일 · 미리보기 · 내보내기 입력. | `replaceFile`(identity · 순서 유지, 이전 `previewUrl`은 새 DOM 반영 후 1초 뒤 revoke). | `removeFile` · `clearFiles` · `reset` 시 ObjectURL 해제. |
| 촬영 원본 표시 | `croppedSource?: boolean` | `true`면 `originalFile`이 이미 사각 크롭된 스캔본 → `useUvdoc=false`일 때 재크롭 스킵. | `markCroppedSource(id)` — `cropCameraCaptureToA4` 성공 시에만. | `replaceFile`이 기존 값을 이어받는다. |

- `replaceFile(id, file, meta?)` 규칙: `meta`를 넘기면 `baseFile` · `lastScanOptions`를 바꾸고, 생략하면 기존 값을 유지한다. `meta`가 `null`/`undefined`인 값이면 초기화한다.
- `usePdfWorkflowStore`는 **`persist` 미들웨어를 쓰지 않는다.** 파일 · 옵션 · Vision API 키(`ocrApiKey`) 모두 RAM에만 있다. 새로고침하면 사라진다.
- 형식 · 명명: 최대 작업 변 `MAX_WORK_SIDE = 2400`, JPEG 품질 `0.92`(촬영 크롭 · 큐 저장 · 모달 저장), A4 캔버스 `A4_LONG_SIDE = 2400` · `A4_SHORT_SIDE = 1697`(세로 1697×2400 · 가로 2400×1697).
- `원본 되돌리기` 두 갈래:
  - **목록 단위** `restoreOriginalFiles(ids)` — `originalFile !== undefined && file !== originalFile`인 이미지 항목을 `originalFile`로 되돌리고 `baseFile` · `lastScanOptions`를 지운다. 순서 · id · `originalFile` · `croppedSource` 유지.
  - **모달 안** `handleResetOriginal()` — UVDoc 중지 · 캐시 해제, `perspectiveOn=false`, `removeShadow=false`, `filterMode='original'`, `workingSourceRef = cloneCanvas(sourceCanvas)`, `geomMappingRef = 항등 행렬`, `geomCanvasRef = original`, `commitResultCanvas(original)`. 즉 모달 안에서는 모든 보정을 지우고 최초 `originalFile`로 돌아간다.

### 11.2 모델 3종 · Cache API

`utils/onnxModels.ts` — URL은 모두 Hugging Face 커밋 해시 고정 경로이고, `onnxruntime-web`은 `ONNX_ORT_VERSION = '1.31.1'`의 jsDelivr 버전 고정 경로(`ONNX_ORT_WASM_PATH`)에서만 동적 import 한다. 모델 3종 합계 **73,381,955 B ≈ 70.0 MiB(약 73.4 MB)**.

| 모델 | ID | 파일 · 크기 | SHA-256(앞 8자) | 용도 |
| --- | --- | --- | --- | --- |
| DocAligner lcnet100 | `docaligner` | `docaligner-lcnet100.onnx` · 4,767,987 B | `f4117b78` | 4모서리 감지(카메라 · 보정) |
| UVDoc | `uvdoc` | `uvdoc-grid-v1.onnx` · 31,682,817 B | `a3b1cbf9` | 곡면 펴기(선택) |
| LaMa (int4/int8) | `lama` | `lama_int4_int8_r4.onnx` · 36,931,151 B | `4e3b78a2` | 손가락 · 선택 영역 인페인팅 |

### 11.3 저장소 · 수명 · 용량 매트릭스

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

### 11.4 RAM ONNX 세션 상주 — 왜 새로고침 · 재배포 후 첫 실행 때 "불러오는 중…"이 뜨는가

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

- 세션은 모델별로 Worker `sessions`에 **영구 보관**된다(한 번 만든 뒤 메모리 해제하는 코드는 없다). Worker는 `instance.onerror` · `onmessageerror` · 응답 타임아웃 · `terminateOnnxWorker()`(HMR dispose) 때만 종료된다.
- `loadUvdocSession` · `loadLamaSession` · `loadDocAlignerSession`의 메인 스레드 래퍼는 Worker가 없거나 실패하면 같은 모델을 메인 스레드 `cachedSession`에 만든다(경로별로 세션이 따로 상주).
- `.onnx` · `.wasm` 정적 파일은 저장소 · 빌드 산출물에 **0개**다. `vite.config.ts`의 `ortWasmCdnFallback` 플러그인이 `onnxruntime-web` 내부의 `new URL("ort-wasm-simd-threaded*.wasm", import.meta.url)`을 jsDelivr 절대 URL로 바꿔(Worker 번들에도 `worker.plugins`로 적용) 거대 `.wasm`이 정적 에셋으로 복사되지 않게 한다.

---

## 12. 트레이드오프 한눈에

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| 3층 이미지 캐시 | `originalFile` / `baseFile`(+스냅샷) / `file` | RAM 사용량 증가(장당 JPEG 2~3벌 + 캔버스). `persist` 안 하므로 새로고침 시 소실 | `usePdfWorkflowStore.ts` |
| 모델 저장 | Cache API + CDN 커밋 고정 URL + SHA-256, 번들 0KB | 첫 다운로드에 73.4MB. Cache API는 사용자가 사이트 데이터를 지우면 사라짐 | `modelLoader.ts`, `onnxModels.ts` |
| AI 격리 | 전용 Web Worker + Transferable, WebGPU → WASM 폴백 | Worker 없는 환경은 메인 스레드 폴백(같은 결과, UI 블로킹 가능) | `onnxWorker.ts`, `onnxWorkerClient.ts` |
| 실패 격리 | 모든 AI 단계에 0KB 폴백 · 조용한 폴백 | 품질이 낮아질 수 있으나 앱이 멈추지 않는다. UVDoc만 0KB 폴백 없음(오류 표시) | 각 래퍼 |

---

## 13. FAQ

**Q6. 왜 0KB 폴백이 많은가?**
무료 · 온디바이스 · 앱이 멈추지 않는 것을 최우선으로 두었기 때문이다. 모델 다운로드 · SHA-256 검증 · 오프라인 · Worker 미지원 · 저사양 추론 오류 등 어느 지점에서 실패해도: 모서리 감지 → `detectDocumentCorners`, 손가락 복원 → `inpaintMask`, AI 실행 → 메인 스레드 `*Legacy`(같은 `onnxMath.ts`). UVDoc만 대체 연산이 없어 오류를 화면에 표시하고 토글을 유지한다. 폴백 결과는 품질이 낮을 수 있지만, 실패한 상태로 작업을 계속 이어 갈 수 있다.

**Q7. 왜 보정 파이프라인 전체를 Worker로 옮기지 않았나?**
`docScan.ts` · `fingerMask.ts` · `inpaintProjection.ts`가 `HTMLCanvasElement` · `ImageData` · `document.createElement('canvas')`에 의존해 Worker로 옮기려면 OffscreenCanvas · 전용 ImageData 구현으로 대규모 이식이 필요하다. 반면 실측상 "페이지 응답 없음"의 원인은 **세션 컴파일(30MB+ 모델)과 WASM 단일 스레드 추론(LaMa 1장 13~17초 · UVDoc ~1초)** 이었고, Canvas 연산은 수백 ms 수준이었다. 그래서 DOM 의존이 없는 순수 픽셀 연산(`onnxMath.ts`)만 Worker로 옮기고 메인 스레드 폴백과 공유한다. 남은 메인 스레드 구간은 10절에 그대로 적어 두었다.

**Q8. 인터넷이 없어도 어디까지 동작하나?**
한 번 모델 3종을 받아 Cache API에 저장한 뒤에는 스캔 · 보정(기울기 · 손가락 · 그림자 · 필터)이 오프라인에서 동작한다. 단 `onnxruntime-web` JS 청크와 jsDelivr `.wasm`은 Cache API가 아니라 브라우저 HTTP 캐시에 의존하므로, 브라우저 캐시가 비어 있으면 오프라인에서 Worker 경로가 시작되지 않고 0KB 폴백(모서리 · 손가락 `inpaintMask`) 또는 UVDoc 오류로 내려간다. 텍스트 인식(Google Vision)과 첫 모델 다운로드는 인터넷이 필요하다. 서비스 워커 · PWA 오프라인 캐시는 아직 없다(PWA는 미구현 요구사항).

**Q9. Worker가 없는 환경(또는 Worker 오류 · 타임아웃)에서는?**
`onnxWorkerClient`가 `OnnxWorkerFallbackError`를 던지고, `lamaInpaint.ts` · `uvdoc.ts` · `docAligner.ts`의 공개 함수(`load*Session`, `inpaintWithLama`, `dewarpWithUvdoc`, `detectCornersWithDocAligner`)가 메인 스레드 `*Legacy` 구현으로 조용히 폴백한다. 같은 `onnxMath.ts` · 같은 상수 · 같은 모델 URL · 같은 Cache API를 쓰므로 결과는 픽셀 단위로 같고, 메인 스레드 경로에서는 `runOrtExclusive`로 `session.run()`을 직렬화한다. 다만 UI가 추론 동안 멈출 수 있다.

---

### 관련 문서

- [허브 — 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md)
- [01. 카메라 문서 인식 & 자동 촬영](01-camera-docaligner.md) — `run-docaligner` · 저조도 전처리
- [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md) — `run-uvdoc` · 보정 파이프라인
- [03. 손가락 · 그림자 지우기](03-lama-inpaint.md) — `run-lama` · `H⁻¹` 역투영
- [05. PDF 렌더링 · 조립 & Google Cloud Vision OCR](05-pdf-ocr-pipeline.md) — 브라우저가 Google Vision 으로 직접 보내는 OCR 요청
- [`.docs/architecture.md`](../architecture.md) — ADR-013 ~ ADR-017
- [`README.md`](../../README.md) — 사용자 가이드
