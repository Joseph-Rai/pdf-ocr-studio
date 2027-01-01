import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, FileText, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';
import { downloadTextFile, ocrTxtFileName } from '../../../utils/ocrTextFile';
import { trackEvent } from '../../../utils/analytics';

export interface OcrTextModalProps {
  /** 1-based 표시 순서 */
  order: number;
  fileName: string;
  /** 인식된 텍스트 원문 (줄바꿈 보존) */
  text: string;
  onClose: () => void;
}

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
 * 3단계 텍스트 인식 화면에서 타일 우하단 `T` 버튼으로 여는 인식 텍스트 미리보기 모달.
 *
 * - 어두운 반투명 배경 + 흰 카드(모바일은 하단 시트형으로 올라와 버튼이 엄지 영역에 붙는다).
 * - 헤더: 페이지 번호 · 파일명, 본문: 줄바꿈 보존 스크롤 영역, 푸터: `닫기` · `복사` · `TXT 저장`.
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · 모바일 뒤로가기(`popstate`)로 닫힌다.
 */
export default function OcrTextModal({ order, fileName, text, onClose }: OcrTextModalProps) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const copyTimerRef = useRef<number | null>(null);
  const hasText = text.trim().length > 0;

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

  // 모바일 뒤로가기 → 모달만 닫고 `/ocr`(3단계)에 그대로 머문다.
  useModalHistoryBack(onClose);

  const handleCopy = async () => {
    if (!hasText) return;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(text);
    setCopyState(ok ? 'ok' : 'fail');
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopyState('idle');
    }, 2000);
  };

  /** 이 페이지의 인식 텍스트를 `{원본이름}.txt`(UTF-8)로 저장한다. */
  const handleDownloadTxt = () => {
    if (!hasText) return;
    downloadTextFile(text, ocrTxtFileName(fileName, 'ocr-text'));
    trackEvent('txt_download', { source: 'ocr_modal' });
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="ocr-text-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('ocr.textModal.aria', { 0: order, 1: fileName })}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="ocr-text-dialog"
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[82vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더: 페이지 번호 · 파일명 */}
        <div className="flex items-start gap-2.5 border-b border-slate-200 px-4 py-3 sm:px-5">
          <span className="mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">
            {order}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-slate-900">{t('ocr.textModal.title')}</p>
            <p className="truncate text-[11.5px] font-medium text-slate-500" title={fileName}>
              {fileName}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('action.close')}
            data-testid="ocr-text-close-x"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 active:scale-95"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {/* 본문: 스크롤 가능 · 줄바꿈 보존 */}
        <div
          data-testid="ocr-text-scroll"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 px-4 py-3 sm:px-5"
        >
          {hasText ? (
            <p
              data-testid="ocr-text-body"
              className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-800"
            >
              {text}
            </p>
          ) : (
            <div
              data-testid="ocr-text-empty"
              className="flex flex-col items-center justify-center gap-2 py-10 text-center"
            >
              <FileText className="h-8 w-8 text-slate-300" aria-hidden />
              <p className="text-[13px] font-medium text-slate-500">{t('ocr.textModal.empty')}</p>
            </div>
          )}
        </div>

        {/* 푸터: 닫기 · 복사 · TXT 저장 (모바일 하단 안전 여백 포함) */}
        <div className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <Button
            variant="secondary"
            size="md"
            data-testid="ocr-text-close"
            onClick={onClose}
            className="flex-1"
          >
            {t('action.close')}
          </Button>
          <Button
            size="md"
            data-testid="ocr-text-copy"
            disabled={!hasText}
            onClick={() => void handleCopy()}
            icon={
              copyState === 'ok' ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )
            }
            className="min-w-0 flex-1"
          >
            {copyState === 'ok'
              ? t('ocr.textModal.copied')
              : copyState === 'fail'
                ? t('ocr.textModal.copyFail')
                : t('ocr.textModal.copy')}
          </Button>
          <Button
            variant="secondary"
            size="md"
            data-testid="ocr-text-txt-download"
            disabled={!hasText}
            onClick={handleDownloadTxt}
            icon={<Download className="h-4 w-4 shrink-0" aria-hidden />}
            className="min-w-0 flex-1 px-2"
            title={t('ocr.textModal.txtTitle')}
          >
            {t('ocr.textModal.txtSave')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
