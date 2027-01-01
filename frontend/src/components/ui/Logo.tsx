import { useTranslation } from 'react-i18next';

export default function Logo({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="/pwa-192x192.png"
        alt="Oxstone PDF OCR"
        className="h-9 w-9 rounded-xl object-cover shadow-md shadow-blue-600/25"
      />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-bold tracking-tight text-slate-900 md:text-[17px]">
          Oxstone <span className="text-blue-600">PDF OCR</span>
        </span>
        {!compact && (
          <span className="mt-1 hidden text-[11px] font-medium text-slate-400 sm:block">{t('app.trustBadge')}</span>
        )}
      </span>
    </div>
  );
}
