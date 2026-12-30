import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

/** 모바일 하단 고정 CTA 바 (엄지 영역). md 이상에서는 숨는다. */
export default function MobileActionBar({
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
        'fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden',
        'px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div className="mx-auto flex max-w-md items-center gap-2.5">{children}</div>
    </div>
  );
}
