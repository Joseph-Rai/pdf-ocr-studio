import type { ReactNode } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FileImage,
  Images,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserX,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePdfWorkflowStore, type WorkflowMode } from '../../store/usePdfWorkflowStore';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';
import { trackEvent } from '../../utils/analytics';

interface ModeCardProps {
  mode: WorkflowMode;
  title: string;
  description: string;
  features: string[];
  icon: ReactNode;
  onSelect: (mode: WorkflowMode) => void;
}

function ModeCard({ mode, title, description, features, icon, onSelect }: ModeCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(mode)}
      className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm shadow-slate-200/60 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-xl hover:shadow-blue-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:p-7"
    >
      <div className="flex items-start justify-between">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors duration-200 group-hover:bg-blue-600 group-hover:text-white md:h-14 md:w-14">
          {icon}
        </span>
      </div>

      <div className="mt-3 md:mt-6">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900 md:text-2xl">{title}</h2>
        <p className="mt-1 break-keep text-[12.5px] leading-snug text-slate-500 md:mt-1.5 md:text-[15px] md:leading-relaxed">{description}</p>
      </div>

      <ul className="mt-3 flex flex-wrap gap-1.5 md:mt-5 md:gap-2">
        {features.map((feature, index) => (
          <li
            key={feature}
            className={`rounded-lg bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 ring-1 ring-slate-200/80 md:px-2.5 md:py-1 md:text-xs ${
              index === features.length - 1 ? 'hidden sm:block' : ''
            }`}
          >
            {feature}
          </li>
        ))}
      </ul>

      <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-blue-600 md:mt-6 md:text-sm">
        시작하기
        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
      </span>
    </button>
  );
}

const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: '브라우저 로컬 처리',
    description: '파일이 서버로 전송되지 않습니다',
  },
  {
    icon: WifiOff,
    title: '서버 업로드 없음',
    description: '기기 안에서만 변환 · 병합 · 미리보기',
  },
  {
    icon: Zap,
    title: '무료 · 워터마크 없음',
    description: '개수 · 용량 제한 없음',
  },
  {
    icon: UserX,
    title: '로그인 · 설치 없음',
    description: '회원가입 없이 바로 사용',
  },
];

/** 검색 유입용 3단계 안내 — `index.html` 의 HowTo JSON-LD 와 같은 문구를 쓴다. */
const LANDING_STEPS = [
  {
    title: '파일 첨부',
    description: '이미지 · 스캔 PDF를 고르거나 카메라로 문서를 촬영합니다.',
  },
  {
    title: '텍스트 인식',
    description: '인쇄체와 손글씨를 자동으로 인식합니다. 텍스트 인식은 선택 사항입니다.',
  },
  {
    title: '변환 · 저장',
    description: '검색 가능한 PDF, 이미지 ZIP, .txt 파일로 다운로드하거나 Google Drive에 저장합니다.',
  },
];

/** 자주 묻는 질문 6문항 — `index.html` 의 FAQPage JSON-LD 와 문구가 한 글자도 다르지 않아야 한다. */
const LANDING_FAQ = [
  {
    question: '정말 무료이고 개수·용량 제한이 없나요?',
    answer:
      '네, 무료 · 워터마크 없음 · 회원가입 없음입니다. 단, 텍스트 인식(OCR)은 본인 Google Cloud Vision API 키로 사용하며 Google Cloud 무료 한도 내에서 무료입니다.',
  },
  {
    question: '파일이 서버로 업로드되나요?',
    answer:
      'PDF 변환 · 병합 · 카메라 스캔 보정은 100% 브라우저 안에서만 처리됩니다. 텍스트 인식을 실행할 때만 해당 이미지가 Google Cloud Vision API로 직접 전송됩니다.',
  },
  {
    question: '어떤 파일과 언어를 지원하나요?',
    answer:
      'PNG · JPG · WEBP 이미지와 스캔 PDF를 지원합니다. Google Cloud Vision으로 인쇄체와 손글씨 모두 한국어 · 영어 등 다국어를 자동 감지해 인식합니다.',
  },
  {
    question: '휴대폰으로 찍은 기울어지거나 휘어진 문서도 되나요?',
    answer: '네, 자동 테두리 인식 · 곡면 펴기 · 손가락 자동 제거 보정까지 모두 무료로 제공됩니다.',
  },
  {
    question: '처음 실행할 때 ‘준비 중…’이 왜 잠깐 뜨나요?',
    answer:
      '스캔 보정 AI 모델을 브라우저 캐시에 처음 한 번 내려받기 때문입니다. 다음부터는 캐시를 재사용해 훨씬 빠르게 실행됩니다.',
  },
  {
    question: '일반 PDF(이미 글자가 선택되는 PDF)도 올려도 되나요?',
    answer:
      '이미지 위주의 스캔 PDF에서 텍스트를 추출할 때 가장 잘 맞습니다. 일반 텍스트 PDF를 PDF → Image로 바꾸는 작업도 3단계로 바로 지원합니다.',
  },
];

export default function ModeStep() {
  const navigate = useNavigate();
  const { setMode } = usePdfWorkflowStore();
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);
  const openInstallGuide = usePwaInstallStore((state) => state.openGuide);

  const handleSelect = (mode: WorkflowMode) => {
    setMode(mode);
    trackEvent('mode_select', { mode });
    navigate('/upload');
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-5 md:px-6 md:pb-12 md:pt-14">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-700 md:text-xs">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          무료 · 로그인 없이 바로 사용
        </span>
        <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-tight text-slate-900 md:mt-4 md:text-[40px] md:leading-[1.15]">
          PDF 변환, <span className="text-blue-600">브라우저에서</span> 끝내세요
        </h1>
        <p className="mt-2.5 break-keep text-[13px] leading-relaxed text-slate-500 md:mt-3 md:text-base">
          이미지를 PDF로 합치거나 PDF를 이미지로 바꾸는 작업을
          <br className="hidden md:block" /> 파일 업로드 없이 기기 안에서 바로 처리합니다.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3.5 md:mt-12 md:grid-cols-2 md:gap-6">
        <ModeCard
          mode="image-to-pdf"
          title="Image → PDF"
          description="여러 장의 이미지와 스캔 PDF를 원하는 순서로 합쳐 하나의 PDF로 만듭니다."
          features={['이미지 · 스캔 PDF', '여러 장 병합', '용지 · 방향 · 여백', '텍스트 인식 (선택)']}
          icon={<Images className="h-5 w-5 md:h-7 md:w-7" aria-hidden />}
          onSelect={handleSelect}
        />
        <ModeCard
          mode="pdf-to-image"
          title="PDF → Image"
          description="PDF의 각 페이지를 깨끗한 이미지 파일로 변환합니다."
          features={['페이지별 이미지', 'PNG · JPG', '1x · 2x 해상도', 'ZIP 다운로드']}
          icon={<FileImage className="h-5 w-5 md:h-7 md:w-7" aria-hidden />}
          onSelect={handleSelect}
        />
      </div>

      {/* 한 줄 포지셔닝 — 경쟁 서비스가 유료로 빼 놓은 보정을 무료로 제공한다는 점 */}
      <p
        data-testid="mode-positioning-line"
        className="mt-4 flex items-center justify-center gap-1.5 break-keep px-2 text-center text-[12px] font-semibold text-slate-600 md:mt-6 md:text-[13.5px]"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 md:h-4 md:w-4" aria-hidden />
        사진으로 찍은 문서의 기울기·곡면·손가락까지 자동 보정, 전부 무료.
      </p>

      {/* "홈 화면에 추가" 조용한 한 줄 — 이미 앱처럼 열고 있으면 숨긴다 */}
      {!isInstalled && (
        <div className="mt-4 flex justify-center md:mt-6">
          <button
            type="button"
            data-testid="pwa-install-trigger-mode"
            onClick={openInstallGuide}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3.5 py-2 text-[12px] font-medium text-slate-600 shadow-sm shadow-slate-200/60 transition-colors hover:border-blue-300 hover:text-blue-700 md:text-[12.5px]"
          >
            <Smartphone className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            홈 화면에 추가해 바로 열기
          </button>
        </div>
      )}

      <div
        data-testid="mode-trust-grid"
        className="mt-5 grid grid-cols-2 gap-2 md:mt-10 md:grid-cols-4 md:gap-4"
      >
        {TRUST_ITEMS.map((item) => (
          <div
            key={item.title}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-2.5 py-3 text-center md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 md:h-9 md:w-9">
              <item.icon className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden />
            </span>
            <div className="min-w-0 w-full">
              <p className="break-keep text-[11px] font-semibold leading-snug text-slate-800 md:text-[13px]">
                {item.title}
              </p>
              <p className="mt-0.5 break-keep text-[10px] leading-snug text-slate-500 md:mt-0 md:text-xs">
                {item.description}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* 검색 유입용 안내 — 첫 화면의 작업 카드·신뢰 배지 아래에 이어지는 3단계 가이드와 FAQ */}
      <section
        aria-labelledby="landing-guide-heading"
        data-testid="mode-seo-guide"
        className="mt-10 border-t border-slate-200/70 pt-8 md:mt-16 md:pt-12"
      >
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="landing-guide-heading"
            className="text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[28px]"
          >
            무료 PDF OCR 변환, 3단계로 끝내기
          </h2>
          <p className="mt-2.5 break-keep text-[12.5px] leading-relaxed text-slate-500 md:mt-3 md:text-[15px]">
            PDF OCR 변환이란 스캔 PDF나 이미지 속 글자를 인식해 복사·검색이 되는 텍스트로 바꾸는 작업입니다.
            이미지 → PDF · PDF → 이미지 변환과 병합은 기기 안에서 처리하고, 텍스트 인식은 선택한 경우에만
            Google Cloud Vision과 연동하며, 결과는 검색 가능한 PDF나 .txt 파일로 바로 내려받을 수 있습니다.
          </p>
        </div>

        <ol
          data-testid="mode-howto-steps"
          className="mt-5 grid grid-cols-1 gap-2.5 md:mt-8 md:grid-cols-3 md:gap-4"
        >
          {LANDING_STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:flex-col md:gap-3 md:p-5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[13px] font-bold text-white md:h-9 md:w-9 md:text-sm">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[14px] font-bold text-slate-900 md:text-base">{step.title}</h3>
                <p className="mt-1 break-keep text-[12px] leading-relaxed text-slate-500 md:mt-1.5 md:text-[13.5px]">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-9 md:mt-14">
          <h2 className="text-center text-[20px] font-bold leading-tight tracking-tight text-slate-900 md:text-[28px]">
            자주 묻는 질문
          </h2>
          <div
            data-testid="mode-faq"
            className="mx-auto mt-4 max-w-3xl divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 md:mt-6"
          >
            {LANDING_FAQ.map((item) => (
              <details key={item.question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-left text-[13.5px] font-semibold leading-snug text-slate-800 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden md:px-5 md:py-4 md:text-[15px]">
                  <span className="break-keep">{item.question}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 md:h-[18px] md:w-[18px]"
                    aria-hidden
                  />
                </summary>
                <p className="break-keep px-4 pb-4 text-[12.5px] leading-relaxed text-slate-600 md:px-5 md:pb-5 md:text-[14px]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
