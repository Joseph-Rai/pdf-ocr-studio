import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AppHeader from '../components/ui/AppHeader';
import RouteFallback from '../components/ui/RouteFallback';
import StepIndicator from '../components/ui/StepIndicator';
import ScanQueueProgressBar from '../components/workflow/ScanQueueProgressBar';
import PwaInstallModal from '../components/workflow/PwaInstallModal';
import useUnsavedWorkGuard from '../hooks/useUnsavedWorkGuard';
import { stepFromPath } from '../i18n/steps';
import { usePwaInstallStore } from '../store/usePwaInstallStore';

/**
 * PDF 변환 · 텍스트 인식 워크플로 공통 레이아웃 (Image → PDF 5단계 · PDF → Image 3단계).
 * 레이아웃 라우트라서 스텝 사이를 이동해도 상태가 유지된다.
 * 상태는 React Context 래퍼 없이 Zustand store(`store/usePdfWorkflowStore`)가
 * 여러 라우트에 걸쳐 전역으로 보관한다.
 *
 * - `ScanQueueProgressBar`: 일괄 스캔 보정 큐 진행 바 — 어떤 워크플로 페이지로 이동해도 동일하게 유지된다.
 * - `useUnsavedWorkGuard`: 첨부 파일 · 실행 중인 작업이 있을 때 새로고침(F5 · Ctrl+R · Cmd+R · beforeunload) 경고.
 */
export default function WorkflowLayout() {
  const location = useLocation();
  const current = stepFromPath(location.pathname);
  const isInstallGuideOpen = usePwaInstallStore((state) => state.isGuideOpen);
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);
  const closeInstallGuide = usePwaInstallStore((state) => state.closeGuide);
  useUnsavedWorkGuard();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <div className="border-b border-slate-200/70 bg-white/70">
        <div className="mx-auto max-w-6xl px-4 py-2.5 md:px-6 md:py-4">
          <StepIndicator current={current} />
        </div>
      </div>
      <ScanQueueProgressBar />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-56 bg-gradient-to-b from-blue-50/70 via-white/40 to-transparent"
        />
        <div className="relative">
          {/* 단계 화면(upload · ocr · merge · complete)은 지연 청크 — 내려받는 동안 헤더 · 단계 표시는 그대로 두고 내용만 로더를 보여 준다 */}
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      {/* "홈 화면에 추가" 안내 하단 시트 — 작업 선택 · 완료 화면의 조용한 버튼이 함께 연다 */}
      {isInstallGuideOpen && !isInstalled && <PwaInstallModal onClose={closeInstallGuide} />}
    </div>
  );
}
