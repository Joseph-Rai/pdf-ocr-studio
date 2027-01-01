import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, Mail, MessageSquare, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from './Button';
import { cn } from '../../utils/cn';
import { useModalHistoryBack } from '../../hooks/useModalHistoryBack';

export interface FeedbackModalProps {
  onClose: () => void;
}

/** 피드백을 받는 운영자 이메일 — 모달이 열릴 때만 화면(DOM)에 렌더링한다. */
const FEEDBACK_EMAIL = 'oxstone7@gmail.com';
const MAILTO_HREF = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('[Oxstone PDF OCR] Feedback')}`;
const GITHUB_ISSUES_URL = 'https://github.com/Joseph-Rai/pdf-ocr-studio/issues/new';

type CopyState = 'idle' | 'ok' | 'fail';

/** 클립보드 API 가 없는 환경(비보안 컨텍스트 등)을 위한 textarea 선택 복사 폴백 */
function legacyCopy(value: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 푸터 `피드백` 링크로 여는 작은 안내 모달.
 *
 * - `PwaInstallModal` · `OcrTextModal` 과 같은 결: 모바일은 하단 시트(rounded-t-2xl), 데스크톱은 가운데 모달.
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · 하단 `닫기` · 모바일 뒤로가기(`popstate`)로 닫힌다.
 * - ① `이메일로 보내기`(`mailto:`) + `주소 복사`(메일 앱이 없는 기기 배려) ② `GitHub 이슈 열기`(새 탭).
 * - 이메일 주소는 이 모달이 열렸을 때만 DOM 에 나타나 일반 크롤러 수집을 줄인다.
 */
export default function FeedbackModal({ onClose }: FeedbackModalProps) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const copyTimerRef = useRef<number | null>(null);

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

  // 복사 완료 피드백 타이머 정리
  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  // 모바일 뒤로가기 → 모달만 닫고 현재 화면에 그대로 머문다.
  useModalHistoryBack(onClose);

  const handleCopy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(FEEDBACK_EMAIL);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(FEEDBACK_EMAIL);
    setCopyState(ok ? 'ok' : 'fail');
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopyState('idle');
    }, 2000);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="feedback-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('feedback.modalAria')}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="feedback-dialog"
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[85vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더: 제목 · 설명 · 닫기 */}
        <div className="relative flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <MessageSquare className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold leading-tight tracking-tight text-slate-900">
              {t('feedback.title')}
            </p>
            <p className="mt-1 break-keep text-[12px] font-medium leading-snug text-slate-500">
              {t('feedback.desc')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('action.close')}
            data-testid="feedback-close-x"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 active:scale-95"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {/* 본문: ① 이메일 ② GitHub 이슈 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4 sm:px-5">
          {/* ① 이메일로 보내기 */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/50">
            <div className="flex items-center gap-1.5">
              <Mail className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
              <span className="text-[12px] font-bold text-slate-700">
                {t('feedback.email.label')}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <p
                data-testid="feedback-email-address"
                className="min-w-0 flex-1 select-all break-all font-mono text-[13px] font-semibold text-slate-900"
              >
                {FEEDBACK_EMAIL}
              </p>
              <Button
                variant="secondary"
                size="sm"
                data-testid="feedback-email-copy"
                onClick={() => void handleCopy()}
                icon={
                  copyState === 'ok' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  )
                }
                className="shrink-0 px-2.5 text-[12px]"
              >
                {copyState === 'ok'
                  ? t('feedback.email.copied')
                  : copyState === 'fail'
                    ? t('feedback.email.copyFail')
                    : t('feedback.email.copy')}
              </Button>
            </div>
            <a
              href={MAILTO_HREF}
              data-testid="feedback-email-link"
              className={cn(
                'mt-2.5 inline-flex h-11 w-full select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition-all duration-150 hover:bg-blue-700 active:bg-blue-800',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-2',
              )}
            >
              <Mail className="h-4 w-4 shrink-0" aria-hidden />
              {t('feedback.email.button')}
            </a>
            <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
              {t('feedback.email.hint')}
            </p>
          </section>

          {/* ② GitHub 이슈 열기 */}
          <section className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/50">
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="feedback-github-link"
              className={cn(
                'inline-flex h-11 w-full select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-sm transition-all duration-150 hover:border-slate-400 hover:bg-slate-50 active:bg-slate-100',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-2',
              )}
            >
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
              {t('feedback.github.button')}
            </a>
            <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
              {t('feedback.github.hint')}
            </p>
          </section>
        </div>

        {/* 푸터: 닫기 */}
        <div className="flex items-center border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <Button variant="secondary" size="md" block data-testid="feedback-close" onClick={onClose}>
            {t('action.close')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
