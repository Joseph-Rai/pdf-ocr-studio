import { ScanText } from 'lucide-react';
import { ko } from '../../i18n/ko';

export default function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25">
        <ScanText className="h-[19px] w-[19px]" strokeWidth={2.3} aria-hidden />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-bold tracking-tight text-slate-900 md:text-[17px]">
          PDF OCR <span className="text-blue-600">Studio</span>
        </span>
        {!compact && (
          <span className="mt-1 hidden text-[11px] font-medium text-slate-400 sm:block">{ko.trustBadge}</span>
        )}
      </span>
    </div>
  );
}
