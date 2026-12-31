import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { EllipsisVertical, Share, ShieldCheck, Smartphone, SquarePlus, X } from 'lucide-react';
import Button from '../ui/Button';
import { useModalHistoryBack } from '../../hooks/useModalHistoryBack';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';

export interface PwaInstallModalProps {
  onClose: () => void;
}

type GuideVariant = 'prompt' | 'android' | 'ios' | 'desktop';

/** 안내 단계 한 줄 — 번호 배지 + 아이콘 + 문구 */
function StepRow({ order, icon, children }: { order: number; icon?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
        {order}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-medium leading-snug text-slate-700">
        {icon}
        <span className="break-keep">{children}</span>
      </span>
    </li>
  );
}

/**
 * "홈 화면에 추가" 안내 하단 시트.
 *
 * - `OcrTextModal` 과 같은 결: 모바일은 하단 시트(rounded-t-2xl), 데스크톱은 가운데 모달.
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · 모바일 뒤로가기(`popstate`)로 닫힌다.
 * - 기기에 맞는 안내만 보여 준다.
 *   - 바로 추가 창을 띄울 수 있으면(Android · 데스크톱) 파란 `홈 화면에 추가` 버튼
 *   - 그렇지 않으면 Android 2단계 / iOS(사파리) 2단계 / 데스크톱 짧은 안내
 * - 화면 문구에는 기술 용어를 쓰지 않는다.
 */
export default function PwaInstallModal({ onClose }: PwaInstallModalProps) {
  const platform = usePwaInstallStore((state) => state.platform);
  const canPrompt = usePwaInstallStore((state) => state.canPrompt);
  const promptInstall = usePwaInstallStore((state) => state.promptInstall);
  const [busy, setBusy] = useState(false);

  const variant: GuideVariant = canPrompt
    ? 'prompt'
    : platform === 'ios'
      ? 'ios'
      : platform === 'android'
        ? 'android'
        : 'desktop';

  // ESC 닫기 + 배경 스크롤 잠금
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // 모바일 뒤로가기 → 안내 시트만 닫고 현재 화면에 그대로 머문다.
  useModalHistoryBack(onClose);

  const handlePrompt = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="pwa-install-modal"
      role="dialog"
      aria-modal="true"
      aria-label="홈 화면에 추가 안내"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="pwa-install-dialog"
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[85vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더: 앱 아이콘 · 이름 · 닫기 */}
        <div className="relative flex items-center gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
          <img
            src="/pwa-192x192.png"
            alt="PDF OCR Studio"
            className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-md shadow-blue-600/25 ring-1 ring-slate-900/5"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-bold leading-tight tracking-tight text-slate-900">
              PDF OCR Studio
            </p>
            <p className="mt-1 text-[12.5px] font-semibold text-blue-600">홈 화면에 추가</p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            data-testid="pwa-install-close-x"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 active:scale-95"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {/* 본문 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4 sm:px-5">
          <p
            data-testid="pwa-install-reassurance"
            className="flex items-start gap-2 rounded-xl bg-blue-50/80 px-3 py-2.5 text-[12px] font-medium leading-snug text-blue-800 ring-1 ring-blue-100"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
            <span className="break-keep">
              스토어 없이 브라우저에서 바로가기처럼 추가돼요 · 용량 부담 거의 없음
            </span>
          </p>

          <div data-testid="pwa-install-guide" data-variant={variant} className="mt-3.5">
            {variant === 'prompt' && (
              <>
                <Button
                  size="lg"
                  block
                  loading={busy}
                  data-testid="pwa-install-prompt-button"
                  onClick={() => void handlePrompt()}
                  icon={<Smartphone className="h-4 w-4" aria-hidden />}
                >
                  홈 화면에 추가
                </Button>
                <p className="mt-2.5 break-keep text-center text-[11.5px] leading-relaxed text-slate-500">
                  {platform === 'desktop'
                    ? '버튼을 누르면 확인 창이 떠요. 창이 안 뜨면 주소창 오른쪽의 추가 아이콘이나 브라우저 메뉴에서 ‘홈 화면에 추가’를 선택해 주세요.'
                    : '버튼을 누르면 확인 창이 떠요. 창이 안 뜨면 브라우저 메뉴(⋮)에서 ‘홈 화면에 추가’를 선택해 주세요.'}
                </p>
              </>
            )}

            {variant === 'android' && (
              <ol data-testid="pwa-install-steps" className="space-y-2">
                <StepRow
                  order={1}
                  icon={<EllipsisVertical className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
                >
                  브라우저 메뉴(⋮) 누르기
                </StepRow>
                <StepRow
                  order={2}
                  icon={<SquarePlus className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />}
                >
                  ‘홈 화면에 추가’ 선택
                </StepRow>
              </ol>
            )}

            {variant === 'ios' && (
              <>
                <ol data-testid="pwa-install-steps" className="space-y-2">
                  <StepRow
                    order={1}
                    icon={<Share className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />}
                  >
                    하단 공유 버튼(□↑) 누르기
                  </StepRow>
                  <StepRow
                    order={2}
                    icon={<SquarePlus className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />}
                  >
                    ‘홈 화면에 추가’ 선택
                  </StepRow>
                </ol>
                <p
                  data-testid="pwa-install-ios-note"
                  className="mt-2.5 break-keep text-center text-[11.5px] leading-relaxed text-slate-500"
                >
                  한 번 추가해 두면 오프라인 캐시도 오래 유지돼요.
                </p>
              </>
            )}

            {variant === 'desktop' && (
              <p
                data-testid="pwa-install-desktop-hint"
                className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 break-keep text-[13px] leading-relaxed text-slate-700"
              >
                주소창 오른쪽의 추가 아이콘을 누르거나, 브라우저 메뉴에서 ‘홈 화면에 추가’를
                선택해 주세요.
              </p>
            )}
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex items-center border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <Button
            variant="secondary"
            size="md"
            block
            data-testid="pwa-install-close"
            onClick={onClose}
          >
            닫기
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
