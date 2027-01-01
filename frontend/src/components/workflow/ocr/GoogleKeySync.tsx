import { useEffect } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGoogleAuthStore } from '../../../store/useGoogleAuthStore';
import { usePdfWorkflowStore } from '../../../store/usePdfWorkflowStore';
import { preloadGisScript } from '../../../utils/googleDrive';
import { cn } from '../../../utils/cn';

/**
 * Google Drive 공식 삼색(파랑·초록·노랑·빨강) 삼각형 로고.
 * 라디오 버튼 · 완료 화면 `Drive 저장` 버튼에서 함께 쓴다.
 */
export function GoogleDriveLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 87.3 78"
      className={className}
      role="img"
      aria-hidden
      focusable="false"
    >
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

/**
 * 텍스트 인식 화면의 API 키 입력창 **위**에 붙는 저장 방식 세그먼트 라디오.
 *
 * - `임시 (미저장)` (기본): API 키를 탭 메모리에만 둔다.
 * - `Google Drive`: Google 계정을 연동해 Drive 에 키를 저장하고 다른 기기에서 불러온다.
 *   · 이미 받아 둔 유효한 토큰이 있으면 팝업 없이 바로 동기화한다.
 *   · 미연결이면 동의 창을 띄우고, 닫거나 실패하면 `임시 (미저장)` 으로 되돌린다.
 * - 연동 후에는 `✓ 계정 연동됨` 배지와 작은 보조 링크(`키 삭제` · `연결 해제`)만 둔다.
 */
export default function GoogleKeySync({ onKeyReady }: { onKeyReady?: () => void } = {}) {
  const { t } = useTranslation();
  const accessToken = useGoogleAuthStore((state) => state.accessToken);
  const isConnecting = useGoogleAuthStore((state) => state.isConnecting);
  const isSyncing = useGoogleAuthStore((state) => state.isSyncing);
  const keyStorageMode = useGoogleAuthStore((state) => state.keyStorageMode);
  const syncedKeyExists = useGoogleAuthStore((state) => state.syncedKeyExists);
  const error = useGoogleAuthStore((state) => state.error);
  const setKeyStorageMode = useGoogleAuthStore((state) => state.setKeyStorageMode);
  const connectAndSyncApiKey = useGoogleAuthStore((state) => state.connectAndSyncApiKey);
  const deleteSyncedApiKey = useGoogleAuthStore((state) => state.deleteSyncedApiKey);
  const disconnect = useGoogleAuthStore((state) => state.disconnect);
  const isConfigured = useGoogleAuthStore((state) => state.isConfigured);

  // `Google Drive` 를 누르기 전에 GIS 스크립트를 미리 불러 둔다 → 클릭 순간 팝업이 바로 열린다.
  useEffect(() => {
    if (isConfigured) preloadGisScript();
  }, [isConfigured]);

  const connected = Boolean(accessToken);
  const driveSelected = keyStorageMode === 'drive';
  const showLinked = driveSelected && connected;
  const busy = isConnecting || isSyncing;

  const handleSelectMemory = () => {
    if (busy) return;
    setKeyStorageMode('memory');
  };

  const handleSelectDrive = async () => {
    if (busy) return;
    setKeyStorageMode('drive');
    await connectAndSyncApiKey();
    // 로그인 후 Drive 에 등록된 키를 불러왔거나(또는 입력해 둔 키를 저장했거나) 키가 준비되면
    // 키 입력 패널을 자동으로 넘긴다. Drive 에 저장된 키가 없고 입력도 비어 있으면 그대로 둔다.
    const auth = useGoogleAuthStore.getState();
    const readyKey = usePdfWorkflowStore.getState().ocrApiKey.trim();
    if (!auth.error && readyKey) onKeyReady?.();
  };

  const handleDisconnect = async () => {
    if (busy) return;
    await disconnect();
  };

  return (
    <div data-testid="gdrive-key-panel" className="mb-3.5">
      {/* 저장 방식 세그먼트 라디오 — API 키 입력창 위 */}
      <div
        role="radiogroup"
        aria-label={t('ocr.keySync.groupAria')}
        data-testid="gdrive-key-radio"
        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={!driveSelected}
          data-testid="gdrive-key-radio-memory"
          disabled={busy}
          onClick={handleSelectMemory}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-all duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
            !driveSelected
              ? 'bg-white text-slate-800 shadow-sm ring-1 ring-slate-200'
              : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {t('ocr.keySync.memory')}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={driveSelected}
          data-testid="gdrive-key-radio-drive"
          disabled={busy && !isConnecting}
          onClick={() => void handleSelectDrive()}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-all duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
            driveSelected
              ? 'bg-white text-slate-800 shadow-sm ring-1 ring-blue-200'
              : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {isConnecting ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" aria-hidden />
          ) : (
            <GoogleDriveLogo className="h-4 w-4 shrink-0" />
          )}
          Google Drive
        </button>
      </div>

      {/* 연동 완료 — 눈에 띄는 배지 하나 + 작은 보조 링크 */}
      {showLinked ? (
        <div className="mt-2 flex items-center gap-2">
          <span
            data-testid="gdrive-key-status"
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t('ocr.keySync.linked')}
          </span>
          <span className="ml-auto inline-flex items-center gap-2.5 text-[11px]">
            {syncedKeyExists && (
              <button
                type="button"
                data-testid="gdrive-key-delete"
                disabled={busy}
                onClick={() => void deleteSyncedApiKey()}
                className="text-slate-400 underline-offset-2 transition-colors hover:text-slate-600 hover:underline disabled:opacity-50"
              >
                {t('ocr.keySync.deleteKey')}
              </button>
            )}
            <button
              type="button"
              data-testid="gdrive-key-disconnect"
              disabled={busy}
              onClick={() => void handleDisconnect()}
              className="text-slate-400 underline-offset-2 transition-colors hover:text-slate-600 hover:underline disabled:opacity-50"
            >
              {t('ocr.keySync.disconnect')}
            </button>
          </span>
        </div>
      ) : (
        <p className="mt-2 break-keep px-0.5 text-[11px] leading-relaxed text-slate-500">
          {driveSelected ? t('ocr.keySync.driveHint') : t('ocr.keySync.memoryHint')}
        </p>
      )}

      {error && (
        <p
          data-testid="gdrive-key-error"
          role="alert"
          className="mt-2 break-keep text-[11.5px] leading-relaxed text-red-600"
        >
          {error}
        </p>
      )}
    </div>
  );
}
