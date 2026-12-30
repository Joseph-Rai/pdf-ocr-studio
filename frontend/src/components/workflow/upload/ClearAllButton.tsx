import { Trash2 } from 'lucide-react';

export interface ClearAllButtonProps {
  onClick: () => void;
}

/** 첨부 파일 전체 삭제 — 빨간 소프트 아웃라인 버튼 + 휴지통 아이콘 */
export default function ClearAllButton({ onClick }: ClearAllButtonProps) {
  return (
    <button
      type="button"
      data-testid="clear-all-button"
      onClick={onClick}
      className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-200 bg-red-50/80 px-2.5 text-[11.5px] font-semibold text-red-600 shadow-sm transition-colors hover:border-red-300 hover:bg-red-100"
    >
      <Trash2 className="h-3.5 w-3.5" aria-hidden />
      전체 삭제
    </button>
  );
}
