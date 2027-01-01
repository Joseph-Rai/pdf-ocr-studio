import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

/**
 * `/guide/api-key` — Google Cloud Vision API 키 발급 가이드 데이터.
 *
 * - 모든 안내 이미지는 `frontend/public/guide/api-key/*.png` 에 있는 **재구성 목업**이다.
 *   실제 Google 계정 · 이메일 · 결제 카드 · 프로젝트 ID · API 키는 전혀 포함하지 않았고,
 *   placeholder(`pdf-ocr-my-project`, `AIzaSy•••••••예시키•••••••`, `your-email@gmail.com`)만 썼다.
 * - 문구는 `messages_*.properties` 의 `guide.*` 키에서 가져온다(`useGuideData` 훅 — 언어 전환 시 즉시 반영).
 *   굵게 · 코드 · 단계 링크는 번역문 안의 `<b>` · `<c>` · `<l2>` · `<l3>` · `<l4>` 태그로 표현한다.
 * - 각 단계는 보는 기기(`desktop` · `mobile`)에 따라 문구와 이미지가 따로 있다.
 * - 이미지 안의 빨간/파란 번호(1, 2, …)는 아래 `instructions` 배열의 번호와 1:1로 맞춘다.
 */
export type GuideMode = 'desktop' | 'mobile';

export interface GuideShot {
  src: string;
  alt: string;
  caption: string;
}

export interface GuideModeContent {
  instructions: ReactNode[];
  shots: GuideShot[];
}

export interface GuideLink {
  label: string;
  href: string;
}

export interface GuideStep {
  id: string;
  num: number;
  navLabel: string;
  title: ReactNode;
  summary: ReactNode;
  optional?: boolean;
  desktop: GuideModeContent;
  mobile: GuideModeContent;
  links: GuideLink[];
}

export interface GuideFaqItem {
  question: string;
  answer: ReactNode;
}

const ASSET = '/guide/api-key';

/** 번역문 안의 태그(`<b>` · `<c>` · `<l2>`~`<l4>`)를 실제 요소로 바꿔 주는 `Trans` 공용 컴포넌트 */
const RICH_COMPONENTS = {
  b: <strong className="font-semibold text-slate-900" />,
  c: (
    <code className="break-all rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.86em] text-slate-700" />
  ),
  l2: (
    <a href="#step-2" className="font-semibold text-blue-600 underline underline-offset-2" />
  ),
  l3: (
    <a href="#step-3" className="font-semibold text-blue-600 underline underline-offset-2" />
  ),
  l4: (
    <a href="#step-4" className="font-semibold text-blue-600 underline underline-offset-2" />
  ),
};

function Rich({ k }: { k: string }) {
  return <Trans i18nKey={k} components={RICH_COMPONENTS} />;
}

function shot(t: (key: string) => string, key: string, src: string): GuideShot {
  return { src: `${ASSET}/${src}`, alt: t(`${key}.alt`), caption: t(`${key}.caption`) };
}

/** 언어가 바뀌면 즉시 다시 그려지도록 훅으로 데이터를 만든다. */
export function useGuideData(): { GUIDE_STEPS: GuideStep[]; GUIDE_FAQ: GuideFaqItem[] } {
  const { t } = useTranslation();

  const steps: GuideStep[] = [
    {
      id: 'step-1',
      num: 1,
      navLabel: t('guide.s1.nav'),
      title: t('guide.s1.title'),
      summary: <Rich k="guide.s1.summary" />,
      desktop: {
        instructions: [
          <Rich k="guide.s1.d1" />,
          <Rich k="guide.s1.d2" />,
          <Rich k="guide.s1.d3" />,
          <Rich k="guide.s1.d4" />,
        ],
        shots: [
          shot(t, 'guide.s1.dshot1', 'step1-project-picker-desktop.png'),
          shot(t, 'guide.s1.dshot2', 'step1-new-project-desktop.png'),
        ],
      },
      mobile: {
        instructions: [
          <Rich k="guide.s1.m1" />,
          <Rich k="guide.s1.m2" />,
          <Rich k="guide.s1.m3" />,
        ],
        shots: [
          shot(t, 'guide.s1.mshot1', 'step1-project-picker-mobile.png'),
          shot(t, 'guide.s1.mshot2', 'step1-new-project-mobile.png'),
        ],
      },
      links: [
        { label: t('guide.s1.link1'), href: 'https://console.cloud.google.com/' },
        {
          label: t('guide.s1.link2'),
          href: 'https://console.cloud.google.com/projectcreate',
        },
      ],
    },
    {
      id: 'step-2',
      num: 2,
      navLabel: t('guide.s2.nav'),
      title: t('guide.s2.title'),
      summary: <Rich k="guide.s2.summary" />,
      desktop: {
        instructions: [
          <Rich k="guide.s2.d1" />,
          <Rich k="guide.s2.d2" />,
          <Rich k="guide.s2.d3" />,
          <Rich k="guide.s2.d4" />,
        ],
        shots: [shot(t, 'guide.s2.dshot1', 'step2-billing-desktop.png')],
      },
      mobile: {
        instructions: [
          <Rich k="guide.s2.m1" />,
          <Rich k="guide.s2.m2" />,
          <Rich k="guide.s2.m3" />,
          <Rich k="guide.s2.m4" />,
        ],
        shots: [shot(t, 'guide.s2.mshot1', 'step2-billing-mobile.png')],
      },
      links: [
        { label: t('guide.s2.link1'), href: 'https://console.cloud.google.com/billing' },
        { label: t('guide.s2.link2'), href: 'https://console.cloud.google.com/freetrial' },
      ],
    },
    {
      id: 'step-3',
      num: 3,
      navLabel: t('guide.s3.nav'),
      title: <Rich k="guide.s3.title" />,
      summary: <Rich k="guide.s3.summary" />,
      desktop: {
        instructions: [
          <Rich k="guide.s3.d1" />,
          <Rich k="guide.s3.d2" />,
          <Rich k="guide.s3.d3" />,
        ],
        shots: [shot(t, 'guide.s3.dshot1', 'step3-vision-api-desktop.png')],
      },
      mobile: {
        instructions: [
          <Rich k="guide.s3.m1" />,
          <Rich k="guide.s3.m2" />,
          <Rich k="guide.s3.m3" />,
        ],
        shots: [shot(t, 'guide.s3.mshot1', 'step3-vision-api-mobile.png')],
      },
      links: [
        {
          label: t('guide.s3.link1'),
          href: 'https://console.cloud.google.com/apis/library/vision.googleapis.com',
        },
        {
          label: t('guide.s3.link2'),
          href: 'https://console.cloud.google.com/apis/library',
        },
      ],
    },
    {
      id: 'step-4',
      num: 4,
      navLabel: t('guide.s4.nav'),
      title: t('guide.s4.title'),
      summary: <Rich k="guide.s4.summary" />,
      desktop: {
        instructions: [
          <Rich k="guide.s4.d1" />,
          <Rich k="guide.s4.d2" />,
          <Rich k="guide.s4.d3" />,
          <Rich k="guide.s4.d4" />,
          <Rich k="guide.s4.d5" />,
          <Rich k="guide.s4.d6" />,
          <Rich k="guide.s4.d7" />,
        ],
        shots: [
          shot(t, 'guide.s4.dshot1', 'step4-credentials-desktop.png'),
          shot(t, 'guide.s4.dshot2', 'step4-key-created-desktop.png'),
          shot(t, 'guide.s4.dshot3', 'step4-key-restrictions-desktop.png'),
        ],
      },
      mobile: {
        instructions: [
          <Rich k="guide.s4.m1" />,
          <Rich k="guide.s4.m2" />,
          <Rich k="guide.s4.m3" />,
          <Rich k="guide.s4.m4" />,
          <Rich k="guide.s4.m5" />,
          <Rich k="guide.s4.m6" />,
          <Rich k="guide.s4.m7" />,
        ],
        shots: [
          shot(t, 'guide.s4.mshot1', 'step4-credentials-mobile.png'),
          shot(t, 'guide.s4.mshot2', 'step4-key-created-mobile.png'),
          shot(t, 'guide.s4.mshot3', 'step4-key-restrictions-mobile.png'),
        ],
      },
      links: [
        {
          label: t('guide.s4.link1'),
          href: 'https://console.cloud.google.com/apis/credentials',
        },
      ],
    },
    {
      id: 'step-5',
      num: 5,
      navLabel: t('guide.s5.nav'),
      optional: true,
      title: t('guide.s5.title'),
      summary: <Rich k="guide.s5.summary" />,
      desktop: {
        instructions: [
          <Rich k="guide.s5.d1" />,
          <Rich k="guide.s5.d2" />,
          <Rich k="guide.s5.d3" />,
        ],
        shots: [shot(t, 'guide.s5.dshot1', 'step5-budget-desktop.png')],
      },
      mobile: {
        instructions: [
          <Rich k="guide.s5.m1" />,
          <Rich k="guide.s5.m2" />,
          <Rich k="guide.s5.m3" />,
        ],
        shots: [shot(t, 'guide.s5.mshot1', 'step5-budget-mobile.png')],
      },
      links: [
        {
          label: t('guide.s5.link1'),
          href: 'https://console.cloud.google.com/billing/budgets',
        },
      ],
    },
  ];

  const faq: GuideFaqItem[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    question: t(`guide.faq.${n}.q`),
    answer: <Rich k={`guide.faq.${n}.a`} />,
  }));

  return { GUIDE_STEPS: steps, GUIDE_FAQ: faq };
}
