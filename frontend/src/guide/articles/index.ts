import type { GuideId } from '../guideCatalog';
import { bookScanArticle } from './bookScan';
import { freeVsGoogleArticle } from './freeVsGoogle';
import { handwritingArticle } from './handwriting';
import { scannedPdfArticle } from './scannedPdf';
import type { GuideArticle } from './types';

export type { GuideArticle, GuideBlock, GuideCalloutTone, GuideFaqItem, GuideSection } from './types';

/**
 * 새 활용 가이드 4편의 본문 — `/guide/api-key/` 는 별도 화면(`ApiKeyGuidePage`)이라 여기 없다.
 * 본문은 한국어 원고이며, 화면 틀(제목 · 목차 · FAQ 제목 · CTA)만 7개 언어로 번역된다.
 */
export const GUIDE_ARTICLES: Partial<Record<GuideId, GuideArticle>> = {
  scannedPdf: scannedPdfArticle,
  handwriting: handwritingArticle,
  bookScan: bookScanArticle,
  freeVsGoogle: freeVsGoogleArticle,
};

export function findGuideArticle(id: GuideId): GuideArticle | undefined {
  return GUIDE_ARTICLES[id];
}
