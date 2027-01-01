import type { ReactNode } from 'react';

/**
 * `/guide/api-key` — Google Cloud Vision API 키 발급 가이드 데이터.
 *
 * - 모든 안내 이미지는 `frontend/public/guide/api-key/*.png` 에 있는 **재구성 목업**이다.
 *   실제 Google 계정 · 이메일 · 결제 카드 · 프로젝트 ID · API 키는 전혀 포함하지 않았고,
 *   placeholder(`pdf-ocr-my-project`, `AIzaSy•••••••예시키•••••••`, `your-email@gmail.com`)만 썼다.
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

const B = ({ children }: { children: ReactNode }) => (
  <strong className="font-semibold text-slate-900">{children}</strong>
);

const C = ({ children }: { children: ReactNode }) => (
  <code className="break-all rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.86em] text-slate-700">
    {children}
  </code>
);

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'step-1',
    num: 1,
    navLabel: '프로젝트 만들기',
    title: 'Google Cloud 콘솔 접속 · 프로젝트 만들기',
    summary: (
      <>
        API 키는 프로젝트 하나에 속해요. 먼저 키를 담을 프로젝트를 만들어요.
      </>
    ),
    desktop: {
      instructions: [
        <>
          <C>https://console.cloud.google.com/</C> 에 접속해요. (아래 <B>콘솔 열기</B> 버튼)
        </>,
        <>
          상단 왼쪽 <B>프로젝트 선택</B> 상자를 클릭해요.
        </>,
        <>
          열린 창에서 <B>+ 새 프로젝트</B>를 클릭해요.
        </>,
        <>
          프로젝트 이름에 <C>pdf-ocr-my-project</C> 같은 이름을 입력하고 <B>만들기</B>를 클릭해요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step1-project-picker-desktop.png`,
          alt: 'Google Cloud 콘솔 상단의 프로젝트 선택 상자(1)와 프로젝트 선택 창의 + 새 프로젝트 버튼(2)을 표시한 안내 화면',
          caption: '① 프로젝트 선택 → ② + 새 프로젝트',
        },
        {
          src: `${ASSET}/step1-new-project-desktop.png`,
          alt: '새 프로젝트 화면에서 프로젝트 이름 입력란(3)과 만들기 버튼(4)을 표시한 안내 화면',
          caption: '③ 프로젝트 이름 입력 → ④ 만들기',
        },
      ],
    },
    mobile: {
      instructions: [
        <>
          콘솔에 접속해 맨 위 <B>프로젝트 선택</B> 칩을 탭해요.
        </>,
        <>
          아래에서 올라온 창의 <B>+ 새 프로젝트</B>를 탭해요.
        </>,
        <>
          프로젝트 이름에 <C>pdf-ocr-my-project</C> 입력하고 <B>만들기</B>를 탭해요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step1-project-picker-mobile.png`,
          alt: '모바일 콘솔 상단의 프로젝트 선택 칩(1)과 프로젝트 선택 창의 + 새 프로젝트 버튼(2)을 표시한 안내 화면',
          caption: '① 프로젝트 선택 칩 → ② + 새 프로젝트',
        },
        {
          src: `${ASSET}/step1-new-project-mobile.png`,
          alt: '모바일 새 프로젝트 화면에서 프로젝트 이름 입력란(3)과 만들기 버튼(4)을 표시한 안내 화면',
          caption: '③ 프로젝트 이름 입력 → ④ 만들기',
        },
      ],
    },
    links: [
      { label: '콘솔 열기', href: 'https://console.cloud.google.com/' },
      { label: '새 프로젝트 바로 열기', href: 'https://console.cloud.google.com/projectcreate' },
    ],
  },
  {
    id: 'step-2',
    num: 2,
    navLabel: '결제 계정 연결',
    title: '결제 계정 연결 (카드 등록 필수)',
    summary: (
      <>
        무료 한도만 쓸 때도 카드(결제 계정) 연결이 필요해요. 처음이면 <B>90일 · $300 무료 체험</B>으로
        시작해요.
      </>
    ),
    desktop: {
      instructions: [
        <>
          콘솔 왼쪽 위 <B>☰ → 결제 → 무료 체험 시작하기</B>를 클릭해요. (아래 <B>무료 체험 열기</B>{' '}
          버튼으로 바로 갈 수 있어요)
        </>,
        <>
          <B>국가/지역</B>이 <B>대한민국</B>인지 확인하고 계정 유형(개인 · 사업자)을 골라요.
        </>,
        <>
          <B>카드 번호</B> · 유효기간 · CVC를 입력해요. (신용카드 · 체크카드 가능)
        </>,
        <>
          약관에 동의하고 <B>무료 체험 시작하기</B>를 클릭해요. — 90일 · $300 · 체험 종료 후 자동 결제
          없음
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step2-billing-desktop.png`,
          alt: 'Google Cloud 무료 체험 가입 화면에서 국가/지역(2), 카드 번호(3), 무료 체험 시작하기 버튼(4)을 표시한 안내 화면',
          caption: '① 결제 → 무료 체험 시작하기 / ② 국가·계정 유형 → ③ 카드 정보 → ④ 무료 체험 시작하기',
        },
      ],
    },
    mobile: {
      instructions: [
        <>
          <B>☰ → 결제 → 무료 체험 시작하기</B>를 탭해요. (아래 <B>무료 체험 열기</B> 버튼으로 바로 갈
          수 있어요)
        </>,
        <>
          <B>국가/지역(대한민국)</B>과 계정 유형(개인 · 사업자)을 확인해요.
        </>,
        <>
          <B>카드 번호</B>를 입력하고 약관에 동의해요.
        </>,
        <>
          <B>무료 체험 시작하기</B>를 탭해요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step2-billing-mobile.png`,
          alt: '모바일 Google Cloud 무료 체험 가입 화면에서 국가/지역(2), 카드 번호(3), 무료 체험 시작하기 버튼(4)을 표시한 안내 화면',
          caption: '② 국가/지역 → ③ 카드 번호 → ④ 무료 체험 시작하기',
        },
      ],
    },
    links: [
      { label: '결제 페이지 열기', href: 'https://console.cloud.google.com/billing' },
      { label: '무료 체험 열기', href: 'https://console.cloud.google.com/freetrial' },
    ],
  },
  {
    id: 'step-3',
    num: 3,
    navLabel: 'Cloud Vision API',
    title: (
      <>
        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.82em] font-semibold text-slate-800">
          Cloud Vision API
        </code>{' '}
        사용 설정 (가장 헷갈리는 곳!)
      </>
    ),
    summary: (
      <>
        이름이 비슷한 <B>Vision AI API</B>가 아니라, 꼭 <B>Cloud Vision API</B>
        <span className="whitespace-nowrap">
          {' '}
          (<C>vision.googleapis.com</C>)
        </span>
        를 켜야 해요.
      </>
    ),
    desktop: {
      instructions: [
        <>
          콘솔 검색창에 <C>Cloud Vision API</C>를 입력하고 결과에서 <B>Cloud Vision API</B>
          <span className="whitespace-nowrap">
            {' '}
            (<C>vision.googleapis.com</C>)
          </span>
          를 선택해요. (아래 <B>Cloud Vision API 열기</B> 버튼으로 바로 갈 수 있어요)
        </>,
        <>
          결과 카드의 <B>사용 설정</B>을 클릭해요.
        </>,
        <>
          <B>“API 사용 설정됨”</B>이 보이면 완료! <B>Vision AI API</B>는 다른 서비스니까 고르지 마세요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step3-vision-api-desktop.png`,
          alt: 'API 라이브러리 검색창에 Cloud Vision API를 입력한 화면(1)과 Cloud Vision API 카드의 사용 설정 버튼(2), 이름이 비슷한 Vision AI API 경고를 표시한 안내 화면',
          caption: '① Cloud Vision API 검색 → ② 사용 설정 (Vision AI API는 다른 서비스!)',
        },
      ],
    },
    mobile: {
      instructions: [
        <>
          <B>☰ → API 및 서비스 → 라이브러리</B> → 검색창에 <C>Cloud Vision API</C> 입력.
        </>,
        <>
          결과 카드의 <B>사용 설정</B>을 탭해요.
        </>,
        <>
          <B>“API 사용 설정됨”</B>이 보이면 완료! <B>Vision AI API</B>는 고르지 마세요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step3-vision-api-mobile.png`,
          alt: '모바일 API 라이브러리 검색창에 Cloud Vision API를 입력한 화면(1)과 사용 설정 버튼(2), Vision AI API 경고 카드를 표시한 안내 화면',
          caption: '① Cloud Vision API 검색 → ② 사용 설정',
        },
      ],
    },
    links: [
      {
        label: 'Cloud Vision API 열기',
        href: 'https://console.cloud.google.com/apis/library/vision.googleapis.com',
      },
      { label: 'API 라이브러리 열기', href: 'https://console.cloud.google.com/apis/library' },
    ],
  },
  {
    id: 'step-4',
    num: 4,
    navLabel: 'API 키 발급 · 제한',
    title: 'API 키 발급 + 보안 제한 (강력 추천)',
    summary: (
      <>
        키를 발급받고, 키가 노출돼도 다른 사이트에서 못 쓰게 제한을 걸어 둬요.
      </>
    ),
    desktop: {
      instructions: [
        <>
          왼쪽 <B>☰ → API 및 서비스 → 사용자 인증 정보</B>로 가요.
        </>,
        <>
          오른쪽 위 <B>+ 사용자 인증 정보 만들기 → API 키</B>를 클릭해요.
        </>,
        <>
          새로 만들어진 키(<C>AIzaSy…</C>) 옆 <B>복사 아이콘</B>을 눌러 복사해요.
        </>,
        <>
          <B>API 키 제한하기</B>를 클릭해요. (나중에 하려면 목록에서 키 이름을 클릭)
        </>,
        <>
          <B>API 제한사항 → 키 제한</B>을 고르고 <B>Cloud Vision API</B>만 체크해요.
        </>,
        <>
          <B>애플리케이션 제한사항 → 웹사이트(HTTP 리퍼러)</B>에{' '}
          <C>https://pdf.oxstone.net/*</C>를 입력해요. (선택 · 추천 · 예전 주소{' '}
          <C>https://pdf-ocr-studio.pages.dev/*</C>도 함께 추가하면 둘 다 돼요)
        </>,
        <>
          <B>저장</B>을 클릭해요. 이제 앱의 API 키 입력란에 붙여 넣으면 돼요!
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step4-credentials-desktop.png`,
          alt: '사용자 인증 정보 화면에서 + 사용자 인증 정보 만들기 버튼(1)과 드롭다운의 API 키 항목(2)을 표시한 안내 화면',
          caption: '① + 사용자 인증 정보 만들기 → ② API 키',
        },
        {
          src: `${ASSET}/step4-key-created-desktop.png`,
          alt: 'API 키가 생성되었습니다 창에서 키 복사 아이콘(3)과 API 키 제한하기 버튼(4)을 표시한 안내 화면',
          caption: '③ 복사 아이콘 → ④ API 키 제한하기',
        },
        {
          src: `${ASSET}/step4-key-restrictions-desktop.png`,
          alt: 'API 키 제한 화면에서 키 제한 API 선택(5), 웹사이트 HTTP 리퍼러 입력란(6), 저장 버튼(7)을 표시한 안내 화면',
          caption: '⑤ 키 제한: Cloud Vision API만 → ⑥ 웹사이트 제한 → ⑦ 저장',
        },
      ],
    },
    mobile: {
      instructions: [
        <>
          <B>☰ → API 및 서비스 → 사용자 인증 정보</B>로 가요.
        </>,
        <>
          <B>+ 사용자 인증 정보 만들기</B> → <B>API 키</B>를 탭해요.
        </>,
        <>
          키 옆 <B>복사 아이콘</B>을 눌러 복사해요.
        </>,
        <>
          <B>API 키 제한하기</B>를 탭해요.
        </>,
        <>
          <B>키 제한</B> → <B>Cloud Vision API</B>만 선택해요.
        </>,
        <>
          <B>웹사이트(HTTP 리퍼러)</B> → <C>https://pdf.oxstone.net/*</C> 입력해요. (예전 주소{' '}
          <C>https://pdf-ocr-studio.pages.dev/*</C>도 함께 추가 가능)
        </>,
        <>
          <B>저장</B>을 탭해요. 이제 앱에 붙여 넣으면 돼요!
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step4-credentials-mobile.png`,
          alt: '모바일 사용자 인증 정보 화면에서 + 사용자 인증 정보 만들기 버튼(1)과 API 키 메뉴 항목(2)을 표시한 안내 화면',
          caption: '① + 사용자 인증 정보 만들기 → ② API 키',
        },
        {
          src: `${ASSET}/step4-key-created-mobile.png`,
          alt: '모바일 API 키 생성 완료 창에서 키 복사 아이콘(3)과 API 키 제한하기 버튼(4)을 표시한 안내 화면',
          caption: '③ 복사 아이콘 → ④ API 키 제한하기',
        },
        {
          src: `${ASSET}/step4-key-restrictions-mobile.png`,
          alt: '모바일 API 키 제한 화면에서 키 제한 API 선택(5), 웹사이트 HTTP 리퍼러 입력란(6), 저장 버튼(7)을 표시한 안내 화면',
          caption: '⑤ 키 제한: Cloud Vision API만 → ⑥ 웹사이트 제한 → ⑦ 저장',
        },
      ],
    },
    links: [
      {
        label: '사용자 인증 정보 열기',
        href: 'https://console.cloud.google.com/apis/credentials',
      },
    ],
  },
  {
    id: 'step-5',
    num: 5,
    navLabel: '예산 알림',
    optional: true,
    title: '예산 알림 설정 (선택 · 안심 팁)',
    summary: (
      <>
        과금이 커지기 전에 이메일로 미리 알려 받아요. 지출을 막아 주는 기능은 아니고{' '}
        <B>알려 주는</B> 기능이에요.
      </>
    ),
    desktop: {
      instructions: [
        <>
          <B>결제 → 예산 및 알림 → + 예산 만들기</B>로 가요. (아래 <B>예산 및 알림 열기</B> 버튼으로
          바로 갈 수 있어요)
        </>,
        <>
          예산 금액을 월 <B>₩1,000</B>(또는 $1)으로 입력하고 알림 임계값 <B>50% · 90% · 100%</B>를
          확인해요.
        </>,
        <>
          이메일 수신자를 확인하고 <B>완료</B>를 클릭해요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step5-budget-desktop.png`,
          alt: '예산 만들기 화면에서 예산 금액 ₩1,000 입력란(2)과 완료 버튼(3)을 표시한 안내 화면',
          caption: '① 결제 → 예산 및 알림 → 예산 만들기 / ② 금액 ₩1,000 · 임계값 50/90/100% → ③ 완료',
        },
      ],
    },
    mobile: {
      instructions: [
        <>
          <B>☰ → 결제 → 예산 및 알림 → + 예산 만들기</B>로 가요.
        </>,
        <>
          예산 금액 <B>₩1,000</B> 입력 · 임계값 <B>50% · 90% · 100%</B> 확인해요.
        </>,
        <>
          <B>완료</B>를 탭해요.
        </>,
      ],
      shots: [
        {
          src: `${ASSET}/step5-budget-mobile.png`,
          alt: '모바일 예산 만들기 화면에서 예산 금액 ₩1,000 입력란(2)과 완료 버튼(3)을 표시한 안내 화면',
          caption: '② 예산 금액 ₩1,000 → ③ 완료',
        },
      ],
    },
    links: [
      { label: '예산 및 알림 열기', href: 'https://console.cloud.google.com/billing/budgets' },
    ],
  },
];

export const GUIDE_FAQ: GuideFaqItem[] = [
  {
    question: '‘403 API not enabled’ 오류가 나요',
    answer: (
      <>
        <B>Cloud Vision API</B> 사용 설정이 꺼져 있을 때 나와요. 이름이 비슷한 <B>Vision AI API</B>
        가 아니라 <B>Cloud Vision API</B>(<C>vision.googleapis.com</C>)를 켰는지{' '}
        <a href="#step-3" className="font-semibold text-blue-600 underline underline-offset-2">
          3단계
        </a>
        를 확인해 주세요.
      </>
    ),
  },
  {
    question: '‘403 Billing disabled’ 오류가 나요',
    answer: (
      <>
        프로젝트에 <B>결제 계정</B>이 연결되지 않았을 때 나와요.{' '}
        <a href="#step-2" className="font-semibold text-blue-600 underline underline-offset-2">
          2단계
        </a>
        에서 결제 계정(무료 체험 포함)을 연결했는지 확인해 주세요.
      </>
    ),
  },
  {
    question: '‘403 Referrer blocked’ 오류가 나요',
    answer: (
      <>
        API 키에 웹사이트 제한을 걸었다면, 주소가{' '}
        <C>https://pdf.oxstone.net/*</C> 와 정확히 같은지 확인해 주세요. 끝의{' '}
        <C>/*</C> 를 꼭 포함해야 해요. 예전 주소로 여는 경우에는{' '}
        <C>https://pdf-ocr-studio.pages.dev/*</C> 도 함께 넣어 두세요.
      </>
    ),
  },
  {
    question: '키를 다른 기기에서도 쓰고 싶어요',
    answer: (
      <>
        텍스트 인식 화면에서 <B>Google Drive</B>를 고르면 내 Drive의 앱 전용 폴더에 키를 저장해 다른
        기기에서도 다시 입력하지 않고 불러와요. 키는 서버에 저장되지 않아요.
      </>
    ),
  },
  {
    question: '키가 노출된 것 같아요',
    answer: (
      <>
        <B>API 및 서비스 → 사용자 인증 정보</B>에서 해당 키를 삭제하고 새로 만들어 교체하세요. 새 키에도{' '}
        <a href="#step-4" className="font-semibold text-blue-600 underline underline-offset-2">
          4단계
        </a>{' '}
        제한(Cloud Vision API만 + 웹사이트)을 걸어 두세요.
      </>
    ),
  },
  {
    question: '결제 카드가 정말 필요한가요?',
    answer: (
      <>
        네. 무료 한도(월 1,000장)만 써도 Google Cloud는 결제 계정 연결을 요구해요. 처음이면{' '}
        <B>90일 · $300 무료 체험</B>이고 체험이 끝나도 자동 결제되지 않아요. 유료 결제 계정으로 바꿔도
        Cloud Vision은 매달 첫 1,000장까지는 계속 무료예요.
      </>
    ),
  },
];
