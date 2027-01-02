import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { springPropertiesI18n } from './vite-plugins/springPropertiesPlugin';
import { localePagesPlugin } from './vite-plugins/localePagesPlugin';

// onnxruntime-web 번들(ort.wasm.bundle.min.mjs · ort.webgpu.bundle.min.mjs) 안의
// `new URL("ort-wasm-simd-threaded*.wasm", import.meta.url)` 은 Vite 가 정적 에셋으로 판단해
// 14.8MB ~ 28.7MB `.wasm` 을 빌드 산출물에 복사한다. 런타임에는 `ort.env.wasm.wasmPaths`
// (jsDelivr 버전 고정 CDN — `src/utils/uvdoc.ts` 의 UVDOC_ORT_WASM_PATH)를 쓰므로,
// 이 폴백 URL 도 같은 CDN 절대경로로 고정해 거대 `.wasm` 이 정적 번들에 끼지 않게 한다.
// (WASM 번들: ort-wasm-simd-threaded.wasm · WebGPU 번들: ort-wasm-simd-threaded.asyncify.wasm)
const ORT_CDN_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const ORT_WASM_URLS = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.jsep.wasm',
];

const ortWasmCdnFallback = (): Plugin => ({
  name: 'ort-wasm-cdn-fallback',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('onnxruntime-web') || !id.endsWith('.mjs')) return null;
    let next = code;
    for (const file of ORT_WASM_URLS) {
      const needle = `new URL("${file}",import.meta.url)`;
      if (next.includes(needle)) {
        next = next.split(needle).join(`new URL("${file}","${ORT_CDN_BASE}")`);
      }
    }
    if (next === code) return null;
    return { code: next, map: null };
  },
});

// 로컬 개발: 브라우저는 5173(Vite)으로만 요청하고, /api 요청은 Vite 가 8080(Spring Boot)으로 프록시한다.
// → 브라우저 입장에서 같은 출처(5173) 요청이므로 CORS 가 필요 없다.
// 운영(단일 서버 배포): `npm run build` 산출물이 backend/src/main/resources/static 으로 직접 출력되어
// 별도 복사 없이 8080 하나로 서빙된다.
export default defineConfig({
  plugins: [
    // Spring `messages_*.properties` → i18next 리소스(빌드 · 개발 시점 파싱, HMR 지원)
    springPropertiesI18n(),
    ortWasmCdnFallback(),
    react(),
    tailwindcss(),
    // PWA: 앱 셸(index.html · JS/CSS · 아이콘)만 precache 한다.
    // AI 모델(`.onnx`) · 런타임(`.wasm`) · 외부 CDN 은 `globPatterns` 에 없고 `runtimeCaching` 도 두지 않는다
    // → 모델 캐시는 `Cache API: pdf-ocr-models-v1` · `pdf-ocr-paddle-v1`(`src/utils/modelLoader.ts` 경유) 단독 관리(이중 캐싱 방지).
    // `prompt`: 새 서비스 워커가 대기 상태에 머물고, 앱이 `virtual:pwa-register` 의
    // `onNeedRefresh` 를 받아 "새 버전이 있어요" 토스트를 띄운다. 사용자가 `업데이트` 를 누르면
    // 그때 새 워커를 활성화(skipWaiting)하고 새로고침한다 — 작업 중인 화면을 갑자기 새로 불러오지 않는다.
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Oxstone PDF OCR',
        short_name: 'Oxstone OCR',
        description:
          '이미지 → PDF, PDF → 이미지 변환과 텍스트 인식을 브라우저에서 바로 처리하는 무료 도구',
        theme_color: '#2563EB',
        background_color: '#FFFFFF',
        display: 'standalone',
        lang: 'ko',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,svg,png,woff2}'],
        // og-image · 가이드 전체(`/guide/**` 의 안내 이미지와 가이드 HTML — 정적 SEO 페이지)는
        // 앱 셸 precache 에서 뺀다 — 필요할 때만 불러온다.
        // 가이드 본문의 7개 언어 지연 청크(`scannedPdf-*` · `handwriting-*` · `bookScan-*` · `freeVsGoogle-*`)도
        // 라우트 진입 시 그 글·그 언어만 내려받도록 precache 에서 뺀다(28개 청크가 앱 셸 다운로드를 불리지 않게).
        globIgnores: [
          '**/og-image.png',
          '**/guide/**',
          // 검색 유입 전용 정적 랜딩 HTML(`/pdf-ocr/` · `/en/doc-scanner/` …)과 그 7개 언어 본문 청크도
          // 앱 셸 precache 에서 뺸다 — 필요할 때만 불러온다.
          '**/pdf-ocr/**',
          '**/doc-scanner/**',
          '**/assets/pdfOcr-*.js',
          '**/assets/docScanner-*.js',
          '**/assets/scannedPdf-*.js',
          '**/assets/handwriting-*.js',
          '**/assets/bookScan-*.js',
          '**/assets/freeVsGoogle-*.js',
          '**/assets/overlayEditor-*.js',
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // skipWaiting · clientsClaim 은 넣지 않는다 — 새 버전이 생기면 기다렸다가
        // 사용자가 업데이트를 누를 때만 새 워커로 넘어간다(registerType: 'prompt').
        // 무료 AI 텍스트 인식 모델(PP-OCRv5 ONNX, 약 12~21MB)도 **precache 에 넣지 않는다** —
        // 첫 사용 때만 Hugging Face 에서 내려받아 `Cache API(pdf-ocr-paddle-v1)`(`src/utils/localOcr.ts`)이
        // 직접 관리한다(스캔 보정 모델 `pdf-ocr-models-v1` 과 같은 방식 · Workbox runtimeCaching 없음).
      },
    }),
    // 빌드 후 언어별 정적 HTML(/en/ · /ja/ …)과 /privacy · /terms 정적 head 생성 — PWA 플러그인 뒤에 돌아야
    // 최종 index.html(해시 자산 · SW 등록 스크립트 포함)을 복제한다.
    localePagesPlugin(),
  ],
  optimizeDeps: {
    // onnxruntime-web 은 동적 import 로 지연 로딩되는 별도 청크 — 사전 번들(esbuild)에서 제외해
    // 위 CDN 폴백 변환이 그대로 적용되도록 한다.
    exclude: ['onnxruntime-web', 'onnxruntime-web/wasm', 'onnxruntime-web/webgpu'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  // 온디바이스 AI 세션 초기화 · 추론을 맡는 전용 Worker(`src/workers/onnxWorker.ts`)는
  // onnxruntime-web 을 동적 import(`import('onnxruntime-web/wasm' | '/webgpu')`)하므로
  // 코드 스플리팅이 필요하다 → ES module worker 로 번들한다(`new Worker(new URL(...), { type: 'module' })`).
  worker: {
    format: 'es',
    // Worker 번들에도 onnxruntime-web 의 `.wasm` 폴백 URL → CDN 변환을 적용한다
    // (없으면 Worker 청크가 ort-wasm-simd-threaded*.wasm 14.8MB ~ 28.7MB 를 정적 에셋으로 복사한다).
    plugins: () => [ortWasmCdnFallback()],
  },
  build: {
    outDir: '../backend/src/main/resources/static',
    emptyOutDir: true,
    sourcemap: false,
  },
});
