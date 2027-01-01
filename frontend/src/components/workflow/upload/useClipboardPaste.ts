import { useEffect, useRef } from 'react';
import { filesFromClipboard } from '../../../utils/clipboardPaste';

/** 입력란 · 텍스트 영역 · 편집 가능 영역에서는 기본 붙여넣기를 방해하지 않는다. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/**
 * 창 전역 `paste` 이벤트를 듣다가 클립보드에 이미지 · PDF 파일이 있으면 `onFiles` 로 넘긴다.
 * - `enabled` 가 false 이면(모달 열림 · 변환 중 · 다른 화면) 아무것도 하지 않는다.
 * - 텍스트 붙여넣기(파일이 없음)는 가로채지 않는다.
 */
export function useClipboardPaste({
  enabled,
  onFiles,
}: {
  enabled: boolean;
  onFiles: (files: File[]) => void;
}): void {
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;

  useEffect(() => {
    if (!enabled) return;
    const handlePaste = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target)) return;
      const activeElement = typeof document !== 'undefined' ? document.activeElement : null;
      if (isEditableTarget(activeElement)) return;
      const files = filesFromClipboard(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      onFilesRef.current(files);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [enabled]);
}
