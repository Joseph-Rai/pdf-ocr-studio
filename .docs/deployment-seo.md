# 배포 · SEO 운영 — `Oxstone PDF OCR`

> **기준**: `origin/main` 커밋 **`65c1bf7`**(2027-01-02)의 코드와 2027-01-02 라이브(`https://pdf.oxstone.net`) 응답을 직접 확인했다.
> 이 문서는 **실제 운영 배포(Cloudflare Pages) · 도메인 · 캐시 헤더 · 검색엔진(SEO) · GA4** 의 설정과 근거를 정리한다. 구조 전체는 [`.docs/architecture.md`](architecture.md), 로딩 성능 · PWA 는 [`.docs/pwa-performance.md`](pwa-performance.md) 를 본다.

- **다루는 파일**: `frontend/public/_headers`, `frontend/public/ads.txt`, `frontend/public/robots.txt`, `frontend/public/sitemap.xml`, `frontend/index.html`, `frontend/vite-plugins/localePagesPlugin.ts`, `frontend/vite-plugins/springPropertiesPlugin.ts`, `frontend/src/utils/analytics.ts`, `frontend/src/i18n/messages/messages_*.properties`, Cloudflare Pages 프로젝트 설정(`pdf-ocr-studio`) · Google Cloud OAuth **승인된 JavaScript 원본** · GA4 · AdSense · Search Console · 네이버 서치어드바이저.

---

## 1. 30초 요약

> **운영 배포는 Cloudflare Pages(`pdf-ocr-studio` 프로젝트) 하나다 — `main` push → 약 30초 뒤 자동 배포된다. 대표 주소는 커스텀 도메인 `https://pdf.oxstone.net` 이고 `https://pdf-ocr-studio.pages.dev` 도 같은 배포를 서빙한다. 빌드 명령은 `npm run build -- --outDir dist`(`NODE_VERSION=22`), 환경 변수는 `VITE_GA_MEASUREMENT_ID=G-4DLXVGMV82` 와 `VITE_GOOGLE_CLIENT_ID` 다. 루트 `oxstone.net` 은 Cloudflare 리다이렉트 규칙으로 `https://pdf.oxstone.net/…` 로 **302 임시 리다이렉트**하고, `ads.txt`(`ca-pub-8655988473853090`)는 `https://pdf.oxstone.net/ads.txt` 로 200 을 돌려준다. `_headers` 로 `/sw.js` · `/manifest.webmanifest` 는 `no-cache, no-store, must-revalidate`, `/` · `/index.html` 은 `no-cache, must-revalidate` 로 내보내 새 배포가 즉시 반영된다. 빌드 시 `localePagesPlugin` 이 **정적 다국어 HTML 30개**(언어 랜딩 7 · 검색 유입 랜딩 14 · 약관 2 · 가이드 7)를 만들고, `hreflang` 8종 · `sitemap.xml` 30 URL(끝 슬래시 통일) · `robots.txt` · JSON-LD · 네이버 소유 확인 메타가 함께 들어간다. Google Search Console(`sc-domain:oxstone.net` · `sc-domain:pdf.oxstone.net`)에는 `sitemap.xml` 제출이 **성공**했고, GA4 는 파일 내용 없이 **익명 경로 · 동작 이벤트만** 보낸다.**

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 배포 | Cloudflare Pages `pdf-ocr-studio` · `main` push 자동 배포 | `frontend` 빌드 산출물 `dist` |
| 주소 | `https://pdf.oxstone.net`(대표) · `https://pdf-ocr-studio.pages.dev`(기본) | `index.html` `canonical` · `sitemap.xml` |
| 루트 도메인 | `https://oxstone.net/*` → `https://pdf.oxstone.net/*` **302** | Cloudflare Redirect Rule(라이브 `location` 헤더 확인) |
| 캐시 헤더 | `frontend/public/_headers`(빌드 후 `dist/_headers`) | Cloudflare Pages `_headers` 규칙 |
| 광고 | `ads.txt` · `<meta name="google-adsense-account">` · **검토 요청 완료** (광고 스크립트는 미삽입) | `public/ads.txt`, `index.html` |
| 정적 HTML | 언어 랜딩 7 · 검색 유입 랜딩 14(`/pdf-ocr/` · `/doc-scanner/` × 7개 언어) · `/guide/` 허브 + 가이드 6편 · `/privacy/` · `/terms/` = **30개** | `vite-plugins/localePagesPlugin.ts` |
| 사이트맵 | `https://pdf.oxstone.net/sitemap.xml` **30 URL** · `lastmod 2027-01-02` · 끝 슬래시 통일 | `public/sitemap.xml` |
| 검색엔진 | Search Console 2속성 사이트맵 **성공** · 네이버 `naver-site-verification` 메타 | `index.html`, Search Console 제출 기록 |
| 분석 | GA4 `G-4DLXVGMV82` (`VITE_GA_MEASUREMENT_ID`) · 표준 이벤트 9종 + `page_view` | `src/utils/analytics.ts` |

---

## 2. Cloudflare Pages 자동 배포

### 2.1 프로젝트 설정

| 항목 | 값 |
| --- | --- |
| 호스팅 | Cloudflare Pages — 프로젝트 **`pdf-ocr-studio`** (계정 `oxstone7@gmail.com`) |
| 연결 저장소 | GitHub `Joseph-Rai/pdf-ocr-studio` — 이 저장소 하나만 연결 |
| 프로덕션 브랜치 | `main` (push 시 자동 배포, 보통 30초 안팎) |
| 빌드 명령 | `npm run build -- --outDir dist` |
| 출력 디렉터리 | `dist` |
| Node 버전 | `NODE_VERSION=22` |
| 환경 변수 | `VITE_GA_MEASUREMENT_ID=G-4DLXVGMV82` · `VITE_GOOGLE_CLIENT_ID=<Google OAuth Web Client ID>` (Production · Preview) |
| 기본 도메인 | `https://pdf-ocr-studio.pages.dev` |
| 커스텀 도메인 | `https://pdf.oxstone.net` — Cloudflare Registrar 도메인 **`oxstone.net`**(만료 2028-01-01)의 하위 도메인. Cloudflare DNS CNAME + 자동 SSL |

- `vite.config.ts` 의 기본 `build.outDir` 는 `../backend/src/main/resources/static` 이지만, Cloudflare Pages 빌드는 `--outDir dist` 로 덮어써 `frontend/dist` 를 배포한다. `localePagesPlugin` 도 `config.build.outDir` 를 그대로 따르므로 두 빌드 모두에서 같은 정적 HTML 이 만들어진다.
- `messages_*.properties` 는 **`frontend/src/i18n/messages/`** 에 둔다(백엔드에는 복사하지 않는다 — 초기에 `backend` 쪽에 두었다가 Cloudflare Pages 빌드에서 찾지 못해 `frontend/` 로 옮겼다, `1cf085e`).
- Cloudflare Pages 는 정적 폴더의 `foo/index.html` 을 `/foo/` 로 서빙한다. 끝 슬래시가 없는 `/foo` 는 308 리다이렉트되므로 **화면 링크 · `canonical` · `sitemap.xml` 모두 끝 슬래시 주소**를 쓴다(`/guide/`, `/privacy/`, `/terms/`, `/guide/api-key/` 등). SPA 경로(`/upload` · `/ocr` · `/merge` · `/complete`)는 서비스 워커 `navigateFallback: '/index.html'` 과 Cloudflare Pages 의 SPA 폴백으로 `index.html` 이 응답한다.
- **백엔드(Spring Boot) 호스팅은 아직 미구축**이다. [architecture.md](architecture.md) ADR-011 · ADR-012 의 Oracle Cloud Always Free(A1.Flex ARM64) + Podman Compose + Caddy + GitHub Actions→GHCR 설계는 예정 상태이며, 현재 운영 중인 사이트는 Cloudflare Pages 가 서빙하는 정적 프론트엔드(브라우저 로컬 처리 + BYOK Vision + 프론트 전용 Google OAuth GIS + Drive)다.

### 2.2 Google OAuth 승인된 JavaScript 원본

프론트 전용 Google Identity Services 토큰 모델이라 **승인된 JavaScript 원본**에 다음이 들어 있다.

- `https://pdf.oxstone.net`
- `https://pdf-ocr-studio.pages.dev`
- `http://localhost:5173`

---

## 3. `_headers` 캐시 정책

`frontend/public/_headers` 가 빌드 산출물 루트(`dist/_headers`)로 복사되어 Cloudflare Pages 가 적용한다. 기본값(`public, max-age=14400, must-revalidate` — 4시간)으로는 새 배포 후에도 서비스 워커 스크립트와 진입 HTML 이 오래 남으므로, **서비스 워커 · 매니페스트 · 진입 HTML 만** 재검증하도록 좁힌다.

```
# Cloudflare Pages response headers
# 서비스 워커와 진입 HTML 은 항상 재검증해 새 배포가 즉시 반영되게 한다.
# (/assets/* 처럼 해시가 붙은 정적 자산은 여기 적지 않는다 — 기본 장기 캐시 유지)

/sw.js
  Cache-Control: no-cache, no-store, must-revalidate

/manifest.webmanifest
  Cache-Control: no-cache, no-store, must-revalidate

/index.html
  Cache-Control: no-cache, must-revalidate

/
  Cache-Control: no-cache, must-revalidate
```

| 경로 | 헤더 | 이유 |
| --- | --- | --- |
| `/sw.js` | `no-cache, no-store, must-revalidate` | 서비스 워커 스크립트가 캐시에 남으면 새 버전의 `waiting` 워커를 받지 못한다 |
| `/manifest.webmanifest` | `no-cache, no-store, must-revalidate` | 앱 이름 · 아이콘 변경(브랜드 개편 등)을 설치 화면에 바로 반영한다 |
| `/` · `/index.html` | `no-cache, must-revalidate` | 진입 HTML 이 옛 해시 자산을 가리키지 않게 새 배포를 즉시 받는다 |
| `/assets/*` (해시 파일명) | 지정하지 않음(Cloudflare Pages 기본 장기 캐시) | 파일명에 콘텐츠 해시가 붙어 있어 내용이 바뀌면 URL 이 바뀐다 |
| `/ads.txt` · `/sitemap.xml` · `/robots.txt` | 지정하지 않음 — 일반 200 응답 | 평문 정적 파일 그대로 |

- 라이브 확인(2027-01-02): `https://pdf.oxstone.net/sw.js` → `cache-control: no-cache, no-store, must-revalidate`, `https://pdf.oxstone.net/` → `cache-control: no-cache, must-revalidate`, 둘 다 HTTP 200.
- 커밋: `66516ea fix(pwa): disable long caching on sw.js and HTML entry points via _headers`.

---

## 4. 도메인 · 루트 리다이렉트 · AdSense

### 4.1 루트 `oxstone.net` → `pdf.oxstone.net` 302

- Cloudflare **Redirect Rule** 로 `https://oxstone.net/*` (apex + 모든 경로)를 `https://pdf.oxstone.net/*` 로 **302(임시) 리다이렉트**한다.
- 302 를 고른 이유: Google AdSense 는 사이트의 루트 도메인(`oxstone.net`)에서 `ads.txt` 와 소유 확인을 본다. apex 를 영구(301) 리다이렉트하거나 퍼머넌트 앱 주소로 못 박으면 나중에 루트 사용처(예: `oxstone.net` 브랜드 페이지 · AdSense 루트 crawl)를 바꿀 때 캐시된 리다이렉트가 발목을 잡는다. **302 면 루트 요청과 `/ads.txt` 조회를 `pdf.oxstone.net` 으로 그대로 넘기면서 SEO `canonical` 은 `https://pdf.oxstone.net/` 하나로 유지**된다.
- 라이브 확인(2027-01-02): `HEAD https://oxstone.net/` → `HTTP/2 302`, `location: https://pdf.oxstone.net/`; `HEAD https://oxstone.net/ads.txt` → `302`, `location: https://pdf.oxstone.net/ads.txt` → 최종 `200 text/plain`.

### 4.2 AdSense — `ads.txt` · 게시자 메타 · 검토 요청

| 항목 | 값 / 위치 |
| --- | --- |
| 게시자 ID | **`ca-pub-8655988473853090`** (`pub-8655988473853090`, 기존 AdSense/AdMob 계정 `oxstone7@gmail.com`) |
| `ads.txt` | `frontend/public/ads.txt` → `https://pdf.oxstone.net/ads.txt` (루트 `oxstone.net/ads.txt` 는 302 로 여기 도달) |
| `ads.txt` 내용 | `google.com, pub-8655988473853090, DIRECT, f08c47fec0942fa0` |
| 소유 확인 메타 | `frontend/index.html` `<meta name="google-adsense-account" content="ca-pub-8655988473853090" />` (정적 HTML 에도 복제) |
| 상태 | AdSense 사이트(도메인 `oxstone.net`) 등록 · **검토 요청 완료** |
| 광고 스크립트 | **미삽입** — `adsbygoogle.js` 는 아직 넣지 않았다(광고 단위 없음) |

- 커밋: `196e01f chore(adsense): add ads.txt and Google AdSense verification meta tag`.
- 광고 스크립트를 넣게 되면 외부 스크립트라 PWA precache 대상이 아니고 `_headers` 영향도 없다. 넣기 전에는 <b>완료 화면의 `Drive 저장` · 다운로드 · 피드백 링크를 가리지 않는 자리</b>부터 정한다.

---

## 5. 정적 다국어 HTML · `hreflang` · `sitemap.xml` · `robots.txt`

### 5.1 정적 HTML 30개 (`vite-plugins/localePagesPlugin.ts`)

`vite build` 의 `closeBundle` 에서 빌드된 `index.html`(인라인 스플래시 · 해시 자산 · 서비스 워커 등록 스크립트 포함)을 복제 · 치환해 만든다. 크롤러가 JS 를 실행하지 않아도 언어별 메타데이터를 받는다.

| 종류 | 경로(최종 URL) | 산출 파일 | `<title>` · 설명 출처 | JSON-LD |
| --- | --- | --- | --- | --- |
| 언어 랜딩 (7) | `/` (ko) · `/en/` · `/es/` · `/ja/` · `/zh-cn/` · `/ru/` · `/vi/` | `index.html`(루트 덮어쓰기) · `en/index.html` … | `meta.title` · `meta.description` (`messages_<lang>.properties`) | `WebApplication` + `FAQPage` + `HowTo` |
| 법적 페이지 (2) | `/privacy/` · `/terms/` | `privacy/index.html` · `terms/index.html` | `meta.privacyTitle` · `meta.termsTitle` 등 | 없음(제거) |
| 가이드 허브 (1) | `/guide/` | `guide/index.html` | `guide.hub.metaTitle` · `guide.hub.metaDescription` | `CollectionPage` + `BreadcrumbList` |
| 가이드 글 (6) | `/guide/api-key/` · `/guide/scanned-pdf-to-searchable-pdf/` · `/guide/handwriting-ocr-tips/` · `/guide/book-scan-mobile-guide/` · `/guide/free-vs-google-ocr/` · `/guide/ocr-overlay-editor/` | `guide/<slug>/index.html` | `guide.card.<id>.title` · `summary` | `Article` + `BreadcrumbList` |
| 검색 유입 랜딩 (14) | `/pdf-ocr/` · `/doc-scanner/` (ko) + `/en/…` · `/es/…` · `/ja/…` · `/zh-cn/…` · `/ru/…` · `/vi/…` | `pdf-ocr/index.html` · `doc-scanner/index.html` · `en/pdf-ocr/index.html` … | `src/landing/locales/<lang>/<id>.ts` 의 `metaTitle` · `metaDescription` | `SoftwareApplication` + `FAQPage` + `HowTo` + `BreadcrumbList` |

각 파일에 공통으로 들어가는 것:

- `<html lang>` · `<title>` · `<meta name="description">` · `<link rel="canonical">`(끝 슬래시 **최종 URL**) · `og:locale` · `og:title` · `og:description` · `og:url` · `og:image:alt` · `twitter:title` · `twitter:description` · `twitter:image:alt` · `noscript` 안내(해당 언어 / 한국어).
- **`hreflang` 8종**(언어 랜딩 · 검색 유입 랜딩): 언어 랜딩은 `ko` → `/`, `en` → `/en/` … `vi` → `/vi/`, `x-default` → `/`. 검색 유입 랜딩은 그 페이지의 7개 언어 주소(`/pdf-ocr/` · `/en/pdf-ocr/` …)와 `x-default`(한국어)를 서로 가리킨다. 가이드 · 약관은 한국어 단일 페이지라 대체 링크를 넣지 않는다(`localeAlternates: false`).
- **검색 유입 랜딩 본문의 단일 원본**은 `frontend/src/landing/locales/<lang>/<id>.ts`(7개 언어)이고, 화면(`LandingPage` — 페이지×언어 지연 청크)과 정적 HTML 의 제목 · 설명 · FAQ · 3단계 문구가 이 데이터를 함께 읽는다. 실측 FAQ 수치는 저장소 기록(`.docs/engines/05-pdf-ocr-pipeline.md` 등)의 실측값만 쓰고 허위 별점 · 리뷰를 넣지 않는다.
- `naver-site-verification` · `google-adsense-account` · OG 이미지 · 인라인 스플래시도 원본 `index.html` 에서 그대로 복제된다.
- `GUIDE_ENTRIES`(`frontend/src/guide/guideCatalog.ts`)가 가이드 허브 · 글 · `sitemap.xml` · JSON-LD 의 단일 목록이다.

### 5.2 언어 랜딩 라우팅

- `/` 는 한국어(`x-default`). `/en/` · `/es/` · `/ja/` · `/zh-cn/` · `/ru/` · `/vi/` 는 `LocaleGate`(`/:locale`)가 해당 언어를 적용하고 `ModeStep` 을 그린다. `/ko` → `/`.
- `/en/upload` 처럼 언어 접두사가 붙은 내부 경로는 `LocaleDeepRedirect`(`/:locale/*`)가 언어를 맞춘 뒤 접두사 없는 경로로 보낸다.
- 언어 결정 순서: **URL 접두사 → 쿠키 `pdf_ocr_lang` → `ko`**(브라우저 `navigator` 자동 감지는 쓰지 않는다 — 크롤러가 받는 정적 HTML 의 언어와 화면을 일치시키기 위해). 상세는 [`.docs/requirements/I18N-001.md`](requirements/I18N-001.md).

### 5.3 `sitemap.xml` · `robots.txt`

- `frontend/public/sitemap.xml` — **30 URL**, 전부 `https://pdf.oxstone.net/` 기준 · 끝 슬래시 통일 · `lastmod 2027-01-02`:
  `/`, `/en/`, `/es/`, `/ja/`, `/zh-cn/`, `/ru/`, `/vi/`, `/pdf-ocr/` · `/doc-scanner/` 와 각각의 6개 언어 판(`/en/pdf-ocr/` … `/vi/doc-scanner/`), `/privacy/`, `/terms/`, `/guide/`, `/guide/api-key/`, `/guide/scanned-pdf-to-searchable-pdf/`, `/guide/handwriting-ocr-tips/`, `/guide/book-scan-mobile-guide/`, `/guide/free-vs-google-ocr/`, `/guide/ocr-overlay-editor/`.
  언어 랜딩 · 검색 유입 랜딩 항목에는 `xhtml:link rel="alternate" hreflang` 8종(ko · en · es · ja · zh-CN · ru · vi · x-default)을 함께 단다.
- `frontend/public/robots.txt`:

```
User-agent: *
Allow: /

Sitemap: https://pdf.oxstone.net/sitemap.xml
```

- 라이브 확인(2027-01-02): `sitemap.xml` `<loc>` 30개 · 200, `/en/` · `/guide/` · `/privacy/` 200.

### 5.4 메타 · 구조화 데이터 (`index.html`)

- `<title>`: `무료 PDF OCR · PDF 한글 OCR – 서버 전송 없이 브라우저에서 | Oxstone PDF OCR` (언어별 `meta.title`). 검색 유입 랜딩은 각 페이지의 `metaTitle`(예: `/pdf-ocr/` — `무료 PDF OCR 변환 – PDF 한글 OCR·검색 가능한 PDF 저장 | Oxstone PDF OCR`).
- 기본 `WebApplication` JSON-LD: `name: "Oxstone PDF OCR"` · `alternateName: "Oxstone OCR"` · `url`, `applicationCategory: UtilitiesApplication` · `operatingSystem: Any` · `offers.price: 0` · `inLanguage`. 정적 HTML 의 `FAQPage` · `HowTo` 는 화면 FAQ · 3단계 안내 문구(`mode.faq.*` · `mode.steps.*`)와 같은 메시지 키를 쓴다.
- OG 이미지 `https://pdf.oxstone.net/og-image.png`(1200×630) · `og:site_name: Oxstone PDF OCR` · Twitter `summary_large_image`. 아이콘 `/pwa-192x192.png` · `/favicon.ico` · `/apple-touch-icon.png` · `apple-mobile-web-app-title: Oxstone PDF OCR`.

---

## 6. 검색엔진 소유 확인 · 등록

| 엔진 | 확인 / 등록 | 값 · 상태 |
| --- | --- | --- |
| Google Search Console | 도메인 속성 **`sc-domain:pdf.oxstone.net`** · **`sc-domain:oxstone.net`** (DNS TXT 소유 확인) | 두 속성 모두 `https://pdf.oxstone.net/sitemap.xml` 제출 **성공** (제출 당시 10 URL → 가이드 5편 추가 후 15 URL → 오버레이 편집기 편 추가 후 16 URL). 홈페이지 색인 등록 확인 + 우선순위 크롤링 재요청 |
| 네이버 서치어드바이저 | HTML 태그 소유 확인 | `frontend/index.html` `<meta name="naver-site-verification" content="ecadabc68973fb513c81c518d1297a268decf0f8" />` — 정적 HTML 에도 복제. 커밋 `da32bbf` |
| Google AdSense | 도메인 `oxstone.net` 등록 · 검토 요청 완료 | 4절 참고 |

- 네이버 메타 태그는 사용자가 네이버 웹마스터 도구에서 발급받아 전달 → `index.html` 반영 → 배포 후 사용자가 `소유확인` 을 누르는 순서로 진행했다.
- 새 페이지를 추가하면 `sitemap.xml` · `GUIDE_ENTRIES` · 정적 HTML 을 함께 늘리고, Search Console sitemap 재제출은 사용자가 한다(또는 필요 시 알린다).

---

## 7. GA4 표준 이벤트

`frontend/src/utils/analytics.ts` — **`VITE_GA_MEASUREMENT_ID`(`G-4DLXVGMV82`) 가 설정된 빌드에서만** `gtag.js` 를 주입한다. 비어 있으면 스크립트 요청 0건(로컬 · 미설정 빌드).

- 초기화: `gtag('config', GA_ID, { send_page_view: false })` — SPA 라우터(`App.tsx`)가 경로가 바뀔 때마다 `trackPageView` 를 직접 보내 이중 집계를 막는다.
- GA4 관리자에서 **향상된 측정 → 페이지 조회수 → “브라우저 방문 기록 이벤트를 토대로 한 페이지 변경사항”**을 꺼 두었다(SPA `page_view` 2중 집계 방지).
- **개인정보 규칙**: 파일 이름 · 파일 내용 · 인식된 텍스트 · API 키 · 이메일 · Google 토큰은 어떤 이벤트에도 보내지 않는다. 문자열 파라미터는 100자, 경로는 쿼리 · 해시를 떼고 200자로 자른다.

| 이벤트 | 언제 | 파라미터 |
| --- | --- | --- |
| `page_view` | 경로 변경마다 1건(같은 경로 연속은 무시) | `page_path`(쿼리 · 해시 제거) · `page_location` · `page_title` |
| `mode_select` | 첫 화면에서 `Image → PDF` / `PDF → Image` 선택 | `mode` |
| `ocr_run` | 텍스트 인식 실행 | `page_count` · `engine`(`free` \| `google`) |
| `ocr_stop` | 실행 중 `중단` | `engine` · `completed` |
| `ocr_text_edit` | 인식 텍스트 편집 저장 · 오버레이 편집 | — |
| `pdf_download` | 완료 화면 PDF 다운로드 | `has_ocr` |
| `zip_download` | 완료 화면 ZIP 다운로드 | `image_count` |
| `txt_download` | `.txt` 다운로드 (`source`: `complete` \| `ocr_modal`) | `source` · (완료 화면) `page_count` |
| `drive_save` | Google Drive 저장 결과 | `status`(`success` \| `error`) |
| `guide_open` | `/ocr` 에서 API 키 발급 가이드 모달 열기 | `source` |

- GA4 속성 `Oxstone PDF OCR`(2027-01-01 생성 당시 이름 `PDF OCR Studio`, ID `572185074`) · 웹 스트림 `https://pdf.oxstone.net` · 측정 ID **`G-4DLXVGMV82`**. 계정 · 속성 이름은 사용자가 관리 화면에서 바꿀 수 있으며 **측정 ID 는 바뀌지 않는다.**
- `PII` 가 섞일 수 있는 값은 호출부에서 넘기지 않는 것이 규칙이다 — 새 이벤트를 추가할 때 `trackEvent` 인자에 파일명 · 경로 · URL 을 넣지 않는다.

---

## 8. 변경 이력과 운영 메모

- 앱 식별자 중 **바꾸지 않는 것**: GitHub 저장소 `Joseph-Rai/pdf-ocr-studio`, 주소 `https://pdf.oxstone.net` · `https://pdf-ocr-studio.pages.dev`, `ads.txt` 게시자 ID, `naver-site-verification` 값, GA4 측정 ID, 캐시 API 이름 `pdf-ocr-models-v1` · `pdf-ocr-paddle-v1`, Drive `drive.appdata` 설정 파일 `pdf-ocr-studio-config.json`, 로그인 쿠키 `pdf_ocr_lang`.
- 브랜드 이름 변경(2027-01-02, `65c1bf7`): 사용자에게 보이는 이름을 `PDF OCR Studio` → **`Oxstone PDF OCR`**(짧은 이름 `Oxstone OCR`)로 통일했다. 메타 · JSON-LD · `hreflang` 은 위 이름을 쓰고, `sitemap.xml` · `canonical` 주소는 그대로다.
- 무료 텍스트 인식 교체(2027-01-02, `9be4960`): 무료 OCR 을 `PaddleOCR PP-OCRv5 ONNX`(AI 로컬 · 검색 가능한 단일 언어 콤보 · 한 장씩 순서대로)로 바꿨다. `index.html` 의 `FAQPage` 답변(지원 파일 · 언어)과 `HowTo`(처음 준비 문구)를 새 방식에 맞게 고쳤고, 7개 언어 `mode.faq.*` · `guide.*` 메시지와 인앱 가이드 본문(무료 OCR 설명 · 이미지 위 편집기 사용법)도 함께 갱신했다. 새 정적 가이드 HTML 은 `vite build` 의 `localePagesPlugin` 이 다시 생성한다. 무료 OCR 모델 캐시는 Cache API `pdf-ocr-paddle-v1`(앱 셸 precache · Workbox 런타임 캐시 아님 · 쿠키 · URL 영향 없음)이며, 기존 서비스 워커 언어 데이터 캐시는 `runtimeCaching` 제거와 함께 쓰지 않는다(캐시 정리는 `cleanupOutdatedCaches: true`).
- 배포 확인 순서: `main` push → Cloudflare Pages 배포 완료(약 30초~1분) → `curl -sI https://pdf.oxstone.net/` 로 `cache-control` · `200`, `curl -sI https://oxstone.net/` 로 `302` → `https://pdf.oxstone.net/sitemap.xml` `<loc>` 수, `https://pdf.oxstone.net/ads.txt` 200.

### 관련 문서

- [`.docs/architecture.md`](architecture.md) — 아키텍처 · ADR · 배포 구조(ADRs) · 요청 흐름
- [`.docs/pwa-performance.md`](pwa-performance.md) — PWA 업데이트 · 인라인 스플래시 · 코드 스플리팅 · 번들 실측
- [`.docs/requirements/I18N-001.md`](requirements/I18N-001.md) — 다국어 URL · `hreflang` · 정적 HTML
- [`.docs/requirements/LEGAL-001.md`](requirements/LEGAL-001.md) — `/privacy/` · `/terms/`
- [`README.md`](../README.md) — 사용자 가이드
