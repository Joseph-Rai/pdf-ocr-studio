import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

/**
 * 워크플로 전 단계 공통 "상단 고정 액션 바".
 *
 * 앱 헤더(AppHeader: 모바일 h-14 = 56px · 데스크톱 md:h-16 = 64px, sticky top-0 z-40)
 * 바로 아래(`top-14 md:top-16`)에 고정되어, 수백~1,000장 목록을 스크롤 중에도
 * 주요 버튼과 진행 요약이 항상 뷰포트 최상단에 남는다.
 *
 * 페이지 컨테이너(`px-4 md:px-6`) 안에서 직접 자식으로 렌더링해야 하며,
 * 좌우 `-mx-4 md:-mx-6` 로 컨테이너 폭을 꽉 채운다.
 */
export default function StickyActionBar({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'sticky top-14 z-30 -mx-4 border-b border-slate-200/80 bg-white/90 px-4 pb-2 pt-2 backdrop-blur-md md:top-16 md:-mx-6 md:px-6',
        'shadow-[0_4px_16px_-10px_rgba(15,23,42,0.22)]',
        className,
      )}
    >
      {children}
    </div>
  );
}
