# PWA · 로딩 성능 — `Oxstone PDF OCR`

> **기준**: `origin/main` 커밋 **`9be4960`**(2027-01-02)의 `frontend/src` · `frontend/index.html` · `frontend/vite.config.ts`. 번들 수치는 `1e85105` 빌드 산출물(`frontend/dist/assets`)을 직접 재어 확인했다(크기 = 바이트, gzip = `gzip -9`). `9be4960` 의 무료 OCR 교체(`PaddleOCR PP-OCRv5 ONNX` · Cache API `pdf-ocr-paddle-v1` · 단일 언어 콤보 · 순차 큐 `concurrency = 1`)는 새 Workbox 런타임 캐시를 쓰지 않고, 전용 Worker 청크와 사전을 쓸 때만 지연 로드한다.
> 이 문서는 **PWA 등록 · 업데이트 · 인라인 로딩 스플래시 · 코드 스플리팅 · 실측 번들 변화**를 정리한다. 배포 · 캐시 헤더 · SEO 는 [`.docs/deployment-seo.md`](deployment-seo.md), 스캔 엔진 · OCR 상세는 [`.docs/scan-engine-manual.md`](scan-engine-manual.md) 와 [엔진별 5편](engines/05-pdf-ocr-pipeline.md)을 본다.

- **다루는 파일**: `frontend/vite.config.ts`, `frontend/index.html`, `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/routes/AppRoutes.tsx`, `frontend/src/routes/WorkflowLayout.tsx`, `frontend/src/components/ui/RouteFallback.tsx`, `frontend/src/store/usePwaUpdateStore.ts`, `frontend/src/components/ui/PwaUpdateToast.tsx`, `frontend/src/i18n/index.ts`, `frontend/vite-plugins/springPropertiesPlugin.ts`, `frontend/src/utils/alerts.ts`, `frontend/public/_headers`.

---

## 1. 30초 요약

> **서비스 워커는 `vite-plugin-pwa@2.0.0` 의 `registerType: 'prompt'` 로 등록한다 — 새 버전은 대기 상태로만 들고 있다가 사용자가 `새 버전이 있어요` 토스트의 `업데이트` 를 누를 때 바뀐다(편집 중인 박스 · 인식 결과를 갑자기 날리지 않는다). 앱이 다시 화면에 올라올 때(`visibilitychange` · `focus`) 60초 스로틀(`UPDATE_CHECK_INTERVAL_MS = 60_000`)로 업데이트를 확인한다. 첫 페인트는 `index.html` 안의 제로-JS 인라인 스플래시(인라인 SVG 아이콘 · `Oxstone PDF OCR` 워드마크 · 얇은 진행 바, 다크 모드 대응, 외부 요청 0)가 맡고 외부 폰트 CSS 는 `preload → onload` 로 렌더를 막지 않는다. 라우트는 `React.lazy` + `Suspense`, 7개 언어 메시지는 `virtual:i18n-messages:<code>` 언어별 청크로, SweetAlert2(JS + CSS)는 첫 모달 때 지연 로드한다. 그 결과 메인 JS 가 `1,704,598 B → 536,804 B`(gzip `493,535 → 173,717 B`, **−68.5% / −64.8%**), 초기 JS 총량(메인 + `ko`)이 `1,704,598 → 619,333 B`(gzip `493,535 → 196,378 B`, **−63.7% / −60.2%**), 메인 CSS 가 `136,437 → 105,570 B`(gzip `21,771 → 16,832 B`, **−22.6% / −22.7%**)로 줄었다.**

| 항목 | 값 | 위치 |
| --- | --- | --- |
| PWA 등록 방식 | `registerType: 'prompt'` · `virtual:pwa-register` `registerSW({ immediate: true })` | `vite.config.ts`, `store/usePwaUpdateStore.ts` |
| 업데이트 확인 | `visibilitychange(visible)` · `focus` 에서 `registration.update()`, **60초 스로틀** | `usePwaUpdateStore.ts` |
| 업데이트 안내 | `PwaUpdateToast` — `z-[95]`, `새 버전이 있어요` + `업데이트` / `닫기` | `components/ui/PwaUpdateToast.tsx` |
| 첫 페인트 | `index.html` 인라인 스플래시(HTML+CSS+SVG, 외부 요청 0) → React 마운트 시 교체 | `index.html` `#app-splash-style`, `#root` |
| 라우트 분리 | `React.lazy` + `Suspense`(12개 라우트 모듈), `RouteFallback` | `routes/AppRoutes.tsx`, `WorkflowLayout.tsx` |
| 언어 청크 | `virtual:i18n-messages:<code>` 7종, 현재 언어만 먼저 로드 후 마운트 | `vite-plugins/springPropertiesPlugin.ts`, `i18n/index.ts`, `main.tsx` |
| 알림 모달 | `sweetalert2` JS + CSS 동적 `import()` (첫 확인 · 경고 때) | `utils/alerts.ts` |
| 메인 JS | `536,804 B` (gzip `173,717 B`) — 변경 전 대비 −68.5% / −64.8% | `dist/assets/index-*.js` |
| 초기 JS 총량(메인 + `ko`) | `619,333 B` (gzip `196,378 B`) — −63.7% / −60.2% | `index-*.js` + `_virtual_i18n-messages_ko-*.js` |
| 메인 CSS | `105,570 B` (gzip `16,832 B`) — −22.6% / −22.7% | `dist/assets/index-*.css` |

---

## 2. PWA 등록 · 업데이트 흐름

### 2.1 매니페스트 · Workbox 설정 (`vite.config.ts`)

| 항목 | 값 |
| --- | --- |
| manifest | `id: '/'` · `name: 'Oxstone PDF OCR'` · `short_name: 'Oxstone OCR'` · `description: 이미지 → PDF, PDF → 이미지 변환과 텍스트 인식을 브라우저에서 바로 처리하는 무료 도구` · `theme_color: #2563EB` · `background_color: #FFFFFF` · `display: 'standalone'` · `lang: 'ko'` · `start_url: '/'` · `scope: '/'` |
| 아이콘 | `/pwa-192x192.png`(`any`) · `/pwa-512x512.png`(`any`) · `/pwa-maskable-512x512.png`(`maskable`) + `includeAssets: ['favicon.ico', 'apple-touch-icon.png']` |
| precache | `globPatterns: ['**/*.{js,css,html,ico,svg,png,woff2}']` |
| precache 제외 | `globIgnores: ['**/og-image.png', '**/guide/**']` — OG 이미지와 정적 가이드 HTML · 안내 이미지는 앱 셸 precache 에서 뺀다 |
| SPA 폴백 | `navigateFallback: '/index.html'` · `navigateFallbackDenylist: [/^\/api\//]` |
| 정리 | `cleanupOutdatedCaches: true` |
| `skipWaiting` · `clientsClaim` | **넣지 않는다** — 새 워커는 대기 상태에 머물고 `SKIP_WAITING` 메시지를 받을 때만 활성화된다 |
| 런타임 캐시(Workbox) | **없음** — `runtimeCaching` 을 두지 않는다. 무료 OCR 모델(PP-OCRv5 ONNX)은 `utils/localOcr.ts` 의 `fetchModelWithProgress` 가 Cache API **`pdf-ocr-paddle-v1`** 에 직접 보관한다(스캔 보정 모델 `pdf-ocr-models-v1` 과 같은 방식 · 이중 캐싱 방지) |
| precache 하지 않는 것 | `.onnx` AI 모델(별도 Cache API `pdf-ocr-models-v1` · `pdf-ocr-paddle-v1`), `.wasm` 런타임 번들, 외부 CDN 스크립트/폰트, 무료 OCR 모델(PP-OCRv5 · 그룹당 약 12~20 MiB · Cache API 가 단독 관리) |

- 앱 셸 PWA precache 에는 앱 아이콘 · 해시 JS/CSS · 로케일 랜딩 · 가이드 외 정적 HTML 등이 들어간다. `og-image.png` 와 `/guide/**` 는 제외하므로 가이드 안내 이미지(16장 등)가 precache 용량을 부풀리지 않는다.
- **개발 서버(`import.meta.env.PROD === false`)에는 서비스 워커를 등록하지 않는다** — HMR · 디버깅을 방해하지 않게 `initPwaUpdate()` 가 `&& !('serviceWorker' in navigator)` 조건으로 조용히 빠진다.

### 2.2 업데이트 감지 · 적용 (`store/usePwaUpdateStore.ts` · `components/ui/PwaUpdateToast.tsx`)

1. `App.tsx` 가 마운트 시 `initPwaUpdate()` 를 1회 호출한다.
2. `registerSW({ immediate: true, onNeedRefresh, onRegisteredSW, onRegisterError })` —
   - `onNeedRefresh()` → `usePwaUpdateStore.setState({ needRefresh: true, dismissed: false })` → `PwaUpdateToast` 가 화면 맨 위에 뜬다(제목 `새 버전이 있어요`, `업데이트` · `닫기`, `role="status" aria-live="polite"`, 모바일 안전 영역 `padding-top: env(safe-area-inset-top)`).
   - 토스트는 편집 모달(`z-[70]`) · 사용법 시트(`z-[80]`) 위에 겹치도록 **`z-[95]`** 이고 `document.body` 포털로 렌더한다.
   - `onRegisteredSW(_swUrl, registration)` → `visibilitychange(visible)` 와 `window.focus` 에서 `checkForUpdate(registration)` 를 붙인다. `checkForUpdate` 는 `UPDATE_CHECK_INTERVAL_MS = 60_000`(60초) 스로틀로 `registration.update()` 를 호출하고 실패(오프라인 등)는 삼킨다. 앱을 오래 켜 둔 사용자도 탭 복귀 · 창 포커스 때 새 버전 안내를 받는다.
3. 사용자가 `업데이트` 를 누르면 `applyPwaUpdate()`:
   - `applying: true` 로 버튼을 `적용 중…` + 스피너로 바꾸고 `updateServiceWorker(true)`(대기 워커 활성화 · 새로고침)를 호출한다.
   - 새 워커가 화면을 넘겨받으면 `virtual:pwa-register` 가 새로고침한다. 혹시 3초 안에 새로고침되지 않거나 `update` 가 던지면 `window.location.reload()` 로 확실히 새 버전을 연다.
4. `닫기` 는 `dismissed: true` 로 이번 안내만 숨긴다 — 다음에 새 버전을 또 받으면 다시 뜬다. **작업 도중 강제 새로고침하지 않는 것**이 이 설계의 핵심이다.

`usePwaUpdateStore` 는 Zustand **메모리 전용**이다(`persist` 없음 → `localStorage` · `sessionStorage` · `IndexedDB` 에 아무것도 저장하지 않는다).

### 2.3 서비스 워커 · HTML 캐시 무효화

Cloudflare Pages 기본 캐시(4시간)는 `/sw.js` · 진입 HTML 에 그대로 두면 새 배포를 늦게 받는다. `frontend/public/_headers` 로 `/sw.js` · `/manifest.webmanifest` 는 `no-cache, no-store, must-revalidate`, `/` · `/index.html` 은 `no-cache, must-revalidate` 로 보낸다. 해시 자산 `/assets/*` 는 손대지 않는다. 전문은 [`.docs/deployment-seo.md`](deployment-seo.md) 3절.

---

## 3. 인라인 제로-JS 로딩 스플래시 (`index.html`)

외부 요청 없이 HTML 이 도착하는 순간 첫 화면을 그린다. `50c658c` 에서 추가됐고 `65c1bf7` 에서 워드마크가 `Oxstone PDF OCR` 로 바뀌었다.

| 요소 | 구현 |
| --- | --- |
| 위치 | `index.html` `<style id="app-splash-style">` + `<div id="root">` 안의 `<div class="app-splash" role="status" aria-label="Oxstone PDF OCR">` — **JS 로더 · 외부 CSS · 이미지 요청 0**(아이콘은 인라인 SVG 그라데이션 · 필터) |
| 레이아웃 | `position: fixed; inset: 0; z-index: 9999`, 배경 `#f8fafc` · 글자 `#0f172a`, 세로 가운데에서 `translateY(-3vh)` |
| 아이콘 | 앱 아이콘 SVG 76×76(768px 이상 84×84 · 둥근 모서리 19/21px · 파란 글로우 그림자) |
| 워드마크 | `Oxstone <span>PDF OCR</span>` — 21px(768px 이상 24px) · 800 · `Oxstone` 어두운 색 + `PDF OCR` 파랑 `#2563EB` |
| 진행 바 | 148×3px 둥근 트랙 + 42% 파란 그라데이션 막대가 `app-splash-slide` 1.15s `cubic-bezier(0.45, 0, 0.25, 1)` 무한 슬라이드 |
| 다크 모드 | `@media (prefers-color-scheme: dark)` — 배경 `#0b1220` · 글자 `#e2e8f0` · 파랑 `#60a5fa` · 그림자 · 바 색상 대응 |
| 모션 최소화 | `@media (prefers-reduced-motion: reduce)` — 막대를 100% 폭 정지(불투명도 0.55)로 애니메이션 제거 |
| 외부 폰트 | Pretendard Variable(jsDelivr) · Noto Sans(Google Fonts) CSS 를 `<link rel="preload" as="style" onload="this.onload=null;this.rel='stylesheet'">` 로 받는다 — 외부 CSS 가 첫 페인트를 막지 않는다. `preconnect` 는 jsDelivr · fonts.googleapis.com · fonts.gstatic.com |
| 교체 · 정리 | React 첫 커밋이 `#root` 를 비우면 `.app-splash` 가 사라진다. `main.tsx` 의 `MutationObserver` 가 `.app-splash` 가 없어진 순간 `#app-splash-style` 도 지운다(마운트 전에는 남아 깜빡임 0) |
| 정적 HTML 파급 | `localePagesPlugin` 이 빌드된 `index.html` 을 복제하므로 언어 랜딩 · 가이드 · 약관 정적 HTML 도 같은 스플래시를 그대로 갖는다 |

- 스플래시가 떠 있는 동안 `main.tsx` 는 현재 언어 메시지 청크 1개를 먼저 기다린 뒤(`initI18n().finally(renderApp)`) React 를 마운트한다 — 스플래시가 첫 화면 로딩을 지켜 준다.

---

## 4. 코드 스플리팅 · 지연 로드

### 4.1 라우트 `React.lazy` + `Suspense` (`routes/AppRoutes.tsx` · `WorkflowLayout.tsx`)

- **즉시 로드**: 첫 화면(`ModeStep`)과 `WorkflowLayout` · `AppHeader` · `StepIndicator` 등 셸만 엔트리 청크에 남긴다.
- **지연 청크(12개 모듈)**: `UploadStep` · `OcrStep` · `MergeStep` · `CompleteStep` · `GuideHubPage` · `ApiKeyGuidePage` · `GuideArticlePage` · `LegalPage` · `QueryProvider` · `LoginPage` · `AuthLayout` · `SamplePage`.
  - 스타터 유래 `/login` · `/samples` 는 **`QueryProvider`(react-query · axios) 뒤의 지연 청크**로 옮겨 `react-query` · `axios` 가 엔트리 청크에서 빠졌다.
- **폴백(`components/ui/RouteFallback.tsx`)**: 파란 얇은 링 스피너(`h-8 w-8`) · `role="status" aria-label="Oxstone PDF OCR"`.
  - 워크플로 내부 단계(`/upload` · `/ocr` · `/merge` · `/complete`)는 `WorkflowLayout` 의 `<main>` 안 `Suspense` 가 감싸므로 **헤더 · 단계 표시 · 스캔 큐 배너는 그대로** 남고 내용 영역(`min-h-[46vh]`)에만 폴백이 보인다. 딥링크 첫 진입도 같다.
  - 가이드 · 약관 · 로그인 같은 워크플로 밖 지연 라우트는 `fullPage` 폴백(`min-h-screen`)을 쓴다.

### 4.2 언어별 i18n 청크 — `virtual:i18n-messages:<code>`

- `vite-plugins/springPropertiesPlugin.ts` 가 `messages_<lang>.properties`(7개 언어: `ko` · `en` · `es` · `ja` · `zh-CN` · `ru` · `vi`)를 언어별 가상 모듈 **`virtual:i18n-messages:<code>`** 로 노출한다. `virtual:i18n-messages`(전체 7개)는 디버깅·호환용으로만 남기고 앱 번들에서는 쓰지 않는다.
- `i18n/index.ts` 의 `LOCALE_LOADERS` 가 `ko: () => import('virtual:i18n-messages:ko')` 처럼 언어별 동적 import 를 갖는다.
- `main.tsx` 는 `initI18n()` 으로 **현재 언어 1개**(URL 경로 → 쿠키 `pdf_ocr_lang` → `ko`)만 먼저 불러온 뒤 React 를 마운트한다.
- `setLanguage(code)` 는 언어를 바꿀 때 해당 언어 청크를 지연 로드한다 — `LanguageSwitcher`, `LocaleGate`, `LocaleDeepRedirect`, `App.tsx` 의 경로 동기화가 같은 함수를 쓴다. 7개 언어 메시지 키 집합은 그대로다.
- 결과: 예전에는 7개 언어 전체가 메인 번들에 들어 있었지만 지금은 현재 언어(`ko` 약 82.5KB raw / 22.7KB gzip)만 초기 로드한다.

### 4.3 SweetAlert2 지연 로드 (`utils/alerts.ts`)

- `sweetalert2` JS 와 `sweetalert2/dist/sweetalert2.min.css` 를 **첫 확인 · 경고 모달이 열릴 때** `Promise.all([import('sweetalert2'), import('sweetalert2/dist/sweetalert2.min.css')])` 로 한 번만 불러오고(`swalLoader` 캐시) 이후 재사용한다.
- 그래서 SweetAlert2 JS 가 엔트리 청크에서 빠지고, CSS 도 따로 떨어져 메인 CSS 가 136,437 → 105,570 B 로 줄었다.
- 기존부터 지연 로딩이던 것: `pdfEngine` · `pdfToImages` · `zip`, `onnxruntime-web`(Worker 안), `NotoSansKR` 서브셋 폰트, 각 가이드 본문 등. `9be4960` 부터는 무료 OCR 의 `workers/paddleOcrWorker.ts` 청크 · 문자 사전(`paddleDicts/*.ts`) · 검출/인식 모델 바이트가 모두 무료 인식을 실제로 쓸 때만 내려온다(모델은 Cache API `pdf-ocr-paddle-v1` · 앱 번들 0KB).

---

## 5. 실측 전후 번들 수치 (`7ba8e27` → `1e85105`)

같은 머신에서 `frontend/dist/assets` 산출물을 직접 재었다. 괄호 안은 `gzip -9` 압축 크기다.

| 항목 | 변경 전 `7ba8e27` | 변경 후 `1e85105` | 변화 |
| --- | --- | --- | --- |
| 메인 JS `index-*.js` | `1,704,598 B` (gzip `493,535 B`) | **`536,804 B`** (gzip **`173,717 B`**) | **−68.5%** / **−64.8%** |
| 초기 JS 총량(메인 + `ko` 언어 청크) | `1,704,598 B` (gzip `493,535 B`) | **`619,333 B`** (gzip **`196,378 B`**) | **−63.7%** / **−60.2%** |
| 메인 CSS `index-*.css` | `136,437 B` (gzip `21,771 B`) | **`105,570 B`** (gzip **`16,832 B`**) | **−22.6%** / **−22.7%** |

- 변경 후 `ko` 언어 청크는 별도 파일 `_virtual_i18n-messages_ko-*.js` — `82,529 B` (gzip `22,661 B`). 초기 총량 `619,333 = 536,804 + 82,529`, gzip `196,378 = 173,717 + 22,661`.
- 변경 전에는 한국어를 포함한 7개 언어 메시지 · SweetAlert2 · 스타터 로그인/샘플 화면(react-query · axios) · 가이드 · 약관 · OCR/병합 화면이 모두 메인 번들에 들어 있었다.
- 변경 후 첫 화면(`/`)이 실제로 내려받는 JS 는 메인 + 현재 언어 청크(+ 첫 방문 시 서비스 워커 등록)이고, `/upload` · `/ocr` · `/merge` · `/complete` 로 넘어갈 때 해당 단계 청크가 그때 내려온다.
- 이 빌드의 메인 JS `536,804 B` · gzip `173,717 B`, CSS `105,570 B` · gzip `16,832 B` 는 `65c1bf7` 배포 산출물 크기와 같다(브랜드 개편은 문자열 치환 수준).

---

## 6. 검증 · 주의사항

- **개발 서버(`npm run dev`)에서는 서비스 워커 · 업데이트 토스트를 보지 않는다** — 운영 빌드(`npm run build` → Cloudflare Pages)에서만 등록된다.
- 새 배포 후 이미 열린 탭은 **자동으로 새로고침되지 않는다.** 탭을 다시 보거나 창에 포커스가 오면 60초 스로틀 안에서 `registration.update()` → 새 워커 대기 → `새 버전이 있어요` 토스트 → 사용자가 `업데이트` 를 눌러야 새 버전이 열린다.
- 업데이트 확인을 강제로 끌 때: `PwaUpdateToast` 의 `닫기` 는 `dismissed` 만 켜고 서비스 워커 상태는 건드리지 않는다.
- 언어를 바꾸면 새 언어 청크를 내려받는다(잠깐 스피너 없이 이전 문구가 유지되다 바뀐다). 오프라인이면 이미 precache 된 것이 아닌 언어 전환은 실패할 수 있다 — 캐시된 앱 셸 언어(`ko`)로 남는다.
- `_headers` 로 `/sw.js` · HTML 진입점을 재검증하므로 Cloudflare Pages 배포 직후 새 서비스 워커 스크립트를 바로 받는다.
- PWA 설치 안내(`PwaInstallModal` · `usePwaInstallStore`)와 별개다 — 설치는 브라우저 메뉴/안내 시트로 하고, WebAPK 은 브라우저마다 별도 앱으로 등록된다.

---

## 7. 변경 이력

| 커밋 | 내용 |
| --- | --- |
| `ed7dbe3` · `1598179` · `9d45b00` | `vite-plugin-pwa@2.0.0` PWA 적용 · 아이콘 4종 · OG 이미지 precache 제외 · 완료 화면 접기 |
| `66516ea` | `_headers` 로 `/sw.js` · `/manifest.webmanifest` · `/` · `/index.html` 캐시 재검증 |
| `52da7f2` | `registerType: 'prompt'` 전환 · `usePwaUpdateStore` + `PwaUpdateToast` · `visibilitychange` · `focus` 업데이트 확인(60초 스로틀) · SW 에서 `clientsClaim`/`skipWaiting` 제거 |
| `50c658c` | `index.html` 제로-JS 인라인 로딩 스플래시 · 외부 폰트 CSS non-blocking preload · `main.tsx` 스플래시 스타일 정리 |
| `1e85105` | 라우트 `React.lazy` + `Suspense` · `virtual:i18n-messages:<code>` 언어별 청크 · `swal2` 지연 로드 · 메인 JS −68.5% |
| `65c1bf7` | 브랜드명 `Oxstone PDF OCR` — 스플래시 워드마크 · 매니페스트 `name`/`short_name` · `apple-mobile-web-app-title` |
| `9be4960` | 무료 OCR 을 `PaddleOCR PP-OCRv5 ONNX` 로 교체 — Workbox `runtimeCaching`(언어 데이터) 제거 · 모델은 Cache API `pdf-ocr-paddle-v1` 단일 비행 · 전용 Worker `paddleOcrWorker.ts` 지연 로드 · 단일 언어 콤보 · 순차 큐 `concurrency = 1` |

### 관련 문서

- [`.docs/deployment-seo.md`](deployment-seo.md) — Cloudflare Pages · `_headers` · 도메인 · SEO · GA4
- [`.docs/architecture.md`](architecture.md) — 전체 구조 · ADR · 요청 흐름
- [`.docs/scan-engine-manual.md`](scan-engine-manual.md) — 온디바이스 스캔 · 변환 엔진 매뉴얼
- [`.docs/requirements/I18N-001.md`](requirements/I18N-001.md) — 다국어 URL · 정적 HTML
- [`README.md`](../README.md) — 사용자 가이드
