import type { ReactNode } from 'react';
import { ArrowRight, FileImage, Images, ShieldCheck, Smartphone, Sparkles, WifiOff, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePdfWorkflowStore, type WorkflowMode } from '../../store/usePdfWorkflowStore';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';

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
    description: '로그인 없이 바로 사용할 수 있습니다',
  },
];

export default function ModeStep() {
  const navigate = useNavigate();
  const { setMode } = usePdfWorkflowStore();
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);
  const openInstallGuide = usePwaInstallStore((state) => state.openGuide);

  const handleSelect = (mode: WorkflowMode) => {
    setMode(mode);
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

      <div className="mt-5 grid grid-cols-3 gap-2 md:mt-10 md:gap-4">
        {TRUST_ITEMS.map((item) => (
          <div
            key={item.title}
            className="flex flex-col items-center gap-1 rounded-xl border border-slate-200/80 bg-white/70 px-2 py-2.5 text-center md:flex-row md:gap-3 md:px-4 md:py-3.5 md:text-left"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 md:h-9 md:w-9">
              <item.icon className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden />
            </span>
            <div className="min-w-0 w-full">
              <p className="truncate text-[11px] font-semibold text-slate-800 md:text-[13px]">{item.title}</p>
              <p className="hidden truncate text-[11px] text-slate-500 md:block md:text-xs">{item.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
