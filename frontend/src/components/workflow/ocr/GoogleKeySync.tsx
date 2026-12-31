import { CheckCircle2, Cloud, CloudUpload, RefreshCw, Trash2, Unlink } from 'lucide-react';
import Button from '../../ui/Button';
import { usePdfWorkflowStore } from '../../../store/usePdfWorkflowStore';
import { useGoogleAuthStore } from '../../../store/useGoogleAuthStore';
import { cn } from '../../../utils/cn';

/**
 * 텍스트 인식 화면의 API 키 입력 영역 아래에 붙는 Google Drive 키 저장 · 동기화 패널.
 *
 * - 미연결: `Google로 키 저장 · 동기화` — Google 동의 창 → Drive 에 저장된 키가 있으면 입력란에 채우고,
 *   없으면 지금 입력된 키를 저장한다.
 * - 연결 후: `구글 Drive와 동기화됨` 배지 + `지금 저장` · `저장된 키 삭제` · `연결 해제`.
 * - Google 연동 설정이 없어도(환경변수 비어 있음) 버튼은 그대로 보이고, 누르면 설정 안내 문구만 보여 준다.
 *   → 로그인 없이 기존 기능은 100% 그대로 사용할 수 있다.
 */
export default function GoogleKeySync() {
  const ocrApiKey = usePdfWorkflowStore((state) => state.ocrApiKey);
  const accessToken = useGoogleAuthStore((state) => state.accessToken);
  const isConnecting = useGoogleAuthStore((state) => state.isConnecting);
  const isSyncing = useGoogleAuthStore((state) => state.isSyncing);
  const syncedKeyExists = useGoogleAuthStore((state) => state.syncedKeyExists);
  const error = useGoogleAuthStore((state) => state.error);
  const connectAndSyncApiKey = useGoogleAuthStore((state) => state.connectAndSyncApiKey);
  const saveApiKey = useGoogleAuthStore((state) => state.saveApiKey);
  const deleteSyncedApiKey = useGoogleAuthStore((state) => state.deleteSyncedApiKey);
  const disconnect = useGoogleAuthStore((state) => state.disconnect);

  const connected = Boolean(accessToken);
  const busy = isConnecting || isSyncing;

  return (
    <div
      data-testid="gdrive-key-panel"
      className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 md:p-3.5"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-700">
          <Cloud className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
          Google Drive 키 동기화
        </p>
        {connected && (
          <span
            data-testid="gdrive-key-status"
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
              syncedKeyExists
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
            )}
          >
            {syncedKeyExists ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden />
            ) : (
              <Cloud className="h-3 w-3" aria-hidden />
            )}
            {syncedKeyExists ? '구글 Drive와 동기화됨' : 'Google 연결됨'}
          </span>
        )}
      </div>

      <p className="mt-1 break-keep text-[11px] leading-relaxed text-slate-500">
        {connected
          ? syncedKeyExists
            ? '입력한 키를 Google Drive에 저장해 두었어요. 다른 기기에서도 연결하면 그대로 불러옵니다.'
            : 'Google Drive에 저장된 키가 아직 없어요. 지금 저장을 누르면 입력한 키가 저장됩니다.'
          : 'API 키를 Google Drive에 저장해 두면 다른 기기에서도 불러와 바로 쓸 수 있어요.'}
      </p>

      {!connected ? (
        <Button
          variant="secondary"
          size="sm"
          data-testid="gdrive-key-connect"
          className="mt-2.5 max-w-full border-blue-200 text-blue-700 hover:border-blue-300 hover:bg-blue-50"
          loading={isConnecting}
          disabled={isSyncing}
          onClick={() => void connectAndSyncApiKey()}
          icon={<CloudUpload className="h-4 w-4 shrink-0" aria-hidden />}
        >
          <span className="truncate">Google로 키 저장 · 동기화</span>
        </Button>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            data-testid="gdrive-key-save"
            loading={isSyncing}
            disabled={!ocrApiKey.trim() || isConnecting}
            onClick={() => void saveApiKey()}
            icon={<RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          >
            지금 저장
          </Button>
          {syncedKeyExists && (
            <Button
              variant="secondary"
              size="sm"
              data-testid="gdrive-key-delete"
              disabled={busy}
              onClick={() => void deleteSyncedApiKey()}
              icon={<Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            >
              저장된 키 삭제
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            data-testid="gdrive-key-disconnect"
            disabled={busy}
            onClick={() => void disconnect()}
            icon={<Unlink className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          >
            연결 해제
          </Button>
        </div>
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
