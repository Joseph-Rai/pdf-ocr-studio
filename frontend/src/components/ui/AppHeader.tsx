import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Logo from './Logo';
import LanguageSwitcher from './LanguageSwitcher';

export default function AppHeader() {
  const { t } = useTranslation();
  const trustBadge = t('app.trustBadge');
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 md:h-16 md:px-6">
        <Link
          to="/"
          aria-label="Oxstone PDF OCR"
          className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <Logo />
        </Link>
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            {trustBadge}
          </span>
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600 sm:hidden"
            title={trustBadge}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden />
          </span>
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}
