import { Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { stepsForMode, type StepKey } from '../../i18n/steps';
import { usePdfWorkflowStore } from '../../store/usePdfWorkflowStore';
import { cn } from '../../utils/cn';

interface StepIndicatorProps {
  current: StepKey;
}

export default function StepIndicator({ current }: StepIndicatorProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { mode, files, result } = usePdfWorkflowStore();
  // PDF → Image 는 `작업 선택 → 파일 첨부 → 완료` 3단계, Image → PDF 는 5단계로 표시한다.
  // Doc Scanner 는 `작업 선택 → 촬영·첨부 → 보정·이미지 저장` 3단계 — 파일이 붙으면 ② 로 넘어간다.
  const steps = stepsForMode(mode);
  const foundIndex = steps.findIndex((step) => step.key === current);
  let currentIndex = foundIndex >= 0 ? foundIndex : 0;
  if (mode === 'scan' && current === 'upload') {
    currentIndex = files.length > 0 ? 2 : 1;
  }

  const canReach = (key: StepKey): boolean => {
    switch (key) {
      case 'mode':
        return true;
      case 'upload':
        return mode !== null;
      case 'scanSave':
        return mode === 'scan' && files.length > 0;
      case 'ocr':
      case 'merge':
        return mode !== null && files.length > 0;
      case 'complete':
        return result !== null;
      default:
        return false;
    }
  };

  return (
    <nav aria-label={t('step.navLabel')}>
      {/* 데스크톱: 전체 스텝 라벨 + 연결선 */}
      <ol className="hidden items-center md:flex">
        {steps.map((step, index) => {
          const isCurrent = index === currentIndex;
          const isDone = index < currentIndex;
          const clickable = !isCurrent && canReach(step.key);
          return (
            <li key={step.key} className={cn('flex items-center', index < steps.length - 1 && 'flex-1')}>
              <button
                type="button"
                disabled={!clickable}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => navigate(step.path)}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg py-1 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  clickable ? 'group cursor-pointer' : 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors',
                    isDone && 'bg-blue-600 text-white',
                    isCurrent && 'border-2 border-blue-600 bg-white text-blue-600 ring-4 ring-blue-100',
                    !isDone && !isCurrent && 'border border-slate-200 bg-slate-50 text-slate-400',
                  )}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : index + 1}
                </span>
                <span
                  className={cn(
                    'whitespace-nowrap text-sm font-semibold transition-colors',
                    isCurrent && 'text-slate-900',
                    isDone && 'text-slate-600 group-hover:text-blue-600',
                    !isDone && !isCurrent && 'text-slate-400',
                  )}
                >
                  {t(step.labelKey)}
                </span>
              </button>
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'mx-3 h-px flex-1 rounded-full transition-colors',
                    index < currentIndex ? 'bg-blue-500' : 'bg-slate-200',
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>

      {/* 모바일: 컴팩트 스텝 + 세그먼트 진행 바 */}
      <div className="md:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              {t('step.stepWord')} {currentIndex + 1}
            </span>
            <span className="text-sm font-bold text-slate-900">{steps[currentIndex] ? t(steps[currentIndex].labelKey) : ''}</span>
          </div>
          <span className="text-xs font-semibold text-slate-400">
            {currentIndex + 1} / {steps.length}
          </span>
        </div>
        <div className="mt-2 flex gap-1" aria-hidden>
          {steps.map((step, index) => (
            <span
              key={step.key}
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors',
                index <= currentIndex ? 'bg-blue-600' : 'bg-slate-200',
              )}
            />
          ))}
        </div>
      </div>
    </nav>
  );
}
