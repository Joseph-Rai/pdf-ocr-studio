import type { GuideId } from '../guideCatalog';

/** 본문 안의 작은 강조 상자 종류 */
export type GuideCalloutTone = 'info' | 'tip' | 'warn';

/**
 * 가이드 본문 블록 — 문단 · 소제목 · 목록 · 단계 · 강조 상자 · 비교표.
 * `paragraph` · `list` · `callout` · `steps` 의 문구에는 `**굵게**` 와 `[링크](/경로/)` 만 쓸 수 있다
 * (`InlineText` 가 해석 — HTML 은 쓰지 않는다).
 */
export type GuideBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: { title: string; text: string }[] }
  | { type: 'callout'; tone: GuideCalloutTone; title: string; text: string }
  | { type: 'table'; headers: string[]; rows: string[][]; note?: string }
  /** 실제 화면 스크린샷 — `src` 는 `public/` 기준 절대 경로(`/guide/overlay/…webp`), 화면에는 `loading="lazy"` 로 그린다. */
  | { type: 'image'; src: string; alt: string; caption?: string };

export interface GuideSection {
  /** 목차 앵커 id */
  id: string;
  title: string;
  blocks: GuideBlock[];
}

export interface GuideFaqItem {
  question: string;
  answer: string;
}

export interface GuideArticle {
  id: GuideId;
  /** ‘빠른 요약’ 3~4줄 */
  quickSummary: string[];
  sections: GuideSection[];
  faq: GuideFaqItem[];
}
