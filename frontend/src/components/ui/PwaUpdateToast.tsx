import { createPortal } from 'react-dom';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';
import { applyPwaUpdate, dismissPwaUpdate, usePwaUpdateStore } from '../../store/usePwaUpdateStore';

/**
 * 새 버전이 준비됐을 때 화면 맨 위에 띄우는 업데이트 안내 토스트.
 *
 * - 서비스 워커는 새 버전을 **대기 상태**로 들고만 있다가 사용자가 `업데이트` 를 누르면 그때 바뀐다.
 *   편집 중인 내용이 갑자기 사라지지 않고, 원하면 `×` 로 닫고 하던 일을 이어 할 수 있다.
 * - 편집 모달(`z-[70]`) · 사용법 시트(`z-[80]`) 위에 겹쳐 보이도록 `z-[95]` 로 띄운다.
 * - 화면 문구에 기술 용어를 쓰지 않는다.
 */
export default function PwaUpdateToast() {
  const { t } = useTranslation();
  const needRefresh = usePwaUpdateStore((state) => state.needRefresh);
  const applying = usePwaUpdateStore((state) => state.applying);
  const dismissed = usePwaUpdateStore((state) => state.dismissed);

  if (typeof document === 'undefined' || !needRefresh || dismissed) return null;

  return createPortal(
    <div
      data-testid="pwa-update-toast-layer"
      className="pointer-events-none fixed inset-x-0 top-0 z-[95] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <div
        data-testid="pwa-update-toast"
        data-applying={applying ? 'true' : 'false'}
        role="status"
        aria-live="polite"
        aria-label={t('pwa.update.aria')}
        className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-blue-200 bg-white/95 py-2 pl-3 pr-1.5 shadow-lg shadow-blue-900/15 backdrop-blur-md"
      >
        <RefreshCw
          className={cn('h-4 w-4 shrink-0 text-blue-600', applying && 'animate-spin')}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p
            data-testid="pwa-update-title"
            className="break-keep text-[12.5px] font-bold leading-tight text-slate-800"
          >
            {t('pwa.update.title')}
          </p>
          <p
            data-testid="pwa-update-desc"
            className="mt-0.5 break-keep text-[11px] font-medium leading-tight text-slate-500"
          >
            {t('pwa.update.desc')}
          </p>
        </div>
        <button
          type="button"
          data-testid="pwa-update-apply"
          disabled={applying}
          onClick={() => void applyPwaUpdate()}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-blue-600 px-3 text-[12px] font-bold text-white shadow-sm transition-colors hover:bg-blue-700 active:scale-95 disabled:cursor-wait disabled:opacity-70"
        >
          {applying && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />}
          {applying ? t('pwa.update.applying') : t('pwa.update.apply')}
        </button>
        <button
          type="button"
          data-testid="pwa-update-dismiss"
          aria-label={t('pwa.update.dismiss')}
          title={t('pwa.update.dismiss')}
          disabled={applying}
          onClick={dismissPwaUpdate}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 active:scale-95 disabled:opacity-40"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>,
    document.body,
  );
}
