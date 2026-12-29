import { Outlet, useLocation } from 'react-router-dom';
import AppHeader from '../components/ui/AppHeader';
import StepIndicator from '../components/ui/StepIndicator';
import { stepFromPath } from '../i18n/ko';

/**
 * PDF 변환 · 텍스트 인식 워크플로 공통 레이아웃 (Image → PDF 5단계 · PDF → Image 4단계).
 * 레이아웃 라우트라서 스텝 사이를 이동해도 상태가 유지된다.
 * 상태는 React Context 래퍼 없이 Zustand store(`store/usePdfWorkflowStore`)가
 * 여러 라우트에 걸쳐 전역으로 보관한다.
 */
export default function WorkflowLayout() {
  const location = useLocation();
  const current = stepFromPath(location.pathname);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <div className="border-b border-slate-200/70 bg-white/70">
        <div className="mx-auto max-w-6xl px-4 py-2.5 md:px-6 md:py-4">
          <StepIndicator current={current} />
        </div>
      </div>
      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-56 bg-gradient-to-b from-blue-50/70 via-white/40 to-transparent"
        />
        <div className="relative">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
