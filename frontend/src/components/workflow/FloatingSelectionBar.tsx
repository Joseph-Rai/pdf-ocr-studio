import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';

export interface FloatingSelectionAction {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  tone?: 'default' | 'primary' | 'danger' | 'success';
  testId?: string;
}

export interface FloatingSelectionBarProps {
  selectedCount: number;
  /** `×` 닫기 = 선택 전체 해제 */
  onClose: () => void;
  onSelectAll: () => void;
  actions: FloatingSelectionAction[];
  /**
   * 완료 화면처럼 모바일 기본 하단 바(새로 시작 + 전체 다운로드)를 그대로 두고
   * 그 위에 겹치지 않게 띄워야 할 때 true — 모바일에서만 기본 바 높이만큼 올린다(md 이상은 bottom-0).
   */
  raisedOnMobile?: boolean;
}

/**
 * 1장 이상 선택했을 때 화면 하단에 뜨는 공용 `fixed bottom-0` 다크 글래스 플로팅 선택 바.
 *
 * - 파일 첨부(2단계) · Image → PDF 변환 설정(4단계) · 완료(5단계)가 같은 컴포넌트를 쓴다.
 * - 레이아웃을 밀지 않고 `fixed` 로만 뜨며, 모바일에서는 기본 `이전/다음` 하단 바 자리를 교체한다
 *   (각 페이지가 선택 중에는 기본 하단 바를 렌더하지 않는다 → 겹침 0px).
 * - 구성: `×`(선택 전체 해제) · `N장 선택` · `전체 선택` · 페이지별 액션 버튼(보정 · 원본 · 삭제 / 다운로드).
 */
export default function FloatingSelectionBar({
  selectedCount,
  onClose,
  onSelectAll,
  actions,
  raisedOnMobile = false,
}: FloatingSelectionBarProps) {
  const { t } = useTranslation();
  if (selectedCount <= 0) return null;
  return (
    <div
      data-testid="floating-selection-bar"
      role="toolbar"
      aria-label={t('select.actionsAria')}
      className={cn(
        'fixed inset-x-0 z-40 border-t border-white/10 bg-slate-900/88 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-10px_30px_-8px_rgba(15,23,42,0.55)] backdrop-blur-md md:bottom-0 md:px-5',
        raisedOnMobile ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'bottom-0',
      )}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-1.5 gap-y-1">
        <button
          type="button"
          data-testid="selection-close-button"
          aria-label={t('select.clearAll')}
          title={t('select.clearAll')}
          onClick={onClose}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/90 transition-colors hover:bg-white/20 active:scale-95"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <span
          data-testid="selection-count"
          className="shrink-0 whitespace-nowrap text-[12.5px] font-bold tabular-nums"
        >
          {t('select.count', { 0: selectedCount })}
        </span>
        <button
          type="button"
          data-testid="selection-select-all"
          onClick={onSelectAll}
          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg bg-white/10 px-2 text-[11.5px] font-semibold text-white/90 transition-colors hover:bg-white/20"
        >
          {t('select.selectAll')}
        </button>
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              data-testid={action.testId}
              disabled={action.disabled}
              title={action.title}
              onClick={action.onClick}
              className={cn(
                'inline-flex h-9 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                action.tone === 'primary'
                  ? 'bg-blue-500 text-white hover:bg-blue-400'
                  : action.tone === 'success'
                    ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                    : action.tone === 'danger'
                      ? 'bg-red-500/15 text-red-300 hover:bg-red-500/25'
                      : 'bg-white/10 text-white hover:bg-white/20',
              )}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
