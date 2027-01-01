# 📄 pdf-ocr-studio

**파일이 서버로 전송되지 않는 무료 PDF 변환 · 글자 인식(Searchable PDF) 웹앱**

PDF ↔ 이미지 변환과 카메라 스캔 보정은 **100% 브라우저 안에서** 실행되고, 글자 인식은 **내 Google Cloud Vision API 키**로 브라우저에서 Google API를 직접 호출합니다. 로그인 없이, 워터마크 없이, 무료로 쓸 수 있습니다.

`React 19 · TypeScript · Zustand · Tailwind CSS 4 · Vite 7` / `Spring Boot 4.2.1 · Java 17`

- **브라우저 안에서만 처리** — 첨부한 파일과 결과물은 브라우저 메모리에서만 다뤄지고 서버에 저장되지 않습니다.
- **로그인 · 설치 불필요** — 회원가입도, 사용 횟수 제한도, 워터마크도 없습니다.
- **바로 쓸 수 있는 스캔 품질** — 카메라로 찍으면 문서 테두리를 잡아 사각 스캔본으로 만들고, 기울기 · 그림자 · 손가락 · 곡면을 자동으로 보정합니다.
- **찾고 복사되는 PDF** — 이미지 위에 투명 글자 레이어를 얹은 Searchable PDF를 만듭니다. 월 1,000페이지까지 무료입니다.

## ✨ 할 수 있는 일

| 작업 | 내용 |
| --- | --- |
| 🖼 **Image → PDF** | 여러 장의 이미지를 원하는 순서로 합쳐 하나의 PDF로. **스캔 PDF**(내용이 이미지인 PDF)를 그대로 첨부하면 페이지별 이미지로 바꿔 함께 합칩니다. 용지(A4 · Letter · 원본 비율) · 방향 · 여백 · 파일명 지정. 원하면 글자 인식(Searchable PDF)까지. |
| 📑 **PDF → Image** | PDF의 각 페이지를 PNG · JPG 이미지로(1x · 2x). 바둑판에서 원하는 페이지만 골라 받거나 ZIP으로 한 번에 받기. |
| 📷 **카메라 스캔** | 문서 테두리를 실시간으로 안내하고, 2초간 안정되면 자동 촬영(선택). 셔터로 연속 촬영하면 찍는 순간 사각 스캔본으로 만들어 줍니다. |
| ✨ **사진 다듬기** | 기울기 보정 · 곡면 펴기 · 손가락 자동 제거 · 그림자 제거 + 스캔 필터 4종. 모서리 직접 맞추기, 브러시로 손가락 지우기 지원. |
| 🔍 **글자 인식 (Searchable PDF)** | Google Cloud Vision으로 글자를 인식해 검색 · 복사가 되는 PDF로. 실패한 사진만 골라 다시 시도. |

## 📖 사용 가이드

### ① 작업 선택하기

첫 화면에서 **Image → PDF** 또는 **PDF → Image**를 고릅니다. 로그인 없이 바로 시작합니다.

<p>
  <img src=".docs/images/guide/00-main-mode-desktop.png" width="640" alt="작업 선택 화면 (데스크톱) — Image → PDF · PDF → Image" />
  <img src=".docs/images/guide/00-main-mode-mobile.png" width="185" alt="작업 선택 화면 (모바일) — Image → PDF · PDF → Image" />
</p>

### ② 파일 추가 & 카메라 스캔하기

<p>
  <img src=".docs/images/guide/01-upload.png" width="230" alt="파일 첨부 화면 — 파일 추가 · 카메라 스캔 · 스캔 설정" />
  <img src=".docs/images/guide/02-scan-settings.png" width="230" alt="스캔 설정 기본값 화면" />
</p>

- **파일 추가** — 이미지(Image → PDF) 또는 PDF(PDF → Image)를 고르거나 끌어다 놓습니다. 직접 고른 파일은 원본 그대로 두고 자동 보정하지 않습니다. PDF는 추가하자마자 페이지별 타일로 펼쳐집니다.
  - **Image → PDF**에서는 **스캔 PDF도 이미지와 함께 첨부할 수 있습니다.** PDF는 페이지마다 이미지로 바뀌어 타일로 들어가고(자동 보정 없음), 그대로 글자 인식 · PDF 합치기까지 이어집니다 — 스캔 PDF → 글자 인식 → 검색되는 PDF.
- **카메라 스캔** — 문서 테두리를 초록색 안내선으로 보여 주는 촬영 화면이 열립니다.
  - **셔터를 누르면** 찍는 순간 문서 부분만 사각형으로 잘라 목록에 추가하고, 촬영 화면은 닫히지 않아 다음 장을 이어서 찍을 수 있습니다.
  - **자동 촬영**(기본 꺼짐)을 켜면 문서가 **2초** 동안 가만히 있을 때 저절로 찍힙니다. 같은 화면을 두 번 찍지 않도록 촬영 후 잠시 기다립니다.
  - **완료**를 눌러 카메라를 닫으면, 찍어 둔 사진에 `⚙ 스캔 설정`의 기본값이 한꺼번에 적용됩니다.
- **⚙ 스캔 설정** — 카메라로 찍은 사진과 목록의 `보정`에 쓰이는 기본값입니다.

  | 항목 | 기본값 | 설명 |
  | --- | --- | --- |
  | 기울기 보정 (테두리 자르기) | **켜짐** | 기울어진 문서의 모서리를 찾아 배경을 잘라 냅니다 |
  | 곡면 펴기 | **꺼짐** | 휘어진 책 페이지와 기울기를 반듯하게 폅니다 (켤 때만 준비) |
  | 손가락 자동 제거 | **켜짐** | 문서 가장자리에 걸린 손가락을 자동으로 지웁니다 |
  | 그림자 제거 | **켜짐** | 어두운 그늘과 고르지 않은 조명을 밝고 균일하게 만듭니다 |
  | 스캔 필터 | **컬러 (추천)** | 원본 · 컬러 · 그레이 · 흑백 |

- **목록 다루기** — 길게 누르거나 체크해서 여러 장 선택 · 끌어서 순서 바꾸기 · 정렬(직접 · 이름순 · 날짜순) · 누르고 있으면 미리보기 · 돋보기로 확대.

### ③ 사진 한 장씩 다듬기

목록에서 사진의 **`보정`** 을 누르거나 선택한 뒤 **`보정`** 을 누릅니다.

<p>
  <img src=".docs/images/guide/03-enhance-brush.png" width="230" alt="개별 보정 화면 — 사진 아래 브러시 도구" />
  <img src=".docs/images/guide/03b-corner-loupe.png" width="230" alt="모서리 다시 맞추기 — 손가락 아래 확대 돋보기" />
</p>

- **모서리 다시 맞추기** — 문서의 네 모서리를 직접 끌어 다시 정할 수 있습니다. 끌 때는 확대 돋보기가 함께 따라와 손가락에 가리지 않습니다. **`자동 인식`** 을 누르면 모서리를 다시 찾아 줍니다.
- **손가락 지우기** — 빨간색으로 표시된 손가락 영역을 확인하고, 사진 아래 **브러시**로 칠해 더하거나 **지우개**로 빼고 **`지우기`** 를 누르면 지워집니다. 브러시 크기는 슬라이더로 조절합니다. 지운 부분은 모서리를 바꾸거나 기울기 보정을 껐다 켜도 그대로 유지됩니다.
- **기울기 보정 · 곡면 펴기 · 그림자 제거 · 스캔 필터** — 켜고 끄거나 필터(원본 · 컬러 · 그레이 · 흑백)만 바꾸면 이미 계산해 둔 결과에 바로 입혀집니다.
- **`원본 되돌리기`** — 모든 보정을 지우고 처음 원본으로 되돌립니다. 카메라로 찍은 사진은 처음 만든 사각 스캔본으로 돌아갑니다.

<p>
  <img src=".docs/images/guide/04-restoring-banner.png" width="640" alt="데스크톱 개별 보정 화면 — 상단 진행 배너와 보정 카드" />
</p>

- **진행 상황은 화면 맨 위에** — 손가락을 지우는 동안 화면 맨 위 배너에 `자연스럽게 지우는 중…` 처럼 표시되어, 스크롤해도 진행 상황을 놓치지 않습니다.
- **여러 장 한꺼번에** — 목록에서 여러 장을 선택하면 하단에 선택 바가 떠서 한 번에 **`보정`** · **`원본`** · **`삭제`** 를 실행합니다.

<p>
  <img src=".docs/images/guide/05-floating-select.png" width="230" alt="여러 장 선택 시 하단 플로팅 선택 바" />
</p>

### ④ PDF → Image 변환 · 다운로드

1. PDF를 추가하면 페이지별 타일이 만들어집니다. 길게 눌러 선택하거나 끌어서 순서를 바꾸고, 필요 없는 페이지는 삭제합니다.
2. 같은 파일 첨부 화면의 **변환 설정**에서 포맷(**PNG · JPG**) · 화질(**1x · 2x**) · 저장 파일명(`.zip`)을 고르고 **`이미지로 변환`** 을 누릅니다. 변환 중에는 페이지별 진행률(`변환 중… N / M장`)과 진행 바가 표시됩니다.
3. **완료** 화면의 바둑판에서 받을 페이지를 고르고 내려받습니다.
   - 아무것도 고르지 않으면 **`전체 다운로드 (ZIP)`**
   - 1장만 고르면 ZIP 없이 **바로 다운로드**
   - 2장 이상 고르면 **`선택한 N장 다운로드 (ZIP)`** — ZIP 파일 이름은 다운로드할 때 지정합니다.
   - 타일의 **돋보기**를 누르면 그 페이지만 고화질로 크게 볼 수 있습니다.

<p>
  <img src=".docs/images/guide/06-pdf-zoom.png" width="230" alt="PDF → Image 페이지 고해상도 돋보기" />
  <img src=".docs/images/guide/07-done-grid.png" width="230" alt="변환 완료 화면 — 페이지 선택과 다운로드" />
</p>

### ⑤ 글자 인식 — Searchable PDF (Image → PDF)

1. **이미지를 PDF로 합치는 중에** 선택 단계에서 Google Cloud Vision API 키를 준비합니다.
   - [Google Cloud Console](https://console.cloud.google.com/)에서 **결제 계정을 연결**합니다.
   - **Cloud Vision API**(`vision.googleapis.com`)를 **사용 설정**합니다. 이름이 비슷한 *Vision AI API*와 다른 서비스이니 주의하세요.
   - **사용자 인증 정보 → API 키**에서 키를 만들어 복사합니다.
2. **키를 붙여넣고 `텍스트 인식 실행`** — 키는 지금 열린 탭의 메모리에만 머물고 서버로 보내거나 저장하지 않습니다. 탭을 닫으면 사라집니다.
3. **결과** — 인식된 글자가 이미지 위 투명 레이어로 얹혀, 다운로드한 PDF에서 글자를 검색하고 복사할 수 있습니다. 실패한 사진은 커버에 표시되고 **실패 항목 재시도**에서 골라 다시 실행할 수 있습니다. 글자 인식이 필요 없으면 **`건너뛰고 다음으로`** 를 누르면 됩니다.

> Google Cloud Vision은 월 **1,000페이지 무료**이고, 그 이상은 1,000페이지당 $1.50가 내 API 키로 과금됩니다.

### ⑥ PDF로 합치기 · 다운로드 (Image → PDF)

용지 · 방향 · 여백과 내보낼 파일 이름을 확인한 뒤 **`PDF 합치기`** 를 누릅니다. 완료 화면에서 미리보기를 확인하고 **`다운로드`** 로 저장합니다.

## ❓ 자주 묻는 질문

**처음 보정할 때 왜 "준비 중"이라고 뜨나요?**
보정에 쓰는 기능을 처음 한 번만 브라우저로 내려받아 준비하기 때문입니다. 한 번 받아 두면 다음부터는 훨씬 빠르게 시작됩니다. 내려받는 동안에도 화면은 그대로 쓸 수 있습니다.

**브라우저 데이터를 지우면 어떻게 되나요?**
받아 둔 보정 기능이 지워져 다음에 다시 준비합니다. 작업 중인 파일과 API 키는 원래 저장하지 않으므로, 탭을 닫으면 함께 사라집니다. 필요한 결과는 완료 화면에서 먼저 내려받으세요.

**카메라가 열리지 않아요.**
카메라는 **HTTPS 주소** 또는 **localhost**에서만 열립니다. 브라우저의 카메라 권한을 허용했는지, 다른 앱이 카메라를 쓰고 있지 않은지 확인하세요.

**손가락이 지워지지 않아요.**
자동으로 놓친 부분은 **브러시**로 손가락 위를 칠해 영역을 더한 뒤 **`지우기`** 를 누르세요. 손가락에 완전히 가려 있던 글자는 되살릴 수 없습니다.

**곡면 펴기는 언제 켜나요?**
책처럼 페이지가 휘어진 사진에만 켜세요. 한 펼침면보다 **한 페이지씩 따로 찍을 때** 결과가 더 좋습니다.

**인터넷이 없어도 쓸 수 있나요?**
변환과 사진 보정은 한 번 준비한 뒤에는 브라우저 안에서 동작합니다. 글자 인식은 Google Cloud Vision에 요청하므로 인터넷이 필요합니다.

**파일이 서버로 올라가나요?**
아니요. 변환 · 보정 · 글자 인식 모두 브라우저에서 처리되고 파일은 서버에 저장되지 않습니다. 글자 인식은 내 API 키로 브라우저가 Google에 바로 요청합니다.

## 💻 로컬에서 실행하기 (개발자용)

**준비물** — Node.js 20.19 이상(또는 22.12 이상) · JDK 17 이상

```bash
# 프론트엔드 — http://localhost:5173
cd frontend
npm install
npm run dev

# 백엔드 (선택) — http://localhost:8080 · Swagger UI: /swagger-ui.html
cd backend
./gradlew bootRun

# 검증
cd frontend && npm run typecheck && npm run build
cd backend && ./gradlew test
```

- 백엔드 없이 프론트만 띄워도 변환 · 사진 보정 · 글자 인식은 그대로 동작합니다.
- `npm run build` 결과는 `backend/src/main/resources/static` 으로 바로 출력됩니다.

### 안드로이드 폰에서 직접 확인하기 (Termux)

폰 브라우저의 `http://localhost:5173` 은 HTTPS 없이도 카메라가 열립니다.

```bash
pkg install git nodejs-lts
git clone https://github.com/Joseph-Rai/pdf-ocr-studio.git
cd pdf-ocr-studio/frontend
npm install --include=dev --no-audit --no-fund
node node_modules/vite/bin/vite.js
```

- `vite: not found` 가 뜨면 위처럼 `npm install --include=dev` 후 `node node_modules/vite/bin/vite.js` 로 실행합니다.
- `pkg` 설치가 실패하면 `termux-change-repo` 로 저장소를 바꾼 뒤 다시 시도하세요.

## 📚 개발 문서

구조 · 아키텍처 · 설계 이유(ADR)는 개발 문서에 정리해 두었습니다.

- [아키텍처 · 설계 결정 (`.docs/architecture.md`)](.docs/architecture.md) — 아키텍처 다이어그램, 레이어별 책임, 데이터 흐름, 설계 결정(ADR-001 ~ 017), 배포 구조
- [스캔 · 변환 엔진 매뉴얼 (허브) (`.docs/scan-engine-manual.md`)](.docs/scan-engine-manual.md) — 전체 아키텍처 · 사용자 사용 순서별 라이브러리 매핑 · 공통 데이터 · 저장소 요약
  - [01 카메라 문서 인식 & 자동 촬영](.docs/engines/01-camera-docaligner.md) — DocAligner · CornerSmoother · 촬영본 EXIF 정합
  - [02 곡면 문서 펴기 & 재크롭](.docs/engines/02-uvdoc-dewarp.md) — UVDoc · 호모그래피 A4 · 보정 파이프라인 · 기본값 · 모달 vs 일괄 큐
  - [03 손가락 지우기](.docs/engines/03-lama-inpaint.md) — fingerMask · LaMa 패치 인페인팅 · H⁻¹ 역투영
  - [04 ONNX Runtime Web · Web Worker · Cache API](.docs/engines/04-onnx-worker-cache.md) — Worker 직렬 실행 · 프로토콜 · Cache API · 3층 저장 구조
  - [05 PDF 렌더링 · 조립 & Google Cloud Vision OCR](.docs/engines/05-pdf-ocr-pipeline.md) — pdfjs-dist · pdf-lib · ZIP · Vision OCR 5병렬 큐
- [워크플로우 요구사항 (`.docs/requirements/WORKFLOW-001.md`)](.docs/requirements/WORKFLOW-001.md) — 5단계 화면과 동작 명세
- [요구사항 목록 (`.docs/requirements/README.md`)](.docs/requirements/README.md) — 기능(FR) · 비기능(NFR)
- [데이터베이스 ERD](.docs/spec/database/erd.md) · [API 명세](.docs/spec/api/README.md) · [인증 명세](.docs/spec/auth/README.md)

## 📄 라이선스

Copyright (c) 2026 최우석 (Joseph-Rai). All rights reserved.

- 저작권자의 사전 서면 허가 없이 이 저장소의 소스 코드 · 문서의 복제, 수정, 재배포, 배포 및 상업적 이용을 금합니다.
- 포트폴리오 · 학습 목적의 열람과 GitHub 플랫폼 기능(Fork · Star)은 GitHub 약관을 따르며, 런타임에 외부 CDN에서 불러오는 오픈소스 라이브러리와 AI 모델은 각 원작자의 라이선스를 따릅니다.
- 전체 내용은 [LICENSE](LICENSE) 파일을 참고하세요.
