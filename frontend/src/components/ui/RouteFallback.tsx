import { cn } from '../../utils/cn';

/**
 * 지연 로딩한 라우트 청크를 내려받는 동안 보여 주는 미니멀 로더.
 * index.html 인라인 스플래시와 같은 파란 톤의 얇은 링 스피너 — 화면 전환 중 짧게 보인다.
 */
export default function RouteFallback({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Oxstone PDF OCR"
      className={cn(
        'flex w-full items-center justify-center',
        fullPage ? 'min-h-screen bg-slate-50 px-4' : 'min-h-[46vh] px-4 py-16',
      )}
    >
      <span
        aria-hidden
        className="h-8 w-8 animate-spin rounded-full border-2 border-blue-100 border-t-blue-600"
      />
    </div>
  );
}
