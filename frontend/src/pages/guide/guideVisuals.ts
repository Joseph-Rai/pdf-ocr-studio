import { BookOpen, FileSearch, KeyRound, PenLine, Scale, ScanText, type LucideIcon } from 'lucide-react';
import type { GuideAccent, GuideId } from '../../guide/guideCatalog';

/** 가이드별 대표 아이콘 (lucide) */
export const GUIDE_ICONS: Record<GuideId, LucideIcon> = {
  scannedPdf: FileSearch,
  handwriting: PenLine,
  bookScan: BookOpen,
  freeVsGoogle: Scale,
  overlayEditor: ScanText,
  apiKey: KeyRound,
};

interface GuideAccentStyle {
  /** 카드 아이콘 배경 · 글자 · 링 */
  iconWrap: string;
  /** 카드 호버 테두리 · 그림자 색 */
  hover: string;
  /** 글 상단 배지(칩) 색 */
  tag: string;
}

/** 가이드별 포인트 색 — 기존 화면(파랑 계열)과 같은 결의 옅은 배경 + 진한 글자 */
export const GUIDE_ACCENTS: Record<GuideAccent, GuideAccentStyle> = {
  blue: {
    iconWrap: 'bg-blue-50 text-blue-600 ring-blue-100 group-hover:bg-blue-600 group-hover:text-white',
    hover: 'hover:border-blue-300 hover:shadow-blue-600/10',
    tag: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  violet: {
    iconWrap: 'bg-violet-50 text-violet-600 ring-violet-100 group-hover:bg-violet-600 group-hover:text-white',
    hover: 'hover:border-violet-300 hover:shadow-violet-600/10',
    tag: 'border-violet-200 bg-violet-50 text-violet-700',
  },
  emerald: {
    iconWrap: 'bg-emerald-50 text-emerald-600 ring-emerald-100 group-hover:bg-emerald-600 group-hover:text-white',
    hover: 'hover:border-emerald-300 hover:shadow-emerald-600/10',
    tag: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  amber: {
    iconWrap: 'bg-amber-50 text-amber-600 ring-amber-100 group-hover:bg-amber-600 group-hover:text-white',
    hover: 'hover:border-amber-300 hover:shadow-amber-600/10',
    tag: 'border-amber-200 bg-amber-50 text-amber-700',
  },
  rose: {
    iconWrap: 'bg-rose-50 text-rose-600 ring-rose-100 group-hover:bg-rose-600 group-hover:text-white',
    hover: 'hover:border-rose-300 hover:shadow-rose-600/10',
    tag: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  sky: {
    iconWrap: 'bg-sky-50 text-sky-600 ring-sky-100 group-hover:bg-sky-600 group-hover:text-white',
    hover: 'hover:border-sky-300 hover:shadow-sky-600/10',
    tag: 'border-sky-200 bg-sky-50 text-sky-700',
  },
};
