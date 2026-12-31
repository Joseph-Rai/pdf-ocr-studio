# 03. 손가락 지우기 — `fingerMask` · `LaMa` ONNX 패치 인페인팅 · `H⁻¹` 역투영

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **이전 편**: [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md) · **다음 편**: [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md)
>
> 이 문서는 **④ 손가락 자동 제거** 단계 — 0KB 테두리 피부톤 마스크(`fingerMask.ts`), `LaMa`(int4/int8, 36.9MB) ONNX 패치 인페인팅, 지운 영역을 작업용 원본에 영구 반영하는 `H⁻¹` 호모그래피 역투영 규칙과 예외 — 를 실제 코드 기준으로 정리한다.

- **기준**: `origin/main` 커밋 `e58d585`의 `frontend/src` 코드.
- **다루는 파일**: `utils/fingerMask.ts`, `utils/lamaInpaint.ts`, `utils/inpaintProjection.ts`, `utils/onnxMath.ts`(LaMa · 팽창 · 패치 부분), `workers/onnxWorker.ts`(`handleLamaRun`), `components/workflow/scan/FingerProgressBanner.tsx`, `components/workflow/ScanEnhanceModal.tsx`(지우기 · 역투영), `store/useScanQueueStore.ts`(④ 단계).
- 보정 파이프라인 전체 순서는 [02편](02-uvdoc-dewarp.md), Worker · Cache API · 모델 캐시는 [04편](04-onnx-worker-cache.md)을 본다.

---

## 1. 30초 요약

> **마스크는 모델 없이(0KB) `detectEdgeSkinMask(imageData, { borderRatio: 0.14 })`가 만들고, 마스크가 1픽셀이라도 있을 때만 LaMa 세션을 지연 다운로드해 512×512 패치로 복원한다. 마스크 0px인 장은 모델 요청 · 추론 0건으로 스킵한다. 모달에서 지운 픽셀은 `H⁻¹` 역투영으로 작업용 원본에 덮어써 모서리 · 기울기를 바꿔도 유지되고, 최초 `originalFile`은 `원본 되돌리기` 때만 바뀐다.**

| 요소 | 핵심 | 코드 |
| --- | --- | --- |
| 마스크 | 테두리 밴드 `borderRatio = 0.14` 의 피부톤 연결 요소 중 문서 외곽 변에 닿은 덩어리만 | `fingerMask.ts` `detectEdgeSkinMask` |
| 팽창 | `fingerHaloRadius = clamp(round(maxSide × 0.005), 6, 10)` → LaMa 안전 여백 `fingerSafetyRadius = max(1, round(maxSide × 0.022))`(2400px에서 **53px**) | `fingerMask.ts`, `onnxMath.ts` |
| 인페인팅 | LaMa 512×512 패치 · 마스크 영역(+3px 페더링)만 합성 · `FINGER_SAFETY_MARGIN_RATIO = 0.022` | `lamaInpaint.ts`, `onnxMath.ts`, `handleLamaRun` |
| 0KB 폴백 | 세션 · 추론 실패 시 국소 종이색 추정 `inpaintMask` | `fingerMask.ts` |
| 유지 | `projectInpaintToSource` — `destToSource`의 역행렬 `H⁻¹`로 작업용 원본에 덮어쓰기 | `inpaintProjection.ts`, `ScanEnhanceModal.tsx` |

---

## 2. 0KB 손가락 마스크 — `detectEdgeSkinMask`

`utils/fingerMask.ts`:

- 문서 영역(`findContentBounds`) 기준 바깥 **14%**(기본 `borderRatio = 0.14`) 테두리 밴드에 걸친 피부톤 **연결 요소** 중 **문서 외곽 변에 닿아 있는 덩어리만** 채택한다(허용 오차: 긴 변 1% · 최소 4px — `EDGE_TOUCH_TOLERANCE_RATIO = 0.01`, `EDGE_TOUCH_TOLERANCE = 4`). 채택하면 밴드 안쪽까지 뻗은 부분까지 통째로 마스크에 넣는다. 최소 면적 `max(48, floor(W×H×0.0004))`.
- 피부톤 판정: YCbCr + HSV 복합 임계값 + 종이 배경색 대비. 손가락 경계의 어두운 그림자 띠는 피부 마스크에서 출발하는 제한적 BFS로 함께 포함(`shadowPixels`).
- 크기 비례 안전 여백 `fingerHaloRadius(width, height) = clamp(round(maxSide × 0.005), 6, 10)` px로 팽창(`dilateMask`).
- **마스크가 0px이면** 일괄 큐의 `removeFinger` 단계와 모달의 `지우기`는 LaMa 모델 요청 · 추론을 **0건**으로 스킵한다.

---

## 3. `LaMa` 패치 인페인팅 워크플로우

`utils/lamaInpaint.ts`의 `inpaintWithLama` → Worker `handleLamaRun`. 모델은 `lama` — `lama_int4_int8_r4.onnx` · 36,931,151 B(≈ 35.2 MiB · 흔히 "37MB") · SHA-256 앞 8자 `4e3b78a2` · Apache-2.0 · Hugging Face `othytenk/lama-int4-int8` 커밋 `b52ebb64…` 고정 URL.

1. **안전 여백** — ⓪ `fingerSafetyRadius(width, height)` = `max(1, round(maxSide × FINGER_SAFETY_MARGIN_RATIO))`, `FINGER_SAFETY_MARGIN_RATIO = 0.022` → 2400px에서 **53px**. 마스크를 `dilateMaskBinary`로 이 반경만큼 팽창한 `workMask`를 모델 입력 · 최종 합성에 모두 쓴다.
2. **패치 선택** — ① `findLamaPatchRect`: `mask > 0` bbox + 컨텍스트 여백(박스 크기의 1.0배, 최소 96px, 정사각) → 패치 크롭(`extractPatchRgba` · `buildLamaPatchMask`).
3. **전처리** — ② `preprocessLamaPatch`: 패치 RGBA → `512×512` 리사이즈(`LAMA_INPUT_SIZE = 512`), RGB 0..1(`image`), 마스크 0/1(`mask`, 바이너리 + 512 그리드에서 1칸 추가 팽창 `MASK_GRID_EDGE_DILATE = 1`).
4. **추론** — ③ `session.run({ image: [1,3,512,512], mask: [1,1,512,512] })` → 출력 `[1,3,512,512]` RGB 0..255(최댓값 > 1.5 검사).
5. **합성** — ④ `composeLamaOutput`: `512×512` 출력을 패치 크기로 되돌리며 **팽창 마스크 영역(+바깥 3px 페더링 `FEATHER_RADIUS = 3`)만** 원본에 합성. 마스크 밖 픽셀은 원본 그대로.
6. **세션 옵션** — `extra: { session: { disable_quant_qdq: '1' } }`(양자화 int4/int8 모델을 fp32와 같은 출력으로). 입력 이름 `image` · `mask`, 출력 `output`인지 `validateSession`으로 확인.
7. **Worker 핸들러** `handleLamaRun`: `countMaskPixels` 0이면 Worker 추론 없이 원래 RGBA 버퍼를 그대로 돌려준다. 아니면 `ensureSession('lama')` → `fingerSafetyRadius` 팽창 → `findLamaPatchRect` → `extractPatchRgba` · `buildLamaPatchMask` · `preprocessLamaPatch` → `running` progress → `session.run({ image, mask })` → `composeLamaOutput` → 결과 RGBA transfer. 요청 `run-lama { width, height, rgba, mask }`(Transferable `[rgba, mask]`) · 응답 `WorkerLamaRunResult { rgba, provider, maskPixels, patch, inferenceMs }` · 클라이언트 타임아웃 `LAMA_RUN_TIMEOUT_MS = 20분`.
8. **성능** — WASM 단일 스레드에서 장당 13~17초 수준, WebGPU에서는 더 빠르다(환경 의존). Worker 실행이라 UI는 멈추지 않는다.

---

## 4. 0KB 폴백 — `inpaintMask`

로드 실패 · 오프라인 · 추론 오류 시 `lamaInpaint.ts`가 `fingerMask.ts`의 `inpaintMask`로 폴백한다.

- 마스크를 `clamp(round(maxSide × 0.0035), 4, 8)` px 더 팽창하고, 마스크 바깥 3~28px 근접 링(`SAMPLE_MIN_DIST = 3`, `SAMPLE_MAX_DIST = 28`)에서 피부톤 · 따뜻한 색 · 어두운 그림자 픽셀을 제외한 밝은 종이 픽셀만으로 24px 블록(`BLOCK = 24`)별 35~85% 휘도 절사 평균 → 국소 종이색을 추정해 2~4px 페더링으로 칠한다.

---

## 5. 진행 표시

- **일괄 큐**: `inpaintWithLama`의 `onProgress`에서 `phase === 'running'`이면 `modelProgress`를 `null`로 내려 `스캔 보정 중 (i / total)` 진행 바로 넘기고, 다운로드 · 초기화 단계는 `{ ...progress, model: 'lama' }`를 `modelProgress`에 넣어 `ModelProgressBar`로 보여 준다.
- **모달**: 상단 고정 `FingerProgressBanner` — 첫 다운로드 `처음 준비 중…`(+ `다음부턴 훨씬 빨라요`), 캐시 히트 초기화 `지우기 도구 불러오는 중…`, 복원 중 `자연스럽게 지우는 중…`(+ `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요`), 완료 `손가락을 자연스럽게 지웠어요`(약 1.8초 자동 숨김). 취소 버튼이 있다.

| 화면 | 첫 다운로드(캐시 미스) | 캐시 히트(네트워크 0 · 세션 컴파일만) | 복원(추론) |
| --- | --- | --- | --- |
| 일괄 큐 LaMa | `처음 준비 중… (NN%)` → `거의 다 됐어요…` → `마지막 정리 중…` | `지우기 도구 불러오는 중…` → 추론 `running`은 큐 진행 바로 전환 | `스캔 보정 중` |
| 모달 손가락 | 상단 고정 `FingerProgressBanner` · `처음 준비 중…` + `다음부턴 훨씬 빨라요` · 취소 | `지우기 도구 불러오는 중…` · 취소 | `자연스럽게 지우는 중…` + `잠시만 기다려 주세요 · 화면은 그대로 쓸 수 있어요` |

- `THING_LABEL.lama = '지우기 도구'`. 공통 규칙은 [04편 9절](04-onnx-worker-cache.md#9-첫-다운로드-vs-캐시-히트-상태-배너).

---

## 6. 호모그래피 역투영 규칙 (H 역행렬)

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

```mermaid
flowchart TD
  A["모달에서 손가락 지우기<br/>브러시 마스크 + geomCanvas"] --> B["inpaintWithLama(geomCanvas, mask)<br/>LaMa 512 패치 → cleaned RGBA"]
  B --> C{"geomMappingRef 있음?<br/>기울기 크롭 · normalizeToA4 · 원본 되돌리기"}
  C -- "있음 (H)" --> D["safetyMask = 마스크 + fingerSafetyRadius(2.2%) + 4px<br/>projectInpaintToSource(workingSource, cleaned, safetyMask, H)"]
  D --> E["H⁻¹ 로 source 픽셀 → dest 좌표 매핑<br/>마스크 안이면 cleaned 양선형 샘플링해 덮어쓰기"]
  E --> F["inpaintProjectedRef = true<br/>기하를 바꿔도 지운 손가락 유지 (재추론 0회)"]
  C -- "없음 (null)<br/>UVDoc ON · baseFile 로 연 상태" --> G["역투영 불가<br/>inpaintProjectedRef = false"]
  G --> H{"기하 옵션 변경?"}
  H -- "예" --> I["confirmResetInpaintForOriginal 확인<br/>계속 → 원본에서 재계산, 손가락 다시 나타남"]
  H -- "아니오" --> J["현재 geomCanvas · cleaned 유지"]
  F --> K["applyScanFilter → commitResultCanvas"]
  J --> K
  I --> K
```

---

## 7. 트레이드오프 한눈에

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| 손가락 마스크 | 0KB 테두리 피부톤 휴리스틱(`borderRatio 0.14`) | 중앙 삽화 · 손끝 그림자 · 모션 블러는 놓칠 수 있음 → 브러시 · 지우개로 보정 후 `지우기` | `fingerMask.ts` |
| 인페인팅 | LaMa 36.9MB int4/int8 패치 인페인팅 + 0KB `inpaintMask` 폴백 | WASM 단일 스레드에서 장당 13~17초 수준. 손가락에 완전히 가려진 글자는 복원 불가 | `lamaInpaint.ts`, `onnxWorker.ts` |
| 손가락 유지 | `H⁻¹` 역투영으로 작업용 원본에 덮어쓰기 | UVDoc · `baseFile`로 연 상태에서는 역행렬이 없어 기하 변경 시 확인 창 후 재계산 | `inpaintProjection.ts`, `ScanEnhanceModal.tsx` |
| 안전 여백 | 마스크를 긴 변 2.2%(2400px에서 53px)까지 넓혀 추론 · 합성 | 손가락 경계 주변 글자 일부까지 함께 지워질 수 있으나 손가락 살색 잔존을 줄인다 | `FINGER_SAFETY_MARGIN_RATIO` |

---

## 8. FAQ

**Q2. 왜 손가락 지우기를 모달 토글(옵션)이 아니라 `H⁻¹` 역투영으로 작업 원본에 영구 반영하는가?**
손가락 지우기는 LaMa 추론으로 장당 수 초~수십 초가 걸린다. 모달에서 `지우기`를 눌러 지운 뒤 모서리를 안쪽 · 바깥으로 다시 맞추거나 기울기 보정을 껐다 켤 때마다 원본에서 다시 계산하면, **지웠던 손가락이 되살아나고 LaMa를 또 돌려야 한다**. 그래서 인페인팅 결과 중 **지운 영역(팽창 마스크)만** `destToSource`의 역행렬 `H⁻¹`로 작업용 원본(`workingSourceRef`)에 덮어쓴다. 지운 영역 밖 · 배경은 원본 그대로다. 그러면 이후 기하를 어떻게 바꿔도 작업용 원본에서 다시 계산하기만 하면 되고(재추론 0회), `모서리 다시 맞추기` 화면도 지워진 작업용 원본을 보여 준다. 최초 `originalFile`은 건드리지 않으므로 `원본 되돌리기`를 누르면 손가락까지 그대로 돌아온다.
예외는 두 가지다. ① **UVDoc 곡면 펴기**는 비선형 변환이라 역행렬이 없다(`geomMappingRef = null`). ② **`baseFile`로 연 상태**는 저장된 보정본과 원본 사이의 호모그래피가 없다. 이 두 경우에서 지운 뒤 기하를 바꾸면 `confirmResetInpaintForOriginal`로 "지운 손가락이 다시 나타난다"는 확인을 먼저 받는다.

---

### 관련 문서

- [허브 — 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md)
- [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md) — ④ 단계가 들어가는 파이프라인 순서 · 모달 캐시
- [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md) — `run-lama` 프로토콜 · 모델 캐시 · 3층 저장 구조
- [05. PDF 렌더링 · 조립 & Google Cloud Vision OCR](05-pdf-ocr-pipeline.md)
- [`.docs/architecture.md`](../architecture.md) — ADR-013 ~ ADR-017
- [`README.md`](../../README.md) — 사용자 가이드
