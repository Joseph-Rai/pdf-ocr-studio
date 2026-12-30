import {
  usePdfWorkflowStore,
  type SortCriterion,
  type SortDirection,
} from '../../../store/usePdfWorkflowStore';

export interface FileSortControls {
  criterion: SortCriterion;
  direction: SortDirection;
  onChangeCriterion: (criterion: SortCriterion) => void;
  onToggleDirection: () => void;
}

/**
 * 파일 바둑판 정렬 상태 훅 — 정렬 기준 · 방향을 스토어에 두어 `/upload` ↔ `/merge` 를
 * 오가도 같은 정렬 상태가 유지된다(메모리 전용, persist 없음).
 *
 * - `직접`(manual): 현재 순서를 그대로 둔다(재정렬 없음).
 * - `이름순` · `날짜순`: 기준을 누른 순간 1회 재정렬하고, 그 뒤 수동으로 순서를 바꾸면
 *   스토어(`moveFilesTo`)가 자동으로 `직접` 으로 전환한다.
 */
export function useFileSort(): FileSortControls {
  const criterion = usePdfWorkflowStore((state) => state.sortCriterion);
  const direction = usePdfWorkflowStore((state) => state.sortDirection);
  const setSortCriterion = usePdfWorkflowStore((state) => state.setSortCriterion);
  const toggleSortDirection = usePdfWorkflowStore((state) => state.toggleSortDirection);

  return {
    criterion,
    direction,
    onChangeCriterion: setSortCriterion,
    onToggleDirection: toggleSortDirection,
  };
}
