import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Download,
  FileText,
  FolderOpen,
  ImageDown,
  Images,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import StickyActionBar from './StickyActionBar';
import ScanCameraModal, { type CapturedScan } from './ScanCameraModal';
import ScanEnhanceModal, { type EnhanceSource } from './ScanEnhanceModal';
import ImageGrid, { ImageDropZone } from './upload/ImageGrid';
import ScanStartPanel from './upload/ScanStartPanel';
import SortControls from './upload/SortControls';
import FloatingSelectionBar from './FloatingSelectionBar';
import PdfToImageSettings, { defaultPdfImageBaseName } from './PdfToImageSettings';
import MobileActionBar from '../ui/MobileActionBar';
import { useGridMultiDrag } from './upload/useGridMultiDrag';
import { useFileSort } from './upload/useFileSort';
import { useClipboardPaste } from './upload/useClipboardPaste';
import {
  usePdfWorkflowStore,
  type ScanResultMeta,
  type WorkflowFile,
} from '../../store/usePdfWorkflowStore';
import { useScanQueueStore } from '../../store/useScanQueueStore';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { confirmBatchEnhance, confirmRestoreOriginals, openScanDefaultsModal } from '../../utils/alerts';
import { cropCameraCaptureToA4 } from '../../utils/cameraScan';
import { finalizeFileNamePart, sanitizeFileNamePart } from '../../utils/format';
import { exportPdfPagesAsImages } from '../../utils/pdfToImageExport';
import { saveWorkflowImages } from '../../utils/imageSave';
import { IMAGE_ACCEPT, IMAGE_AND_PDF_ACCEPT, PDF_ACCEPT } from '../../utils/imageFiles';

export default function UploadStep() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    mode,
    files,
    imageOptions,
    setImageOptions,
    setResult,
    attachFiles,
    removeFile,
    replaceFile,
    restoreOriginalFiles,
    moveFilesTo,
    promoteScanToPdf,
    consumeScanCameraAutoOpen,
  } = usePdfWorkflowStore();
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
  // PDF → Image: 이미지 변환 진행 상황(페이지별 렌더 완료 수) · 오류 · 저장 파일명 입력값
  const [convertRunning, setConvertRunning] = useState(false);
  const [convertProgress, setConvertProgress] = useState<{ done: number; total: number } | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [zipNameInput, setZipNameInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [enhanceSource, setEnhanceSource] = useState<EnhanceSource | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 클립보드 붙여넣기(`Ctrl+V` · `⌘+V`) 핸들러 — 아래 handleIncoming 을 그대로 쓴다. */
  const pasteHandlerRef = useRef<(files: File[]) => void>(() => {});
  // 카메라 모달이 실제로 열려 있는지(비동기 촬영 완료 시점의 경합 판단용 — 동기 ref)
  const cameraOpenRef = useRef(false);
  // 수동 · 자동 촬영을 가리지 않고 카메라가 열려 있는 동안 바둑판에만 추가해 둔 페이지 id 들.
  // 카메라가 열려 있는 동안(150ms 실시간 감지 루프가 같은 메인 스레드 · ORT 런타임을 씀)에는
  // 무거운 일괄 보정을 시작하지 않고, 모달을 닫을 때(완료 · 닫기 · Esc · 파일 선택 전환) 한꺼번에 큐에 넣는다.
  const pendingScanIdsRef = useRef<string[]>([]);
  /** 촬영본 처리(크롭 · 비율 보정 재검출 → 타일 추가)를 촬영 순서대로 하나씩 실행하는 체인 */
  const captureProcessingRef = useRef<Promise<void>>(Promise.resolve());
  // PDF → Image 변환 · 첨부한 스캔 PDF 페이지 불러오기처럼 오래 걸리는 작업 중에는
  // 화면이 꺼지지 않도록 Wake Lock 을 잡아 둔다(미지원 환경은 조용히 무시).
  useWakeLock(busy || convertRunning);
  // 홈 화면에 추가해 앱처럼(standalone) 실행 중일 때만 보여 줄 변환 중 안내 문구
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);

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

  // PC Ctrl+V / ⌘+V 클립보드 이미지 붙여넣기 — 변환 중 · 카메라 · 보정 모달이 열려 있으면 듣지 않는다.
  // Doc Scanner 는 촬영 전용 화면이라 붙여넣기로 파일을 붙이지 않는다.
  useClipboardPaste({
    enabled:
      Boolean(mode) &&
      mode !== 'scan' &&
      !convertRunning &&
      !cameraOpen &&
      !enhanceSource &&
      !busy &&
      !restoring,
    onFiles: (pasted) => pasteHandlerRef.current(pasted),
  });

  // 메인 화면의 `Doc Scanner` 카드로 바로 들어오면 카메라 스캔 모달을 즉시 연다.
  // 예약 플래그는 여기서 1회 소비 → 뒤로가기 · 새로고침 · 재진입 때 다시 열리지 않는다.
  useEffect(() => {
    if (mode !== 'scan') return;
    if (!consumeScanCameraAutoOpen()) return;
    openCamera();
  }, [mode, consumeScanCameraAutoOpen]);

  if (!mode) return <Navigate to="/" replace />;

  const isScanMode = mode === 'scan';
  const isImageMode = mode === 'image-to-pdf' || isScanMode;
  const isPdfToImageMode = mode === 'pdf-to-image';
  // Image → PDF 는 일반 이미지와 스캔 PDF 를 함께 받는다(PDF 는 첨부 즉시 페이지별 이미지로 변환).
  // Doc Scanner 는 이미지 파일만 받는다.
  const accept = isPdfToImageMode ? PDF_ACCEPT : isScanMode ? IMAGE_ACCEPT : IMAGE_AND_PDF_ACCEPT;
  // PDF → Image: 기본 저장 파일명 `{첫 PDF 이름}_images` — 입력칸이 비어 있으면 이 값을 쓴다.
  const defaultZipBase = defaultPdfImageBaseName(files);
  const finalZipBase = finalizeFileNamePart(zipNameInput, defaultZipBase, '.zip');
  const outputZipName = `${finalZipBase}.zip`;
  const convertTotal = convertProgress?.total ?? files.length;
  const convertPercent =
    convertRunning && convertTotal > 0
      ? Math.min(100, Math.round(((convertProgress?.done ?? 0) / convertTotal) * 100))
      : 0;
  const convertButtonLabel =
    convertRunning && convertProgress
      ? t('upload.convertButtonProgress', {
          0: convertProgress.done,
          1: convertProgress.total,
        })
      : t('upload.convertButton');
  // Image → PDF: 첨부한 스캔 PDF 페이지를 이미지로 불러오는 진행률
  const importTotal = importProgress?.total ?? 0;
  const importPercent =
    importTotal > 0
      ? Math.min(100, Math.round(((importProgress?.done ?? 0) / importTotal) * 100))
      : 0;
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
      ? t('upload.restoreBlockedScan')
      : selectedCorrectedCount === 0
        ? t('upload.restoreBlockedNone')
        : undefined;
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

  /** 플로팅 선택 바의 `보정` — 선택한 이미지만 일괄 스캔 보정한다. */
  const handleEnhanceSelected = async () => {
    if (scanQueueRunning) return;
    const ids = selectedRef.current;
    const targets = usePdfWorkflowStore
      .getState()
      .files.filter((file) => file.kind === 'image' && ids.includes(file.id));
    if (targets.length === 0) return;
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
    if (!list || convertRunning) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    setBusy(true);
    setErrors([]);
    // 진행률 분모(페이지 수)는 prepareFiles 가 파일을 살펴본 뒤 onProgress 로 알려 준다.
    // Image → PDF 에서 PDF 가 없으면 total 이 0 이라 진행 배너는 뜨지 않는다.
    setImportProgress({ done: 0, total: 0 });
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

  // 클립보드 붙여넣기 — 드래그 앤 드롭 · 파일 선택과 같은 handleIncoming 경로로 첨부한다.
  pasteHandlerRef.current = (pasted) => {
    if (pasted.length === 0) return;
    if (!isImageMode) {
      const pdfs = pasted.filter(
        (file) => file.type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name),
      );
      if (pdfs.length === 0) {
        setErrors([t('upload.paste.imageNotAllowed')]);
        return;
      }
      void handleIncoming(pdfs);
      return;
    }
    void handleIncoming(pasted);
  };

  // Image → PDF 는 텍스트 인식 단계로 넘어간다. PDF → Image 는 이 화면에서 바로 변환한다(handleConvertNow).
  const goNext = () => navigate('/ocr');

  /** Doc Scanner로 모은 이미지를 그대로 안고 Image → PDF(텍스트 인식/병합)로 이어 간다. */
  const handlePromoteToPdf = () => {
    if (files.length === 0) return;
    promoteScanToPdf();
    navigate('/ocr');
  };

  /** 선택된 이미지 저장 — 1장이면 즉시 다운로드, 2장 이상이면 ZIP 파일명 모달 → ZIP 다운로드. */
  const handleSaveSelected = () => {
    const targets = usePdfWorkflowStore
      .getState()
      .files.filter((file) => file.kind === 'image' && selectedSet.has(file.id));
    if (targets.length === 0) return;
    void saveWorkflowImages(targets);
  };

  /** 전체 이미지 저장 — Doc Scanner 하단 고정 바의 주 얙션. */
  const handleSaveAll = () => {
    const targets = usePdfWorkflowStore.getState().files.filter((file) => file.kind === 'image');
    if (targets.length === 0) return;
    void saveWorkflowImages(targets);
  };

  /** PDF → Image: 파일 첨부 화면에서 곧바로 페이지별 이미지로 변환하고 완료 화면으로 이동한다. */
  const handleConvertNow = async () => {
    if (convertRunning || files.length === 0) return;
    setConvertRunning(true);
    setConvertError(null);
    setConvertProgress({ done: 0, total: files.length });
    try {
      const result = await exportPdfPagesAsImages({
        files,
        format: imageOptions.format,
        scale: imageOptions.scale,
        fileName: outputZipName,
        onProgress: (done, total) => setConvertProgress({ done, total }),
      });
      setResult(result);
      navigate('/complete');
    } catch (caught) {
      setConvertError(
        caught instanceof Error ? caught.message : t('upload.convertError'),
      );
    } finally {
      setConvertRunning(false);
      setConvertProgress(null);
    }
  };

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
    //    `takePhoto()` 사진의 비율 · 방향이 프리뷰와 다를 수 있어 `previewAspect` · `previewGrid` 를 함께 넘긴다
    //    (`cropCameraCaptureToA4` 가 프리뷰에 보인 영역을 촬영본 좌표로 정확히 역매핑하고, 방향이
    //     90° 다르면 프리뷰 그리드로 회전 방향을 확정해 1:1 로 맞춘다).
    const scanFile =
      capture.cornersDetected && capture.corners
        ? ((await cropCameraCaptureToA4(capture.file, capture.corners, {
            previewAspect: capture.previewAspect,
            previewGrid: capture.previewGrid,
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
      <div className="mx-auto w-full max-w-4xl px-4 pb-28 pt-5 md:px-6 md:pb-16 md:pt-10">
        {/* 스텝 제목 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">{isScanMode ? t('upload.scan.title') : t('upload.title')}</h1>
            <p className="mt-1 break-keep text-[13px] text-slate-500 md:text-sm">
              {isScanMode
                ? t('upload.scan.subtitle')
                : isImageMode
                  ? t('upload.subtitle.image')
                  : t('upload.subtitle.pdf')}
            </p>
          </div>
          <button
            type="button"
            disabled={convertRunning}
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isScanMode ? (
              <Camera className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
            ) : isImageMode ? (
              <Images className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            ) : (
              <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden />
            )}
            {isScanMode ? 'Doc Scanner' : isImageMode ? 'Image → PDF' : 'PDF → Image'}
            <span className="text-slate-300">·</span>
            <span className="text-blue-600">{t('upload.changeMode')}</span>
          </button>
        </div>

        {/* 상단 고정 액션 바 — 대량 썸네일 스크롤 중에도 요약 · 기본 액션이 항상 상단에 남는다 */}
        {/* 모바일: 1행 = 첨부 요약 / 2행 = [파일 추가] · [카메라 스캔] · [⚙] — 이전/다음은 하단 고정 바 */}
        {/* md 이상: 1행 = 이전 · 요약 · 기본 액션 · 다음 단계 */}
        <StickyActionBar testId="upload-sticky-bar" className="mt-3 md:mt-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 md:flex-nowrap">
            <span className="hidden shrink-0 md:contents">
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('action.prevStep')}
                data-testid="upload-prev-button"
                className="w-9 shrink-0 p-0"
                disabled={convertRunning}
                onClick={() => navigate('/')}
              >
                <ArrowLeft className="h-5 w-5 shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
              </Button>
            </span>
            <p
              data-testid="upload-summary"
              className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-600 md:text-[13px]"
            >
              {files.length === 0
                ? isScanMode
                  ? t('upload.summaryEmptyScan')
                  : isImageMode
                    ? t('upload.summaryEmptyImage')
                    : t('upload.summaryEmptyPdf')
                : isImageMode
                  ? t('upload.summaryImageCount', { 0: files.length })
                  : t('upload.summaryPageCount', { 0: files.length })}
            </p>
            {files.length > 0 && (
              <div className="flex w-full items-center gap-1.5 md:ml-auto md:w-auto md:gap-2">
                {/* Doc Scanner 는 촬영 전용 — `파일 추가` 없이 `카메라 스캔` + `설정`만 남긴다. */}
                {!isScanMode && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t('upload.addFiles')}
                    title={t('upload.addFiles')}
                    data-testid="upload-add-files"
                    loading={busy}
                    disabled={convertRunning}
                    onClick={() => inputRef.current?.click()}
                    icon={<FolderOpen className="h-3.5 w-3.5" aria-hidden />}
                    className="flex-1 md:flex-none"
                  >
                    {t('upload.addFiles')}
                  </Button>
                )}
                {isImageMode && (
                  <Button
                    variant="accent"
                    size="sm"
                    aria-label={t('upload.camera')}
                    title={t('upload.camera')}
                    data-testid="upload-camera-button"
                    onClick={openCamera}
                    icon={<Camera className="h-3.5 w-3.5" aria-hidden />}
                    className="flex-1 md:flex-none"
                  >
                    {t('upload.camera')}
                  </Button>
                )}
                {isImageMode && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t('upload.scanSettings')}
                    title={t('upload.scanSettings')}
                    data-testid="upload-scan-settings"
                    onClick={() => void handleOpenScanSettings()}
                    className="w-9 shrink-0 p-0"
                  >
                    <Settings className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  </Button>
                )}
              </div>
            )}
            <span className="hidden shrink-0 md:contents">
              {isPdfToImageMode ? (
                <Button
                  size="sm"
                  data-testid="upload-convert-button"
                  loading={convertRunning}
                  disabled={files.length === 0}
                  onClick={() => void handleConvertNow()}
                  icon={<ImageDown className="h-4 w-4 shrink-0" aria-hidden />}
                  className="shrink-0 tabular-nums"
                >
                  {convertButtonLabel}
                </Button>
              ) : isScanMode ? (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="scan-to-pdf-button"
                  disabled={files.length === 0}
                  onClick={handlePromoteToPdf}
                  className="shrink-0"
                >
                  {t('scan.toPdf')}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Button>
              ) : (
                <Button
                  size="sm"
                  data-testid="upload-next-button"
                  disabled={files.length === 0}
                  onClick={goNext}
                  className="shrink-0"
                >
                  {t('action.next')}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </span>
          </div>
        </StickyActionBar>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 md:mt-6 md:p-7">
          {/* Doc Scanner: 파일 첨부·드롭존 없이 카메라 촬영만 안내한다(파일이 생기면 바둑판만). */}
          {isScanMode ? (
            files.length === 0 ? (
              <ScanStartPanel onOpenCamera={openCamera} />
            ) : null
          ) : (
            /* Image → PDF · PDF → Image: 드롭존(파일이 없을 때는 큰 안내, 있을 때는 컴팩트한 추가 바) */
            <ImageDropZone
              isImageMode={isImageMode}
              hasFiles={files.length > 0}
              accept={accept}
              busy={busy || convertRunning}
              inputRef={inputRef}
              onPick={(list) => void handleIncoming(list)}
              onOpenCamera={openCamera}
            />
          )}
          {/* Doc Scanner: 카메라를 쓸 수 없어 `파일에서 선택하기`로 넘어오는 경우에만 쓰는 숨김 입력 */}
          {isScanMode && (
            <input
              ref={inputRef}
              data-testid="file-input"
              type="file"
              accept={accept}
              multiple
              className="hidden"
              onChange={(event) => void handleIncoming(event.target.files)}
            />
          )}

          {/* Image → PDF: 첨부한 스캔 PDF 페이지를 이미지로 불러오는 진행 상태 — 카운터 + 진행 바 */}
          {isImageMode && importProgress && importTotal > 0 && (
            <div
              role="status"
              data-testid="import-progress"
              data-done={importProgress.done}
              data-total={importTotal}
              data-percent={importPercent}
              className="mt-4 overflow-hidden rounded-xl border border-blue-200 bg-blue-50 text-[13px] font-medium text-blue-700"
            >
              <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                <span data-testid="import-progress-label" className="min-w-0 flex-1 truncate tabular-nums">
                  {t('upload.importProgress', {
                    0: importProgress.done,
                    1: importTotal,
                    2: importPercent,
                  })}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={t('upload.importProgressAria')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={importPercent}
                className="h-1.5 w-full bg-blue-100"
              >
                <div
                  data-testid="import-progress-fill"
                  className="h-full rounded-r-full bg-blue-600 transition-[width] duration-200"
                  style={{ width: `${importPercent}%` }}
                />
              </div>
            </div>
          )}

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
                  ? t('upload.pageLoading', { 0: importProgress.done, 1: importProgress.total })
                  : t('upload.pageLoadingShort')}
              </span>
            </div>
          )}

          {/* PDF → Image: 페이지별 이미지 변환 진행 상태 — 카운터 + 진행 바 */}
          {isPdfToImageMode && convertRunning && convertProgress && (
            <div
              role="status"
              data-testid="convert-progress"
              data-done={convertProgress.done}
              data-total={convertProgress.total}
              data-percent={convertPercent}
              className="mt-4 overflow-hidden rounded-xl border border-blue-200 bg-blue-50 text-[13px] font-medium text-blue-700"
            >
              <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                <span data-testid="convert-progress-label" className="min-w-0 flex-1 truncate tabular-nums">
                  {t('upload.convertProgress', {
                    0: convertProgress.done,
                    1: convertProgress.total,
                    2: convertPercent,
                  })}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={t('upload.convertProgressAria')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={convertPercent}
                className="h-1.5 w-full bg-blue-100"
              >
                <div
                  data-testid="convert-progress-fill"
                  className="h-full rounded-r-full bg-blue-600 transition-[width] duration-200"
                  style={{ width: `${convertPercent}%` }}
                />
              </div>
              {isInstalled && (
                <p
                  data-testid="convert-app-only-notice"
                  className="border-t border-blue-100 px-3.5 py-1.5 text-[11px] text-slate-500"
                >
                  {t('upload.appOnlyNotice')}
                </p>
              )}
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
                aria-label={t('upload.errorClose')}
                onClick={() => setErrors([])}
                className="rounded-md p-0.5 text-red-400 hover:bg-red-100 hover:text-red-600"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          {/* PDF → Image 변환 설정 — 페이지 바둑판 바로 위에 붙는 컴팩트 설정 바 */}
          {isPdfToImageMode && files.length > 0 && (
            <PdfToImageSettings
              format={imageOptions.format}
              scale={imageOptions.scale}
              onFormatChange={(format) => setImageOptions({ format })}
              onScaleChange={(scale) => setImageOptions({ scale })}
              fileName={zipNameInput}
              defaultBase={defaultZipBase}
              onFileNameChange={(value) => setZipNameInput(sanitizeFileNamePart(value))}
              onFileNameBlur={() =>
                setZipNameInput((value) => finalizeFileNamePart(value, defaultZipBase, '.zip'))
              }
              disabled={convertRunning}
            />
          )}

          {/* PDF → Image 변환 오류 */}
          {convertError && (
            <div
              role="alert"
              data-testid="convert-error"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p className="min-w-0 flex-1 break-words">{convertError}</p>
              <button
                type="button"
                aria-label={t('upload.errorClose')}
                onClick={() => setConvertError(null)}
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
                  {isImageMode ? t('upload.listImages') : t('upload.listPages')}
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
                </div>
              </div>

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

      {/* 1장 이상 선택 → 하단 다크 글래스 플로팅 선택 바 (기본 이전/다음 바 자리를 교체) */}
      {selectedIds.length > 0 ? (
        <FloatingSelectionBar
          selectedCount={selectedIds.length}
          onClose={clearSelection}
          onSelectAll={selectAll}
          actions={[
            ...(isImageMode
              ? [
                  {
                    key: 'save',
                    label: t('upload.sel.save'),
                    icon: <Download className="h-3.5 w-3.5 shrink-0" aria-hidden />,
                    testId: 'selection-save',
                    tone: 'success' as const,
                    disabled: selectedImageCount === 0,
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
              disabled: scanQueueRunning || selectedImageCount === 0,
              title:
                selectedImageCount === 0
                  ? t('upload.sel.enhancePick')
                  : scanQueueRunning
                    ? t('upload.sel.enhanceRunning')
                    : t('upload.sel.enhanceCount', { 0: selectedImageCount }),
              onClick: () => void handleEnhanceSelected(),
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
              disabled: convertRunning,
              title: convertRunning ? t('upload.sel.deleteConverting') : undefined,
              onClick: removeSelected,
            },
          ]}
        />
      ) : (
        <MobileActionBar testId="upload-mobile-bar">
          <Button
            variant="secondary"
            size="lg"
            aria-label={t('action.prevStep')}
            data-testid="upload-prev-button-mobile"
            className="w-12 shrink-0 p-0"
            disabled={convertRunning}
            onClick={() => navigate('/')}
          >
            <ArrowLeft className="h-[22px] w-[22px] shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
          </Button>
          {isScanMode ? (
            <>
              <Button
                size="lg"
                data-testid="upload-save-button-mobile"
                disabled={files.length === 0}
                onClick={handleSaveAll}
                icon={<Download className="h-5 w-5 shrink-0" aria-hidden />}
                className="min-w-0 flex-1"
              >
                {t('upload.sel.save')}
              </Button>
              <Button
                variant="outline"
                size="lg"
                data-testid="scan-to-pdf-button-mobile"
                disabled={files.length === 0}
                onClick={handlePromoteToPdf}
                className="shrink-0 px-3 text-[13px]"
              >
                {t('scan.toPdf')}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Button>
            </>
          ) : isPdfToImageMode ? (
            <Button
              size="lg"
              data-testid="upload-convert-button-mobile"
              loading={convertRunning}
              disabled={files.length === 0}
              onClick={() => void handleConvertNow()}
              icon={<ImageDown className="h-5 w-5 shrink-0" aria-hidden />}
              className="min-w-0 flex-1 tabular-nums"
            >
              {convertButtonLabel}
            </Button>
          ) : (
            <Button
              size="lg"
              data-testid="upload-next-button-mobile"
              disabled={files.length === 0}
              onClick={goNext}
              className="flex-1"
            >
              {t('action.next')}
              <ArrowRight className="h-5 w-5" aria-hidden />
            </Button>
          )}
        </MobileActionBar>
      )}
    </>
  );
}
