import { ShieldCheck } from 'lucide-react';
import Logo from './Logo';

export default function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:h-16 md:px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            파일은 브라우저에서만 처리
          </span>
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600 sm:hidden"
            title="파일은 브라우저에서만 처리"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden />
          </span>
        </div>
      </div>
    </header>
  );
}
