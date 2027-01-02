import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  Layers,
  Loader2,
  RectangleHorizontal,
  RectangleVertical,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import StickyActionBar from './StickyActionBar';
import SegmentedControl, { type SegmentedOption } from '../ui/SegmentedControl';
import ImageGrid from './upload/ImageGrid';
import SortControls from './upload/SortControls';
import FloatingSelectionBar from './FloatingSelectionBar';
import MobileActionBar from '../ui/MobileActionBar';
import ScanEnhanceModal, { type EnhanceSource } from './ScanEnhanceModal';
import { useGridMultiDrag } from './upload/useGridMultiDrag';
import { useFileSort } from './upload/useFileSort';
import {
  usePdfWorkflowStore,
  type MarginOption,
  type Orientation,
  type PaperSize,
  type ScanResultMeta,
  type WorkflowFile,
} from '../../store/usePdfWorkflowStore';
import { useScanQueueStore, type ScanQueueItem } from '../../store/useScanQueueStore';
import { confirmRestoreOriginals } from '../../utils/alerts';
import { saveWorkflowImages } from '../../utils/imageSave';
import {
  fileStamp,
  finalizeFileNamePart,
  sanitizeFileNamePart,
} from '../../utils/format';

function paperOptions(t: (key: string) => string): Array<SegmentedOption<PaperSize>> {
  return [
    { value: 'a4', label: 'A4' },
    { value: 'letter', label: 'Letter' },
    { value: 'original', label: t('merge.paper.original') },
  ];
}

function orientationOptions(t: (key: string) => string): Array<SegmentedOption<Orientation>> {
  return [
    {
      value: 'portrait',
      label: t('merge.orientation.portrait'),
      icon: <RectangleVertical className="h-4 w-4" aria-hidden />,
    },
    {
      value: 'landscape',
      label: t('merge.orientation.landscape'),
      icon: <RectangleHorizontal className="h-4 w-4" aria-hidden />,
    },
    { value: 'auto', label: t('merge.orientation.auto'), icon: <Sparkles className="h-4 w-4" aria-hidden /> },
  ];
}

function marginOptions(t: (key: string) => string): Array<SegmentedOption<MarginOption>> {
  return [
    { value: 'none', label: t('merge.margin.none') },
    { value: 'narrow', label: t('merge.margin.narrow') },
    { value: 'normal', label: t('merge.margin.normal') },
  ];
}

/** 변환 설정 화면의 바둑판은 일괄 스캔 보정 배지를 표시하지 않는다. */
const NO_BATCH_ITEMS: Record<string, ScanQueueItem> = {};

/** 내보내기 파일명의 기본값(확장자 제외) */
function defaultBaseName(): string {
  return `Oxstone_PDF_OCR_${fileStamp()}`;
}

function SettingBlock({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <p className="mb-2 text-[13px] font-semibold text-slate-700">{label}</p>
      {children}
      {hint && <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{hint}</p>}
    </div>
  );
}

function InlineError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 break-words">{message}</p>
    </div>
  );
}

export default function MergeStep() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    mode,
    files,
    pdfOptions,
    ocrEnabled,
    ocrPages,
    setPdfOptions,
    setResult,
    moveFilesTo,
    removeFile,
    replaceFile,
    restoreOriginalFiles,
  } = usePdfWorkflowStore();
  const clearScanItems = useScanQueueStore((state) => state.clearItems);
  const scanQueueRunning = useScanQueueStore((state) => state.isRunning);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [defaultBase] = useState(() => defaultBaseName());
  const [fileNameInput, setFileNameInput] = useState(defaultBase);
  const [enhanceSource, setEnhanceSource] = useState<EnhanceSource | null>(null);

  // 변환 설정 화면에서도 파일 첨부 화면과 같은 바둑판(ImageGrid)으로 바로 순서를 바꿉니다.
  const {
    selectedIds,
    selectedSet,
    selectedRef,
    dragState,
    dragSet,
    dragFiles,
    gridRef,
    tileEls,
    handleTilePointerDown,
    toggleSelection,
    selectAll,
    clearSelection,
    removeSelected,
  } = useGridMultiDrag({ files, moveFilesTo, removeFile });
  const {
    criterion: sortCriterion,
    direction: sortDirection,
    onChangeCriterion: handleSortCriterion,
    onToggleDirection: toggleSortDirection,
  } = useFileSort();

  if (!mode) return <Navigate to="/" replace />;
  // PDF → Image 는 파일 첨부 화면에서 바로 이미지로 변환한다 — 변환 설정 화면을 거치지 않는다.
  if (mode === 'pdf-to-image') return <Navigate to="/upload" replace />;
  // Doc Scanner 도 변환 설정 단계가 없다 — 이미지 저장 화면에서 `PDF로 합치기`로만 넘어온다.
  if (mode === 'scan') return <Navigate to="/upload" replace />;
  if (files.length === 0) return <Navigate to="/upload" replace />;

  const isImageMode = mode === 'image-to-pdf';
  const extension = '.pdf';
  const finalBase = finalizeFileNamePart(fileNameInput, defaultBase, extension);
  const outputName = `${finalBase}${extension}`;
  // 텍스트 인식은 Image → PDF 모드의 선택 단계에서만 쓴다.
  const ocrActive = isImageMode && ocrEnabled && ocrPages.length > 0;

  const selectedImageCount = isImageMode
    ? files.filter((file) => selectedSet.has(file.id)).length
    : 0;
  const selectedCorrectedCount = isImageMode
    ? files.filter(
        (file) =>
          selectedSet.has(file.id) &&
          file.originalFile !== undefined &&
          file.file !== file.originalFile,
      ).length
    : 0;
  const canRestoreSelected = isImageMode && selectedCorrectedCount > 0 && !scanQueueRunning && !restoring;
  const restoreDisabledReason = !isImageMode
    ? t('merge.restoreNoOriginalPdf')
    : scanQueueRunning
      ? t('upload.restoreBlockedScan')
      : selectedCorrectedCount === 0
        ? t('upload.restoreBlockedNone')
        : undefined;

  const openEnhanceForTile = (file: WorkflowFile) => {
    if (!isImageMode || file.kind !== 'image') return;
    setEnhanceSource({
      mode: 'replace',
      file: file.originalFile ?? file.file,
      fileId: file.id,
      croppedSource: file.croppedSource === true,
      baseFile: file.baseFile ?? null,
      lastScanOptions: file.lastScanOptions ?? null,
      resultFile: file.file,
    });
  };

  const handleEnhanceSave = async (
    savedFile: File,
    source: EnhanceSource,
    meta?: ScanResultMeta | null,
  ) => {
    if (source.mode === 'replace' && source.fileId) {
      if (meta === undefined) await replaceFile(source.fileId, savedFile);
      else await replaceFile(source.fileId, savedFile, meta);
    }
    setEnhanceSource(null);
  };

  /** 플로팅 선택 바의 `이미지 저장` — 1장이면 즉시 다운로드, 2장 이상이면 ZIP 파일명 모달 → ZIP. */
  const handleSaveSelected = () => {
    const targets = files.filter((file) => file.kind === 'image' && selectedSet.has(file.id));
    if (targets.length === 0) return;
    void saveWorkflowImages(targets);
  };

  /** 플로팅 선택 바의 `보정` — 선택한 이미지를 보정 모달로 연다. */
  const handleEnhanceSelected = () => {
    if (!isImageMode || scanQueueRunning) return;
    const target = files.find(
      (file) => file.kind === 'image' && selectedSet.has(file.id),
    );
    if (!target) return;
    if (selectedImageCount === 1 && target.kind === 'image') {
      openEnhanceForTile(target);
      return;
    }
    // 여러 장 선택 시에는 각 장을 하나씩 보정할 수 있도록 첫 장을 연다(모달은 1장 편집).
    openEnhanceForTile(target);
  };

  /** 플로팅 선택 바의 `원본` — 선택한 보정 이미지를 원본으로 한 번에 되돌린다. */
  const handleRestoreSelected = async () => {
    if (scanQueueRunning || restoring) return;
    const idSet = new Set(selectedRef.current);
    const targets = usePdfWorkflowStore
      .getState()
      .files.filter(
        (file) =>
          idSet.has(file.id) &&
          file.kind === 'image' &&
          file.originalFile !== undefined &&
          file.file !== file.originalFile,
      );
    if (targets.length === 0) return;
    const confirmed = await confirmRestoreOriginals(targets.length);
    if (!confirmed) return;
    setRestoring(true);
    try {
      const ids = targets.map((file) => file.id);
      const restored = await restoreOriginalFiles(ids);
      if (restored > 0) clearScanItems(ids);
    } finally {
      setRestoring(false);
    }
  };

  const handleBuildPdf = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    setProgress(t('merge.building'));
    const started = performance.now();
    try {
      const { buildPdfFromImages, loadOcrFont } = await import('../../utils/pdfEngine');
      const fontBytes = ocrActive ? await loadOcrFont() : undefined;
      const output = await buildPdfFromImages({
        items: files.map((file) => ({ id: file.id, file: file.file })),
        options: pdfOptions,
        ocrPages: ocrActive ? ocrPages : [],
        fontBytes,
      });
      setResult({
        kind: 'pdf',
        mode,
        fileName: outputName,
        blob: output.blob,
        images: [],
        pageCount: output.pageCount,
        totalBytes: output.bytes,
        durationMs: performance.now() - started,
        ocrApplied: ocrActive,
        ocrPages: ocrActive ? ocrPages : [],
      });
      navigate('/complete');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('merge.errorBuild'));
    } finally {
      setRunning(false);
      setProgress('');
    }
  };

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-6 md:pb-16 md:pt-10">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
              {t('merge.title')}
            </h1>
            <span
              data-testid="ocr-status-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm md:px-3 md:py-1.5 md:text-xs"
            >
              {ocrActive ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                  {t('merge.ocrApplied', { 0: ocrPages.length })}
                </>
              ) : (
                <>
                  <ScanLine className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                  {t('merge.ocrSkipped')}
                </>
              )}
            </span>
          </div>
          <p className="mt-1 break-keep text-[13px] text-slate-500 md:text-sm">
            {t('merge.subtitle')}
          </p>
        </div>

        {/* 상단 고정 액션 바 — 이전 · 결과 요약 · 내보내기 버튼이 스크롤 중에도 항상 상단에 남는다 (md 이상) */}
        {/* 모바일에서는 이전/주 액션 버튼을 하단 고정 바로 옮긴다 */}
        <StickyActionBar testId="merge-sticky-bar" className="mt-3 md:mt-5">
          <div className="flex items-center gap-2">
            <span className="hidden shrink-0 md:contents">
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('action.prevStep')}
                data-testid="merge-prev-button"
                className="w-9 shrink-0 p-0"
                disabled={running}
                onClick={() => navigate('/ocr')}
              >
                <ArrowLeft className="h-5 w-5 shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
              </Button>
            </span>
            <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-600 md:text-[13px]">
              {t('merge.summaryCount', { 0: files.length })}
              <span className="hidden text-slate-400 sm:inline"> · {outputName}</span>
            </p>
            <span className="hidden shrink-0 md:contents">
              <Button
                size="sm"
                data-testid="merge-export-button"
                loading={running}
                onClick={() => void handleBuildPdf()}
                icon={<Layers className="h-3.5 w-3.5" aria-hidden />}
                className="shrink-0"
              >
                {running ? t('merge.building') : t('action.merge')}
              </Button>
            </span>
          </div>
        </StickyActionBar>

        {/* 변환 설정 — 페이지 바둑판보다 위에 두어 스크롤 없이 바로 조정한다 */}
        <section
          data-testid="merge-settings-card"
          aria-label={t('merge.settingsAria')}
          className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-5 md:p-5"
        >
          <div className="grid gap-4 md:grid-cols-2 md:gap-5 xl:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
            <div>
              <label
                htmlFor="export-filename"
                className="mb-2 block text-[13px] font-semibold text-slate-700"
              >
                {t('merge.fileName')}
              </label>
              <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/20">
                <input
                  id="export-filename"
                  data-testid="filename-input"
                  type="text"
                  value={fileNameInput}
                  placeholder={defaultBase}
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  onChange={(event) => setFileNameInput(sanitizeFileNamePart(event.target.value))}
                  onBlur={() =>
                    setFileNameInput((value) => finalizeFileNamePart(value, defaultBase, extension))
                  }
                  className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[13px] font-semibold text-slate-800 outline-none placeholder:font-medium placeholder:text-slate-300 md:text-sm"
                />
                <span
                  data-testid="filename-extension"
                  className="flex shrink-0 items-center border-l border-slate-200 bg-slate-50 px-3 text-[13px] font-semibold text-slate-500"
                >
                  {extension}
                </span>
              </div>
              <p className="mt-2 break-keep text-[11px] leading-relaxed text-slate-400">
                {t('merge.fileNameHint')}
              </p>
            </div>
            <SettingBlock label={t('merge.paperSize')}>
              <SegmentedControl
                ariaLabel={t('merge.paperSize')}
                options={paperOptions(t)}
                value={pdfOptions.paper}
                onChange={(paper) => setPdfOptions({ paper })}
              />
            </SettingBlock>
            <SettingBlock
              label={t('merge.orientation')}
              hint={
                pdfOptions.paper === 'original' ? t('merge.orientationHintOriginal') : undefined
              }
            >
              <SegmentedControl
                ariaLabel={t('merge.orientation')}
                options={orientationOptions(t)}
                value={pdfOptions.orientation}
                onChange={(orientation) => setPdfOptions({ orientation })}
                disabled={pdfOptions.paper === 'original'}
              />
            </SettingBlock>
            <SettingBlock label={t('merge.margin')}>
              <SegmentedControl
                ariaLabel={t('merge.margin')}
                options={marginOptions(t)}
                value={pdfOptions.margin}
                onChange={(margin) => setPdfOptions({ margin })}
              />
            </SettingBlock>
          </div>

          {/* 실행 요약 (데스크톱) — 결과 파일 · 저장 이름 · 텍스트 인식 */}
          <div
            data-testid="merge-result-summary"
            className="mt-4 hidden flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-500 md:flex md:text-xs"
          >
            <span>
              {t('merge.summaryFile')}{' '}
              <strong className="font-semibold text-slate-800">
                {t('merge.summaryCount', { 0: files.length })}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span className="min-w-0">
              {t('merge.summarySaveName')}{' '}
              <strong className="break-all font-semibold text-slate-700" title={outputName}>
                {outputName}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {t('merge.summaryOcr')}{' '}
              <strong
                className={ocrActive ? 'font-semibold text-blue-600' : 'font-medium text-slate-500'}
              >
                {ocrActive ? t('merge.applied') : t('merge.skipped')}
              </strong>
            </span>
          </div>
        </section>

        <div className="mt-4 md:mt-5">
          {/* 페이지 순서 바둑판 (변환 설정 화면에서 바로 선택 · 드래그 · 묶음 이동 · 삭제) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-800">{t('merge.pages')}</h2>
                <span
                  data-testid="merge-preview-count"
                  className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-600"
                >
                  {t('merge.pagesTotal', { 0: files.length })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <SortControls
                  criterion={sortCriterion}
                  direction={sortDirection}
                  onChangeCriterion={handleSortCriterion}
                  onToggleDirection={toggleSortDirection}
                />
              </div>
            </div>
            <ImageGrid
              files={files}
              isImageMode={isImageMode}
              gridTestId="merge-preview-grid"
              selectedSet={selectedSet}
              dragSet={dragSet}
              dragState={dragState}
              dragFiles={dragFiles}
              batchItems={NO_BATCH_ITEMS}
              gridRef={gridRef}
              tileEls={tileEls}
              onTilePointerDown={handleTilePointerDown}
              onToggleSelect={toggleSelection}
              onEnhance={openEnhanceForTile}
              onRemove={removeFile}
            />
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-500 md:text-xs">
              <span>
                <strong className="font-semibold text-slate-700">
                  {t('merge.metaImageCount', { 0: files.length })}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <strong className="font-semibold text-slate-700">
                  {t('merge.metaPaper', {
                    0:
                      pdfOptions.paper === 'a4'
                        ? 'A4'
                        : pdfOptions.paper === 'letter'
                          ? 'Letter'
                          : t('merge.paper.original'),
                  })}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                {pdfOptions.paper === 'original'
                  ? t('merge.metaOrientationOriginal')
                  : pdfOptions.orientation === 'portrait'
                    ? t('merge.orientation.portrait')
                    : pdfOptions.orientation === 'landscape'
                      ? t('merge.orientation.landscape')
                      : t('merge.metaOrientationAuto')}
              </span>
              <span className="text-slate-300">|</span>
              <span>
                {t('merge.metaMargin', {
                  0: t(`merge.margin.${pdfOptions.margin}`),
                })}
              </span>
            </div>
            {error && <InlineError message={error} />}
            {running && progress && (
              <div
                role="status"
                data-testid="export-progress"
                className="mt-4 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] font-medium text-blue-700"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                <span className="min-w-0 truncate">{progress}</span>
              </div>
            )}
          </section>

        </div>
      </div>

      {/* 스캔 보정 · 손가락 지우기 모달 (Image → PDF) */}
      {enhanceSource && (
        <ScanEnhanceModal
          source={enhanceSource}
          onClose={() => setEnhanceSource(null)}
          onSave={handleEnhanceSave}
        />
      )}

      {/* 1장 이상 선택 → 2단계와 같은 공용 하단 다크 글래스 플로팅 선택 바 (기본 이전/다음 바 자리를 교체) */}
      {selectedIds.length > 0 ? (
        <FloatingSelectionBar
          selectedCount={selectedIds.length}
          onClose={clearSelection}
          onSelectAll={selectAll}
          actions={[
            ...(isImageMode && selectedImageCount > 0
              ? [
                  {
                    key: 'save',
                    label: t('upload.sel.save'),
                    icon: <Download className="h-3.5 w-3.5 shrink-0" aria-hidden />,
                    testId: 'selection-save',
                    tone: 'success' as const,
                    title: t('upload.sel.saveTitle', { 0: selectedImageCount }),
                    onClick: handleSaveSelected,
                  },
                ]
              : []),
            {
              key: 'enhance',
              label: t('upload.sel.enhance'),
              testId: 'selection-enhance',
              tone: 'primary',
              disabled: scanQueueRunning,
              title: scanQueueRunning
                ? t('upload.sel.enhanceRunning')
                : t('merge.sel.enhancePick'),
              onClick: handleEnhanceSelected,
            },
            {
              key: 'original',
              label: t('upload.sel.original'),
              testId: 'selection-restore-original',
              disabled: !canRestoreSelected,
              title: restoreDisabledReason ?? t('upload.sel.restoreTitle'),
              onClick: () => void handleRestoreSelected(),
            },
            {
              key: 'delete',
              label: t('upload.sel.delete'),
              testId: 'selection-delete',
              tone: 'danger',
              onClick: removeSelected,
            },
          ]}
        />
      ) : (
        <MobileActionBar testId="merge-mobile-bar">
          <Button
            variant="secondary"
            size="lg"
            aria-label={t('action.prevStep')}
            data-testid="merge-prev-button-mobile"
            className="w-12 shrink-0 p-0"
            disabled={running}
            onClick={() => navigate('/ocr')}
          >
            <ArrowLeft className="h-[22px] w-[22px] shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
          </Button>
          <Button
            size="lg"
            data-testid="merge-export-button-mobile"
            loading={running}
            onClick={() => void handleBuildPdf()}
            className="flex-1"
          >
            {running ? t('merge.building') : t('action.merge')}
          </Button>
        </MobileActionBar>
      )}
    </>
  );
}
