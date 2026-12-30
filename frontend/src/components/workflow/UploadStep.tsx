import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  Images,
  Loader2,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import StickyActionBar from './StickyActionBar';
import ScanCameraModal, { type CapturedScan } from './ScanCameraModal';
import ScanEnhanceModal, { type EnhanceSource } from './ScanEnhanceModal';
import ImageGrid, { ImageDropZone } from './upload/ImageGrid';
import { useGridMultiDrag } from './upload/useGridMultiDrag';
import { usePdfWorkflowStore, type WorkflowFile } from '../../store/usePdfWorkflowStore';
import { useScanQueueStore } from '../../store/useScanQueueStore';
import { ko } from '../../i18n/ko';
import { confirmBatchEnhance, openScanDefaultsModal } from '../../utils/alerts';
import { IMAGE_ACCEPT, PDF_ACCEPT } from '../../utils/imageFiles';

const TOOL_BUTTON =
  'inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700';

export default function UploadStep() {
  const navigate = useNavigate();
  const { mode, files, attachFiles, removeFile, replaceFile, moveFilesTo, clearFiles } =
    usePdfWorkflowStore();
  const enqueueBatch = useScanQueueStore((state) => state.enqueueBatch);
  const scanQueueItems = useScanQueueStore((state) => state.itemsById);
  const scanQueueRunning = useScanQueueStore((state) => state.isRunning);
  const defaultOptions = useScanQueueStore((state) => state.defaultOptions);
  const setDefaultOptions = useScanQueueStore((state) => state.setDefaultOptions);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [enhanceSource, setEnhanceSource] = useState<EnhanceSource | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    selecting,
    selectedIds,
    selectedSet,
    selectedRef,
    dragState,
    dragSet,
    dragFiles,
    gridRef,
    tileEls,
    canMoveBack,
    canMoveForward,
    handleTilePointerDown,
    toggleSelection,
    selectAll,
    clearSelection,
    removeSelected,
    moveSelection,
    resetSelection,
  } = useGridMultiDrag({ files, moveFilesTo, removeFile });

  if (!mode) return <Navigate to="/" replace />;

  const isImageMode = mode === 'image-to-pdf';
  const accept = isImageMode ? IMAGE_ACCEPT : PDF_ACCEPT;
  const imageFiles = isImageMode ? files.filter((file) => file.kind === 'image') : [];
  const selectedImageCount = imageFiles.filter((file) => selectedSet.has(file.id)).length;
  const batchTargetCount =
    selectedImageCount > 0 ? `선택 ${selectedImageCount}장` : `전체 ${imageFiles.length}장`;
  const batchTargetLabel = `${batchTargetCount} 보정`;

  const handleOpenScanSettings = async () => {
    const choice = await openScanDefaultsModal(defaultOptions);
    if (!choice) return;
    setDefaultOptions({
      useUvdoc: choice.useUvdoc,
      removeFinger: choice.removeFinger,
      removeShadow: choice.removeShadow,
      filter: choice.filter,
    });
  };

  const handleBatchEnhance = async () => {
    if (scanQueueRunning) return;
    const images = files.filter((file) => file.kind === 'image');
    if (images.length === 0) return;
    const selected = images.filter((file) => selectedRef.current.includes(file.id));
    const targets = selected.length > 0 ? selected : images;
    const choice = await confirmBatchEnhance(targets.length, defaultOptions);
    if (!choice) return;
    enqueueBatch(targets, {
      useUvdoc: choice.useUvdoc,
      removeFinger: choice.removeFinger,
      removeShadow: choice.removeShadow,
      filter: choice.filter,
    });
  };

  const handleIncoming = async (list: FileList | File[] | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    setBusy(true);
    setErrors([]);
    setImportProgress(mode === 'pdf-to-image' ? { done: 0, total: 0 } : null);
    try {
      const { errors: nextErrors } = await attachFiles(incoming, (done, total) => {
        setImportProgress({ done, total });
      });
      setErrors(nextErrors);
    } finally {
      setBusy(false);
      setImportProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleClearAll = () => {
    resetSelection();
    clearFiles();
  };

  // PDF → Image 는 텍스트 인식 단계 없이 변환 설정으로 바로 넘어간다.
  const goNext = () => navigate(mode === 'pdf-to-image' ? '/merge' : '/ocr');

  // 카메라 촬영 → 바둑판에 바로 추가하고, `⚙ 스캔 설정`의 기본값으로 자동 순차 보정을 시작한다.
  // (파일 첨부(`handleIncoming`)는 보정 없이 원본 그대로 추가된다.)
  const handleCameraCaptured = async (capture: CapturedScan) => {
    setCameraOpen(false);
    const beforeIds = new Set(usePdfWorkflowStore.getState().files.map((file) => file.id));
    const { errors: nextErrors } = await attachFiles([capture.file]);
    if (nextErrors.length > 0) setErrors(nextErrors);
    const added = usePdfWorkflowStore
      .getState()
      .files.filter((file) => !beforeIds.has(file.id) && file.kind === 'image');
    if (added.length > 0) {
      enqueueBatch(added, useScanQueueStore.getState().defaultOptions);
    }
  };

  const handleCameraPickFile = () => {
    setCameraOpen(false);
    window.setTimeout(() => inputRef.current?.click(), 0);
  };

  const openEnhanceForTile = (file: WorkflowFile) => {
    if (!isImageMode || file.kind !== 'image') return;
    setEnhanceSource({ mode: 'replace', file: file.file, fileId: file.id });
  };

  const handleEnhanceSave = async (savedFile: File, source: EnhanceSource) => {
    if (source.mode === 'replace' && source.fileId) {
      await replaceFile(source.fileId, savedFile);
    } else {
      const { errors: nextErrors } = await attachFiles([savedFile]);
      if (nextErrors.length > 0) setErrors(nextErrors);
    }
    setEnhanceSource(null);
  };

  return (
    <>
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6 md:pb-16 md:pt-10">
        {/* 스텝 제목 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">파일 첨부</h1>
            <p className="mt-1 break-keep text-[13px] text-slate-500 md:text-sm">
              {isImageMode
                ? 'PDF로 합칠 이미지를 불러오세요. 순서는 아래에서 바꿀 수 있습니다.'
                : '이미지로 변환할 PDF 파일을 불러오세요. 페이지별로 이미지가 만들어집니다.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            {isImageMode ? (
              <Images className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            ) : (
              <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            )}
            {ko.mode[mode]}
            <span className="text-slate-300">·</span>
            <span className="text-blue-600">변경</span>
          </button>
        </div>

        {/* 상단 고정 액션 바 — 대량 썸네일 스크롤 중에도 이전 · 액션 · 다음 단계가 항상 상단에 남는다 */}
        {/* 모바일(390px): 1행 = 이전 · 첨부 요약 · 다음 단계 / 2행 = 카메라 스캔 · 파일 추가 · 스캔 설정 (3행 = 보정하기) */}
        {/* sm 이상: 1행에 이전 · 요약 · 카메라 스캔 · 파일 추가 · 스캔 설정 · 다음 단계, 2행에 보정하기 */}
        <StickyActionBar testId="upload-sticky-bar" className="mt-3 md:mt-5">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 sm:flex sm:items-center sm:gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-label="이전"
              data-testid="upload-prev-button"
              className="col-start-1 row-start-1 w-9 shrink-0 px-0"
              onClick={() => navigate('/')}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </Button>
            <p
              data-testid="upload-summary"
              className="col-start-2 row-start-1 min-w-0 truncate text-[12px] font-semibold text-slate-600 sm:flex-1 md:text-[13px]"
            >
              {files.length === 0
                ? isImageMode
                  ? '이미지를 첨부해 주세요'
                  : 'PDF를 첨부해 주세요'
                : `${isImageMode ? '이미지' : '페이지'} ${files.length}장 첨부됨${selecting ? ` · ${selectedIds.length}개 선택됨` : ''}`}
            </p>
            {(isImageMode || files.length > 0) && (
              <div className="col-span-3 col-start-1 row-start-2 flex items-center gap-2 sm:contents">
                {isImageMode && files.length > 0 && (
                  <Button
                    variant="dark"
                    size="sm"
                    aria-label="카메라 스캔"
                    title="카메라 스캔"
                    data-testid="upload-camera-button"
                    onClick={() => setCameraOpen(true)}
                    icon={<Camera className="h-3.5 w-3.5" aria-hidden />}
                    className="flex-1 sm:flex-none"
                  >
                    카메라 스캔
                  </Button>
                )}
                {files.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="파일 추가"
                    title="파일 추가"
                    data-testid="upload-add-files"
                    loading={busy}
                    onClick={() => inputRef.current?.click()}
                    icon={<FolderOpen className="h-3.5 w-3.5" aria-hidden />}
                    className="flex-1 sm:flex-none"
                  >
                    파일 추가
                  </Button>
                )}
                {isImageMode && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="스캔 설정"
                    title="스캔 설정"
                    data-testid="upload-scan-settings"
                    onClick={() => void handleOpenScanSettings()}
                    icon={<Settings className="h-3.5 w-3.5" aria-hidden />}
                    className="shrink-0"
                  >
                    스캔 설정
                  </Button>
                )}
              </div>
            )}
            <Button
              size="sm"
              data-testid="upload-next-button"
              disabled={files.length === 0}
              onClick={goNext}
              className="col-start-3 row-start-1 shrink-0"
            >
              다음 단계
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
          {isImageMode && imageFiles.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                variant="accent"
                size="sm"
                data-testid="upload-batch-enhance"
                aria-label={batchTargetLabel}
                title={batchTargetLabel}
                disabled={scanQueueRunning}
                loading={scanQueueRunning}
                onClick={() => void handleBatchEnhance()}
                icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
                className="w-full sm:w-auto"
              >
                <span>보정하기</span>
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10.5px] font-bold">
                  {batchTargetCount}
                </span>
              </Button>
              <span className="hidden min-w-0 flex-1 truncate text-[11px] text-slate-500 lg:inline">
                기본 설정으로 바로 보정 · 한 장씩 순차 처리
              </span>
            </div>
          )}
        </StickyActionBar>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 md:mt-6 md:p-7">
          {/* 드롭존: 파일이 없을 때는 큰 안내, 있을 때는 컴팩트한 추가 바 */}
          <ImageDropZone
            isImageMode={isImageMode}
            hasFiles={files.length > 0}
            accept={accept}
            busy={busy}
            inputRef={inputRef}
            onPick={(list) => void handleIncoming(list)}
            onOpenCamera={() => setCameraOpen(true)}
          />

          {/* PDF 페이지 썸네일 렌더링 진행 상태 */}
          {mode === 'pdf-to-image' && busy && (
            <div
              role="status"
              data-testid="import-progress"
              className="mt-4 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] font-medium text-blue-700"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              <span className="min-w-0 truncate">
                {importProgress && importProgress.total > 0
                  ? `페이지 불러오는 중… ${importProgress.done} / ${importProgress.total}`
                  : '페이지 불러오는 중…'}
              </span>
            </div>
          )}

          {/* 오류 안내 */}
          {errors.length > 0 && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1 space-y-0.5">
                {errors.map((message) => (
                  <p key={message} className="break-words">
                    {message}
                  </p>
                ))}
              </div>
              <button
                type="button"
                aria-label="오류 닫기"
                onClick={() => setErrors([])}
                className="rounded-md p-0.5 text-red-400 hover:bg-red-100 hover:text-red-600"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          {/* 첨부된 파일 목록 */}
          {files.length > 0 && (
            <div className="mt-5 md:mt-7">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  {isImageMode ? '첨부된 이미지' : '변환할 페이지'}
                  <span
                    data-testid="tile-count"
                    className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-600"
                  >
                    {files.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-medium text-slate-500 transition-colors hover:text-red-600"
                >
                  전체 삭제
                </button>
              </div>

              {/* 선택 모드 툴바 */}
              {selecting && (
                <div
                  data-testid="selection-toolbar"
                  className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-2"
                >
                  <span className="mr-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold text-blue-700">
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden />
                    {selectedIds.length}개 선택됨
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={selectAll} className={TOOL_BUTTON}>
                      전체 선택
                    </button>
                    <IconButton
                      label="선택 항목 앞으로 이동"
                      size="sm"
                      disabled={!canMoveBack}
                      onClick={() => moveSelection(-1)}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden />
                    </IconButton>
                    <IconButton
                      label="선택 항목 뒤로 이동"
                      size="sm"
                      disabled={!canMoveForward}
                      onClick={() => moveSelection(1)}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    </IconButton>
                    <button
                      type="button"
                      onClick={removeSelected}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-red-600 transition-colors hover:border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      선택 삭제
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 text-[11.5px] font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                    >
                      완료
                    </button>
                  </div>
                </div>
              )}

              <ImageGrid
                files={files}
                isImageMode={isImageMode}
                selectedSet={selectedSet}
                dragSet={dragSet}
                dragState={dragState}
                dragFiles={dragFiles}
                batchItems={scanQueueItems}
                gridRef={gridRef}
                tileEls={tileEls}
                onTilePointerDown={handleTilePointerDown}
                onToggleSelect={toggleSelection}
                onEnhance={openEnhanceForTile}
                onRemove={removeFile}
              />
            </div>
          )}
        </div>
      </div>

      {/* 실시간 가이드 카메라 모달 (Image → PDF 전용) */}
      {cameraOpen && isImageMode && (
        <ScanCameraModal
          onClose={() => setCameraOpen(false)}
          onCaptured={handleCameraCaptured}
          onPickFile={handleCameraPickFile}
        />
      )}

      {/* 스캔 보정 · 손가락 지우기 모달 */}
      {enhanceSource && (
        <ScanEnhanceModal
          source={enhanceSource}
          onClose={() => setEnhanceSource(null)}
          onSave={handleEnhanceSave}
        />
      )}
    </>
  );
}
