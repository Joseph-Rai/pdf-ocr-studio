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
    // → 모델 캐시는 기존 `Cache API: pdf-ocr-models-v1`(`src/utils/modelLoader.ts`) 단독 관리(이중 캐싱 방지).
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
        globIgnores: ['**/og-image.png', '**/guide/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // skipWaiting · clientsClaim 은 넣지 않는다 — 새 버전이 생기면 기다렸다가
        // 사용자가 업데이트를 누를 때만 새 워커로 넘어간다(registerType: 'prompt').
        // 무료 텍스트 인식의 언어 데이터(외부 CDN, 약 0.3~5MB)는 **precache 에 넣지 않는다**.
        // 첫 사용 때만 내려받고, 페이지가 미리 받아 `Cache API(pdf-ocr-lang-v1)` 에 넣어 둔 응답을
        // CacheFirst 로 그대로 돌려준다(같은 캐시를 공유 → 오프라인에서도 로컬 인식 가능).
        // (경로의 `4.0.0_best_int` 구조만으로 식별한다 — precache 목록에는 어떤 언어 데이터도 없다)
        // 언어 카탈로그가 120종이 넘어가므로 만료 상한을 넉넉히 둔다 — 사용자가 `+ 언어 추가` 로
        // 여러 언어를 쓰다가 먼저 받아 둔 언어가 밀려나지 않게 한다.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/@[^/]+\/[^/]+\/4\.0\.0_best_int\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pdf-ocr-lang-v1',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 64 },
            },
          },
        ],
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
