import { useEffect, useRef } from 'react';
import { usePdfWorkflowStore } from '../store/usePdfWorkflowStore';
import { useScanQueueStore } from '../store/useScanQueueStore';
import { confirmReloadWarning } from '../utils/alerts';

/**
 * 새로고침 · 이탈 방어 훅 (워크플로 레이아웃에 마운트).
 *
 * 활성 조건(Zustand 스토어 기준): `files.length > 0` OR `isScanQueueRunning` OR `isOcrRunning`.
 *
 * ① `beforeunload` 네이티브 이벤트 — 브라우저 툴바 새로고침 · 탭 닫기 방어
 *    (`event.preventDefault(); event.returnValue = '';`)
 * ② 키보드 새로고침(`F5`, `Ctrl+R`, `Cmd+R`) 가로채기 — `confirmReloadWarning()` (swal2)로
 *    확인을 받고, `새로고침` 확인 시에만 `window.location.reload()` 실행 (중복 모달 방지 가드 포함).
 */
export default function useUnsavedWorkGuard(): void {
  const hasFiles = usePdfWorkflowStore((state) => state.files.length > 0);
  const isOcrRunning = usePdfWorkflowStore((state) => state.ocrRunning);
  const isScanQueueRunning = useScanQueueStore((state) => state.isRunning);
  const active = hasFiles || isScanQueueRunning || isOcrRunning;

  const activeRef = useRef(active);
  activeRef.current = active;
  /** swal2에서 `새로고침`을 확인한 뒤에는 beforeunload 네이티브 경고를 건너뛴다. */
  const allowUnloadRef = useRef(false);
  /** 키보드 연타 · 중복 키 입력 시 모달이 겹치지 않게 한다. */
  const modalOpenRef = useRef(false);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!activeRef.current || allowUnloadRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const isReloadKey =
        event.key === 'F5' ||
        ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === 'r');
      if (!isReloadKey) return;
      if (!activeRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      if (modalOpenRef.current) return;
      modalOpenRef.current = true;
      void confirmReloadWarning().then((confirmed) => {
        modalOpenRef.current = false;
        if (!confirmed) return;
        allowUnloadRef.current = true;
        window.location.reload();
      });
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [active]);
}
