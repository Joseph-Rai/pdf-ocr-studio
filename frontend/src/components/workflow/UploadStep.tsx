import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  FileText,
  FolderOpen,
  Images,
  Loader2,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import StickyActionBar from './StickyActionBar';
import ScanCameraModal, { type CapturedScan } from './ScanCameraModal';
import ScanEnhanceModal, { type EnhanceSource } from './ScanEnhanceModal';
import ImageGrid, { ImageDropZone } from './upload/ImageGrid';
import SortControls from './upload/SortControls';
import ClearAllButton from './upload/ClearAllButton';
import SelectionToolbar from './upload/SelectionToolbar';
import { useGridMultiDrag } from './upload/useGridMultiDrag';
import { useFileSort } from './upload/useFileSort';
import {
  usePdfWorkflowStore,
  type ScanResultMeta,
  type WorkflowFile,
} from '../../store/usePdfWorkflowStore';
import { useScanQueueStore } from '../../store/useScanQueueStore';
import { ko } from '../../i18n/ko';
import { confirmBatchEnhance, confirmRestoreOriginals, openScanDefaultsModal } from '../../utils/alerts';
import { cropCameraCaptureToA4 } from '../../utils/cameraScan';
import { IMAGE_ACCEPT, PDF_ACCEPT } from '../../utils/imageFiles';

export default function UploadStep() {
  const navigate = useNavigate();
  const { mode, files, attachFiles, removeFile, replaceFile, restoreOriginalFiles, moveFilesTo, clearFiles } =
    usePdfWorkflowStore();
  const enqueueBatch = useScanQueueStore((state) => state.enqueueBatch);
  const scanQueueItems = useScanQueueStore((state) => state.itemsById);
  const scanQueueRunning = useScanQueueStore((state) => state.isRunning);
  const defaultOptions = useScanQueueStore((state) => state.defaultOptions);
  const setDefaultOptions = useScanQueueStore((state) => state.setDefaultOptions);
  const clearScanItems = useScanQueueStore((state) => state.clearItems);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [enhanceSource, setEnhanceSource] = useState<EnhanceSource | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // 카메라 모달이 실제로 열려 있는지(비동기 촬영 완료 시점의 경합 판단용 — 동기 ref)
  const cameraOpenRef = useRef(false);
  // 수동 · 자동 촬영을 가리지 않고 카메라가 열려 있는 동안 바둑판에만 추가해 둔 페이지 id 들.
  // 카메라가 열려 있는 동안(150ms 실시간 감지 루프가 같은 메인 스레드 · ORT 런타임을 씀)에는
  // 무거운 일괄 보정을 시작하지 않고, 모달을 닫을 때(완료 · 닫기 · Esc · 파일 선택 전환) 한꺼번에 큐에 넣는다.
  const pendingScanIdsRef = useRef<string[]>([]);
  /** 촬영본 처리(크롭 · 비율 보정 재검출 → 타일 추가)를 촬영 순서대로 하나씩 실행하는 체인 */
  const captureProcessingRef = useRef<Promise<void>>(Promise.resolve());

  const openCamera = () => {
    cameraOpenRef.current = true;
    setCameraOpen(true);
  };

  const closeCamera = () => {
    cameraOpenRef.current = false;
    setCameraOpen(false);
  };

  /** 바둑판 순서대로 대상 파일을 모아 일괄 보정 큐에 넣는다. */
  const enqueueByGridOrder = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = usePdfWorkflowStore
      .getState()
      .files.filter((file) => idSet.has(file.id) && file.kind === 'image');
    if (targets.length > 0) {
      enqueueBatch(targets, useScanQueueStore.getState().defaultOptions);
    }
  };

  /** 카메라로 촬영해 모아 둔 페이지를 지금 한꺼번에 일괄 보정 큐에 넣는다. */
  const flushPendingScanCaptures = () => {
    const ids = pendingScanIdsRef.current;
    pendingScanIdsRef.current = [];
    enqueueByGridOrder(ids);
  };

  const handleCameraClose = () => {
    closeCamera();
    flushPendingScanCaptures();
  };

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
  const {
    criterion: sortCriterion,
    direction: sortDirection,
    onChangeCriterion: handleSortCriterion,
    onToggleDirection: toggleSortDirection,
  } = useFileSort();

  if (!mode) return <Navigate to="/" replace />;

  const isImageMode = mode === 'image-to-pdf';
  const accept = isImageMode ? IMAGE_ACCEPT : PDF_ACCEPT;
  const imageFiles = isImageMode ? files.filter((file) => file.kind === 'image') : [];
  const selectedImageCount = imageFiles.filter((file) => selectedSet.has(file.id)).length;
  // 선택한 이미지 중 보정본이 있는 장 — `원본 되돌리기` 가능 여부와 안내 문구에 쓴다.
  const selectedCorrectedCount = imageFiles.filter(
    (file) => selectedSet.has(file.id) && file.originalFile !== undefined && file.file !== file.originalFile,
  ).length;
  const canRestoreSelected =
    isImageMode && selectedCorrectedCount > 0 && !scanQueueRunning && !restoring;
  const restoreDisabledReason = !isImageMode
    ? undefined
    : scanQueueRunning
      ? '스캔 보정이 진행 중일 때는 되돌릴 수 없습니다'
      : selectedCorrectedCount === 0
        ? '선택한 이미지 중 보정된 장이 없습니다'
        : undefined;
  const batchTargetCount =
    selectedImageCount > 0 ? `선택 ${selectedImageCount}장` : `전체 ${imageFiles.length}장`;
  const batchTargetLabel = `${batchTargetCount} 보정`;

  const handleOpenScanSettings = async () => {
    const choice = await openScanDefaultsModal(defaultOptions);
    if (!choice) return;
    setDefaultOptions({
      usePerspective: choice.usePerspective,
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
      usePerspective: choice.usePerspective,
      useUvdoc: choice.useUvdoc,
      removeFinger: choice.removeFinger,
      removeShadow: choice.removeShadow,
      filter: choice.filter,
    });
  };

  /** 선택 툴바의 일괄 `원본 되돌리기` — 선택한 보정 이미지를 originalFile 로 한 번에 복원한다. */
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
  // 수동 · 자동 촬영 모두 카메라를 열어 둔 채 연속으로 이어서 촬영한다.
  // · 촬영 순간: 가이드가 문서 테두리를 잡았으면(`cornersDetected && corners`) 그 모서리로 바로
  //   초고속 4점 원근 크롭(A4 컬러 스캔본 · Canvas 연산만, ORT 추론 0회)을 만들어 이 타일의 기본 원본
  //   (`originalFile`)으로 둔다 — 타일이 처음부터 사각 스캔본이고, `원본 되돌리기`로도
  //   책상까지 나온 전체 촬영 프레임이 아니라 사각 컬러 스캔본으로 복원된다.
  //   (테두리를 못 잡은 촬영`cornersDetected=false`만 전체 프레임을 그대로 쓴다)
  // · 카메라가 열려 있는 동안에는 UVDoc · 배경 나눗셈 · DocAligner 재추론 같은 무거운 일괄 보정을
  //   시작하지 않고(프리뷰 멈춤 0) 촬영본을 바둑판에만 추가해 두었다가, 모달을 닫을 때(완료 · 닫기 · Esc ·
  //   파일 선택 전환) 한꺼번에 설정된 기본값으로 일괄 보정한다.
  const processCameraCapture = async (capture: CapturedScan) => {
    // ① 촬영 순간 사각 스캔 크롭 — 이미 문서 테두리(가이드)를 따라 스캔된 기본본으로 고정한다.
    //    `takePhoto()` 사진의 비율 · 방향이 프리뷰와 다를 수 있어 `previewAspect` 를 함께 넘긴다
    //    (`cropCameraCaptureToA4` 가 촬영본에서 모서리를 다시 검출 · 비율 보정해 1:1 로 맞춘다).
    const scanFile =
      capture.cornersDetected && capture.corners
        ? ((await cropCameraCaptureToA4(capture.file, capture.corners, {
            previewAspect: capture.previewAspect,
          })) ?? capture.file)
        : capture.file;
    const beforeIds = new Set(usePdfWorkflowStore.getState().files.map((file) => file.id));
    const { errors: nextErrors } = await attachFiles([scanFile]);
    if (nextErrors.length > 0) setErrors(nextErrors);
    const added = usePdfWorkflowStore
      .getState()
      .files.filter((file) => !beforeIds.has(file.id) && file.kind === 'image');
    if (added.length === 0) return;
    // 크롭이 성공했으면 이 타일의 기본본은 '사각 스캔본' — 일괄/개별 보정이 다시 자르지 않는다.
    if (scanFile !== capture.file) {
      for (const file of added) usePdfWorkflowStore.getState().markCroppedSource(file.id);
    }
    const addedIds = added.map((file) => file.id);
    if (cameraOpenRef.current) {
      // 카메라가 아직 열려 있으면 큐를 시작하지 않고 모달을 닫을 때까지 모아 둔다(수동 · 자동 공통).
      pendingScanIdsRef.current = [...pendingScanIdsRef.current, ...addedIds];
      return;
    }
    // 모달이 이미 닫힌 경우 → 모아 둔 페이지와 함께 즉시 일괄 보정
    const pendingIds = pendingScanIdsRef.current;
    pendingScanIdsRef.current = [];
    enqueueByGridOrder([...pendingIds, ...addedIds]);
  };

  /** 촬영 → 크롭(비율 보정 재검출 포함) → 타일 추가를 촬영 순서대로 하나씩 처리한다 */
  const handleCameraCaptured = (capture: CapturedScan): Promise<void> => {
    const next = captureProcessingRef.current
      .catch(() => undefined)
      .then(() => processCameraCapture(capture));
    captureProcessingRef.current = next;
    return next;
  };

  const handleCameraPickFile = () => {
    closeCamera();
    flushPendingScanCaptures();
    window.setTimeout(() => inputRef.current?.click(), 0);
  };

  const openEnhanceForTile = (file: WorkflowFile) => {
    if (!isImageMode || file.kind !== 'image') return;
    // 2층 구조: 입력 소스는 항상 **최초 컬러 원본**(originalFile, 카메라 촬영본은 사각 스캔본).
    // 1층 baseFile(기울기 · 곡면 · 손가락 보정된 필터·그림자 전 컬러본)이 있으면 모달이 그 캔버스 +
    // lastScanOptions 로 즉시 열려 초기 화면이 타일 file(돋보기)과 일치하고, 필터만 바꾸면 재추론 0회다.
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
      // null 은 '1층 캐시(baseFile · 스냅샷) 초기화' 라는 뜻이므로 그대로 넘긴다(undefined 와 구분).
      if (meta === undefined) await replaceFile(source.fileId, savedFile);
      else await replaceFile(source.fileId, savedFile, meta);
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
                    onClick={openCamera}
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
            onOpenCamera={openCamera}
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
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  {isImageMode ? '첨부된 이미지' : '변환할 페이지'}
                  <span
                    data-testid="tile-count"
                    className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-600"
                  >
                    {files.length}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <SortControls
                    criterion={sortCriterion}
                    direction={sortDirection}
                    onChangeCriterion={handleSortCriterion}
                    onToggleDirection={toggleSortDirection}
                  />
                  <ClearAllButton onClick={handleClearAll} />
                </div>
              </div>

              {/* 선택 모드 툴바 */}
              {selecting && (
                <SelectionToolbar
                  selectedCount={selectedIds.length}
                  canMoveBack={canMoveBack}
                  canMoveForward={canMoveForward}
                  onSelectAll={selectAll}
                  onMoveSelection={moveSelection}
                  onRemoveSelected={removeSelected}
                  onClearSelection={clearSelection}
                  showRestoreOriginal={isImageMode}
                  canRestoreOriginal={canRestoreSelected}
                  restoreDisabledReason={restoreDisabledReason}
                  onRestoreSelected={() => void handleRestoreSelected()}
                />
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
          onClose={handleCameraClose}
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
