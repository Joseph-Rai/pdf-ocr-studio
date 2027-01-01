import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, FileText, Image as ImageIcon, Info, Pencil, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { cn } from '../../../utils/cn';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';
import { downloadTextFile, ocrTxtFileName } from '../../../utils/ocrTextFile';
import { buildLineBoxes, countTextLines } from '../../../utils/ocrTextEdit';
import type { OcrLine } from '../../../utils/ocr';
import { trackEvent } from '../../../utils/analytics';
import OcrOverlayEditor, { type OcrOverlayBox } from './OcrOverlayEditor';
import OcrOverlayHelpSheet from './OcrOverlayHelpSheet';

export interface OcrTextModalProps {
  /** 1-based 표시 순서 */
  order: number;
  fileName: string;
  /** 인식된 텍스트 원문 (줄바꿈 보존) */
  text: string;
  /** 인식된 단어별 상자 — 있으면 `이미지에서 수정` 오버레이 편집기를 연다 */
  lines?: OcrLine[];
  /** 편집할 페이지 이미지 (object URL) */
  imageUrl?: string;
  /** 인식 결과의 페이지 크기(px) */
  imageWidth?: number;
  imageHeight?: number;
  /**
   * 편집한 텍스트를 저장할 때 부른다 — 주면 편집(`편집`, 이미지 위 박스 수정)을 연다.
   * `nextLines` 를 함께 주면 각 줄의 원본 `bbox` 를 그대로 유지한 결과다.
   */
  onSave?: (nextText: string, nextLines?: OcrLine[]) => void;
  onClose: () => void;
}

type CopyState = 'idle' | 'ok' | 'fail';
type ModalTab = 'overlay' | 'text';

/** 이미지 위 편집기 초안 박스 — 글자 · 위치 · 크기 · 글씨 배율을 `저장` 전까지 여기서만 바꾼다. */
interface DraftOverlayBox {
  id: string;
  text: string;
  bbox: OcrLine['bbox'];
  fontScale: number;
}

function sameBbox(a: OcrLine['bbox'], b: OcrLine['bbox']): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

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
 * 3단계 텍스트 인식 화면에서 타일 우하단 `T` 버튼으로 여는 인식 텍스트 미리보기·편집 모달.
 *
 * - `이미지에서 수정` 탭은 모바일 · 데스크톱 모두 **전체 화면**(`fixed inset-0`, 여백 · 둥근 모서리 없음)으로
 *   열어 편집 무대가 남은 공간을 전부 쓴다. `전체 텍스트` 탭은 기존 모달 크기(모바일 하단 시트형)로 보인다.
 * - 헤더: 페이지 번호 · 파일명, 본문: 두 탭 — `이미지에서 수정`(기본, 흰 박스를 이미지 위에서 바로 고침) /
 *   `전체 텍스트`(원문 보기 · 복사 · TXT 저장 · 직접 입력 편집), 푸터: 탭별 액션.
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · 모바일 뒤로가기(`popstate`)로 닫힌다.
 */
export default function OcrTextModal({
  order,
  fileName,
  text,
  lines = [],
  imageUrl,
  imageWidth = 0,
  imageHeight = 0,
  onSave,
  onClose,
}: OcrTextModalProps) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const copyTimerRef = useRef<number | null>(null);
  /** `?` 에디터 사용법 시트 */
  const [helpOpen, setHelpOpen] = useState(false);

  // 줄 단위 박스 — 인식 원문과 단어별 상자를 묶어 원본 줄 위치에 1:1 로 고정한다.
  const overlayBoxes = useMemo(
    () =>
      imageUrl && lines.length > 0
        ? buildLineBoxes(text, lines, imageWidth, imageHeight)
        : [],
    [imageUrl, lines, text, imageWidth, imageHeight],
  );
  const canOverlay = Boolean(imageUrl) && overlayBoxes.length > 0;
  const [tab, setTab] = useState<ModalTab>(() => (canOverlay ? 'overlay' : 'text'));
  const activeTab: ModalTab = canOverlay ? tab : 'text';

  // 이미지 위 편집기 초안 — 박스 추가·이동·크기·글씨 조절까지 `저장` 전까지는 store 를 건드리지 않는다.
  const baseBoxes = useMemo<DraftOverlayBox[]>(
    () =>
      overlayBoxes.map((box, index) => ({
        id: `line-${index}`,
        text: box.text,
        bbox: { ...box.bbox },
        // 저장된 줄에 사용자가 조절한 글씨 배율이 있으면 그대로 이어받는다
        fontScale: box.fontScale && box.fontScale > 0 ? box.fontScale : 1,
      })),
    [overlayBoxes],
  );
  const [draftBoxes, setDraftBoxes] = useState<DraftOverlayBox[] | null>(null);
  const currentBoxes = draftBoxes ?? baseBoxes;
  const baseBoxById = useMemo(() => new Map(baseBoxes.map((box) => [box.id, box])), [baseBoxes]);
  const editorBoxes = useMemo<OcrOverlayBox[]>(
    () =>
      currentBoxes.map((box) => {
        const base = baseBoxById.get(box.id);
        const edited =
          !base ||
          base.text.trim() !== box.text.trim() ||
          base.fontScale !== box.fontScale ||
          !sameBbox(base.bbox, box.bbox);
        return { ...box, edited };
      }),
    [currentBoxes, baseBoxById],
  );
  const overlayDirty = useMemo(() => {
    if (!draftBoxes) return false;
    if (draftBoxes.length !== baseBoxes.length) return true;
    return draftBoxes.some((box, index) => {
      const base = baseBoxes[index];
      if (!base || base.id !== box.id) return true;
      return (
        base.text.trim() !== box.text.trim() ||
        base.fontScale !== box.fontScale ||
        !sameBbox(base.bbox, box.bbox)
      );
    });
  }, [draftBoxes, baseBoxes]);

  const hasText = text.trim().length > 0;
  const canEdit = Boolean(onSave);
  /** 줄 수가 바뀌면 PDF 안 텍스트 위치가 원본과 달라질 수 있다 — 편집 중에만 안내한다. */
  const lineCountChanged = editing && countTextLines(draft) !== countTextLines(text);

  const startEdit = () => {
    setDraft(text);
    setEditing(true);
    setCopyState('idle');
  };

  const cancelEdit = () => {
    setDraft(text);
    setEditing(false);
  };

  const handleSaveEdit = () => {
    const nextText = draft.replace(/\r\n?/g, '\n');
    onSave?.(nextText);
    setEditing(false);
  };

  const handleOverlayTextChange = (id: string, value: string) => {
    setDraftBoxes((previous) =>
      (previous ?? baseBoxes).map((box) => (box.id === id ? { ...box, text: value } : box)),
    );
  };

  const handleOverlayBoxChange = (
    id: string,
    patch: { bbox?: OcrLine['bbox']; fontScale?: number },
  ) => {
    setDraftBoxes((previous) =>
      (previous ?? baseBoxes).map((box) =>
        box.id === id ? { ...box, ...patch, bbox: patch.bbox ?? box.bbox } : box,
      ),
    );
  };

  const handleOverlayAddBox = (box: OcrOverlayBox) => {
    setDraftBoxes((previous) => [
      ...(previous ?? baseBoxes),
      { id: box.id, text: box.text, bbox: { ...box.bbox }, fontScale: box.fontScale },
    ]);
  };

  const handleOverlayDeleteBox = (id: string) => {
    setDraftBoxes((previous) => (previous ?? baseBoxes).filter((box) => box.id !== id));
  };

  const handleOverlayCancel = () => {
    setDraftBoxes(null);
  };

  const handleOverlaySave = () => {
    if (!onSave) return;
    // 지금 박스의 위치 · 크기를 그대로 쓴 줄 목록 — 옮기거나 늘린 자리에 텍스트 레이어가 놓인다.
    // 비운 박스는 저장하지 않고, A−·A+ 로 바꾼 글씨 배율은 조절한 경우에만 함께 남긴다.
    const nextLines: OcrLine[] = [];
    for (const box of currentBoxes) {
      const lineText = box.text.replace(/\s+/g, ' ').trim();
      if (!lineText) continue;
      const line: OcrLine = { text: lineText, bbox: { ...box.bbox } };
      if (Math.abs(box.fontScale - 1) > 0.001) {
        line.fontScale = Math.round(box.fontScale * 100) / 100;
      }
      nextLines.push(line);
    }
    const nextText = nextLines.map((line) => line.text).join('\n');
    onSave(nextText, nextLines);
    setDraftBoxes(null);
  };

  // ESC 닫기 + 배경 스크롤 잠금 (텍스트 편집 중에는 ESC 가 편집만 취소한다)
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (editing) {
        setDraft(text);
        setEditing(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [editing, text, onClose]);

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

  const isOverlayTab = activeTab === 'overlay';

  return createPortal(
    <>
    <div
      data-testid="ocr-text-modal"
      data-tab={activeTab}
      role="dialog"
      aria-modal="true"
      aria-label={t('ocr.textModal.aria', { 0: order, 1: fileName })}
      className={cn(
        'fixed inset-0 z-[70] flex justify-center bg-slate-950/60 backdrop-blur-sm',
        isOverlayTab ? 'items-stretch' : 'items-end sm:items-center sm:p-6',
      )}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="ocr-text-dialog"
        data-fullscreen={isOverlayTab ? 'true' : 'false'}
        className={cn(
          'flex flex-col overflow-hidden bg-white',
          isOverlayTab
            ? 'h-[100dvh] max-h-[100dvh] w-full rounded-none'
            : 'max-h-[88dvh] w-full rounded-t-2xl shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[82vh] sm:max-w-lg sm:rounded-2xl',
        )}
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더: 페이지 번호 · 파일명 */}
        <div
          className={cn(
            'flex shrink-0 items-start gap-2.5 border-b border-slate-200 px-4 sm:px-5',
            isOverlayTab ? 'py-2' : 'py-3',
          )}
        >
          <span className="mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">
            {order}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-slate-900">{t('ocr.textModal.title')}</p>
            <p className="truncate text-[11.5px] font-medium text-slate-500" title={fileName}>
              {fileName}
            </p>
          </div>
          {canEdit && !isOverlayTab && !editing && (
            <button
              type="button"
              data-testid="ocr-text-edit"
              aria-label={t('ocr.textModal.edit')}
              onClick={startEdit}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-blue-50 px-2.5 text-[12px] font-bold text-blue-700 transition-colors hover:bg-blue-100 active:scale-95"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {t('ocr.textModal.edit')}
            </button>
          )}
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

        {/* 두 탭 전환: 이미지에서 수정(오버레이 편집기) | 전체 텍스트 */}
        {canOverlay && (
          <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-2 sm:px-5">
            <div
              role="tablist"
              aria-label={t('ocr.textModal.tabAria')}
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'overlay'}
                data-testid="ocr-tab-overlay"
                onClick={() => setTab('overlay')}
                className={cn(
                  'flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  activeTab === 'overlay'
                    ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800',
                )}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('ocr.textModal.tab.overlay')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'text'}
                data-testid="ocr-tab-text"
                onClick={() => setTab('text')}
                className={cn(
                  'flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  activeTab === 'text'
                    ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800',
                )}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('ocr.textModal.tab.text')}
              </button>
            </div>
          </div>
        )}

        {/* 전체 텍스트 탭 상단 안내 — 오타 수정은 위치가 그대로지만 줄 수가 바뀌면 뒤쪽이 밀릴 수 있다 */}
        {!isOverlayTab && (
          <div
            data-testid="ocr-text-layout-notice"
            className="flex shrink-0 items-start gap-1.5 border-b border-slate-200 bg-slate-50 px-4 py-2 text-[11.5px] font-medium leading-snug text-slate-600 sm:px-5"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <span className="break-keep">
              {canOverlay
                ? t('ocr.textModal.lineLayoutNotice')
                : t('ocr.textModal.lineLayoutNoticePlain')}
            </span>
          </div>
        )}

        {/* 본문: 이미지 위 편집기 또는 전체 텍스트(보기 · 직접 편집) */}
        <div
          data-testid="ocr-text-scroll"
          className={cn(
            'min-h-0 flex-1',
            isOverlayTab
              ? 'flex flex-col overflow-hidden bg-slate-50'
              : editing
                ? 'bg-slate-50 px-4 py-3 sm:px-5'
                : 'overflow-y-auto overscroll-contain bg-slate-50 px-4 py-3 sm:px-5',
          )}
        >
          {isOverlayTab ? (
            <OcrOverlayEditor
              imageUrl={imageUrl ?? ''}
              boxes={editorBoxes}
              imageWidth={imageWidth}
              imageHeight={imageHeight}
              onChangeText={handleOverlayTextChange}
              onChangeBox={handleOverlayBoxChange}
              onAddBox={handleOverlayAddBox}
              onDeleteBox={handleOverlayDeleteBox}
              onOpenHelp={() => setHelpOpen(true)}
              readOnly={!canEdit}
            />
          ) : editing ? (
            <div className="flex flex-col gap-2">
              <textarea
                data-testid="ocr-text-editor"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                autoFocus
                spellCheck={false}
                dir="auto"
                aria-label={t('ocr.textModal.edit')}
                placeholder={t('ocr.textModal.editPlaceholder')}
                className="h-[46dvh] w-full resize-none rounded-xl border border-slate-200 bg-white p-3 text-[13px] leading-relaxed text-slate-800 outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              {lineCountChanged && (
                <p
                  data-testid="ocr-text-line-note"
                  role="status"
                  className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11.5px] font-semibold leading-relaxed text-amber-900"
                >
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="break-keep">
                    {t('ocr.textModal.lineCountNote', {
                      0: countTextLines(text),
                      1: countTextLines(draft),
                    })}
                  </span>
                </p>
              )}
            </div>
          ) : hasText ? (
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

        {/* 푸터: 이미지 편집 — 취소 · 저장 / 텍스트 보기 — 닫기 · 복사 · TXT 저장 / 편집 — 취소 · 저장 */}
        <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {isOverlayTab ? (
            <>
              <Button
                variant="secondary"
                size="md"
                data-testid="ocr-overlay-cancel"
                onClick={handleOverlayCancel}
                className="flex-1"
              >
                {t('action.cancel')}
              </Button>
              <Button
                size="md"
                data-testid="ocr-overlay-save"
                disabled={!overlayDirty || !canEdit}
                onClick={handleOverlaySave}
                icon={<Check className="h-4 w-4" aria-hidden />}
                className="min-w-0 flex-[1.4]"
              >
                {t('ocr.textModal.save')}
              </Button>
            </>
          ) : editing ? (
            <>
              <Button
                variant="secondary"
                size="md"
                data-testid="ocr-text-edit-cancel"
                onClick={cancelEdit}
                className="flex-1"
              >
                {t('action.cancel')}
              </Button>
              <Button
                size="md"
                data-testid="ocr-text-edit-save"
                onClick={handleSaveEdit}
                icon={<Check className="h-4 w-4" aria-hidden />}
                className="min-w-0 flex-[1.4]"
              >
                {t('ocr.textModal.save')}
              </Button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>
    </div>
    {/* `?` 에디터 사용법 시트 — 편집 모달 위에 겹쳐 열린다 */}
    {helpOpen && <OcrOverlayHelpSheet onClose={() => setHelpOpen(false)} />}
    </>,
    document.body,
  );
}
