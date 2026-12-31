# 05. PDF 렌더링 · 조립 & Google Cloud Vision OCR — `pdfjs-dist` · `pdf-lib` · `zip.ts` · `TaskQueue`

> **허브**: [온디바이스 스캔 · 변환 엔진 매뉴얼](../scan-engine-manual.md) · **이전 편**: [04. ONNX Runtime Web · Web Worker · Cache API](04-onnx-worker-cache.md)
>
> 이 문서는 스캔 보정 이후의 **PDF 렌더링(`pdfjs-dist`) · PDF 조립/변환(`pdf-lib` + `@pdf-lib/fontkit`) · ZIP 다운로드(`zip.ts`) · Google Cloud Vision 텍스트 인식(BYOK · `5병렬` `TaskQueue`)** 을 실제 코드 기준으로 정리한다. 모든 수치 · 상수 · 문구는 `frontend/src` 소스에서 직접 확인했다.

- **기준**: `origin/main` 커밋 `e58d585`의 `frontend/src` 코드.
- **다루는 파일**: `utils/pdfjs.ts`, `utils/pdfToImages.ts`, `utils/pdfEngine.ts`, `utils/zip.ts`, `utils/download.ts`, `utils/ocr.ts`, `utils/taskQueue.ts`, `utils/ocrError.ts`, `utils/imageFiles.ts`, `utils/format.ts`, `utils/alerts.ts`(`promptZipFileName`), `store/usePdfWorkflowStore.ts`, `components/workflow/OcrStep.tsx`, `components/workflow/ocr/*`, `components/workflow/MergeStep.tsx`, `components/workflow/CompleteStep.tsx`, `components/workflow/PdfPreview.tsx`, `components/workflow/upload/ImageZoomModal.tsx`.
- 스캔 보정(카메라 · UVDoc · LaMa · Worker)은 [01](01-camera-docaligner.md) ~ [04](04-onnx-worker-cache.md)편을 본다.
- 설계 배경은 [`../architecture.md`](../architecture.md)의 ADR-009(Searchable PDF · Google Cloud Vision) · ADR-010(`pdfjs-dist` + `pdf-lib`), 사용 방법은 [`../../README.md`](../../README.md).

---

## 1. 30초 요약

> **PDF 읽기 · 렌더링은 `pdfjs-dist`, 이미지 → PDF 생성은 `pdf-lib`(+ 한글 텍스트 레이어용 `@pdf-lib/fontkit` + `NotoSansKR` 서브셋 폰트 지연 로딩)으로 역할을 나눈다. PDF → Image 는 첨부 직후 480px 썸네일로 페이지 타일을 만들고, 돋보기를 열 때만 1800px 로 즉시 렌더하며, 내보낼 때 1x(1.5배 · 108 DPI) / 2x(3배 · 216 DPI)로 다시 렌더해 `zip.ts`(외부 의존성 0의 무압축 STORE ZIP 생성기)로 묶는다. 텍스트 인식은 선택 단계로, 사용자가 입력한 Google Cloud Vision API 키(RAM 전용 · 서버 미저장)로 브라우저가 `vision.googleapis.com`에 직접 POST 하며, `TaskQueue`가 최대 5개 병렬 · 30초 타임아웃으로 처리하고 실패 항목만 원본 태스크 그대로 재투입한다.**

| 질문 | 한 줄 답 | 코드 |
| --- | --- | --- |
| PDF → 페이지 타일 | 첨부 직후 최대 변 `480px` · 최대 배율 `0.8` · JPG 0.82 썸네일 | `pdfToImages.ts` `renderPdfThumbnails` |
| 고해상도 돋보기 | `ImageZoomModal`을 열 때만 긴 변 최대 `1800px` · PNG 로 즉석 렌더 | `renderPdfPageHighRes` |
| PDF → Image 내보내기 | `1x = 1.5배(≈108 DPI)` · `2x = 3배(≈216 DPI)`, PNG/JPG, 같은 원본 PDF 문서는 한 번만 열어 재사용 | `renderPdfPageRefsToImages`, `RENDER_SCALE` |
| Image → PDF 조립 | A4 · Letter · 원본 비율 / 세로 · 가로 · 자동 / 여백 없음 · 좁게(18pt) · 보통(36pt) | `pdfEngine.ts` |
| Searchable PDF | 단어 bbox 위치에 `opacity: 0` 투명 텍스트 레이어. 화면엔 원본 이미지, 검색 · 복사만 잡힌다 | `drawInvisibleTextLayer` |
| OCR | Google Cloud Vision `DOCUMENT_TEXT_DETECTION`, **5병렬** · **30초** 타임아웃 · 언어 힌트 미전송(자동 판별) | `ocr.ts`, `taskQueue.ts` |
| 다운로드 | PDF 는 `downloadBlob`, 이미지는 `zip.ts` 로 묶어 `downloadBlob`. ZIP 파일명은 다운로드 때 SweetAlert2 로 입력 | `CompleteStep.tsx`, `zip.ts`, `download.ts` |

---

## 2. 전체 흐름

```mermaid
flowchart TB
  subgraph I2P["Image → PDF (5단계)"]
    A1["UploadStep — 이미지 첨부 · 카메라 촬영<br/>스캔 보정 (01~04편)"]
    A2["OcrStep — Google Cloud Vision<br/>DOCUMENT_TEXT_DETECTION · 5병렬 TaskQueue · 30초"]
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
  A2 -->|"브라우저에서 직접 POST (서버 미경유)"| VISION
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

- 문서 메타: `setTitle('PDF OCR Studio')` · `setProducer('PDF OCR Studio (browser, pdf-lib)')` · `setCreator('PDF OCR Studio')` · `setCreationDate(new Date())`.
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
- 내보내기 파일명: `sanitizeFileNamePart` → `finalizeFileNamePart(value, defaultBase, '.pdf')` — 금지 문자(`\ / : * ? " < > |`) · 제어 문자 제거, 끝의 `.pdf` 중복 제거, 80자 제한, 비면 기본값 `PDF_OCR_Studio_YYYYMMDD-HHmmss`. 확장자 `.pdf` 는 입력칸 오른쪽에 고정 표시된다.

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

## 7. 텍스트 인식(OCR) — Google Cloud Vision (BYOK)

### 7.1 불변 규칙

- **키는 사용자 본인 것(BYOK)** 이고 **브라우저 RAM(Zustand `ocrApiKey`)에만** 있다. `usePdfWorkflowStore` 는 `persist` 미들웨어를 쓰지 않고, `taskQueue.ts` 주석에도 "API 키가 담긴 URL 이 태스크 객체에 들어 있으므로 브라우저 메모리에서만 다루고 저장소(localStorage · sessionStorage) · 서버로 보내지 않는다"고 명시한다.
- 요청은 브라우저 → `https://vision.googleapis.com/v1/images:annotate?key=…` 로 **직접** 나간다. 서버는 이 요청을 보지도 받지도 않는다.
- 키 입력란(`OcrSettingsBar`)은 `type=password` + 표시/숨기기 버튼, 안내 문구 `세션 메모리 전용 · 서버 미저장`. Cloud Vision API(`vision.googleapis.com`) 와 이름이 비슷한 **Vision AI API** 는 다른 서비스라는 안내(`data-testid="vision-api-service-guide"`)가 붙어 있다.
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

- **상단 고정 바** (`StickyActionBar testId="ocr-sticky-bar"`): 실행 전에는 장수 · 텍스트 인식 요약 + `이전` · `건너뛰기` · `텍스트 인식 실행`. 실행 후에는 `전체 N · 진행 중 · 대기 · 완료 · 실패` 요약(`role="status" aria-live="polite"`), `최대 5개 병렬` 배지, 진행 바(성공 초록 · 실패 빨강 · 진행 중 연초록 펄스), 상태 필터 칩(`전체` · `진행 중` · `대기` · `완료` · `실패`), `설정 변경`(실행 중 아닐 때).
- **타일 상태** (`OcrTaskGrid`, `TextRecognitionSpinner` — 가운데 `T` 가 든 원형 배지 + 외곽 회전 원호):
  - `대기 중` — 연한 반투명 커버 + 무채색(slate) `T` 원형(회전 없음)
  - `인식 중…` — 반투명 커버 + 녹색(emerald) 회전 `T` 스피너
  - `실패` — 붉은 틴트 커버 + 빨간 `T` 원형 + 짧은 오류 라벨 배지(`data-testid="ocr-error-cover"` · `ocr-error-label`, HTTP 상태 포함)
  - `인식 완료` — 성공 배지(`data-testid="ocr-success-badge"`)
- **실패 항목 재시도**: `실패 항목 재시도 (N)` 버튼(실행 중에도 열 수 있음) → `OcrRetryPicker` 바둑판(기본 전체 선택, 체크 토글, `전체 선택`/해제, `선택한 N개 다시 시작`, `취소`). 피커가 열려 있는 동안 **새로 실패한 항목은 자동으로 선택에 추가**하고, 사용자가 체크/해제한 기존 항목은 건드리지 않는다(`knownFailedRef`). `handleRetrySelected` 는 선택한 key 만 `queue.retryFailed(keys)` 로 같은 큐에 즉시 재투입한다 — 다른 항목이 진행 중이어도 멈추지 않으며 빈 슬롯으로 바로 들어간다(최대 5개 병렬 유지). 큐가 취소된 상태면 `다시 시도할 수 없습니다. 텍스트 인식을 새로 실행해 주세요.`.
- **전체 성공 배너** `ocr-complete-banner` — `전체 N장 텍스트 인식을 완료했습니다. 이미지를 확인한 뒤 ‘다음 단계’로 진행하세요.`
- **후속 동작**: 스크롤 `> 600px` 이면 `↑ 맨 위로` 플로팅 버튼. 모바일 하단 고정 바(`ocr-mobile-bar`)는 왼쪽 `←` 이전(작게, `w-12`) + 오른쪽 주 액션(크게, `flex-1 h-12`).
- PDF → Image 모드에서는 `OcrStep` · `MergeStep` 이 아예 `/upload` 로 리다이렉트되고, 텍스트 인식 배지 · `CompleteStep` 의 텍스트 인식 행은 `mode === 'image-to-pdf'` 일 때만 보인다.

---

## 8. 트레이드오프 & 제약

| 주제 | 선택 | 대가 · 제약 | 코드 근거 |
| --- | --- | --- | --- |
| PDF 라이브러리 분리 | 읽기 · 렌더 `pdfjs-dist`, 생성 · 편집 `pdf-lib` (+ `@pdf-lib/fontkit` · `NotoSansKR` 서브셋) | 역할이 겹치지 않는 대신 두 라이브러리를 함께 번들(둘 다 지연 import) | ADR-010, `pdfEngine.ts`, `pdfToImages.ts` |
| Searchable PDF | 원본 이미지 + `opacity: 0` 투명 텍스트 레이어 | 화면에는 이미지만 보이고, 글자는 검색 · 복사로만 잡힌다. 서브셋 폰트에 없는 글자는 레이어에서 빠진다 | `drawInvisibleTextLayer`, `sanitizeForFont` |
| OCR 호출 | 브라우저 → Google Vision 직접 POST(BYOK) | 키가 요청 URL 에 실리므로 메모리 밖(저장소 · 로그)에 남기지 않는다. 인터넷과 사용자 GCP 키 · Cloud Vision API 활성화가 필요하다 | `ocr.ts`, `taskQueue.ts` 주석 |
| OCR 동시성 | 최대 5병렬 슬라이딩 윈도우 · 30초 타임아웃 | 큰 목록에서 429(요청 한도 초과)가 나면 실패 항목만 선택 재시도. 1장이 끝나면 곧바로 다음을 시작해 처리량 유지 | `OCR_MAX_CONCURRENCY`, `TaskQueue` |
| 대용량 목록 UI | 상태 필터 칩 · 커버 배지 오류 · 지연 렌더 · 라이브 재투입 · 실행 중 실패 항목 자동 선택 | 1,000장 이상에서도 실패 · 진행 항목만 추려 볼 수 있다. 실패 상세는 배지 라벨 + 재시도 피커 | `OcrTaskGrid`, `OcrRetryPicker`, `OcrStep` |
| ZIP | 자체 STORE(무압축) ZIP 생성기, 외부 의존성 0 | 압축률 이득은 없지만 PNG · JPG 는 이미 압축돼 있다. UTF-8 파일명 플래그(`0x0800`)로 한글 이름 유지 | `zip.ts` |
| PDF → Image 렌더 | 첨부 시 480px 썸네일, 돋보기 1800px, 내보내기 1x 1.5배 / 2x 3배 | 큰 PDF 도 메모리 절약 — 썸네일은 가볍고, 내보낼 때만 고해상도로 다시 렌더한다 | `pdfToImages.ts`, `ImageZoomModal.tsx` |
| PDF 폰트 | OCR 을 쓸 때만 폰트 · fontkit 지연 로딩 | OCR 을 건너뛰면 폰트 바이트를 받지 않는다 | `loadOcrFont`, `MergeStep.handleBuildPdf` |

---

## 9. 예정 · 미구현 (PDF · 텍스트 인식 범위)

[`../architecture.md`](../architecture.md) · 요구사항에만 있고 현재(`e58d585`) 코드에 없는 항목:

| 항목 | 상태 | 비고 |
| --- | --- | --- |
| Word ↔ PDF 변환 | **미구현(1차 MVP 제외)** | 요구사항 `FR-004` |
| LLM OCR 보조 | **미구현** | 요구사항 `FR-020` |
| 텍스트가 이미 내장된 PDF 의 텍스트 레이어 추출 | **미구현** | 설계 메모에는 `pdfjs-dist` 로 바로 추출할 수 있다고 적혀 있으나 코드에 `getTextContent` 사용처가 없다 — 모든 OCR 은 Vision 호출이다 |
| OCR 결과를 화면 이미지 위 오버레이로 보기 | **미구현** | 현재는 완료 화면 `인식된 텍스트 보기` 의 텍스트 목록만 있다 |
| Google Drive 동기화 · 로그인 | **예정** | 백엔드는 스타터 세션 골격만. PDF · OCR 처리는 로그인을 쓰지 않는다 |
| 광고 · 월 구독 수익화 | **보류** | 무료 공개 유지 |
| PDF 병합 · 분할 · 회전 · 페이지 삭제(기존 PDF 편집) | **미구현** | 로드맵 1단계 설계에만 있고, 현재 구현은 이미지 → PDF 조립과 PDF → 이미지 변환이다 |

---

## 10. FAQ

**Q. 왜 이미지 → PDF 의 기본 해상도가 `2x`(216 DPI)이고 기본 포맷이 PNG 인가?**
`imageOptions` 초기값이 `{ format: 'png', scale: 2 }` 다 — 스캔본(긴 변 2400px)을 A4 페이지에 넣기 충분한 해상도(3배 렌더)이고, PNG 는 무손실이다. 용량이 부담되면 `JPG` · `1x`를 고른다.

**Q. 왜 ZIP 은 압축하지 않고, 왜 jszip 을 쓰지 않나?**
PNG · JPG 는 이미 압축된 포맷이라 다시 압축해도 이득이 거의 없고, `zip.ts`(STORE 방식 · CRC32 · UTF-8 파일명)만으로 브라우저에서 바로 ZIP 을 만들 수 있어 외부 의존성을 두지 않았다. 로컬 헤더 · 중앙 디렉터리 · EOCD 만으로 표준 ZIP 뷰어 · OS 압축 해제에서 열린다.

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
