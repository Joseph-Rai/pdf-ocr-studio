# 02. 곡면 문서 펴기 & 재크롭 — `UVDoc` ONNX · 4모서리 호모그래피 · 보정 파이프라인

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **이전 편**: [01. 카메라 문서 인식 & 자동 촬영](01-camera-docaligner.md) · **다음 편**: [03. 손가락 · 그림자 지우기](03-lama-inpaint.md)
>
> 이 문서는 **스캔 보정 파이프라인의 실행 순서**, `UVDoc` 곡면 펴기, `UVDoc → 4모서리 크롭/재크롭` 규칙, 호모그래피 A4 꽉 채우기, 기본값, **개별 모달 vs 일괄 큐**의 흐름을 실제 코드 기준으로 정리한다.

- **기준**: `origin/main` 커밋 `e58d585`의 `frontend/src` 코드.
- **다루는 파일**: `utils/uvdoc.ts`, `utils/onnxMath.ts`(UVDoc · 리샘플 부분), `utils/docScan.ts`(호모그래피 · A4 · 그림자 · 필터), `store/useScanQueueStore.ts`, `components/workflow/ScanEnhanceModal.tsx`, `components/workflow/ScanQueueProgressBar.tsx`, `components/workflow/scan/*`, `workers/onnxWorker.ts`(`handleUvdocRun`).
- 손가락 지우기(④) · `H⁻¹` 역투영은 [03편](03-lama-inpaint.md), Worker 프로토콜 · Cache API · 3층 저장 구조는 [04편](04-onnx-worker-cache.md)을 본다.
- 설계 배경 전체는 [`../architecture.md`](../architecture.md)(ADR-013 ~ ADR-017), 사용 방법은 [`../../README.md`](../../README.md).

---

## 1. 30초 요약

> **보정 파이프라인은 일괄 큐 · 개별 모달 모두 ① 원본(`originalFile ?? file`) → ② 곡면 펴기(UVDoc, `useUvdoc`일 때만 · 정규화 전) → ③ DocAligner 4모서리 크롭 + A4 2400px 정규화 → ④ 손가락 자동 제거(LaMa, 마스크 있을 때만) → ⑤ 그림자 제거 → ⑥ 스캔 필터(원본 · 컬러 · 그레이 · 흑백) → A4 full-bleed 최종본(긴 변 2400px) 순서다. `useUvdoc`는 기본 OFF고, `useUvdoc OFF + croppedSource = true`(카메라 사각 스캔본)이면 재크롭을 건너뛰고 A4 정규화만 한다. 옵션 4종 · 필터 4종 · 함수 · 순서는 큐와 모달이 같다.**

| 질문 | 한 줄 답 | 코드 |
| --- | --- | --- |
| 기본 옵션 | 기울기 `true` · 곡면 `false` · 손가락 `true` · 그림자 `true` · 필터 `'color'` | `useScanQueueStore.ts` `DEFAULT_SCAN_QUEUE_OPTIONS` |
| 곡면 펴기 | `useUvdoc`일 때만 31.7MB UVDoc 지연 다운로드, `normalizeA4: false`로 정규화 전 캔버스에 적용 | `uvdoc.ts`, `useScanQueueStore.ts` |
| 재크롭 규칙 | `cropWanted = usePerspective && (!croppedSource \|\| useUvdoc)` | `useScanQueueStore.ts` |
| A4 정규화 | `A4_LONG_SIDE = 2400` · `A4_SHORT_SIDE = 1697`, `warpPerspectiveDetailed` 1회 리샘플 full-bleed | `docScan.ts` |
| 그림자 · 필터 | Canvas 2D + 순수 TS, 추가 다운로드 0KB | `docScan.ts` `applyScanFilter` |
| 모달 캐시 | `baseFile + lastScanOptions`로 즉시 열기, 필터만 바꾸면 재추론 0회 | `ScanEnhanceModal.tsx` |

---

## 2. 보정 파이프라인 — 정확한 실행 순서

**결론 (일괄 큐 · 개별 모달 공통)**

> **① 원본(`originalFile ?? file`) → ② 곡면 펴기(UVDoc, `useUvdoc`일 때만 · 정규화 전) → ③ DocAligner 4모서리 크롭 + A4 2400px 정규화 → ④ 손가락 자동 제거(LaMa 512 패치, 마스크 있을 때만) → ⑤ 그림자 제거 → ⑥ 스캔 필터(원본 · 컬러 · 그레이 · 흑백) → A4 full-bleed 최종본(긴 변 2400px).**
> 큐와 모달은 같은 옵션 4종 · 같은 필터 4종 · 같은 함수를 같은 순서로 쓴다.

### 2.1 공통 단계 표

| 단계 | 옵션 키 | 함수 | 입력 → 출력 | 실패 · 미검출 시 |
| --- | --- | --- | --- | --- |
| ① 원본 | — | `fileToCanvas(file, 2400)` / `decodeFileToCanvas` | `File` → 최대 변 2400px Canvas | 이미지 로드 실패 → 항목 오류 |
| ② 곡면 펴기 | `useUvdoc`(기본 **OFF**) | `dewarpWithUvdoc(src, session, { normalizeA4 })` | RGBA → 펴진 RGBA(그리드 `[1,2,45,31]` 업샘플 · 최대 변 2400px 캡) | 세션 로드 실패 → 큐는 대기 항목을 오류 처리(`곡면 펴기 기능을 준비하지 못했습니다.`), 모달은 오류 문구 · 토글 유지 |
| ③ 기울기 크롭 | `usePerspective`(기본 **ON**) | `detectCornersForScan` / `detectDocumentCornersSmart` → `warpPerspective`(A4 2400) | Canvas → A4 Canvas + `destToSource` 호모그래피(모달) | 검출 실패 → `normalizeToA4`(UVDoc 뒤 크롭이면 `FULL_FRAME_CORNERS`로 4점 크롭) |
| ③′ 크롭 없음 | `usePerspective=false` 또는 `croppedSource && !useUvdoc` | `normalizeToA4` | Canvas → A4 1697×2400 / 2400×1697 full-bleed | — |
| ④ 손가락 제거 | `removeFinger`(기본 **ON**) | `detectEdgeSkinMask` → `inpaintWithLama`(LaMa) | 기하 보정본 RGBA + 마스크 → 복원 RGBA | 마스크 0px → 모델 요청 · 추론 **0건** 스킵. 로드 · 추론 실패 → 0KB `inpaintMask` |
| ⑤ 그림자 제거 | `removeShadow`(기본 **ON**) | `applyScanFilter(canvas, { mode, removeShadow })` 내부 `computeShadowGain` | 컬러본 → 이득(gain) 곱한 Canvas | 필터 단계라 실패 폴백 없음(순수 연산) |
| ⑥ 스캔 필터 | `filter`(기본 `'color'`) | `applyScanFilter` | → 최종 `file` | — |

### 2.2 A4 정규화(full-bleed) · 호모그래피

- `A4_SHORT_RATIO = 210 / 297`, `A4_LONG_SIDE = 2400`, `A4_SHORT_SIDE = Math.round(A4_LONG_SIDE * A4_SHORT_RATIO)` = **1697**. 세로 1697×2400 · 가로 2400×1697.
- `warpPerspectiveDetailed`는 A4 캔버스 네 꼭짓점 `(0,0)~(W-1,H-1)` ↔ 문서 네 모서리(`tl,tr,br,bl`) 호모그래피를 가우스 소거(`solveHomography`)로 풀고, dest 픽셀마다 `H`로 source 좌표를 구해 양선형 샘플링한다(1회 리샘플). 결과는 A4 캔버스를 여백 없이 꽉 채운다. 반환값에는 dest → source 호모그래피(`destToSource`, 모달의 `H⁻¹` 역투영용 — [03편](03-lama-inpaint.md#6-호모그래피-역투영-규칙-h-역행렬))가 함께 온다.
- `normalizeToA4`는 `drawImage(source, 0, 0, W, H)`로 단순 신축한다.
- 최대 작업 변 `MAX_WORK_SIDE = 2400`, 저장 JPEG 품질 `0.92`, A4 캔버스는 항상 full-bleed(여백 없음).

### 2.3 `UVDoc` 입출력 · 모델

- **입출력**: 입력 `[1, 3, 712, 488]` float32 NCHW **BGR 0..1**(`align_corners` bilinear — `UVDOC_INPUT_HEIGHT = 712`, `UVDOC_INPUT_WIDTH = 488`), 출력 `[1, 2, 45, 31]` 정규화 좌표 그리드(`[-1, 1]`). `resampleUvdocOutput`이 그리드가 매핑하는 페이지 bbox 크기(최대 변 `UVDOC_MAX_OUTPUT_SIDE = 2400`)로 원본을 리샘플한다.
- **모델**: `uvdoc` — `uvdoc-grid-v1.onnx` · 31,682,817 B · SHA-256 앞 8자 `a3b1cbf9` · Apache-2.0 · Hugging Face `kittypdf/UVDoc-ONNX` 커밋 `42582ad9…` 고정 URL.
- **0KB 폴백 없음**: UVDoc만 대체 연산이 없어 오류를 화면에 표시하고 토글을 유지한다(모달: `곡면 펴기 처리 중 문제가 발생했습니다. 다시 시도해 주세요.`, 큐: `곡면 펴기 기능을 준비하지 못했습니다.`).
- **Worker 실행**: `handleUvdocRun` — `preprocessUvdocInput` → `[1,3,712,488]` Tensor → `session.run` → 그리드 검증 → `resampleUvdocOutput` → 결과 RGBA transfer. 요청 `run-uvdoc { width, height, rgba }` · 타임아웃 `UVDOC_RUN_TIMEOUT_MS = 5분`. 프로토콜 표는 [04편](04-onnx-worker-cache.md#4-프로토콜--타임아웃-표).
- **모달 캐시**: `uvdocResultRef`(펴진 캔버스) · `uvdocDetectRef`(펴진 캔버스 기준 검출 모서리) · `uvdocAutoCornersRef`를 캐시해, 모서리 조정 · 필터 · 그림자 변경 시 UVDoc을 다시 추론하지 않는다. 손가락을 지워 작업용 원본이 바뀌면 `disposeUvdocCache()`로 버린다.
- **모서리 기준 전환**: UVDoc ON/OFF 시 `uvdocToggleBackupRef` · `uvdocDetectRef`로 모서리 좌표계(원본 ↔ 펴진 캔버스)를 서로 바꿔 끼운다. `모서리 다시 맞추기`는 UVDoc ON이면 **펴진 캔버스** 위에서, OFF면 작업용 원본 위에서 조정한다.

### 2.4 기하 분기 — `cropWanted` 규칙 (일괄 큐)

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

### 2.5 개별 보정 모달(`ScanEnhanceModal`)의 실행 순서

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

- **재실행 트리거**: `geomKey = ${uvdocActive ? 'uvdoc' : 'plain'}|${perspectiveOn ? 'p' : 'o'}|${cornersKey}`, `filterKey = ${removeShadow ? 1 : 0}|${filterMode}`. 둘 중 하나가 `appliedGeomKeyRef` · `appliedFilterKeyRef`와 다를 때만 파이프라인이 돈다. (옵션을 바꾸면 왜 60ms 뒤 결과가 바뀌는지는 [FAQ Q10](#6-faq).)
- **보정본 복원 후 기하 변경**: `baseModeRef`가 켜진 상태에서 기울기 · 곡면 · 모서리가 바뀌면 base 모드를 벗어나 원본에서 다시 계산한다. 이때 `inpaintedRef && !inpaintProjectedRef`면 `confirmResetInpaintForOriginal` SweetAlert2 확인을 받고(취소하면 유지), 확인 창이 열려 있는 동안에는 `isAlertOpen()`으로 Esc 닫기를 막는다. 규칙 상세는 [03편 6절](03-lama-inpaint.md#6-호모그래피-역투영-규칙-h-역행렬).
- **저장**(`handleSave`):
  - `filterMode === 'original' && !uvdocActive && !perspectiveOn && !removeShadow && !inpaintedRef` → 보정 내용이 없으므로 **재압축 없이** `source.file`을 그대로 `onSave(source.file, source, null)`(1층 캐시 해제).
  - 그 외 → `current.toBlob('image/jpeg', 0.92)` = `{baseName}_보정.jpg`(`file`), `geom.toBlob('image/jpeg', 0.92)` = `{baseName}_기본본.jpg`(`baseFile`, base 모드에서 geom을 바꾸지 않았으면 받은 `source.baseFile` 재사용). `lastScanOptions = { usePerspective: perspectiveOn, useUvdoc: uvdocActive, removeShadow, filter: filterMode, inpainted: inpaintedRef.current }`.
- **3층 데이터 구조**의 전체 필드 · 되돌리기 규칙은 [04편 11절](04-onnx-worker-cache.md#11-이미지-3층-데이터-모델과-저장소--수명)을 본다.

### 2.6 그림자 제거(⑤) · 스캔 필터(⑥)

`applyScanFilter(canvas, { mode, removeShadow })` (`utils/docScan.ts`):

- **그림자 제거(배경 나눗셈)** `computeShadowGain(lum, width, height)`: 블록 크기 `max(8, round(max(W,H) / 28))`, 블록별 휘도 **75백분위**(`targetCount = count × 0.75`, 최소 40) → 3×3 박스 블러 2회 → 쌍선형 보간한 배경 `bg` → `gain = clamp(250 / max(bg, 32), 0.7, 3.2)`. RGB에 **같은 이득**을 곱해 빨간 도장 같은 색 비율을 보존한다.
- **필터 모드**
  - `original`: 색감 · 명암 필터 없음. `removeShadow === false`면 **픽셀 그대로** 반환. `removeShadow === true`면 조명 균일화(이득 곱)만 적용.
  - `color`: 배경 나눗셈 컬러(원본 색감 + 그림자 제거).
  - `gray`: 이득 적용 휘도 → 2% · 98% 백분위 스트레치(`span = max(32, hi - lo)`).
  - `bw`: 이득 적용 휘도 → Otsu 임계값을 `[70, 205]`로 클램프 → 이진화 → 8-이웃 중 검은 점 1개 이하인 고립 점 제거 → 흑/백.
- 전부 Canvas 2D + 순수 TS다. 추가 다운로드 0KB, OpenCV.js 없음.

### 2.7 기본값 (`DEFAULT_SCAN_QUEUE_OPTIONS`)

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

- `SCAN_QUEUE_CONCURRENCY = 1` — 모듈 레벨 **단일 순차 루프**(동시 실행 1). 큐 항목 상태는 `pending | processing | done | error | canceled`.

---

## 3. 일괄 큐 vs 개별 보정 모달

| 구분 | 일괄 보정 큐 (`useScanQueueStore`) | 개별 보정 모달 (`ScanEnhanceModal`) |
| --- | --- | --- |
| 진입 | 카메라 모달 닫기(`defaultOptions`로 `enqueueBatch`) · `⚙ 스캔 설정`의 일괄 보정 | 타일의 `보정` 버튼 · 선택 바의 `보정` |
| 동시 실행 | `SCAN_QUEUE_CONCURRENCY = 1` (한 장씩) | 한 장(모달 1개) |
| 입력 | 항상 `originalFile ?? file` | 작업용 원본(`workingSourceRef`, 최초 `originalFile` 사본) · `baseFile` 캐시가 있으면 그 캡처 |
| 옵션 | `defaultOptions` 스냅샷(`DEFAULT_SCAN_QUEUE_OPTIONS`) | 모달의 옵션 4종 + 필터 4종 + 모서리 조정 + 브러시 마스크 |
| 기하 규칙 | `cropWanted = usePerspective && (!croppedSource \|\| useUvdoc)` | 같은 순서(2.5절) · `baseFile` 캐시가 있으면 기하 재계산 생략 |
| 옵션 변경 반응 | 없음(실행 중 옵션 고정) | `geomKey` · `filterKey` 변경 시 60ms 디바운스 후 재실행 |
| 결과 저장 | `baseFile`(필터 전 컬러 geom) + `file`(최종) + `lastScanOptions`를 `replaceFile(id, enhanced, { baseFile, lastScanOptions })`로 기록 | `handleSave` — geom 을 바꿨거나 새로 열었으면 `file` · `baseFile` JPEG 0.92 저장, 보정 없음이면 원본 그대로 |
| 손가락 유지 | 해당 없음(장마다 새로 계산) | `H⁻¹` 역투영으로 작업용 원본에 덮어쓰기(03편) |
| 실패 시 | 항목을 `error`로 표시, `retryFailed`로 재시도 | 모달 안 오류 문구 · 토글 유지(취소 버튼) |

- 큐 진행 표시: `ScanQueueProgressBar` — `스캔 보정 중 (i / total)` 진행 바, 모델 다운로드 · 초기화 단계는 `ModelProgressBar`로 전환한다. UVDoc · LaMa · DocAligner 의 첫 다운로드 / 캐시 히트 문구 대조표는 [04편 9절](04-onnx-worker-cache.md#9-첫-다운로드-vs-캐시-히트-상태-배너)에 있다.

---

## 4. 모달 · 큐의 UVDoc 진행 표시

| 화면 | 첫 다운로드(캐시 미스) | 캐시 히트(네트워크 0 · 세션 컴파일만) | 복원(추론) |
| --- | --- | --- | --- |
| 일괄 큐 UVDoc | `ScanQueueProgressBar` → `ModelProgressBar` · `처음 준비 중… (NN%)` · 부제 `다음부턴 훨씬 빨라요` | `곡면 펴기 불러오는 중…` · indeterminate 바 · `거의 다 됐어요…` | `스캔 보정 중 (i / total)` |
| 모달 UVDoc | `ScanControlPanel`의 `ModelProgressBar` · `modelProgressLabel('uvdoc', phase)` · `처음 준비 중… (NN%)` · 취소 버튼 | `곡면 펴기 불러오는 중…` · 취소 버튼 | `곡면을 펴는 중…` |

- `THING_LABEL.uvdoc = '곡면 펴기'`. `isModelPreparePhase(phase)`는 `checking` · `downloading` · `verifying` · `caching` · `initializing`을 준비 단계로 본다.
- 진행률 · 용량 표시 규칙의 공통 설명은 [04편 9절](04-onnx-worker-cache.md#9-첫-다운로드-vs-캐시-히트-상태-배너)을 본다.

---

## 5. 트레이드오프 한눈에

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| 기하 순서 | UVDoc(정규화 전) → 4모서리 크롭. `4점 크롭 → UVDoc` 금지 | UVDoc 켜면 UVDoc 비용(~1초/장 · 31.7MB) 발생. 한 장씩 찍은 사진에서 결과가 더 좋다 | `useScanQueueStore.ts`, `ScanEnhanceModal.tsx` |
| 기본 옵션 | 곡면 펴기 OFF · 손가락 제거 ON · 그림자 ON · 컬러 필터 | 곡면이 심한 책 · 접힌 종이는 사용자가 직접 곡면 펴기를 켜야 한다 | `DEFAULT_SCAN_QUEUE_OPTIONS` |
| 모달 옵션 반응 | 60ms 디바운스 + `geomKey` · `filterKey` 비교 | 기하 변경 시 UVDoc · DocAligner 재추론(결과 캐시로 완화) | `ScanEnhanceModal.tsx` |
| 1층 캐시 | `baseFile` + `lastScanOptions` | RAM 사용량 증가(장당 JPEG 2~3벌 + 캔버스). `persist` 안 하므로 새로고침 시 소실 | `usePdfWorkflowStore.ts` |

---

## 6. FAQ

**Q4. 왜 `4점 크롭 → UVDoc`이 아니라 `UVDoc → 4점 크롭`인가?**
4점 원근 보정을 먼저 하면 페이지가 이미 A4로 눌린 상태에서 UVDoc이 다시 기하를 왜곡해 과교정 · 좌우 잘림이 생긴다. 그래서 UVDoc에는 **원본을 그대로**(`normalizeA4: false`) 넣고, 펴진 캔버스에서 4모서리를 검출해 `warpPerspective`로 A4 크롭 · 정규화한다(이중 A4 정규화 · 이중 리샘플 방지). 검출에 실패하면 배경을 억지로 자르지 않고 `FULL_FRAME_CORNERS`로 펴진 프레임 전체를 A4로 만든다. UVDoc만 켜고 기울기 보정을 끄면 `normalizeA4: true`로 펴진 결과만 A4 정규화한다.

**Q5. 왜 `baseFile` 1층 캐시가 필요한가?**
모달을 다시 열었을 때 `file`(최종본)만 있으면 필터 · 그림자를 풀거나 바꾸려 할 때 기하 · LaMa · UVDoc을 다시 계산해야 한다. `baseFile`(필터 · 그림자 전 컬러본)과 `lastScanOptions`를 함께 저장하면 ① 모달을 열자마자 `baseFile` + 타일 최종본으로 이전 화면을 복원하고, ② 필터 · 그림자만 바뀌면 `baseFile`에 `applyScanFilter`만 다시 입히며(재추론 0회), ③ 기하 옵션이 바뀔 때만 `originalFile`에서 다시 계산한다. 큐 저장(`replaceFile`)도 같은 `baseFile` + 스냅샷을 남겨 일괄 보정 뒤 모달을 열어도 재추론이 없다.

**Q10. 보정 옵션을 바꾸면 왜 곧바로(60ms 뒤) 결과가 바뀌나?**
모달은 `geomKey` · `filterKey`가 바뀔 때만 60ms 디바운스 후 `runPipeline`을 실행한다. 필터 · 그림자 변경은 `geomCanvasRef`(기하 + 손가락 결과)에 `applyScanFilter`만 다시 입히므로 즉시 반영된다. 기하 변경은 UVDoc · DocAligner 캐시가 있으면 그 캐시로, 없으면 작업용 원본에서 다시 계산한다. 옵션 변경 없이 모서리 조정에서 돌아온 경우에는 기존 `currentCanvasRef`를 그대로 다시 표시한다.

---

### 관련 문서

- [허브 — 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md)
- [01. 카메라 문서 인식 & 자동 촬영](01-camera-docaligner.md) — 카메라 촬영본 · `croppedSource` 의 출처
- [03. 손가락 · 그림자 지우기](03-lama-inpaint.md) — ④ 단계와 `H⁻¹` 역투영
- [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md) — UVDoc 프로토콜 · 모델 캐시 · 3층 저장 구조
- [05. PDF 렌더링 · 조립 & Google Cloud Vision OCR](05-pdf-ocr-pipeline.md)
- [`.docs/architecture.md`](../architecture.md) — ADR-013 ~ ADR-017
- [`README.md`](../../README.md) — 사용자 가이드
