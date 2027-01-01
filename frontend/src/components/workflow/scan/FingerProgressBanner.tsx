import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';

/**
 * 상단 고정(fixed) 손가락 지우기 진행 배너의 상태.
 * - `preparing`: 지우기 도구를 처음 준비하는 중 — 숫자(% · MB) 없이 문구 + indeterminate 바만 보여 준다
 *   · `stage = 'checking'`(준비 시작)
 *   · `stage = 'downloading'`(첫 다운로드 — `처음 준비 중…` / `다음부턴 훨씬 빨라요`)
 *   · `stage = 'initializing'`(이미 받아 둔 도구를 불러와 준비만 — `지우기 도구 불러오는 중…`)
 * - `restoring`: 선택한 손가락 영역을 지우는 중(백그라운드에서 처리되어 화면은 그대로 쓸 수 있다)
 * - `done`: 방금 지우기를 마침 — 잠깐 보여 주고 자동으로 숨긴다
 * - `warn`: 취소 · 실패 안내 — 잠깐 보여 주고 자동으로 숨긴다
 */
export type FingerPrepareStage = 'checking' | 'downloading' | 'initializing';

export type FingerBannerState =
  | { kind: 'preparing'; stage?: FingerPrepareStage }
  | { kind: 'restoring' }
  | { kind: 'done'; message: string }
  | { kind: 'warn'; message: string };

export interface FingerProgressBannerProps {
  state: FingerBannerState | null;
  /**
   * 준비 중(지연 다운로드)에만 나타나는 작은 `취소` 버튼 핸들러.
   * 없으면 버튼을 그리지 않는다(배너 자체는 `pointer-events-none` 이라 조작을 막지 않는다).
   */
  onCancel?: () => void;
}

/**
 * 화면 최상단 `fixed` 플로팅 배너 — 손가락 지우기 진행 상태를 모달 스크롤 위치와 무관하게 보여 준다.
 *
 * - 모바일 `safe-area-inset-top` 을 반영해 `top-[max(0.75rem,env(safe-area-inset-top))]` 에 띄운다.
 * - `z-[120]` 으로 모달(`z-50`) · 미리보기 툴바(`z-30`)보다 위에 표시하고, `pointer-events-none` 이라 조작을 막지 않는다.
 * - 준비 중에는 숫자(% · MB)를 표시하지 않고 `지우기 도구 준비 중…` 문구와 은은한 indeterminate(펄스) 바만 보여 준다.
 *   화면 문구는 친근한 표현만 쓰고 기술 용어(모델 · 형식 · 용량 등)는 노출하지 않는다.
 */
export default function FingerProgressBanner({ state, onCancel }: FingerProgressBannerProps) {
  const { t } = useTranslation();
  if (!state) return null;
  const prepareStage: FingerPrepareStage =
    state.kind === 'preparing' ? (state.stage ?? 'checking') : 'checking';
  const preparingTitle =
    prepareStage === 'downloading'
      ? t('scan.finger.preparingFirst')
      : prepareStage === 'initializing'
        ? t('scan.finger.loadingTool')
        : t('scan.finger.preparingTool');

  return (
    <div
      data-testid="finger-progress-banner"
      data-state={state.kind}
      data-stage={state.kind === 'preparing' ? prepareStage : undefined}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-[120] w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/90 text-white shadow-xl shadow-slate-950/30 backdrop-blur-md"
    >
      <div className="flex items-center gap-2 px-3.5 py-2.5">
        {state.kind === 'preparing' || state.kind === 'restoring' ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-300" aria-hidden />
        ) : state.kind === 'done' ? (
          <span
            data-testid="finger-progress-banner-icon"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
          </span>
        ) : (
          <span
            data-testid="finger-progress-banner-icon"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300"
          >
            <AlertCircle className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          {state.kind === 'preparing' ? (
            <>
              <p
                data-testid="finger-progress-banner-text"
                className="whitespace-nowrap text-[12.5px] font-semibold leading-5"
              >
                {preparingTitle}
              </p>
              {prepareStage === 'downloading' && (
                <p
                  data-testid="finger-progress-banner-sub"
                  className="whitespace-nowrap text-[11px] leading-4 text-slate-300"
                >
                  {t('scan.finger.fasterNext')}
                </p>
              )}
            </>
          ) : state.kind === 'restoring' ? (
            <>
              <p
                data-testid="finger-progress-banner-text"
                className="whitespace-nowrap text-[12.5px] font-semibold leading-5"
              >
                {t('scan.finger.erasing')}
              </p>
              <p
                data-testid="finger-progress-banner-sub"
                className="whitespace-nowrap text-[11px] leading-4 text-slate-300"
              >
                {t('scan.finger.waitNote')}
              </p>
            </>
          ) : (
            <p
              data-testid="finger-progress-banner-text"
              className="whitespace-nowrap text-[12.5px] font-semibold leading-5"
            >
              {state.message}
            </p>
          )}
        </div>
        {state.kind === 'preparing' && onCancel && (
          <button
            type="button"
            data-testid="finger-progress-banner-cancel"
            aria-label={t('scan.finger.cancelAria')}
            onClick={onCancel}
            className="pointer-events-auto ml-1 inline-flex h-6 shrink-0 items-center rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-slate-100 transition-colors hover:bg-white/20 active:scale-[0.97]"
          >
            {t('action.cancel')}
          </button>
        )}
      </div>
      {state.kind === 'preparing' && (
        <div
          data-testid="finger-progress-banner-track"
          data-indeterminate="true"
          role="progressbar"
          aria-label={t('scan.finger.progressAria')}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-[3px] w-full bg-white/10"
        >
          <div
            data-testid="finger-progress-banner-fill"
            className={cn('h-full w-1/2 rounded-r-full bg-sky-400 animate-pulse')}
          />
        </div>
      )}
    </div>
  );
}
