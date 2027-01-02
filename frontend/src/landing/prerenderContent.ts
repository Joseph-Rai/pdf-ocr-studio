import type { LandingContent, LandingId, LandingLocaleCode } from './types';
import { pdfOcrLanding as koPdfOcr } from './locales/ko/pdfOcr';
import { pdfOcrLanding as enPdfOcr } from './locales/en/pdfOcr';
import { pdfOcrLanding as esPdfOcr } from './locales/es/pdfOcr';
import { pdfOcrLanding as jaPdfOcr } from './locales/ja/pdfOcr';
import { pdfOcrLanding as zhCnPdfOcr } from './locales/zh-CN/pdfOcr';
import { pdfOcrLanding as ruPdfOcr } from './locales/ru/pdfOcr';
import { pdfOcrLanding as viPdfOcr } from './locales/vi/pdfOcr';
import { docScannerLanding as koDocScanner } from './locales/ko/docScanner';
import { docScannerLanding as enDocScanner } from './locales/en/docScanner';
import { docScannerLanding as esDocScanner } from './locales/es/docScanner';
import { docScannerLanding as jaDocScanner } from './locales/ja/docScanner';
import { docScannerLanding as zhCnDocScanner } from './locales/zh-CN/docScanner';
import { docScannerLanding as ruDocScanner } from './locales/ru/docScanner';
import { docScannerLanding as viDocScanner } from './locales/vi/docScanner';

/**
 * 빌드 플러그인(`vite-plugins/localePagesPlugin.ts`) 전용 — 7개 언어 랜딩 본문을 모두 정적으로 읽는다.
 * 앱(브라우저) 번들은 이 모듈을 쓰지 않는다(앱은 `src/landing/index.ts` 의 동적 청크만 쓴다).
 */
export const LANDING_CONTENT_BY_LOCALE: Record<LandingId, Record<LandingLocaleCode, LandingContent>> = {
  pdfOcr: {
    ko: koPdfOcr,
    en: enPdfOcr,
    es: esPdfOcr,
    ja: jaPdfOcr,
    'zh-CN': zhCnPdfOcr,
    ru: ruPdfOcr,
    vi: viPdfOcr,
  },
  docScanner: {
    ko: koDocScanner,
    en: enDocScanner,
    es: esDocScanner,
    ja: jaDocScanner,
    'zh-CN': zhCnDocScanner,
    ru: ruDocScanner,
    vi: viDocScanner,
  },
};
