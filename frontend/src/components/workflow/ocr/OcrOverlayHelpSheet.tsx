import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp, Eye, GripVertical, MoveDiagonal2, Pencil, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';

export interface OcrOverlayHelpSheetProps {
  onClose: () => void;
}

/** 사용법 항목 — 아이콘 · 제목 · 한 줄 설명 */
const HELP_ITEMS = [
  { key: 'tap', Icon: Pencil },
  { key: 'move', Icon: GripVertical },
  { key: 'size', Icon: MoveDiagonal2 },
  { key: 'addDelete', Icon: Plus },
  { key: 'peek', Icon: Eye },
] as const;

/**
 * 이미지 위 편집기의 `?` 사용법 시트.
 *
 * - 인식 텍스트 모달 위에 겹쳐 열리는 짧은 안내 시트(모바일 아래에서 올라옴 · 데스크톱 가운데 모달).
 * - 항목마다 아이콘과 한 줄 설명: 박스 누르기(글자 수정) · 위치 옮기기(꾹 누르기/손잡이) ·
 *   크기·글씨 조절 · 박스 추가·삭제 · 원문 비교(원문 보기 누르고 있기).
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · `닫기` · 모바일 뒤로가기(`popstate`)로 닫히며,
 *   `ESC` 는 아래의 편집 모달까지 닫지 않도록 캡처 단계에서 먼저 처리한다.
 */
export default function OcrOverlayHelpSheet({ onClose }: OcrOverlayHelpSheetProps) {
  const { t } = useTranslation();

  // ESC 는 이 시트만 닫는다 — 아래 편집 모달(OcrTextModal)의 ESC 닫기를 막는다.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  // 모바일 뒤로가기 → 사용법 시트만 닫고 편집 모달에 그대로 머문다.
  useModalHistoryBack(onClose);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="ocr-overlay-help-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={t('ocr.overlayHelp.title')}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="ocr-overlay-help-dialog"
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[82vh] sm:max-w-md sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-slate-200 px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600">
            <CircleHelp className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold text-slate-900">{t('ocr.overlayHelp.title')}</p>
            <p className="text-[11.5px] font-medium text-slate-500">{t('ocr.overlayHelp.subtitle')}</p>
          </div>
          <button
            type="button"
            data-testid="ocr-overlay-help-close"
            aria-label={t('action.close')}
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 active:scale-95"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {/* 사용법 목록 */}
        <ul
          data-testid="ocr-overlay-help-list"
          className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain px-4 py-3"
        >
          {HELP_ITEMS.map(({ key, Icon }) => (
            <li
              key={key}
              data-testid={`ocr-overlay-help-${key}`}
              className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-blue-600 shadow-sm ring-1 ring-slate-200">
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-slate-900">
                  {t(`ocr.overlayHelp.${key}.title`)}
                </p>
                <p className="break-keep text-[11.5px] font-medium leading-snug text-slate-600">
                  {t(`ocr.overlayHelp.${key}.desc`)}
                </p>
              </div>
            </li>
          ))}
        </ul>

        {/* 닫기 */}
        <div className="shrink-0 border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
          <Button size="md" data-testid="ocr-overlay-help-ok" onClick={onClose} className="w-full">
            {t('action.close')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
