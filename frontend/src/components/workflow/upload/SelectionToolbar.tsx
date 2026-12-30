import { CheckSquare, ChevronLeft, ChevronRight, RotateCcw, Trash2 } from 'lucide-react';
import IconButton from '../../ui/IconButton';
import { cn } from '../../../utils/cn';

const TOOL_BUTTON =
  'inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700';

export interface SelectionToolbarProps {
  selectedCount: number;
  canMoveBack: boolean;
  canMoveForward: boolean;
  onSelectAll: () => void;
  onMoveSelection: (direction: -1 | 1) => void;
  onRemoveSelected: () => void;
  onClearSelection: () => void;
  /** 이미지 모드에서만 일괄 `원본 되돌리기` 버튼을 보여 준다 */
  showRestoreOriginal?: boolean;
  /** 선택한 이미지 중 보정된 장이 1장 이상 있고 스캔 보정이 실행 중이 아닐 때만 활성화 */
  canRestoreOriginal?: boolean;
  /** 버튼 비활성 사유 (title 로 안내) */
  restoreDisabledReason?: string;
  /** 선택한 보정 이미지를 한 번에 원본으로 되돌린다 */
  onRestoreSelected?: () => void;
}

/**
 * 바둑판 선택 모드 툴바 — 선택 개수 · 전체 선택 · 원본 되돌리기 · 앞/뒤 이동 · 선택 삭제 · 완료
 * 이미지 모드에서는 선택한 보정 이미지를 한 번에 `원본 되돌리기`할 수 있다.
 */
export default function SelectionToolbar({
  selectedCount,
  canMoveBack,
  canMoveForward,
  onSelectAll,
  onMoveSelection,
  onRemoveSelected,
  onClearSelection,
  showRestoreOriginal = false,
  canRestoreOriginal = false,
  restoreDisabledReason,
  onRestoreSelected,
}: SelectionToolbarProps) {
  const restoreTitle =
    restoreDisabledReason ??
    '선택한 보정 이미지를 첨부 원본(카메라 촬영본은 사각 스캔본)으로 되돌립니다';
  return (
    <div
      data-testid="selection-toolbar"
      className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-2"
    >
      <span className="mr-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold text-blue-700">
        <CheckSquare className="h-3.5 w-3.5" aria-hidden />
        {selectedCount}개 선택됨
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={onSelectAll} className={TOOL_BUTTON}>
          전체 선택
        </button>
        {showRestoreOriginal && (
          <button
            type="button"
            data-testid="selection-restore-original"
            aria-label="선택한 이미지 원본 되돌리기"
            title={restoreTitle}
            disabled={!canRestoreOriginal}
            onClick={onRestoreSelected}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-semibold transition-colors',
              canRestoreOriginal
                ? 'border-indigo-300 bg-white text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50'
                : 'cursor-not-allowed border-slate-200 bg-white/60 text-slate-400',
            )}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            원본 되돌리기
          </button>
        )}
        <IconButton
          label="선택 항목 앞으로 이동"
          size="sm"
          disabled={!canMoveBack}
          onClick={() => onMoveSelection(-1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </IconButton>
        <IconButton
          label="선택 항목 뒤로 이동"
          size="sm"
          disabled={!canMoveForward}
          onClick={() => onMoveSelection(1)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </IconButton>
        <button
          type="button"
          onClick={onRemoveSelected}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-red-600 transition-colors hover:border-red-200 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          선택 삭제
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 text-[11.5px] font-semibold text-blue-700 transition-colors hover:bg-blue-100"
        >
          완료
        </button>
      </div>
    </div>
  );
}
