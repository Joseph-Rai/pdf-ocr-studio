# 05. PDF 렌더링 · 조립 & 텍스트 인식 OCR — `pdfjs-dist` · `pdf-lib` · `zip.ts` · `TaskQueue`

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **이전 편**: [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md)
>
> 이 문서는 스캔 보정 이후의 **PDF 렌더링(`pdfjs-dist`) · PDF 조립/변환(`pdf-lib` + `@pdf-lib/fontkit`) · ZIP 다운로드(`zip.ts`) · 텍스트 인식 OCR — 무료 AI 로컬(`PaddleOCR PP-OCRv5 ONNX` · 검색 가능한 단일 언어 콤보 40개 · 검출 공용 + 언어 그룹별 인식 · 순차 큐 `concurrency = 1` · Cache API `pdf-ocr-paddle-v1`)과 Google API(Cloud Vision BYOK · `5병렬` `TaskQueue`)** — 을 실제 코드 기준으로 정리한다. 모든 수치 · 상수 · 문구는 `frontend/src` 소스에서 직접 확인했다.

- **기준**: `origin/main` 커밋 **`9be4960`**(2027-01-02)의 `frontend/src` 코드. 이 커밋에서 무료 텍스트 인식을 **`PaddleOCR PP-OCRv5 ONNX`(Apache-2.0 · Hugging Face 커밋 고정 · SHA-256 검증 · 검색 가능한 단일 언어 콤보 40개 · 순차 큐 `concurrency = 1` · 단일 warm Worker/ONNX 세션 재사용 · Cache API `pdf-ocr-paddle-v1` · 실제 MB/% 준비 토스트 · 데스크톱 Chromium WebGPU 우선/WASM 폴백)** 로 전면 교체하고 기존 무료 OCR 의존성 · 관련 코드 · 번들을 모두 제거했다(번들 내 0건). 같은 커밋의 2027-01-02 변경(오버레이 편집기 핀치 줌 · `A−/A+` 박스 높이 연동 · 빈 배경 탭 선택 해제 · `원문 보기` 중 컨트롤 바 유지, 브랜드 `Oxstone PDF OCR` · 기본 파일명 `Oxstone_PDF_OCR_…`)도 함께 반영했다.
- **다루는 파일**: `utils/pdfjs.ts`, `utils/pdfToImages.ts`, `utils/pdfEngine.ts`, `utils/zip.ts`, `utils/download.ts`, `utils/ocr.ts`, `utils/localOcr.ts`, `utils/localOcrLanguages.ts`, `utils/paddleOcrCore.ts`, `utils/paddleOcrModels.ts`, `utils/paddleOcrWorkerProtocol.ts`, `utils/paddleDicts/*.ts`, `workers/paddleOcrWorker.ts`, `utils/taskQueue.ts`, `utils/ocrError.ts`, `utils/ocrTextEdit.ts`, `utils/imageFiles.ts`, `utils/format.ts`, `utils/alerts.ts`(`promptZipFileName`), `store/usePdfWorkflowStore.ts`, `components/workflow/OcrStep.tsx`, `components/workflow/ocr/*`(`OcrEngineCards` · `LocalOcrPanel` · `OcrLanguageCombo` · `OcrToolPrepareToast` · `OcrOverlayEditor` · `OcrOverlayHelpSheet` · `OcrTextModal` · `OcrTaskGrid` · `OcrSettingsBar`), `components/workflow/MergeStep.tsx`, `components/workflow/CompleteStep.tsx`, `components/workflow/PdfPreview.tsx`, `components/workflow/upload/ImageZoomModal.tsx`.
- 스캔 보정(카메라 · UVDoc · LaMa · Worker)은 [01](01-camera-docaligner.md) ~ [04](04-onnx-worker-cache.md)편을 본다.
- 설계 배경은 [`../architecture.md`](../architecture.md)의 ADR-009(Searchable PDF · Google Cloud Vision) · ADR-010(`pdfjs-dist` + `pdf-lib`), 사용 방법은 [`../../README.md`](../../README.md). 배포 · SEO 는 [`../deployment-seo.md`](../deployment-seo.md), PWA · 코드 스플리팅은 [`../pwa-performance.md`](../pwa-performance.md).

---

## 1. 30초 요약

> **PDF 읽기 · 렌더링은 `pdfjs-dist`, 이미지 → PDF 생성은 `pdf-lib`(+ 한글 텍스트 레이어용 `@pdf-lib/fontkit` + `NotoSansKR` 서브셋 폰트 지연 로딩)으로 역할을 나눈다. PDF → Image 는 첨부 직후 480px 썸네일로 페이지 타일을 만들고, 돋보기를 열 때만 1800px 로 즉시 렌더하며, 내보낼 때 1x(1.5배 · 108 DPI) / 2x(3배 · 216 DPI)로 다시 렌더해 `zip.ts`(외부 의존성 0의 무압축 STORE ZIP 생성기)로 묶는다. 텍스트 인식은 선택 단계로 두 가지 방식을 고를 수 있다 — **무료(기본 품질)** 는 API 키 없이 브라우저 안에서 **PaddleOCR PP-OCRv5 ONNX** 로 처리하고(검색 가능한 단일 언어 콤보 40개 중 언어 하나 — 고른 언어 모델이 영어를 함께 읽고, 검출은 공용, 언어 그룹별 인식 모델 6종, 모델은 Hugging Face 커밋 고정 URL 에서 단일 비행으로 내려받아 Cache API `pdf-ocr-paddle-v1` + SHA-256 검증, 진행 큐는 `concurrency = 1` 로 한 장씩 순서대로 처리하며 단일 warm Worker · ONNX 세션 재사용, 300초 태스크 타임아웃 · 240초 세션 초기화 타임아웃), **Google API(고품질)** 는 사용자가 입력한 Google Cloud Vision API 키(RAM/Drive 앱 전용 · 서버 미저장)로 브라우저가 `vision.googleapis.com`에 직접 POST 하며 `TaskQueue`가 최대 5개 병렬 · 30초 타임아웃으로 처리한다. 어느 방식이든 실패 항목만 원본 태스크 그대로 재투입하고, 결과는 전체화면 이미지 위 편집기(기본 4배 · 핀치 줌 100~400% · 원문 보기 · 박스 추가/이동/크기/글씨/삭제)에서 줄 단위로 고친다.**

| 질문 | 한 줄 답 | 코드 |
| --- | --- | --- |
| PDF → 페이지 타일 | 첨부 직후 최대 변 `480px` · 최대 배율 `0.8` · JPG 0.82 썸네일 | `pdfToImages.ts` `renderPdfThumbnails` |
| 고해상도 돋보기 | `ImageZoomModal`을 열 때만 긴 변 최대 `1800px` · PNG 로 즉석 렌더 | `renderPdfPageHighRes` |
| PDF → Image 내보내기 | `1x = 1.5배(≈108 DPI)` · `2x = 3배(≈216 DPI)`, PNG/JPG, 같은 원본 PDF 문서는 한 번만 열어 재사용 | `renderPdfPageRefsToImages`, `RENDER_SCALE` |
| Image → PDF 조립 | A4 · Letter · 원본 비율 / 세로 · 가로 · 자동 / 여백 없음 · 좁게(18pt) · 보통(36pt) | `pdfEngine.ts` |
| Searchable PDF | 단어 bbox 위치에 `opacity: 0` 투명 텍스트 레이어. 화면엔 원본 이미지, 검색 · 복사만 잡힌다 | `drawInvisibleTextLayer` |
| OCR — 무료(기본 품질) | PaddleOCR **PP-OCRv5 ONNX** 브라우저 로컬 · 검색 가능한 **단일 언어 콤보 40개**(사이트 언어 자동 기본값 · 라벨은 언어 이름만, 콤보 아래 한 줄로 영어 기본 함께 인식 안내) · 검출 공용 `det` + 인식 그룹 6종(`ko` · `en` · `latin` · `cjk` · `eslav` · `vi`) · **순차 큐 `concurrency = 1`**(단일 warm Worker · ONNX 세션 배치 재사용) · **300초** 태스크 타임아웃 · 모델 캐시 `pdf-ocr-paddle-v1`(단일 비행 · SHA-256) · 데스크톱 Chromium 하드웨어 WebGPU 우선 → WASM 폴백(모바일 · Safari WASM 단일 스레드) · DBNet 회전 박스 후처리 · CTC greedy · 한국어 최소 후처리 · 2단 읽기 순서 `COLUMN_SPLIT_RATIO = 1.5` · 이탈 주의 배너 · `중단` | `localOcr.ts`, `localOcrLanguages.ts`, `paddleOcrModels.ts`, `paddleOcrCore.ts`, `paddleOcrWorker.ts`, `OcrLanguageCombo.tsx`, `OcrStep.tsx` |
| OCR — Google API(고품질) | Google Cloud Vision `DOCUMENT_TEXT_DETECTION`, **5병렬** · **30초** 타임아웃 · 언어 힌트 미전송(자동 판별) · BYOK | `ocr.ts`, `taskQueue.ts`, `ocrError.ts` |
| 결과 편집 | 전체화면 이미지 위 편집기 — 기본 **4배(400%)** · 핀치 줌 100~400% · `원문 보기`(누르고 있을 때만 · 컨트롤 바 유지) · 빈 배경 탭 선택 해제 · `+ 박스`/0.8초 꾹 눌러 이동(모바일 `모두 선택` 억제) · 6점 손잡이 · 리사이즈 · `A−/A+`(글씨 크기와 박스 높이를 같은 비율로 · 세로 가운데 고정) · 삭제 · `?` 사용법 · 줄바꿈 불가 안내(줄 수 변경은 `전체 텍스트`) | `OcrOverlayEditor.tsx`, `OcrOverlayHelpSheet.tsx`, `OcrTextModal.tsx` |
| 다운로드 | PDF 는 `downloadBlob`, 이미지는 `zip.ts` 로 묶어 `downloadBlob`. ZIP 파일명은 다운로드 때 SweetAlert2 로 입력 | `CompleteStep.tsx`, `zip.ts`, `download.ts` |

---

## 2. 전체 흐름

```mermaid
flowchart TB
  subgraph I2P["Image → PDF (5단계)"]
    A1["UploadStep — 이미지 첨부 · 카메라 촬영<br/>스캔 보정 (01~04편)"]
    A2["OcrStep — 무료 AI 로컬(PP-OCRv5 ONNX · 언어 1개 콤보 · 순차 1장씩) 또는 Google API(Vision · 5병렬 · 30초)<br/>엔진 카드 추천 가이드 · 오버레이 편집기"]
    A3["MergeStep — pdf-lib(+fontkit) PDF 조립<br/>용지 · 방향 · 여백 · 투명 텍스트 레이어"]
    A4["CompleteStep — PDF 다운로드<br/>downloadBlob(result.blob, fileName)"]
    A1 --> A2 --> A3 --> A4
  end
  subgraph P2I["PDF → Image (3단계, /ocr · /merge 없음)"]
    B1["UploadStep — pdfjs-dist 페이지 썸네일<br/>480px · JPG 0.82"]
    B2["ImageZoomModal — 열 때만 1800px 고해상도 렌더"]
    B3["UploadStep — exportPdfPagesAsImages<br/>renderPdfPageRefsToImages · 1x/2x · 진행률"]
    B4["CompleteStep — 전체/선택 다운로드<br/>zip.ts STORE ZIP · SweetAlert2 파일명"]
    B1 --> B2
    B1 --> B3 --> B4
  end
  VISION["Google Cloud Vision API<br/>images:annotate · 사용자 본인 키"]
  HF["Hugging Face — PP-OCRv5 ONNX 모델<br/>검출 공용 + 인식 그룹 6종 · SHA-256 → Cache API pdf-ocr-paddle-v1"]
  A2 -->|"Google API 선택 시: 브라우저에서 직접 POST (서버 미경유)"| VISION
  A2 -->|"무료 선택 시: 브라우저 안 PP-OCRv5 Worker(순차 1장씩 · 서버 미경유)"| HF
```

- Image → PDF 는 `/` → `/upload` → `/ocr` → `/merge` → `/complete` 5단계, PDF → Image 는 `/` → `/upload` → `/complete` 3단계다. PDF → Image 모드에서 `OcrStep` · `MergeStep` 에 직접 진입하면 `/upload` 로 리다이렉트한다.
- Image → PDF 의 `MergeStep` 은 `files[i].file`(스캔 보정 최종본)을 그대로 PDF 에 넣는다. 보정 전 원본이 아니라 타일 · 미리보기와 같은 파일이다.
- PDF → Image 의 `UploadStep`(`utils/pdfToImageExport.ts` 의 `exportPdfPagesAsImages`)은 `file.sourceFile ?? file.file` + `file.pageNumber ?? 1` 로 원본 PDF 페이지를 다시 렌더링하며, 페이지마다 `onProgress(done, total)` 로 진행률을 갱신한다.

---

## 3. PDF 렌더링 — `pdfjs-dist`

### 3.1 워커 설정과 문서 열기 (`utils/pdfjs.ts`)

- `import * as pdfjsLib from 'pdfjs-dist'` + `import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'` → `pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl`. pdf.js 파싱 · 렌더링은 pdf.js 자체 워커에서 실행되고, Vite 가 워커 파일을 별도 자산으로 내보낸다.
- `loadPdfDocument(data: ArrayBuffer)` — pdf.js 가 넘긴 TypedArray 를 워커로 transfer(분리)하므로 `new Uint8Array(data.slice(0))` 사본을 넘겨 원본 버퍼를 보존한다. 반환은 `PDFDocumentProxy`.
- `getPdfPageCount(file)` — 문서를 열어 `doc.numPages` 를 읽고 `doc.loadingTask.destroy()` 로 정리.
- 문서 정리는 항상 `doc.loadingTask.destroy()`, 페이지 자원은 `page.cleanup()` + 캔버스 `width = 0; height = 0`.

### 3.2 상수 (`utils/pdfToImages.ts`)

| 상수 | 값 | 의미 |
| --- | --- | --- |
| `RENDER_SCALE[1]` | `1.5` | 1x 배율 — 약 108 DPI (`1x · 108 DPI` 라벨) |
| `RENDER_SCALE[2]` | `3` | 2x 배율 — 약 216 DPI (`2x · 216 DPI` 라벨) |
| `THUMBNAIL_MAX_DIM` | `480` | 2단계 바둑판 썸네일의 최대 변(px) |
| `THUMBNAIL_MAX_SCALE` | `0.8` | 썸네일 최대 배율(메모리 절약) |
| `ZOOM_HIGH_RES_MAX_DIM` | `1800` | 돋보기 고해상도 렌더의 긴 변 최대 px |

### 3.3 공통 페이지 렌더 — `renderPdfPageToImage`

`renderPdfPageToImage(page, scale, format, quality = 0.92)`:

1. `page.getViewport({ scale })` → `canvas.width/height = Math.max(1, Math.round(viewport.width/height))`.
2. `format === 'jpg'` 이면 JPG 가 투명을 지원하지 않으므로 흰 배경(`#ffffff`)을 먼저 채운다.
3. `await page.render({ canvas, viewport }).promise` → `canvas.toBlob`(JPG 는 `image/jpeg` + quality, PNG 는 `image/png`).
4. `finally` 에서 `page.cleanup()` · 캔버스 크기 0.

### 3.4 첨부 직후 바둑판 썸네일 — `prepareFiles` → `renderPdfThumbnails`

PDF → Image 모드에서 PDF 를 첨부하면(`utils/imageFiles.ts` `prepareFiles`):

- `getPdfPageCount(file)` 로 먼저 페이지 수를 세어 진행률 분모(`totalPages`)를 정한다. 열지 못한 PDF(손상 · 암호)는 `errors` 에 `{name}: PDF를 열 수 없습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다.` 를 남긴다.
- `renderPdfThumbnails(file, { onPage })` — 페이지마다 `base = page.getViewport({ scale: 1 })`, `scale = Math.min(THUMBNAIL_MAX_SCALE, THUMBNAIL_MAX_DIM / longest)`, `renderPdfPageToImage(page, scale, 'jpg', 0.82)`. 결과 `PdfPageThumbnail { pageNumber, totalPages, previewUrl(ObjectURL), width, height(1배율 px), size, thumbWidth, thumbHeight }`.
- 중간에 실패하면 이미 만든 썸네일 ObjectURL 을 모두 해제하고 throw, `finally` 에서 문서 destroy. 페이지마다 `onPage(pageNumber, total)` 로 진행률을 알린다.
- 각 페이지는 `WorkflowFile { kind: 'pdf-page', file: pdf.file, sourceFile: pdf.file(같은 PDF 의 페이지들이 공유), previewUrl: 썸네일 ObjectURL, width, height, sourceFileName, pageNumber(1-based), sourcePageCount, size }` 로 타일이 된다.

### 3.5 고해상도 돋보기 — `renderPdfPageHighRes`

`ImageZoomModal`(모바일 · 타일 확대)이 열릴 때만 `renderPdfPageHighRes(file.sourceFile, file.pageNumber)` 를 호출한다.

- 문서를 열고 `scale = Math.max(1, Math.min(4, maxDim / Math.max(1, longest)))`(기본 `maxDim = ZOOM_HIGH_RES_MAX_DIM = 1800`)로 `renderPdfPageToImage(page, scale, 'png')` → PNG `RenderedPdfPage { pageIndex, blob, url, width, height }`.
- 바둑판 타일은 메모리 절약을 위해 480px 썸네일을 그대로 두고, 돋보기에서만 고해상도로 교체한다. 닫을 때(언마운트) 생성한 ObjectURL 을 `URL.revokeObjectURL` 로 해제한다. `finally` 에서 문서 destroy.

### 3.6 내보내기 렌더 — `renderPdfPageRefsToImages`

`MergeStep` 의 이미지로 변환(`handleConvertImages`)이 호출한다.

- 입력 `PdfPageRef { file, pageNumber }[]` — `files` 순서 그대로. 같은 `File`(원본 PDF)은 `Map<File, PDFDocumentProxy>` 로 **한 번만 열어 재사용**한다.
- `scale = RENDER_SCALE[options.scale]`, `format = options.format`(기본 `png` · `2`). 페이지마다 렌더 후 `RenderedPdfPage { pageIndex: 원본 1-based 페이지 번호, blob, url(ObjectURL), width, height }` 를 쌓는다.
- `onPage(done, total)` 로 진행률 — `MergeStep` 이 `0 / N 페이지 변환 중…` → `done / total 페이지 변환 중…` 을 표시한다.
- 오류 시 만든 ObjectURL 을 모두 해제, `finally` 에서 모든 문서 destroy.

### 3.7 완료 화면 미리보기 — `PdfPreview`

`CompleteStep` 이 생성된 PDF `Blob` 을 pdf.js 로 다시 렌더해 최대 6페이지(`maxPages = 6`)를 카드 그리드로 보여 준다(iframe 내장 뷰어 대신 캔버스 렌더 — 모바일 · 모든 브라우저에서 동일).

- `scale = (Math.min(560, baseViewport.width * 1.6) * dpr) / baseViewport.width`, `dpr = Math.min(window.devicePixelRatio || 1, 2)`. 페이지마다 `canvas.toDataURL('image/png')` → `page.cleanup()` · 캔버스 크기 0. 문서 destroy.
- 6페이지를 넘으면 `외 {total - pages.length}페이지는 미리보기에서 생략되었습니다.` 를 표시한다.

---

## 4. Image → PDF 조립 — `pdf-lib` + `@pdf-lib/fontkit`

### 4.1 입력 · 출력 (`utils/pdfEngine.ts`)

```ts
buildPdfFromImages({
  items: Array<{ id: string; file: File }>,   // 화면 순서 그대로
  options: { paper: 'a4' | 'letter' | 'original', orientation: 'portrait' | 'landscape' | 'auto', margin: 'none' | 'narrow' | 'normal' },
  ocrPages?: OcrPageResult[],                 // 있으면 투명 텍스트 레이어로 얹는다
  fontBytes?: ArrayBuffer,                    // OCR 사용 시에만 지연 로딩
})
// → { blob: Blob(application/pdf), pageCount, bytes }
```

- 문서 메타: `setTitle('Oxstone PDF OCR')` · `setProducer('Oxstone PDF OCR (browser, pdf-lib)')` · `setCreator('Oxstone PDF OCR')` · `setCreationDate(new Date())`. (2027-01-02 브랜드 개편 `65c1bf7` — 이전 값 `PDF OCR Studio`)
- 기본 옵션(`usePdfWorkflowStore.ts` `pdfOptions`): `{ paper: 'a4', orientation: 'auto', margin: 'narrow' }`.

### 4.2 페이지 크기 · 방향 · 여백

| 상수 | 값 |
| --- | --- |
| `PAPER_SIZES.a4` | `[595.28, 841.89]` pt |
| `PAPER_SIZES.letter` | `[612, 792]` pt |
| `MARGINS.none / narrow / normal` | `0` / `18` / `36` pt |
| `PX_TO_PT` | `72 / 96` (96 DPI 이미지 픽셀 → PDF 포인트) |

- `paper === 'original'`(원본 비율): 페이지 크기가 이미지 크기를 96 DPI 기준으로 그대로 따른다 — `pageW = imgW * PX_TO_PT`, `pageH = imgH * PX_TO_PT`. 방향 선택은 비활성화된다.
- A4 · Letter: `landscape = orientation === 'landscape' || (orientation === 'auto' && imgW > imgH)` 로 가로/세로를 정한다.
- 여백 상자 `boxW = max(pageW - margin*2, 1)` · `boxH = max(pageH - margin*2, 1)` 안에 `scale = min(boxW/imgW, boxH/imgH)` 로 비율을 유지하며 가운데 정렬(`drawX`, `drawY`)해 `page.drawImage` 한다.

### 4.3 이미지 임베드

- `image/png` → `pdf.embedPng`, `image/jpeg` · `image/jpg` → `pdf.embedJpg`.
- 그 외(WEBP · GIF · BMP 등) → `<img>` 로 열어 원본 크기 캔버스에 그리고 PNG Blob 으로 변환한 뒤 `embedPng` (`convertImageToPng`). 캔버스를 만들지 못하면 `이미지를 변환할 캔버스를 만들 수 없습니다.`, 실패하면 `이미지를 PNG로 변환하지 못했습니다.`.

### 4.4 Searchable PDF — 투명 텍스트 레이어

- **폰트**: `loadOcrFont()` 가 `import('../assets/fonts/NotoSansKR-subset.ttf?url')` 로 URL 을 지연 로딩하고 `fetch` → `ArrayBuffer`. 실패 시 `한글 텍스트 레이어용 폰트를 불러오지 못했습니다.`.
- `fontBytes && ocrPages.length > 0` 일 때만 `pdf.registerFontkit(fontkit)` + `await pdf.embedFont(fontBytes, { subset: true })` — OCR 을 쓰지 않으면 폰트 · fontkit 을 아예 로드하지 않는다.
- `drawInvisibleTextLayer(page, ocrFont, ocr, box)` — `ocrPages.find(entry => entry.fileId === item.id)` 인 페이지에만 얹는다.
  - `supported = new Set(font.getCharacterSet())`, `sanitizeForFont(text, supported)` 로 폰트에 없는 코드 포인트를 제거한다.
  - 단어 상자 `boxPx = height * sy`; `boxPx < 1.5` 이면 건너뛴다.
  - `fontSize = boxPx * 0.86`; `font.widthOfTextAtSize(text, fontSize)` 가 목표 폭 `width * sx` 보다 크면 그 비율만큼 축소(`fontSize = Math.max(1, fontSize * (targetWidth / naturalWidth))`).
  - 좌표: `tx = drawX + x * sx`, `top = drawY + drawH - y * sy`, `ty = top - boxPx * 0.9` (Vision 은 이미지 좌상단 기준, PDF 는 좌하단 기준이라 y 를 뒤집는다). `page.drawText(text, { x: tx, y: ty, size: fontSize, font, opacity: 0 })`.
  - 인코딩할 수 없는 글자는 `try/catch` 로 건너뛰고 나머지 텍스트 레이어를 계속 만든다.
- 화면에는 원본 이미지만 보이고, PDF 뷰어의 검색 · 복사에서만 텍스트가 잡힌다.

### 4.5 실행 · 결과

- `MergeStep.handleBuildPdf`: `await import('../../utils/pdfEngine')` 로 모듈을 지연 로딩 → `ocrActive ? await loadOcrFont() : undefined` → `buildPdfFromImages({ items: files.map(f => ({ id: f.id, file: f.file })), options: pdfOptions, ocrPages: ocrActive ? ocrPages : [], fontBytes })` → `setResult({ kind: 'pdf', mode, fileName: outputName, blob, images: [], pageCount, totalBytes: bytes, durationMs, ocrApplied: ocrActive, ocrPages: ocrActive ? ocrPages : [] })` → `/complete`.
- 실행 중에는 상단 고정 바 버튼이 `PDF 만드는 중…` 로 바뀌고, 실패하면 `PDF를 만드는 중 오류가 발생했습니다.`(또는 원본 오류 메시지)를 인라인으로 보여 준다.
- `ocrActive = isImageMode && ocrEnabled && ocrPages.length > 0` — 텍스트 인식을 건너뛰었거나 성공 페이지가 없으면 일반 PDF 가 된다.
- 내보내기 파일명: `sanitizeFileNamePart` → `finalizeFileNamePart(value, defaultBase, '.pdf')` — 금지 문자(`\ / : * ? " < > |`) · 제어 문자 제거, 끝의 `.pdf` 중복 제거, 80자 제한, 비면 기본값 `Oxstone_PDF_OCR_YYYYMMDD-HHmmss`(`MergeStep.tsx` `defaultBaseName()` — `65c1bf7` 에서 `PDF_OCR_Studio_…` → 변경). 확장자 `.pdf` 는 입력칸 오른쪽에 고정 표시된다.

---

## 5. PDF → Image 변환

`MergeStep.handleConvertImages`:

- `await import('../../utils/pdfToImages')` → `renderPdfPageRefsToImages(pageRefs, { format: imageOptions.format, scale: imageOptions.scale }, onPage)`.
- 기본 옵션(`imageOptions`): `{ format: 'png', scale: 2 }` — PNG · 2x(216 DPI). 화면 라벨은 `PNG`(`무손실`) / `JPG`(`용량 작음`), `1x`(`108 DPI`) / `2x`(`216 DPI`).
- 결과 이미지 이름: `{원본 PDF 파일명}_p{페이지 번호 2자리}.{format}` — 예: `계약서_p01.png`. `sourceBase = baseName(sourceFileName ?? file.name) || 'page'`, 페이지 번호는 `String(source.pageNumber ?? index + 1).padStart(2, '0')`.
- `setResult({ kind: 'images', fileName: outputName, blob: null, images, pageCount: images.length, totalBytes: 합계, durationMs, ocrApplied: false, ocrPages: [] })` → `/complete`.
- `outputName` 의 기본 ZIP 이름은 `{첫 PDF 파일명}_images.zip`(`defaultBaseName(files)` → `${firstSourceBaseName(files)}_images`). 변환 설정 화면에는 ZIP 파일명 입력칸이 없고, 완료 화면에서 ZIP 을 내려받을 때 파일명을 입력받는다.
- 변환 설정 화면에서도 `ImageGrid` 바둑판으로 순서를 드래그 · 선택 · 삭제할 수 있고, 선택 바의 `보정` · `원본` 은 PDF 페이지 모드에서는 비활성(`PDF 페이지는 보정할 수 없습니다` · `PDF 페이지는 되돌릴 원본이 없습니다`).

---

## 6. 완료 · 다운로드 — `CompleteStep` · `zip.ts` · `download.ts`

### 6.1 완료 화면 다운로드 규칙

| 결과 | 동작 |
| --- | --- |
| `kind: 'pdf'` | `downloadBlob(result.blob, result.fileName)` — 버튼 `다운로드` |
| 이미지 · 선택 0장 | `전체 다운로드 (ZIP)` → `downloadZip(imageList)` |
| 이미지 · 1장 선택 | 모달 없이 즉시 `downloadBlob(selectedImages[0].blob, selectedImages[0].name)` |
| 이미지 · 2장 이상 선택 | `선택한 N장 다운로드 (ZIP)` → `downloadZip(selectedImages)` |
| 타일별 다운로드 아이콘 | 해당 이미지만 `downloadBlob(image.blob, image.name)` |

- `downloadZip(images)`: `promptZipFileName(defaultZipBase)` (SweetAlert2 입력 모달, `data-testid="zip-filename-input"`, 기본값 = `baseName(result.fileName) || 'images'`, 최대 80자, 확장자 `.zip` 은 `finalizeFileNamePart` 로 정리) → 취소하면 아무것도 하지 않음 → `const { createZip } = await import('../../utils/zip')` → `createZip(images.map(image => ({ name: image.name, data: image.blob })))` → `downloadBlob(zipBlob, `${entered}.zip`)`.
- 결과 요약: 파일명 · 페이지 수 · 파일 크기 · 처리 시간 · (Image → PDF) 텍스트 인식 `Searchable PDF 적용 · N페이지` / `건너뜀`. OCR 결과가 있으면 `인식된 텍스트 보기` 접기 패널에서 페이지별 인식 텍스트를 보여 준다.

### 6.2 ZIP 생성기 — `utils/zip.ts` (외부 라이브러리 없음)

> **주의**: ZIP 은 `jszip` 같은 외부 라이브러리를 쓰지 않는다. `package.json` 에 ZIP 의존성은 없고, `utils/zip.ts` 의 **자체 최소 ZIP 생성기**(STORE 방식 · 무압축)가 만든다. PNG · JPG 는 이미 압축돼 있어 압축 없이 묶어도 충분하고, 외부 의존성 없이 브라우저에서 바로 만든다.

- `createZip(entries: { name: string; data: Blob | Uint8Array | string }[]): Promise<Blob>` (`application/zip`).
- `CRC_TABLE`(다항식 `0xedb88320`) 로 `crc32(bytes)` 계산, `dosDateTime(date)` 로 MS-DOS 시각(2초 단위)을 만든다.
- 항목마다 **Local file header**(`0x04034b50`, 30바이트 + 이름, 버전 20, UTF-8 파일명 플래그 `0x0800`, 압축 방식 `0` = store, CRC32, 크기 2회, 이름 길이) + 데이터 + **Central directory header**(`0x02014b50`, 46바이트 + 이름, 로컬 헤더 오프셋)를 쌓고, 마지막에 **EOCD**(`0x06054b50`, 22바이트)를 붙여 하나의 `Blob` 으로 반환한다.
- `string` 항목은 `TextEncoder`, `Uint8Array` 는 그대로, `Blob` 은 `arrayBuffer()` 로 바이트를 읽는다.

### 6.3 파일 저장 — `utils/download.ts`

- `downloadBlob(blob, fileName)`: `URL.createObjectURL(blob)` → 숨긴 `<a download rel="noopener">` 를 만들어 `click()` → 제거 → 4초 뒤 `URL.revokeObjectURL`. 서버를 거치지 않는다.
- `toArrayBuffer(bytes: Uint8Array)`: 독립적인 `ArrayBuffer` 로 복사(pdf-lib `save()` 결과인 `Uint8Array` 를 `Blob` 에 넣기 위해).

---

## 7. 텍스트 인식(OCR) — 무료 로컬 · Google Cloud Vision (BYOK)

### 7.0 두 방식 선택 — 엔진 카드 추천 가이드 (`OcrEngineCards`)

`OcrStep` 실행 전 화면에는 `OcrEngineCards` 2단 카드가 항상 보이고, 카드마다 **어떤 상황에 맞는지 추천 한 줄**(`ocr.engine.free.fit` · `ocr.engine.google.fit`)이 붙고, **여러 언어 문서 안내**(`ocr.engine.google.multilang`)는 Google API 카드 추천 칩 아래 작은 회색 보조 문장으로만 둔다(무료 카드에는 두지 않는다). 화면 문구에는 기술 용어를 쓰지 않는다(7개 언어 `messages_*.properties` 동기화).

| | 무료 (기본 품질) `free` | Google API (고품질) `google` |
| --- | --- | --- |
| 카드 추천 한 줄 | 추천: 또렷한 인쇄체 · 한 가지 언어 문서 · 키 없이 바로 | 추천: 손글씨 · 표/도장 양식 · 대량 (훨씬 빠름) |
| 여러 언어 안내 | 없음 | 한국어+일본어처럼 여러 언어가 섞인 문서도 언어를 자동으로 감지해 인식합니다. (추천 칩 아래 작은 회색 글씨) |
| 설명 | API 키 불필요 · AI가 브라우저 안에서 인쇄체 인식 · 손글씨는 어려움 | 개인 API Key 필요 · 인쇄체 + 손글씨 |
| 특징 칩 | 브라우저에서 처리 · AI 로컬 인식 · 40개 이상 언어 · 검색 가능한 PDF | 손글씨 인식 · 월 1,000장 무료 · Drive 키 동기화 |
| 언어 선택 | 검색 가능한 **단일 언어 콤보**(40개 중 언어 하나 · 라벨은 언어 이름만 · 콤보 아래 `영어는 기본으로 함께 인식됩니다.`) | 없음 — Vision 자동 감지 |
| 페이지 분할 · 줄 상자 | PP-OCRv5 검출(DBNet)이 회전 사각형으로 줄을 찾고, 읽기 순서 정렬(`COLUMN_SPLIT_RATIO = 1.5`) 뒤 줄별 인식 | Vision 자체 레이아웃 |
| 처리 | PP-OCRv5 ONNX Worker(브라우저 로컬 · 서버 미전송) | 브라우저 → `vision.googleapis.com` 직접 POST(BYOK) |
| 순서 · 타임아웃 | **한 장씩 순서대로**(`concurrency = 1`) · 300초 | 5병렬 · 30초 |

- 방식을 정하고 실행한 뒤 `방식 변경` 을 누르면 같은 카드가 다시 열려 다른 방식으로 바꿔 다시 실행할 수 있다. 방식 선택 전에는 실행 버튼 대신 `인식 방식을 먼저 선택해 주세요` 안내가 나온다.
- 무료를 고르면 아래 `LocalOcrPanel`(검색 가능한 언어 콤보 하나 · 브라우저 처리 안내 · Searchable PDF 안내)이, Google API를 고르면 `OcrSettingsBar`(API 키 입력칸 · 키 저장 방식 라디오 · Searchable PDF 안내)가 보인다.
- 두 방식 모두 결과는 같은 `OcrPageResult`(text · 줄별 bbox)로 모여 동일한 Searchable PDF 파이프라인(`applyOcr` → `MergeStep`)으로 이어진다.

### 7.0.1 무료 (기본 품질) — 브라우저 로컬 AI OCR (`PP-OCRv5 ONNX`)

- **엔진**: `PaddleOCR PP-OCRv5` mobile ONNX(검출 `det` + 언어 그룹별 인식 `rec`)를 전용 Web Worker `workers/paddleOcrWorker.ts` 안에서 `onnxruntime-web@1.31.1` 으로 실행한다. **기존 무료 OCR 의존성 · 관련 코드 · 번들은 `9be4960` 에서 완전히 제거됐다**(package.json 0건 · 빌드 번들 0건). 모델 파일은 앱 번들 · 서버에 넣지 않는다.
- **모델 7종** — 모두 Apache-2.0 · Hugging Face **커밋 고정(rev) URL** · `sha256` 검증 · Cache API **`pdf-ocr-paddle-v1`** (`utils/paddleOcrModels.ts`):

| 모델 | 그룹 · 읽는 언어 | 크기 | SHA-256 앞 8자 |
| --- | --- | --- | --- |
| `PADDLE_DET_MODEL` — PP-OCRv5 mobile det | 검출 공용(모든 언어) | 4,826,518 B (약 4.6 MiB) | `a4319856` |
| `PADDLE_REC_MODELS.ko` — korean PP-OCRv5 mobile rec | 한국어 + 영어 | 13,418,787 B (약 12.8 MiB) | `92f0b778` |
| `PADDLE_REC_MODELS.en` — en PP-OCRv5 mobile rec | 영어 전용 | 7,848,423 B (약 7.5 MiB) | `b5f833df` |
| `PADDLE_REC_MODELS.latin` — latin PP-OCRv5 mobile rec | 라틴 문자 31개 코드 + 영어(32개 언어) | 8,042,023 B (약 7.7 MiB) | `78881130` |
| `PADDLE_REC_MODELS.cjk` — PP-OCRv5 mobile rec | 중국어(간체 · 번체) + 일본어 + 영어 + 병음 | 16,534,782 B (약 15.8 MiB) | `da72dc72` |
| `PADDLE_REC_MODELS.eslav` — eslav PP-OCRv5 mobile rec | 러시아어 · 불가리아어 · 우크라이나어 · 벨라루스어 + 영어 | 7,887,627 B (약 7.5 MiB) | `b3018ef2` |
| `PADDLE_REC_MODELS.vi` — 커뮤니티 파인튜닝(dekthedev, Apache-2.0) | 베트남어 + 영어 | 8,068,048 B (약 7.7 MiB) | `7b024adc` |

- **첫 다운로드 용량**(검출 + 그룹 인식 합계, `paddleOcrDownloadBytes(group)` — 1024² 기준 MiB): `ko` **18,245,305 B(17.4 MiB)** · `en` 12,674,941 B(12.1 MiB) · `latin` 12,868,541 B(12.3 MiB) · `cjk` 21,361,300 B(20.4 MiB) · `eslav` 12,714,145 B(12.1 MiB) · `vi` 12,894,566 B(12.3 MiB). 문자 사전(`utils/paddleDicts/*.ts` — 모델 출력 클래스 순서 그대로)은 필요한 그룹만 `loadPaddleDict(group)` 로 지연 import 한다(클래스 `0 = blank`, `1..N = 사전 글자`, `N+1 = 스페이스`).
- **언어 카탈로그 — 검색 가능한 단일 언어 콤보(`OcrLanguageCombo`)**: `LOCAL_OCR_LANGUAGE_CATALOG` **40개**(주요 7개 언어가 앞, 나머지는 같은 모델 그룹별: `ko` 1 · `en` 1 · `latin` 31 · `cjk` 2 · `eslav` 4 · `vi` 1). `LocalOcrPanel` 에는 콤보 **하나**만 있고 한 번에 **언어 하나**를 고른다. 기본값은 `defaultLocalOcrLangFor(화면 언어)` — 사이트 언어와 자동으로 같게(`en` · `es` · `ja` · `zh-cn` · `ru` · `vi` → 같은 코드, 그 밖은 `ko`) `usePdfWorkflowStore.ocrLang` 에 보관한다. 콤보 라벨은 주요 7개 언어만 번역(`ocr.local.lang.*`)하고 나머지는 현지어 이름만 쓴다(`localOcrLangLabel` — `(영어 포함)` 같은 꼬리표 없음). 콤보 아래 한 줄 `ocr.local.combo.hint`(영어는 기본으로 함께 인식됩니다.)로 영어가 함께 인식된다는 점을 알린다. 목록의 작은 줄에는 다른 이름들(현지어 · 영문 · 한국어)을 보여 준다. 검색(`filterLocalOcrLanguages`)은 코드(`spa`, `kor`) · 현지어(`日本語`) · 영문(`French`) · 한국어(`프랑스어`) · 별칭을 모두 훑고, NFD → 발음 기호 제거 → 소문자 정규화로 `francais` → Français 도 찾는다. ↑/↓/Enter · Esc · 바깥 탭으로 닫는다. 예전 체크카드 다중 선택과 `+ 언어 추가` 시트는 삭제됐다.
- **모델 캐시 — Cache API `pdf-ocr-paddle-v1`**: URL 단위 단일 비행(`modelFlights`) + 그룹 단위 단일 비행(`assetFlights`) — 같은 모델을 기다리는 모든 태스크가 약속 하나를 함께 기다린다. 다운로드 · 캐시는 스캔 보정 모델과 같은 `fetchModelWithProgress`(`cacheName: 'pdf-ocr-paddle-v1'` · `expectedSha256` · `expectedTotalBytes`)를 쓴다. 캐시에 검출 · 인식 URL 이 모두 있으면 `isLocalOcrLangReady(lang)` 이 true 라 다운로드 단계를 건너뛴다. IndexedDB · localStorage 는 쓰지 않고, PWA precache · Workbox `runtimeCaching` 에도 없다(`vite.config.ts` 주석 — Cache API 가 단독 관리 · 이중 캐싱 방지).
- **다운로드 진행 — `OcrToolPrepareToast`**: 처음 쓰는 그룹일 때만(`phase === 'downloading'`) 상단 고정 토스트(`ocr-tool-prepare-toast` · `document.body` 포털 · `pointer-events-none`)가 뜬다. 검출 + 인식 모델의 **실제 바이트**를 합산한 `{ percent(0~99), loadedBytes, totalBytes }` 로 `3.2 / 17.4 MB · 18%` 형식(1024² 기준 1자리 MB)을 보여 주고(`ocr.local.progress.downloading` · `ocr.tool.prepareDesc` — `‘한국어’ 인식 데이터를 기기에 준비하고 있어요`), `data-percent` · `data-loaded-bytes` · `data-total-bytes` 를 노출한다. 끝나면 저절로 사라지고 캐시 히트면 깜빡임 없이 바로 인식으로 들어간다.
- **순차 큐 `concurrency = 1`**: `getLocalOcrConcurrency()` 는 항상 **1**(Google API 는 `OCR_MAX_CONCURRENCY = 5` 유지). 같은 `TaskQueue` 가 한 장씩 꺼내고, `acquireWorker` 가 같은 그룹의 **단일 warm Worker · ONNX 세션**을 배치 동안 계속 재사용한다(`pool` · `busy` · `releaseWorker`). 모바일 · PC 모두 탭 OOM 을 막고 모델 재다운로드 · 세션 재초기화를 없앤다. 다른 그룹의 워커가 남아 있으면 `disposeLocalOcrWorker()` 로 정리한다(같은 그룹의 언어는 인식 모델을 공유). 실행 중 상단 고정 바의 `ocr-concurrency-badge` 는 무료에서 **`한 장씩 순서대로 인식`**(`ocr.local.serial`), Google API에서 `최대 5개 병렬` 을 보여 준다.
- **태스크 · 타임아웃**: `createLocalOcrTask(item, lang, onProgress)` 가 `LocalOcrQueuedTask`(`execute(signal)`)를 만든다. `LOCAL_OCR_TASK_TIMEOUT_MS = 300_000`(300초 — 저사양 WASM 대비), 세션 초기화 `INIT_TIMEOUT_MS = 240_000`(240초). 이미지는 `createImageBitmap` → 캔버스 `getImageData(willReadFrequently)` RGBA 로 디코딩해 `Transferable` 로 워커에 넘긴다. 결과는 Vision 과 같은 `OcrPageResult { fileId, fileName, pageIndex: 1, text, lines[{ text, bbox }], width, height }`.
- **Worker 프로토콜(`utils/paddleOcrWorkerProtocol.ts`)**: `init`(det · rec 바이트 Transferable + `dict` + `useWebgpu`) → `recognize`(RGBA Transferable · `width` · `height` · `hangulRules`) → `progress { stage: 'det' | 'rec', percent }` · `result { ok: true, value }` / `{ ok: false, error }` · `cancel { id }`. 워커 안에서는 promise 체인으로 요청을 직렬 실행하고, `cancel` 은 `cancelledIds` 에 넣어 다음 줄 크롭 전에 멈춘다. `disposeLocalOcrWorker()` 는 세대(`generation`)를 올리고 워커를 종료하며 진행 중 다운로드 · 자산 약속을 취소한다.
- **실행 백엔드 — 데스크톱 Chromium WebGPU 우선 · WASM 폴백(`shouldUseWebGpu` · `createSessions`)**: `shouldUseWebGpu()` 가 **데스크톱 Chromium**(UA 에 `Chrome/` 이 있고 모바일 UA 가 아님)이면서 `navigator.gpu.requestAdapter` 가 있을 때만 WebGPU 를 요청한다. 워커는 하드웨어 어댑터(`!isFallbackAdapter`)를 확인한 뒤 `onnxruntime-web/webgpu` 빌드로 세션을 만들고(`executionProviders: ['webgpu', 'wasm']`), 세션 준비가 실패하면 `webgpuBlocked = true` 로 그 Worker 는 WASM 고정, 추론 중 오류도 WASM 세션을 새로 만들어 한 번만 재시도한다. 모바일 · Safari · Firefox 는 WASM 고정. WASM 은 `onnxruntime-web/wasm` · `wasmPaths` 는 jsDelivr `onnxruntime-web@1.31.1/dist/` · **`numThreads = 1`** · `proxy = false`(COOP/COEP 없는 정적 호스팅에서도 동작 · 탭 크래시 방지).
- **파이프라인 — 순수 계산부 `utils/paddleOcrCore.ts`**(DOM · ORT 의존 없음):
  1. **검출 전처리 `buildDetInput`** — 긴 변 ≤ **`DET_LIMIT_SIDE = 960`**(`ratio = min(960 / max(w, h), 1)`), 가로 · 세로를 32 배수로 반올림(최소 32), 양선형 보간, **BGR** + ImageNet mean(0.485 · 0.456 · 0.406) / std(0.229 · 0.224 · 0.225) 정규화 Float32 NCHW.
  2. **검출 추론** → 확률맵 `[1, 1, H, W]`.
  3. **DBNet 후처리 `dbPostprocess`** — `DET_THRESH = 0.3` 이진화 → 8연결 요소(스택 flood fill · 최소 4px) → 평균 확률 `≥ DET_BOX_THRESH = 0.6` → 볼록 껍질(Andrew monotone chain) → 최소 넓이 외접 회전 사각형(`minAreaRect`) → 최소 변 `DET_MIN_SIZE = 3` 미만 제거 → **unclip** `delta = area × DET_UNCLIP_RATIO(1.5) / (2 × (w + h))` 만큼 사방 확장 → 후보 상한 `DET_MAX_CANDIDATES = 1000` → 원본 픽셀 좌표로 되돌리고 테두리 클램프 · 좌상/우상/우하/좌하 순 정렬. 진행률 `det = 15%`.
  4. **읽기 순서 `sortLinesReadingOrder`** — 줄 높이 중앙값 기준으로 세로로 뚫린 가장 왼쪽 빈칸의 폭이 **`COLUMN_SPLIT_RATIO = 1.5` × 중앙값** 이상이고 양쪽 줄이 각각 2개 이상이면 2단으로 나눠 왼쪽 단을 위→아래로 다 읽은 뒤 오른쪽 단을 읽는다(재귀). 유효한 빈칸이 없으면 줄 높이 행 기준으로 정렬한다(`sortRows` — 세로 겹침 ≥ 50% 이면 같은 행, 왼→오른쪽). 실측 2단 안내문은 **66줄 · 66박스**로 단 순서가 유지됐다. (편집기에서 수정한 줄을 원본 단어 상자에 다시 매핑할 때 쓰는 단 간격 기준 `COLUMN_GAP_RATIO = 3` 은 `utils/ocrTextEdit.ts` 에 그대로 유지된다 — §7.7 · 7.0.2 참고.)
  5. **회전 박스 크롭 `cropQuad`** — 검출 사각형(회전 직사각형)을 평행사변형 양선형 보간으로 원본 픽셀에서 잘라 RGB 크롭을 만든다. 세로로 긴 크롭(높이 / 너비 ≥ 1.5)은 `rotateCrop90` 으로 반시계 90° 돌려 가로로 읽는다.
  6. **인식 전처리 `buildRecInput`** — 높이 **`REC_HEIGHT = 48`**, 너비는 비례(`ceil(48 × w / h)`, 최대 `REC_MAX_WIDTH = 3200`), `x / 127.5 − 1`, BGR NCHW Float32.
  7. **인식 추론 → CTC greedy `decodeCtc`** — 출력 `[1, T, C]`, 클래스 `0 = blank`, `1..N = 사전 글자`, `N+1 = 스페이스`. 반복 축소 → blank 제거 → 사전 매핑, 신뢰도는 채택한 시점의 최대 확률 평균. **`CTC_DROP_SCORE = 0.5`** 미만 줄은 버린다. 줄마다 `rec` 진행률을 `15% → 100%` 로 보낸다.
  8. **한국어 최소 후처리 `polishOcrText(text, hangulRules)`** — 공백 정리 후 `! ?` 뒤에 바로 글자가 붙으면 한 칸 띄운다. `hangulRules`(인식 그룹이 `ko` 일 때만)는 한글 뒤 `.` · `,` 다음에 한글이 붙은 경우만 띄우고, 한글 뒤 문장부호 앞 공백을 없앤다. **숫자 천 단위(1,234) · 소수점(1.5) · 날짜(2027-01-02) · URL · 시간(1:23)은 건드리지 않는다.**
  9. **결과** — `lines: TextLineBox[] { text, bbox(축 정렬), confidence(소수 3자리) }`, `width` · `height` · `provider` · `detected`(검출 수) · `timings { preprocessMs, detMs, recMs, postprocessMs, totalMs }`. 진단용으로 개발자 콘솔에만 `console.debug('[paddle-ocr]', …)` 를 남기고 화면에는 나오지 않는다.
- **실측 벤치마크(2027-01-02, `9be4960` 라이브 배포 실측)**: 한영 혼용 문서 **5/5줄 일치** — WASM 추론 **`918ms`**, 라이브 첫 실행은 17.4MB(검출 + 한국어 인식 모델) 다운로드 포함 **`2,398ms`**. 2단 안내문 **66줄 · 66박스**. (기기 · 네트워크에 따라 달라진다.)
- **실행 중 안내 · 중단 · 실패**: 무료 인식이 실행 중(`busy && ocrEngine === 'free'`)이면 상단 고정 바에 **화면 이탈 주의 배너**(`ocr-local-stay-notice` · amber · `인식이 끝날 때까지 이 화면을 벗어나지 말아 주세요. 다른 앱으로 이동하거나 탭을 내리면 작업이 멈출 수 있어요.`)가 붙고, 진행 문구 `ocr-local-progress` 는 `ocr.local.progress.*` — 다운로드 `인식 도구 준비 중… NN%` · 준비 `인식 준비 중…` · 인식 `인식 중… NN%`(완료 수 + 진행 중 진행률 ÷ 전체 장수) — 를 보여 준다. `중단`(`handleStop`)은 `queue.cancel()` · `disposeLocalOcrWorker()` 로 워커를 종료하고 진행 · 대기 항목만 `idle` 로 되돌린다(성공 페이지 · 실패 표시 · 스캔 이미지 보존, `방식 변경` 즉시 재노출). 실패한 항목은 커버에 `무료 인식 오류` 배지(`ocr.error.local.label` · `classifyOcrError` 가 `LocalOcrError` → code `local` · retryable)로 표시되고 실패 필터 재시도로 같은 큐에 다시 넣는다. 오류 안내(`ocr.error.local.hint`)는 인터넷 연결(처음 받는 모델)과 이미지 상태를 확인하게 한다.
- **화면 문구**: 무료 인식 안내에는 기술 용어를 쓰지 않는다 — `무료 인식은 브라우저에서 처리되어 이용 요금이 없습니다.`, `이미지와 인식 결과는 이 브라우저 안에서만 처리되며 서버로 전송되지 않습니다.` 등. 화면에는 모델 형식(ONNX) · 엔진(PaddleOCR) · 실행 백엔드(WASM · WebGPU) 이름을 노출하지 않는다.

### 7.0.2 편집기 줄 재매핑 — 넓은 단 간격 분리 (`utils/ocrTextEdit.ts`)

- 무료 AI 인식 결과(`OcrPageResult.lines`)는 줄별 `bbox` 하나와 텍스트를 가진다. 이미지 위 편집기에서 한 줄을 고치면 `rebuildEditedOcrLines` · `buildEditedLineBoxes` 가 원본 단어 상자(`ocr.lines`)에 다시 매핑한다.
- **넓은 단 간격 분리**: 한 줄 안 인접한 두 단어 사이 가로 여백이 그 줄 단어 높이 중앙값 × **`COLUMN_GAP_RATIO = 3`**(3.0배) 이상이면 2단 컬럼 · 표 칸 사이 빈칸으로 보고 **별도 박스로 나눈다**(`splitWordsByWideGap`). 일반 띄어쓰기(단어 높이의 0.2~0.8배)는 쪼개지지 않는다. 나뉜 조각의 텍스트는 원문 줄을 글자 수에 맞춰 나눠 배분하고(`splitLineTextBySegments`), 어긋나면 단어 텍스트를 붙여 대신한다.
- 2단 **읽기 순서**를 정하는 인식 단계의 `COLUMN_SPLIT_RATIO = 1.5`(§7.0.1 4번)와는 쓰는 곳이 다르다 — 인식 결과 순서는 1.5배, 편집기 줄 재매핑의 박스 분리는 3.0배다.

### Google API (고품질) — Cloud Vision (BYOK)

### 7.1 불변 규칙

- **키는 사용자 본인 것(BYOK)** 이고 **브라우저 RAM(Zustand `ocrApiKey`)에만** 있다. `usePdfWorkflowStore` 는 `persist` 미들웨어를 쓰지 않고, `taskQueue.ts` 주석에도 "API 키가 담긴 URL 이 태스크 객체에 들어 있으므로 브라우저 메모리에서만 다루고 저장소(localStorage · sessionStorage) · 서버로 보내지 않는다"고 명시한다.
- 요청은 브라우저 → `https://vision.googleapis.com/v1/images:annotate?key=…` 로 **직접** 나간다. 서버는 이 요청을 보지도 받지도 않는다.
- 키 입력란(`OcrSettingsBar`)은 `type=password` + 표시/숨기기 버튼이고, 저장 방식 라디오는 **`임시 (미저장)`(기본) | `Google Drive`** 다. 임시는 탭 메모리에만 있고, Google Drive를 고르면 `drive.appdata` 앱 전용 폴더에만 저장된다(평문 `localStorage` 미사용). Cloud Vision API(`vision.googleapis.com`) 와 이름이 비슷한 **Vision AI API** 는 다른 서비스라는 안내(`data-testid="vision-api-service-guide"`)가 붙어 있다.
- 과금: Google Cloud Vision 월 1,000페이지 무료 한도 안에서 사용자 계정으로 과금된다(ADR-009). 화면에도 `최대 5개씩 병렬로 요청합니다.` 만 표시한다.

### 7.2 요청 형식 — `createOcrTask` (`utils/ocr.ts`)

| 상수 | 값 |
| --- | --- |
| `VISION_ENDPOINT` | `https://vision.googleapis.com/v1/images:annotate` |
| `OCR_REQUEST_TIMEOUT_MS` | `30_000` (30초) |
| `OCR_MAX_CONCURRENCY` | `5` |

- `createOcrTask(item: { id, file, width?, height? }, apiKey, signal?) → Promise<OcrQueuedTask>`.
- `signal` 이 이미 aborted 면 `DOMException('텍스트 인식이 취소되었습니다.', 'AbortError')`; 파일을 `FileReader.readAsDataURL(blob)` 로 읽어 data URL 의 `,` 뒤(**base64**)만 잘라낸다. 그 사이 abort 되면 같은 AbortError.
- 요청 본문:

```json
{
  "requests": [
    {
      "image": { "content": "<base64>" },
      "features": [{ "type": "DOCUMENT_TEXT_DETECTION" }]
    }
  ]
}
```

  **언어 힌트(`imageContext`)는 보내지 않는다** — Vision 이 이미지의 언어를 스스로 판별한다(소스 주석 그대로). 요청은 이미지 1장 = 1 POST.
- URL: `${VISION_ENDPOINT}?key=${encodeURIComponent(apiKey)}` · `method: 'POST'` · `headers: { 'Content-Type': 'application/json' }` · `timeoutMs: OCR_REQUEST_TIMEOUT_MS`.
- 태스크 객체: `OcrQueuedTask extends QueuedPostTask<OcrPageResult>` — `{ key: item.id, fileId: item.id, fileName, order(1-based 표시 순서), url, request, timeoutMs, parseResponse }`.

### 7.3 응답 파싱 (`ocr.ts`)

- `parseResponse(json)`: `responses[0]` 를 꺼내 `visionResponseError(first)` 로 개별 이미지 오류를 먼저 검사한 뒤 `parseVisionResponse(first)`.
- `visionResponseError`: Vision 이 HTTP 200 안에 `responses[0].error { code, message, status }` 를 담아 줄 때 `TaskHttpError` 로 변환한다. `google.rpc.Code → HTTP 상태` 매핑 `RPC_CODE_TO_HTTP`: `3→400(INVALID_ARGUMENT)`, `4→504(DEADLINE_EXCEEDED)`, `7→403(PERMISSION_DENIED)`, `8→429(RESOURCE_EXHAUSTED)`, `13→500(INTERNAL)`, `14→503(UNAVAILABLE)`, `16→401(UNAUTHENTICATED)`. 매핑이 없으면 `httpStatus` 는 undefined 이고 `rawMessage` 는 `HTTP 200 · {status} — {message}`.
- `parseVisionResponse`: `fullTextAnnotation.text` 를 전체 `text` 로, `pages → blocks → paragraphs → words` 를 순회하며 단어마다 `boundingBox.vertices` 의 최소 x/y 와 최대 x/y 로 `bbox { x, y, width, height }` 를 만든다. `word.symbols` 의 `text` 를 이어 붙인 `wordText` 가 비었거나 vertices 가 없으면 건너뛴다. 배열 이름은 `lines` 지만 실제로는 **단어(word) 단위 박스**다(Vision 원본 이미지 픽셀 좌표 기준).
- 결과 `OcrPageResult { fileId, fileName, pageIndex: 1, text, lines, width: item.width ?? 0, height: item.height ?? 0 }`.

### 7.4 태스크 큐 — `TaskQueue` (`utils/taskQueue.ts`)

범용 슬라이딩 윈도우 비동기 POST 태스크 큐. OCR 은 `new TaskQueue<OcrPageResult, OcrQueuedTask>({ concurrency: OCR_MAX_CONCURRENCY, onTaskUpdate })` 로 쓴다.

| 항목 | 내용 |
| --- | --- |
| 기본값 | `DEFAULT_TASK_CONCURRENCY = 5` · `DEFAULT_TASK_TIMEOUT_MS = 30_000` (`Math.max(1, Math.floor(concurrency))`) |
| 태스크 | `QueuedPostTask { key, url, request: Omit<RequestInit, 'signal'>, timeoutMs?, parseResponse(json) }` — `tasksByKey: Map<key, task>` 로 원본 보관, `order: string[]` 로 등록 순서 유지 |
| 실행 방식 | `pump()` — `inFlight.size < concurrency && pending.length > 0` 이면 빈 슬롯만큼 즉시 `run(task)`. **1개가 끝나는 즉시(성공 · 실패 무관)** 다음 태스크를 시작한다(`Promise.all` 청크 방식이 아니다). 같은 key 는 `inFlight` 중이면 중복 실행하지 않는다 |
| 상태 | `queued → running → success \| error`. `onTaskUpdate(key, { status, error?, attempt?, result? })`. `attempt` 는 실행마다 1씩 증가(재시도 시 1 → 2 → 3) |
| 재시도 `retryFailed(keys?)` | 현재 상태가 `error` 인 항목만 `queued` 로 되돌려 기존 `pending` 큐에 합류 → 새 큐 · 새 워커 없이 **다른 태스크가 진행 중일 때도** 호출 가능(live re-enqueue). 이미 `success` · `queued` · `running` 인 항목은 재투입하지 않는다. `keys` 를 생략하면 실패한 모든 태스크. 원본 태스크 객체를 그대로 다시 쓴다 |
| 슬롯 반납 순서 | `inFlight.delete(key)` 를 `emit` **보다 먼저** 한다 — `onTaskUpdate` 안에서 즉시 `retryFailed` 가 불려도 같은 key 가 `inFlight` 에 남아 중복 실행되거나 슬롯 계산이 어긋나지 않는다 |
| 취소 `cancel()` | `canceled = true`, `pending.length = 0`, `controller.abort()` → 진행 중 `fetch` 중단. 생성자 `signal` 이 abort 되면 자동 `cancel()`. `OcrStep` 언마운트 · 페이지 이탈 시 `queue.cancel()` |
| 유휴 `onIdle` | 대기 · 진행 중이 모두 0이 될 때만 한 번 호출(`wasBusy` 추적). 재투입으로 pending 이 남아 있으면 호출되지 않는다 |
| `isRunning` / `pendingCount` / `inFlightCount` | 현재 진행 여부 · 대기 수 · 진행 수 |
| 타임아웃 | `executePostTask` 가 요청별 `AbortController` + `setTimeout(timeoutMs)` 를 걸고, 큐의 `runSignal` 과 연결한다. 만료되면 `TaskTimeoutError(timeoutMs)` — 메시지 `요청 시간이 30초를 초과했습니다.` |
| HTTP 오류 | `!response.ok` → 응답 JSON 의 `{ error: { message, status, details[].reason, errors[].reason } }` 를 읽어 `TaskHttpError { httpStatus, apiStatus, message, rawMessage }` 로 던진다. 본문이 비거나 JSON 이 아니면 `응답 본문을 해석하지 못했습니다. 잠시 후 다시 시도해 주세요.` |

### 7.5 실행 흐름 — `OcrStep.tsx`

1. **실행 전**: API 키 입력란이 비어 있으면 `Google Cloud Vision API 키를 입력하거나, "건너뛰고 다음으로"를 눌러 텍스트 인식 없이 진행해 주세요.` 를 보여 주고 키 입력란에 포커스. `건너뛰고 다음으로`(`handleSkip`)는 `skipOcr()` 후 `/merge`.
2. **`handleRun`**: `resetTaskState()` → 이전 결과를 비우는 `skipOcr()` → `files` 순서대로 `status: 'queued', attempt: 0, order: index + 1` 인 태스크 뷰를 만든다.
3. 모든 파일에 대해 `createOcrTask(...)` 를 `Promise.all` 로 병렬 준비(base64 인코딩). 준비 중 실패한 파일은 `classifyOcrError(caught)` 로 바로 `error` 표시.
4. `new TaskQueue<OcrPageResult, OcrQueuedTask>({ concurrency: OCR_MAX_CONCURRENCY, onTaskUpdate })` 생성 → `queue.enqueue(queuedTasks)`.
   - `success` → `resultsRef.set(key, result)` → `syncSuccessPages()`: `files` 순서대로 성공 페이지를 모아 `applyOcr(pages)`(store `ocrEnabled = true`, `ocrPages = pages`). **부분 성공도 다음 단계에서 쓸 수 있다.**
   - `error` → `classifyOcrError(update.error)` 를 태스크 뷰에 저장.
5. `disposedRef`(언마운트) 뒤에는 상태 갱신을 멈추고, 언마운트 cleanup 에서 `queueRef.current?.cancel()`.
6. `busy = running > 0 || queued > 0` → `setOcrRunning(busy)` 로 store 에 반영(새로고침 · 이탈 경고 `useUnsavedWorkGuard` 가 사용). 언마운트 시 `setOcrRunning(false)`.
7. **다음 단계** — `allSuccess`(`active && !busy && error === 0 && success === total`)면 `다음 단계`; 실패가 있으면 `성공한 N장으로 다음 단계`(성공 0장이면 `텍스트 인식 없이 다음 단계`). `busy` 중에는 건너뛰기 · 다음 버튼 비활성.

```mermaid
sequenceDiagram
  autonumber
  participant U as 사용자
  participant O as OcrStep
  participant Q as TaskQueue
  participant V as Google Cloud Vision

  U->>O: 텍스트 인식 실행 (키는 RAM ocrApiKey)
  O->>O: files → createOcrTask (FileReader → base64)
  O->>Q: enqueue(queuedTasks), concurrency 5
  loop 슬라이딩 윈도우 (최대 5개 병렬)
    Q->>V: POST images:annotate?key=... {features: DOCUMENT_TEXT_DETECTION}
    alt 성공
      V-->>Q: responses[0].fullTextAnnotation
      Q-->>O: onTaskUpdate success { text, lines(단어 bbox) }
      O->>O: resultsRef + applyOcr (파일 순서대로 성공 페이지 반영)
    else 실패 (HTTP · RPC · 30초 타임아웃)
      Q-->>O: onTaskUpdate error
      O->>O: classifyOcrError → 라벨 · 힌트 · retryable
    end
    Q->>Q: 빈 슬롯 즉시 다음 태스크 시작
  end
  U->>O: 실패 항목 재시도 (선택)
  O->>Q: retryFailed(keys) — 원본 태스크 객체 재투입
```

### 7.6 오류 분류 — `classifyOcrError` (`utils/ocrError.ts`)

실패를 `{ code, label, message, hint, httpStatus?, rawMessage?, retryable }` 로 정리한다.

| 코드 | 라벨 | 판정 규칙 | 재시도 가능 |
| --- | --- | --- | --- |
| `rate_limit` | 요청 한도 초과 | `httpStatus === 429` 또는 `RESOURCE_EXHAUSTED` · `QUOTA_EXCEEDED` · `RATE_LIMIT` | ✓ |
| `auth` | API 키 · 권한 오류 | `401` · `403` 또는 `API_KEY_INVALID` · `API KEY NOT VALID` · `PERMISSION_DENIED` · `UNAUTHENTICATED` | ✗ (힌트: Cloud Vision API 인지 · HTTP 리퍼러 제한에 `localhost:5173` · 운영 도메인 포함 확인) |
| `bad_request` | 이미지 · 요청 오류 | `400` · `413` 또는 `INVALID_ARGUMENT` · `FAILED_PRECONDITION` · `OUT_OF_RANGE`, `'이미지를 읽지 못했습니다'` | ✗ |
| `server` | Google 서버 오류 | `500~504` 또는 `INTERNAL` · `UNAVAILABLE` · `DEADLINE_EXCEEDED` | ✓ |
| `timeout` | 응답 시간 초과 | `TaskTimeoutError` · `AbortError` · `TimeoutError` (`30초 안에 … 응답을 받지 못했습니다.`) | ✓ |
| `network` | 네트워크 오류 | `TypeError` 또는 `navigator.onLine === false` (광고 차단기 · 보안 확장 프로그램이 `vision.googleapis.com` 을 막을 수 있다는 힌트) | ✓ |
| `unknown` | 알 수 없는 오류 | 그 외 | ✗ |

### 7.7 화면 표시 — `OcrStep` · `ocr/*`

- **상단 고정 바** (`StickyActionBar testId="ocr-sticky-bar"`): 실행 전에는 장수 · 텍스트 인식 요약 + `이전` · `건너뛰기` · `텍스트 인식 실행`. 실행 후에는 `전체 N · 진행 중 · 대기 · 완료 · 실패` 요약(`role="status" aria-live="polite"`), 현재 방식 칩, 병렬 배지(Google API `최대 5개 병렬` / 무료 `한 장씩 순서대로 인식` — `ocr.local.serial`), 실행 중이면 진행 요약 옆 **`중단`** 버튼(`ocr-stop-button`), 진행 바(성공 초록 · 실패 빨강 · 진행 중 연초록 펄스), 상태 필터 칩(`전체` · `진행 중` · `대기` · `완료` · `실패`), `방식 변경`(실행 중 아닐 때). 무료 실행 중에는 맨 위에 `ocr-local-stay-notice` 이탈 주의 배너가 붙는다.
- **타일 상태** (`OcrTaskGrid`, `TextRecognitionSpinner` — 가운데 `T` 가 든 원형 배지 + 외곽 회전 원호):
  - `대기 중` — 연한 반투명 커버 + 무채색(slate) `T` 원형(회전 없음)
  - `인식 중…` — 반투명 커버 + 녹색(emerald) 회전 `T` 스피너
  - `실패` — 붉은 틴트 커버 + 빨간 `T` 원형 + 짧은 오류 라벨 배지(`data-testid="ocr-error-cover"` · `ocr-error-label`, HTTP 상태 포함)
  - `인식 완료` — 성공 배지(`data-testid="ocr-success-badge"`)
- **실패 항목 재시도 (메인 바둑판을 실패 필터로 전환)**: `실패 항목 재시도 (N)` 버튼(실행 중에도 열 수 있음)이나 실패 타일을 누르면 별도 피커 대신 **메인 바둑판 자체가 `실패` 상태 필터로 바뀌고** 실패한 항목만 보여 준다. 모든 실패 항목이 기본 선택(체크박스)이며, 타일을 눌러 개별 해제·선택하고 `전체 선택`/`전체 해제` · `선택한 N개 다시 시작` · `취소` 를 쓴다. 선택 모드가 열려 있는 동안 **새로 실패한 항목은 자동으로 선택에 추가**하고, 사용자가 체크/해제한 기존 항목은 건드리지 않는다(`knownFailedRef`). `handleRetrySelected` 는 선택한 key 만 `queue.retryFailed(keys)` 로 같은 큐에 즉시 재투입한다 — 다른 항목이 진행 중이어도 멈추지 않으며 빈 슬롯으로 바로 들어간다(무료는 순차 큐 `concurrency = 1` 유지, Google API는 최대 5개 병렬 유지). 재시도 후에는 전체 보기로 돌아가고, 다른 필터를 누르면 선택 모드가 닫힌다. 큐가 취소된 상태면 `다시 시도할 수 없습니다. 텍스트 인식을 새로 실행해 주세요.`.
- **엔진 카드 · 무료 언어 콤보 · 준비 토스트 · 이탈 주의**: 실행 전에는 `OcrEngineCards`(두 카드 + 추천 한 줄 `ocr-engine-card-free-fit` · `ocr-engine-card-google-fit` + Google API 카드의 작은 회색 여러 언어 안내 `ocr-engine-card-google-multilang` — 무료 카드에는 없음) — 무료를 고르면 `LocalOcrPanel`(`ocr-local-panel` · `OcrLanguageCombo` `ocr-lang-combo` · 버튼 `ocr-lang-combo-button`(`data-value`) · 팝오버 `ocr-lang-combo-popover` · 검색 `ocr-lang-combo-search` · 지우기 `ocr-lang-combo-clear` · 목록 `ocr-lang-combo-list` · 빈 결과 `ocr-lang-combo-empty` · 항목 `ocr-lang-option-<code>`(`data-selected`) · 힌트 `ocr.local.combo.hint`), Google API를 고르면 `OcrSettingsBar`. 처음 쓰는 언어 그룹의 모델을 내려받는 동안에는 `OcrToolPrepareToast`(`ocr-tool-prepare-toast` · `ocr-tool-prepare-toast-layer` · 상단 토스트 배너 · `ocr-tool-prepare-title` · `ocr-tool-prepare-percent` `3.2 / 17.4 MB · 18%` · `ocr-tool-prepare-desc` · `ocr-tool-prepare-bar`/`-fill` · `data-percent` · `data-loaded-bytes` · `data-total-bytes`)가 뜨고, 무료 인식 실행 중에는 상단 고정 바에 `ocr-local-stay-notice` 이탈 주의 배너와 진행 문구 `ocr-local-progress` 가 표시된다. 상단 고정 바 오른쪽에는 현재 방식 칩(`ocr-engine-chip` — 무료는 `무료 · {언어 라벨}`)과 `ocr-concurrency-badge` 가 붙는다.
- **이미지 위 텍스트 편집기 (`OcrTextModal` → `OcrOverlayEditor` · `OcrOverlayHelpSheet`)**: 인식된 페이지의 **텍스트 보기** → **이미지에서 수정** 탭은 **전체화면** 편집기로 열린다. 배율 단계는 `ZOOM_STEPS = [100, 150, 200, 300, 400]` 이고 **기본 배율은 4배(400%)**(`DEFAULT_ZOOM = 400`). `−` · `%` · `+` 버튼 외에 **무대 위 두 손가락 핀치 줌**으로 **100%~400%** 를 연속 조절한다(rAF 스로틀 · 두 손가락 중심점 고정 · 무대에 `touch-action: pan-x pan-y` + `preventDefault` 로 브라우저 전체 확대 차단 · 드래그 이동 모드에서는 `touch-action: none`). `원문 보기`(`ocr.overlay.peek`)는 누르고 있는 동안에만 텍스트 박스 불투명도를 낮추어(`PEEK_BOX_OPACITY = 0.08`) 원본 글자를 대조하고, 손을 떼면 원래 상태로 돌아온다 — **컨트롤 바를 유지한 채** 박스 opacity 만 바꿔 레이아웃이 흔들리지 않고(`7800779`), 포커스 · 선택 위치도 되돌린다. 빈 배경(이미지 · 박스 바깥 여백)을 클릭·탭하면 선택을 풀고 포커스 입력칸도 blur 한다(`8bfeee4` — 박스 · 손잡이 · 컨트롤 바 · 버튼 · 입력칸은 건드리지 않고 `원문 보기` · 핀치 줌 · 드래그 직후에도 풀지 않는다). 박스를 누르면 그 자리에서 한 줄 텍스트를 편집하고(엔터 · 줄바꿈 불가), **`+ 박스`** 로 지금 보이는 화면 중앙에 새 박스를 추가(기본 크기 = 이미지 대비 너비 35% · 높이 3%), **이동은 0.8초 꾹 누르기(`LONG_PRESS_MS = 800` · `LONG_PRESS_SLOP_PX = 8`) 또는 선택한 박스 왼쪽 6점 손잡이**로 시작해 끌고 손을 떼면 고정된다. 꾹 누르기로 이동 모드에 들어갈 때는 포커스를 풀고 글자 선택을 지우며 `contextmenu` 를 캡처 단계에서 막아 **Android 의 `모두 선택` 같은 길게 누르기 메뉴를 억제**한다. 우하단 손잡이로 크기 조절, **`A−` · `A+` 는 글씨 크기(`fontScale`)와 함께 박스 높이(`bbox.height`)를 같은 비율로 바꾼다**(`top y` · `x` · `width` 고정 · `fontPx = fitFontPx(height / fontScale) * fontScale` · 단계 `FONT_SCALE_STEP = 0.1` · 범위 0.5~3 — `4fb36e2`), 휴지통으로 삭제한다. `?` 버튼은 편집 사용법 시트(`OcrOverlayHelpSheet` — `ocr-overlay-help-sheet` · 박스 누르기 · 위치 옮기기 · 크기·글씨 조절 · 박스 추가·삭제 · 원문 비교의 5개 항목)를 연다. 이동은 상수 **`LONG_PRESS_MS = 800`(0.8초)** 이고 화면 안내 문구는 반올림한 `1초 꾹 누르기` 로 적는다. `전체 텍스트` 탭은 문서 전체 편집용이고, 줄 수가 바뀌면 뒤쪽 텍스트 위치가 밀릴 수 있어 안내(`ocr.textModal.lineCountNote` · `ocr.textModal.lineLayoutNotice`)를 보여 준다. 수정 내용은 `updateOcrLines`/`updateOcrText` 로 `ocrPages` 에 반영되어 Searchable PDF 와 .txt 저장에 그대로 쓰인다.
- **전체 성공 배너** `ocr-complete-banner` — `전체 N장 텍스트 인식을 완료했습니다. 이미지를 확인한 뒤 ‘다음 단계’로 진행하세요.`
- **후속 동작**: 스크롤 `> 600px` 이면 `↑ 맨 위로` 플로팅 버튼. 모바일 하단 고정 바(`ocr-mobile-bar`)는 왼쪽 `←` 이전(작게, `w-12`) + 오른쪽 주 액션(크게, `flex-1 h-12`). 실행 중에는 진행 버튼(`ocr-busy-button-mobile`) 옆에 **`중단`** 버튼(`ocr-stop-button-mobile` · 빨간 테두리)이 함께 붙는다.
- PDF → Image 모드에서는 `OcrStep` · `MergeStep` 이 아예 `/upload` 로 리다이렉트되고, 텍스트 인식 배지 · `CompleteStep` 의 텍스트 인식 행은 `mode === 'image-to-pdf'` 일 때만 보인다.

---

## 8. 트레이드오프 & 제약

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| PDF 라이브러리 분리 | 읽기 · 렌더 `pdfjs-dist`, 생성 · 편집 `pdf-lib` (+ `@pdf-lib/fontkit` · `NotoSansKR` 서브셋) | 역할이 겹치지 않는 대신 두 라이브러리를 함께 번들(둘 다 지연 import) | ADR-010, `pdfEngine.ts`, `pdfToImages.ts` |
| Searchable PDF | 원본 이미지 + `opacity: 0` 투명 텍스트 레이어 | 화면에는 이미지만 보이고, 글자는 검색 · 복사로만 잡힌다. 서브셋 폰트에 없는 글자는 레이어에서 빠진다 | `drawInvisibleTextLayer`, `sanitizeForFont` |
| OCR 두 방식 | 무료 AI 로컬(PP-OCRv5 ONNX) + Google API(Vision BYOK) | 무료는 키 · 요금 · 외부 전송이 없고 인쇄체 · 한 가지 언어 · 소량에 맞지만 한 장씩 순서대로라 느리고 화면을 벗어나면 멈출 수 있다. Google API는 손글씨 · 여러 언어 혼합 양식 · 대량에 강하고 빠르지만 키와 인터넷이 필요하다 | `localOcr.ts`, `paddleOcrCore.ts`, `ocr.ts`, `OcrEngineCards` |
| 무료 OCR 모델 · 캐시 | 검출 공용 + 그룹별 인식 6종(모두 Apache-2.0 · Hugging Face 커밋 고정 URL · SHA-256)을 Cache API `pdf-ocr-paddle-v1` 에 단일 비행으로 캐시 | 첫 그룹은 12.1~20.4 MiB 를 내려받아야 한다(ko 17.4 MiB). 대신 앱 번들 · precache 는 0KB 이고, 한 번 받으면 다시 내려받지 않는다. 같은 그룹 언어는 인식 모델을 공유한다 | `paddleOcrModels.ts`, `localOcr.ts` (`ensureAssets` · `modelFlights`) |
| 무료 OCR 순차 처리 | `getLocalOcrConcurrency` = 1 — 한 장씩 꺼내 단일 warm Worker · ONNX 세션을 배치 동안 재사용 | 병렬 처리량은 포기하지만 탭 OOM · 모델 중복 초기화를 막는다(지시 #29738 · Google API는 5병렬 유지). 느리면 중단 후 Google API로 전환한다 | `getLocalOcrConcurrency`, `acquireWorker`, `TaskQueue` |
| 무료 OCR 실행 백엔드 | 데스크톱 Chromium은 하드웨어 WebGPU 우선(실패 시 WASM 폴백), 모바일 · Safari · Firefox는 WASM 단일 스레드 고정(`numThreads = 1`) | WebGPU 세션 생성 · 추론이 실패해도 WASM 으로 한 번 더 시도해 앱이 멈추지 않는다. 소프트웨어 폴백 어댑터(`isFallbackAdapter`)는 WebGPU로 치지 않는다 | `paddleOcrWorker.ts` (`shouldUseWebGpu` · `createSessions`) |
| 무료 OCR 언어 | 검색 가능한 단일 콤보 40개 중 언어 하나 — 콤보 라벨은 언어 이름만, 아래 한 줄로 영어는 기본 함께 인식된다고 안내한다 | 한 문서에 여러 언어가 섞이면 맞지 않는다 — Google API 카드의 작은 회색 보조 문장으로 자동 감지를 권한다. 예전 다중 선택 방식은 없앴다 | `localOcrLanguages.ts`, `OcrLanguageCombo.tsx` |
| 무료 OCR 안내 | 상단 토스트 준비 배너 + 실행 중 이탈 주의 배너 | 무료는 기기 안에서 도는 작업이라 화면을 떠나면 멈출 수 있어 명시한다. Google API에는 이 배너가 없다 | `OcrToolPrepareToast`, `OcrStep` |
| 실행 중 중단 | 상단 진행 요약 옆 + 모바일 하단 바 `중단` 버튼(`handleStop`) | 큐 취소 · 로컬 워커 정리 후 진행·대기 항목만 `idle` 로. 성공 페이지 · 실패 표시 · 스캔 이미지는 보존하고 `방식 변경` 으로 즉시 전환할 수 있다. 오래 걸리는 무료 인식에서 Google API로 갈아탈 기회를 남긴다 | `OcrStep.handleStop`, `TaskQueue.cancel`, `disposeLocalOcrWorker` |
| 결과 편집 | 전체화면 이미지 위 편집기 — 기본 4배 · 핀치 줌 100~400% · 원문 보기 · 박스 편집(추가 · 0.8초 꾹 눌러 이동/6점 손잡이 · 리사이즈 · `A−/A+` 글씨 크기와 박스 높이를 같은 비율로 · 세로 가운데 고정 · 삭제 · 빈 배경 탭 선택 해제) | 줄 위치를 유지한 채 고치고, 줄바꿈이 필요한 전체 편집은 `전체 텍스트` 탭이 맡는다(줄 수 변경 시 뒤쪽 위치 밀림 안내). 편집기 줄 재매핑의 넓은 단 간격(≥ 3.0×)은 별도 박스로 나뉜다 | `OcrOverlayEditor`, `OcrTextModal`, `ocrTextEdit.ts` |
| OCR 호출 | 브라우저 → Google Vision 직접 POST(BYOK) | 키가 요청 URL 에 실리므로 메모리 밖(저장소 · 로그)에 남기지 않는다. 인터넷과 사용자 GCP 키 · Cloud Vision API 활성화가 필요하다 | `ocr.ts`, `taskQueue.ts` 주석 |
| OCR 동시성(Google) | 최대 5병렬 슬라이딩 윈도우 · 30초 타임아웃 | 큰 목록에서 429(요청 한도 초과)가 나면 실패 항목만 선택 재시도. 1장이 끝나면 곧바로 다음을 시작해 처리량 유지 | `OCR_MAX_CONCURRENCY`, `TaskQueue` |
| 대용량 목록 UI | 상태 필터 칩 · 커버 배지 오류 · 지연 렌더 · 라이브 재투입 · 실행 중 실패 항목 자동 선택 | 1,000장 이상에서도 실패 · 진행 항목만 추려 볼 수 있다. 실패 상세는 배지 라벨 + 재시도 피커 | `OcrTaskGrid`, `OcrRetryPicker`, `OcrStep` |
| ZIP | 자체 STORE(무압축) ZIP 생성기, 외부 의존성 0 | 압축률 이득은 없지만 PNG · JPG 는 이미 압축돼 있다. UTF-8 파일명 플래그(`0x0800`)로 한글 이름 유지 | `zip.ts` |
| PDF → Image 렌더 | 첨부 시 480px 썸네일, 돋보기 1800px, 내보내기 1x 1.5배 / 2x 3배 | 큰 PDF 도 메모리 절약 — 썸네일은 가볍고, 내보낼 때만 고해상도로 다시 렌더한다 | `pdfToImages.ts`, `ImageZoomModal.tsx` |
| PDF 폰트 | OCR 을 쓸 때만 폰트 · fontkit 지연 로딩 | OCR 을 건너뛰면 폰트 바이트를 받지 않는다 | `loadOcrFont`, `MergeStep.handleBuildPdf` |

---

## 9. 예정 · 미구현 (PDF · 텍스트 인식 범위)

[`../architecture.md`](../architecture.md) · 요구사항에만 있고 현재(`9be4960`) 코드에 없는 항목:

| 항목 | 상태 | 비고 |
| --- | --- | --- |
| Word ↔ PDF 변환 | **미구현(1차 MVP 제외)** | 요구사항 `FR-004` |
| LLM OCR 보조 | **미구현** | 요구사항 `FR-020` |
| 텍스트가 이미 내장된 PDF 의 텍스트 레이어 추출 | **미구현** | 설계 메모에는 `pdfjs-dist` 로 바로 추출할 수 있다고 적혀 있으나 코드에 `getTextContent` 사용처가 없다 — OCR 은 무료 AI 로컬(PP-OCRv5 ONNX) 또는 Vision 호출이다 |
| OCR 결과를 화면 이미지 위 오버레이로 보기 · 편집 | **구현됨(2027-01-01 ~ 2027-01-02)** | `OcrTextModal` 의 **이미지에서 수정** 탭 → `OcrOverlayEditor`(전체화면 · 기본 4배 · 핀치 줌 100~400% · 원문 보기 · 박스 추가/이동(0.8초 꾹 누르기 · 6점 손잡이)/크기/글씨(`A−/A+` 글씨 크기와 높이 연동 · 세로 가운데 고정)/삭제 · 빈 배경 탭 선택 해제) |
| Google Drive 동기화 · 로그인 | **부분 구현 — 프론트 전용 Google OAuth(GIS)** | API 키 `drive.appdata` 동기화 · 완성 PDF `drive.file` 저장은 프론트에서 구현됐고, 백엔드 세션 · `PROCESSING_LOGS` 저장은 예정이다. PDF · OCR 처리는 로그인을 쓰지 않는다 |
| 광고 · 월 구독 수익화 | **보류** | 무료 공개 유지 |
| PDF 병합 · 분할 · 회전 · 페이지 삭제(기존 PDF 편집) | **미구현** | 로드맵 1단계 설계에만 있고, 현재 구현은 이미지 → PDF 조립과 PDF → 이미지 변환이다 |

---

## 10. FAQ

**Q. 왜 이미지 → PDF 의 기본 해상도가 `2x`(216 DPI)이고 기본 포맷이 PNG 인가?**
`imageOptions` 초기값이 `{ format: 'png', scale: 2 }` 다 — 스캔본(긴 변 2400px)을 A4 페이지에 넣기 충분한 해상도(3배 렌더)이고, PNG 는 무손실이다. 용량이 부담되면 `JPG` · `1x`를 고른다.

**Q. 왜 ZIP 은 압축하지 않고, 왜 jszip 을 쓰지 않나?**
PNG · JPG 는 이미 압축된 포맷이라 다시 압축해도 이득이 거의 없고, `zip.ts`(STORE 방식 · CRC32 · UTF-8 파일명)만으로 브라우저에서 바로 ZIP 을 만들 수 있어 외부 의존성을 두지 않았다. 로컬 헤더 · 중앙 디렉터리 · EOCD 만으로 표준 ZIP 뷰어 · OS 압축 해제에서 열린다.

**Q. 왜 무료 OCR 은 언어를 하나만 고르나?**
무료 OCR 은 언어 그룹마다 인식 모델(PP-OCRv5 rec)이 따로 있어, 한 번에 한 언어의 모델로 읽는다. 고른 언어의 모델은 영어를 함께 읽도록 학습돼 콤보 라벨에는 `한국어` 처럼 언어 이름만 쓰고 콤보 아래 `영어는 기본으로 함께 인식됩니다.` 한 줄로 알리며, 한 문서에 한국어+일본어처럼 여러 언어가 섞여 있으면 Google API(고품질)가 언어를 자동 감지해 더 낫다. 검색 가능한 콤보 하나에서 40개 언어 중 이름 · 코드로 골라 바꾼다.

**Q. 왜 무료 OCR 은 한 장씩 순서대로 처리하고, 화면을 벗어나면 멈추나?**
무료 OCR 은 브라우저 안 Worker 의 ONNX 세션(모델 수십 MB)이 실제로 추론하므로 동시에 여러 장을 돌리면 탭 메모리가 부족해질 수 있다. 그래서 `getLocalOcrConcurrency` 는 항상 1 이고 한 장씩 꺼내 단일 warm Worker · 세션을 배치 내내 재사용한다. 무료 AI 런타임이 기기 안에서 도는 작업이라 탭을 내리면 브라우저가 Worker 를 멈출 수 있어, 실행 중에는 화면 이탈 주의 배너를 띄운다.

**Q. 무료 OCR 은 왜 회전 박스로 줄을 찾고 2단을 나눠 읽나?**
PP-OCRv5 검출(DBNet)은 확률맵을 8연결 요소 → 볼록 껍질 → 최소 외접 회전 사각형 → unclip(`DET_UNCLIP_RATIO = 1.5`)으로 키워 기울어진 줄도 회전 박스로 잡는다. 읽기 순서는 줄 높이 중앙값의 1.5배(`COLUMN_SPLIT_RATIO = 1.5`) 이상인 세로 빈칸이 양쪽에 줄 2개 이상일 때 그곳을 경계로 2단을 나눠 왼쪽 단 → 오른쪽 단으로 읽는다. 실측 2단 안내문은 66줄 · 66박스로 순서가 유지됐다. (편집기 재매핑의 `COLUMN_GAP_RATIO = 3` 과는 별개다.)

**Q. 왜 데스크톱 Chromium 만 WebGPU 를 먼저 쓰나?**
WebGPU 는 데스크톱 Chromium 의 하드웨어 어댑터에서 가장 빠르지만 모바일 · Safari 에서는 호환성 · 메모리 문제로 탭이 깨질 수 있다. 그래서 `shouldUseWebGpu()` 가 데스크톱 Chromium 에서만 true 이고, 워커는 하드웨어 어댑터를 확인해 세션을 만들다 실패하거나 추론 중 오류가 나면 즉시 WASM(단일 스레드)으로 폴백한다.

**Q. 2단 문서의 왼쪽·오른쪽 단이 한 줄 박스로 붙어 나오면?**
편집한 줄을 원본 단어 상자에 다시 매핑할 때 `splitWordsByWideGap` 이 단어 사이 가로 여백이 줄 단어 높이 중앙값의 **3배(`COLUMN_GAP_RATIO = 3`)** 이상인 곳을 단 간격으로 보고 별도 박스로 나눈다. 일반 띄어쓰기는 1배 미만이라 쪼개지 않는다.

**Q. 왜 Vision 요청에 언어 힌트를 보내지 않나?**
`createOcrTask` 는 `features: [{ type: 'DOCUMENT_TEXT_DETECTION' }]` 만 보내고 `imageContext`(languageHints)를 보내지 않는다 — Vision 이 이미지의 언어를 스스로 판별하게 두었다. 인식 언어는 자동이다.

**Q. 왜 5병렬인데 실패 항목을 기다렸다가 한꺼번에 재시도하지 않나?**
`TaskQueue` 는 1개가 끝나는 즉시 다음 태스크를 시작하고(예: 12장 중 1장만 실패하면 나머지 11장은 성공), 실패한 항목만 `retryFailed(keys)` 로 **지금 돌고 있는 같은 큐**에 재투입한다. 실행 도중에도 피커를 열 수 있고, 그사이 새로 실패한 항목은 자동으로 선택된다.

**Q. 왜 텍스트 인식이 실패한 페이지가 있어도 다음 단계로 갈 수 있나?**
`syncSuccessPages()` 가 성공한 페이지를 파일 순서대로 `ocrPages` 에 반영하기 때문이다. `성공한 N장으로 다음 단계`를 누르면 성공한 페이지에만 투명 텍스트 레이어가 얹힌 PDF 가 만들어지고, 실패 0장이면 일반 PDF 가 된다.

**Q. 왜 완료 화면의 PDF 미리보기는 최대 6페이지만 그리나?**
`PdfPreview` 의 `maxPages = 6` — 카드 그리드로 실제 생성된 PDF 를 pdf.js 로 다시 렌더해 확인용으로 보여 주는 용도라 앞 6페이지만 그리고 나머지는 `외 N페이지는 미리보기에서 생략되었습니다.` 로 알린다.

---

### 관련 문서

- [허브 — 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md)
- [01. 카메라 문서 인식 & 자동 촬영](01-camera-docaligner.md)
- [02. UVDoc 곡면 펴기 & 재크롭](02-uvdoc-dewarp.md)
- [03. 손가락 · 그림자 지우기](03-lama-inpaint.md)
- [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md)
- [`.docs/architecture.md`](../architecture.md) — ADR-009 · ADR-010 · 배포 · 설정
- [`.docs/requirements/WORKFLOW-001.md`](../requirements/WORKFLOW-001.md) — 5단계 화면과 동작 명세
- [`README.md`](../../README.md) — 사용자 가이드
