import type { GuideId } from '../guide/guideCatalog';
import type { LandingId } from './types';

/** 랜딩 페이지 하단 ‘함께 보면 좋은 가이드’ — 제목은 `guide.card.<id>.title` 메시지(7개 언어)를 그대로 쓴다. */
export const LANDING_RELATED_GUIDES: Record<LandingId, GuideId[]> = {
  pdfOcr: ['scannedPdf', 'overlayEditor', 'freeVsGoogle'],
  docScanner: ['bookScan', 'handwriting', 'freeVsGoogle'],
};
