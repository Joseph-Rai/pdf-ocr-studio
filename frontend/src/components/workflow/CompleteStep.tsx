import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileCheck2,
  FileText,
  HardDrive,
  Loader2,
  RotateCcw,
  ScanLine,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import MobileActionBar from '../ui/MobileActionBar';
import PdfPreview from './PdfPreview';
import FloatingSelectionBar from './FloatingSelectionBar';
import { GoogleDriveLogo } from './ocr/GoogleKeySync';
import { usePdfWorkflowStore, type GeneratedImage } from '../../store/usePdfWorkflowStore';
import { useGoogleAuthStore } from '../../store/useGoogleAuthStore';
import { usePwaInstallStore } from '../../store/usePwaInstallStore';
import { cn } from '../../utils/cn';
import { trackEvent } from '../../utils/analytics';
import { promptZipFileName } from '../../utils/alerts';
import { downloadBlob } from '../../utils/download';
import { buildCombinedOcrText, downloadTextFile, ocrTxtFileName } from '../../utils/ocrTextFile';
import { GoogleDriveError, preloadGisScript } from '../../utils/googleDrive';
import { baseName, formatBytes, formatDuration, middleTruncate } from '../../utils/format';
import { useDownloadFeedback, type DownloadFeedbackState } from '../../hooks/useDownloadFeedback';

function SummaryRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 text-slate-400">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-medium text-slate-400">{label}</dt>
        <dd className="mt-0.5 text-[13px] font-semibold text-slate-800">{children}</dd>
      </div>
    </div>
  );
}

/** 다운로드 버튼 라벨 — `downloading` 이면 `준비 중…`, `done` 이면 `완료` */
function downloadLabel(state: DownloadFeedbackState, idleLabel: string): string {
  if (state === 'downloading') return i18n.t('complete.preparing');
  if (state === 'done') return i18n.t('action.done');
  return idleLabel;
}

/** `완료` 상태 공통 스타일 — `Drive 저장` 완료 버튼과 같은 에메랄드 톤 */
const DOWNLOAD_DONE_CLASS =
  'border border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm shadow-emerald-200/60 hover:border-emerald-300 hover:bg-emerald-50 active:border-emerald-300 active:bg-emerald-50 duration-0';

/** 이미지 타일 1장 아래의 개별 다운로드 버튼 — 클릭 시 스피너 → 체크(✓) → 2초 뒤 원래 아이콘으로 돌아간다. */
function ImageDownloadButton({ image, onDownloaded }: { image: GeneratedImage; onDownloaded: () => void }) {
  const { t } = useTranslation();
  const { state, run } = useDownloadFeedback();
  return (
    <IconButton
      label={
        state === 'done'
          ? t('complete.imageDownloadDone', { 0: image.name })
          : t('complete.imageDownload', { 0: image.name })
      }
      size="sm"
      tone={state === 'done' ? 'success' : 'primary'}
      data-testid="done-image-download"
      data-download-state={state}
      aria-busy={state === 'downloading'}
      disabled={state === 'downloading'}
      onClick={() =>
        void run(() => {
          downloadBlob(image.blob, image.name);
          onDownloaded();
        })
      }
    >
      {state === 'downloading' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : state === 'done' ? (
        <Check className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden />
      ) : (
        <Download className="h-3.5 w-3.5" aria-hidden />
      )}
    </IconButton>
  );
}

export default function CompleteStep() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { result, reset } = usePdfWorkflowStore();
  const isInstalled = usePwaInstallStore((state) => state.isInstalled);
  const openInstallGuide = usePwaInstallStore((state) => state.openGuide);
  const isGoogleConfigured = useGoogleAuthStore((state) => state.isConfigured);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [ocrOpen, setOcrOpen] = useState(false);
  const [driveStatus, setDriveStatus] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [driveLink, setDriveLink] = useState<string | null>(null);
  const [driveMessage, setDriveMessage] = useState<string | null>(null);
  /** 결과를 한 번이라도 저장(다운로드 또는 Drive 저장 성공)했는지 — 이때만 `새로운 작업 시작하기`를 보여 준다. */
  const [hasSaved, setHasSaved] = useState(false);
  /** PDF → Image 결과 화면의 다운로드 피드백 — 데스크톱/모바일 기본 다운로드 버튼이 같은 상태를 공유한다. */
  const mainDownload = useDownloadFeedback();
  /** 선택 플로팅 바의 `선택한 N장 다운로드 (ZIP)` 버튼 피드백 */
  const selectionDownload = useDownloadFeedback();

  // `Drive 저장` 을 누르기 전에 GIS 스크립트를 미리 불러 둔다 → 클릭 순간 팝업이 바로 열린다.
  useEffect(() => {
    if (isGoogleConfigured) preloadGisScript();
  }, [isGoogleConfigured]);

  useEffect(() => {
    setSelectedIds(new Set());
    setOcrOpen(false);
    setDriveStatus('idle');
    setDriveLink(null);
    setDriveMessage(null);
    setHasSaved(false);
    mainDownload.reset();
    selectionDownload.reset();
  }, [result]);

  const imageList = useMemo(() => result?.images ?? [], [result]);

  if (!result) return <Navigate to="/" replace />;

  const isPdf = result.kind === 'pdf';
  // 텍스트 인식은 Image → PDF 모드 전용이다. PDF → Image 결과 카드에서는 인식 행을 숨긴다.
  const showOcr = result.mode === 'image-to-pdf';

  const selectedImages = imageList.filter((image) => selectedIds.has(image.id));
  const selectedCount = selectedImages.length;
  const allSelected = imageList.length > 0 && selectedCount === imageList.length;
  const defaultZipBase = baseName(result.fileName) || 'images';

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(imageList.map((image) => image.id)));
  const clearSelection = () => setSelectedIds(new Set());

  /**
   * ZIP 파일명 입력 모달 (SweetAlert2) — ZIP 다운로드 때만 연다. 취소하면 null.
   * 모달이 닫힌 뒤부터 버튼이 `준비 중…` 스피너 상태가 된다(파일명을 고르는 동안은 버튼이 그대로).
   */
  const askZipFileName = () => promptZipFileName(defaultZipBase);

  /** ZIP 생성 · 저장 구간 — 버튼 스피너(준비 중…)가 보이는 동안 실행된다. */
  const saveZip = async (images: GeneratedImage[], entered: string): Promise<boolean> => {
    const { createZip } = await import('../../utils/zip');
    const zipBlob = await createZip(
      images.map((image) => ({ name: image.name, data: image.blob })),
    );
    downloadBlob(zipBlob, `${entered}.zip`);
    trackEvent('zip_download', { image_count: images.length });
    setHasSaved(true);
    return true;
  };

  const handleDownloadDefault = () => {
    if (isPdf) {
      if (result.blob) {
        downloadBlob(result.blob, result.fileName);
        trackEvent('pdf_download', { has_ocr: result.ocrPages.length > 0 });
        setHasSaved(true);
      }
      return;
    }
    // 이미지 모드: 선택 0장 → 전체 다운로드 (ZIP).
    // 파일명 모달에서 확인하면 버튼이 스피너(준비 중…) → 완료(✓) → 2초 뒤 원래대로 돌아간다.
    void (async () => {
      const entered = await askZipFileName();
      if (!entered) return;
      await mainDownload.run(() => saveZip(imageList, entered));
    })();
  };

  const handleSelectionDownload = () => {
    if (selectedCount === 1) {
      // 1장은 모달 없이 즉시 다운로드
      const image = selectedImages[0];
      void selectionDownload.run(() => {
        downloadBlob(image.blob, image.name);
        setHasSaved(true);
      });
      return;
    }
    if (selectedCount >= 2) {
      const images = selectedImages;
      void (async () => {
        const entered = await askZipFileName();
        if (!entered) return;
        await selectionDownload.run(() => saveZip(images, entered));
      })();
    }
  };

  const handleRestart = () => {
    reset();
    navigate('/');
  };

  /**
   * `← 이전 단계` — 업로드한 파일 · 스캔 보정 결과 · 텍스트 인식 결과는 **조금도 비우지 않고** 직전 단계로 돌아간다.
   * - Image → PDF: 4단계 변환 설정(`/merge`) — 거기서 다시 3단계 텍스트 인식(`/ocr`)으로도 바로 이동한다.
   * - PDF → Image: 2단계 파일 첨부(`/upload`) — 변환은 이 화면에서 바로 하고 설정 단계가 없다.
   */
  const handlePrevStep = () => {
    navigate(result.mode === 'image-to-pdf' ? '/merge' : '/upload');
  };

  /** 인식된 텍스트 전체를 페이지 구분선과 함께 `{결과이름}.txt`(UTF-8)로 저장한다. */
  const handleDownloadOcrTxt = () => {
    if (!result || result.ocrPages.length === 0) return;
    downloadTextFile(buildCombinedOcrText(result.ocrPages), ocrTxtFileName(result.fileName));
    trackEvent('txt_download', { source: 'complete', page_count: result.ocrPages.length });
  };

  /**
   * 완성 파일을 Google Drive에 저장한다.
   * - Image → PDF: 완성된 PDF Blob
   * - PDF → Image: 전체 이미지를 순서대로 묶은 ZIP Blob
   * - 아직 Google에 연결하지 않았어도 누르면 동의 창 → 업로드까지 한 번에 진행된다.
   */
  const handleSaveToDrive = async () => {
    if (driveStatus === 'uploading') return;
    setDriveMessage(null);
    const google = useGoogleAuthStore.getState();
    if (!google.isConfigured) {
      setDriveStatus('error');
      setDriveMessage(t('complete.driveNotConfigured'));
      trackEvent('drive_save', { status: 'error' });
      return;
    }
    setDriveStatus('uploading');
    try {
      let blob: Blob;
      let filename: string;
      let mimeType: string;
      if (isPdf) {
        if (!result.blob) throw new GoogleDriveError('INVALID_RESPONSE');
        blob = result.blob;
        filename = /\.pdf$/i.test(result.fileName) ? result.fileName : `${result.fileName}.pdf`;
        mimeType = 'application/pdf';
      } else {
        if (imageList.length === 0) throw new GoogleDriveError('INVALID_RESPONSE');
        const { createZip } = await import('../../utils/zip');
        blob = await createZip(
          imageList.map((image) => ({ name: image.name, data: image.blob })),
        );
        filename = `${defaultZipBase}.zip`;
        mimeType = 'application/zip';
      }
      const uploaded = await google.uploadFile(blob, filename, mimeType);
      setDriveLink(uploaded.webViewLink ?? null);
      setDriveStatus('done');
      setHasSaved(true);
      trackEvent('drive_save', { status: 'success' });
    } catch (error) {
      setDriveStatus('error');
      trackEvent('drive_save', { status: 'error' });
      setDriveMessage(
        error instanceof GoogleDriveError
          ? error.message
          : t('complete.driveError'),
      );
    }
  };

  const defaultPdfLabel = t('action.download');
  const selectionDownloadLabel =
    selectedCount <= 1
      ? t('action.download')
      : t('complete.selectionDownloadZip', { 0: selectedCount });

  /**
   * `Drive 저장` 버튼 — 다운로드 버튼 바로 옆에 둔다.
   * 기본 → 업로드 중(스피너 + `저장 중…`, 비활성) → 완료 시 같은 버튼이 `✓ Drive 열기` 링크로 전환.
   * (데스크톱과 모바일 하단 바가 같은 상태를 공유한다)
   */
  const renderDriveAction = (mobile: boolean) => {
    const testId = mobile ? 'done-gdrive-save-mobile' : 'done-gdrive-save';
    if (driveStatus === 'done') {
      if (driveLink) {
        return (
          <a
            data-testid={testId}
            data-drive-state="done"
            href={driveLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[14px] font-semibold text-emerald-700 shadow-sm transition-colors hover:border-emerald-400 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
          >
            <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden />
            {t('complete.driveOpen')}
          </a>
        );
      }
      return (
        <span
          data-testid={testId}
          data-drive-state="done"
          role="status"
          className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[14px] font-semibold text-emerald-700"
        >
          <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden />
          {t('complete.driveSaved')}
        </span>
      );
    }
    return (
      <Button
        variant="secondary"
        size="lg"
        data-testid={testId}
        data-drive-state={driveStatus}
        className="h-12 shrink-0 border-slate-200 bg-white px-3 text-slate-700 shadow-sm hover:border-blue-200 hover:bg-blue-50/60"
        loading={driveStatus === 'uploading'}
        disabled={driveStatus === 'uploading'}
        onClick={() => void handleSaveToDrive()}
        icon={<GoogleDriveLogo className="h-4 w-4 shrink-0" />}
      >
        {driveStatus === 'uploading' ? t('complete.driveSaving') : t('complete.driveSave')}
      </Button>
    );
  };

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pb-40 pt-5 md:px-6 md:pb-16 md:pt-10">
        {/* 완료 헤더 */}
        <div className="flex items-start gap-3.5 md:gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 md:h-14 md:w-14">
            <CheckCircle2 className="h-6 w-6 md:h-7 md:w-7" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
                {t('complete.title')}
              </h1>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {result.mode === 'image-to-pdf' ? 'Image → PDF' : 'PDF → Image'}
              </span>
              {result.ocrApplied && (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  <Sparkles className="h-3 w-3" aria-hidden />
                  {isPdf ? 'Searchable PDF' : t('complete.ocrIncluded')}
                </span>
              )}
            </div>
            <p className="mt-1 text-[12px] text-slate-500 md:text-sm">
              {t('complete.subtitle')}
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:mt-6 md:grid-cols-[minmax(0,1fr)_340px] md:gap-5">
          {/* 새로운 작업 시작하기 — 다운로드/Drive 저장으로 결과를 한 번 저장한 뒤에만 보여 준다.
              수천 페이지 문서도 미리보기에 밀려 숨지 않도록 미리보기 카드 위에 둔다.
              모바일: 요약 · 인식된 텍스트 카드 아래 → 미리보기 위 / 데스크톱: 미리보기 카드 바로 위(왼쪽 열) */}
          {hasSaved && (
            <div data-testid="done-start-new-area" className="order-2 md:col-start-1 md:row-start-1">
              <Button
                variant="outline"
                size="lg"
                block
                data-testid="done-start-new-button"
                className="h-12 w-full"
                onClick={handleRestart}
                icon={<RotateCcw className="h-4 w-4 shrink-0" aria-hidden />}
              >
                {t('complete.startNew')}
              </Button>
            </div>
          )}

          {/* 미리보기 (모바일에서는 요약 · 새 작업 시작 아래) */}
          <section
            className={cn(
              'order-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 md:col-start-1 md:p-5',
              hasSaved ? 'md:row-start-2' : 'md:row-start-1',
            )}
          >
            <div className="mb-3 flex items-center justify-between gap-2 px-0.5 md:mb-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                {isPdf ? t('complete.preview') : t('complete.convertedImages')}
                {!isPdf && (
                  <span
                    data-testid="done-image-count"
                    className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-600"
                  >
                    {imageList.length}
                  </span>
                )}
              </h2>
              {isPdf ? (
                <span className="text-[11px] font-medium text-slate-400 md:text-xs">
                  {t('complete.pdfInfo', { 0: result.pageCount })}
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="done-select-all"
                  onClick={() => (allSelected ? clearSelection() : selectAll())}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  {allSelected ? t('select.clearAll') : t('select.selectAll')}
                </button>
              )}
            </div>

            <div className="rounded-xl bg-slate-100/80 p-2.5 md:p-4">
              {isPdf ? (
                <PdfPreview blob={result.blob ?? new Blob()} maxPages={6} />
              ) : (
                <ul
                  data-testid="done-image-grid"
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 md:gap-3.5"
                >
                  {imageList.map((image) => {
                    const selected = selectedIds.has(image.id);
                    return (
                      <li key={image.id}>
                        <figure
                          data-testid="done-image-tile"
                          data-selected={selected ? 'true' : 'false'}
                          className={cn(
                            'overflow-hidden rounded-xl border bg-white shadow-sm transition-all',
                            selected
                              ? 'border-blue-500 ring-2 ring-blue-500/30'
                              : 'border-slate-200 hover:border-blue-300',
                          )}
                        >
                          <button
                            type="button"
                            aria-pressed={selected}
                            aria-label={
                              selected
                                ? t('tile.deselect', { 0: image.name })
                                : t('tile.select', { 0: image.name })
                            }
                            onClick={() => toggleSelect(image.id)}
                            className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                          >
                            <span className="relative flex h-36 items-center justify-center bg-slate-50 p-2 sm:h-44">
                              <img
                                src={image.url}
                                alt={t('complete.imagePreview', { 0: image.name })}
                                loading="lazy"
                                className="max-h-full max-w-full object-contain shadow-sm"
                              />
                              <span
                                data-testid="done-tile-check"
                                className={cn(
                                  'absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border-2 shadow-sm transition-colors',
                                  selected
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : 'border-slate-300 bg-white/90 text-transparent',
                                )}
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                              </span>
                            </span>
                          </button>
                          <figcaption className="flex items-center gap-1 border-t border-slate-100 py-1.5 pl-2.5 pr-1.5">
                            <span
                              className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-500"
                              title={image.name}
                            >
                              {image.name}
                            </span>
                            <ImageDownloadButton image={image} onDownloaded={() => setHasSaved(true)} />
                          </figcaption>
                        </figure>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {!isPdf && (
              <p className="mt-3 text-center text-[11px] text-slate-400">
                {t('complete.zipNote')}
              </p>
            )}
          </section>

          {/* 요약 + 다운로드 */}
          <aside
            className={cn(
              'order-1 flex flex-col gap-4 md:col-start-2 md:row-start-1',
              hasSaved ? 'md:row-span-2' : 'md:row-span-1',
            )}
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
              <h2 className="text-sm font-semibold text-slate-800">{t('complete.result')}</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 md:mt-4 md:grid-cols-1 md:gap-y-3">
                <div className="col-span-2 md:col-span-1">
                  <SummaryRow icon={<FileCheck2 className="h-4 w-4" aria-hidden />} label={t('complete.fileName')}>
                    <span className="break-all" title={result.fileName}>
                      {result.fileName}
                    </span>
                  </SummaryRow>
                </div>
                <SummaryRow icon={<FileText className="h-4 w-4" aria-hidden />} label={t('complete.pageCount')}>
                  {t('complete.pageCountValue', { 0: result.pageCount })}
                </SummaryRow>
                <SummaryRow icon={<HardDrive className="h-4 w-4" aria-hidden />} label={t('complete.fileSize')}>
                  {formatBytes(result.totalBytes)}
                </SummaryRow>
                <SummaryRow icon={<Clock className="h-4 w-4" aria-hidden />} label={t('complete.duration')}>
                  {formatDuration(result.durationMs)}
                </SummaryRow>
                {showOcr && (
                  <SummaryRow
                    icon={
                      result.ocrApplied ? (
                        <Sparkles className="h-4 w-4" aria-hidden />
                      ) : (
                        <ScanLine className="h-4 w-4" aria-hidden />
                      )
                    }
                    label={t('complete.ocrLabel')}
                  >
                    {result.ocrApplied
                      ? isPdf
                        ? t('complete.ocrAppliedPdf', { 0: result.ocrPages.length })
                        : t('complete.ocrAppliedTxt', { 0: result.ocrPages.length })
                      : t('merge.skipped')}
                  </SummaryRow>
                )}
              </dl>

              {/* 데스크톱: `← 이전 단계` · `Drive 저장` · `다운로드` 한 줄 (새 작업 시작은 미리보기 카드 위 전체 너비 버튼) */}
              <div className="mt-4 hidden items-center gap-2 md:mt-5 md:flex">
                <Button
                  variant="secondary"
                  size="lg"
                  data-testid="done-prev-button"
                  aria-label={t('action.prevStep')}
                  title={t('action.prevStep')}
                  className="h-12 w-12 shrink-0 border-slate-300 px-0"
                  onClick={handlePrevStep}
                  icon={<ArrowLeft className="h-5 w-5 text-slate-700" strokeWidth={2.2} aria-hidden />}
                />
                {renderDriveAction(false)}
                <Button
                  size="lg"
                  data-testid="done-download-button"
                  data-download-state={isPdf ? undefined : mainDownload.state}
                  aria-busy={!isPdf && mainDownload.state === 'downloading'}
                  className={cn(
                    'min-w-0 flex-1 px-4',
                    !isPdf && mainDownload.state === 'done' && DOWNLOAD_DONE_CLASS,
                  )}
                  loading={!isPdf && mainDownload.state === 'downloading'}
                  disabled={!isPdf && mainDownload.state === 'downloading'}
                  onClick={handleDownloadDefault}
                  icon={
                    !isPdf && mainDownload.state === 'done' ? (
                      <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden />
                    )
                  }
                >
                  {isPdf ? defaultPdfLabel : downloadLabel(mainDownload.state, defaultPdfLabel)}
                </Button>
              </div>
              {driveStatus === 'error' && driveMessage && (
                <p
                  data-testid="done-gdrive-error-desktop"
                  role="alert"
                  className="mt-2 hidden break-keep text-[11.5px] leading-relaxed text-red-600 md:block"
                >
                  {driveMessage}
                </p>
              )}
            </div>

            {result.ocrApplied && result.ocrPages.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="done-ocr-toggle"
                    aria-expanded={ocrOpen}
                    aria-controls="done-ocr-text-panel"
                    onClick={() => setOcrOpen((prev) => !prev)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md text-left text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  >
                    {t('complete.viewOcrText')}
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-blue-600">
                      {ocrOpen ? t('complete.collapse') : t('complete.expand')}
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 transition-transform duration-200',
                          ocrOpen && 'rotate-180',
                        )}
                        aria-hidden
                      />
                    </span>
                  </button>
                  <Button
                    variant="soft"
                    size="sm"
                    data-testid="done-ocr-txt-download"
                    onClick={handleDownloadOcrTxt}
                    icon={<Download className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                    className="shrink-0"
                    title={t('complete.txtDownloadTitle')}
                  >
                    {t('ocr.textModal.txtSave')}
                  </Button>
                </div>
                <div
                  id="done-ocr-text-panel"
                  data-testid="done-ocr-text-panel"
                  hidden={!ocrOpen}
                  className="mt-3 max-h-56 space-y-3 overflow-auto pr-1"
                >
                  {result.ocrPages.map((page) => (
                    <div key={`${page.fileId}-${page.pageIndex}`}>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {t('complete.pageMeta', {
                          0: middleTruncate(page.fileName, 24),
                          1: page.pageIndex,
                        })}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2.5 text-[12px] leading-relaxed text-slate-600">
                        {page.text || t('complete.noText')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        {/* "홈 화면에 추가" 조용한 한 줄 — 이미 앱처럼 열고 있으면 숨긴다 */}
        {!isInstalled && (
          <div className="mt-5 flex justify-center md:mt-8">
            <button
              type="button"
              data-testid="pwa-install-trigger-complete"
              onClick={openInstallGuide}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-slate-500 transition-colors hover:bg-white hover:text-blue-700"
            >
              <Smartphone className="h-3.5 w-3.5 text-blue-600" aria-hidden />
              {t('complete.pwaPromptPrefix')}{' '}
              <span className="font-semibold text-blue-600">{t('complete.pwaPromptAction')}</span>
            </button>
          </div>
        )}
      </div>

      {/* 모바일: 오류 슬림 배너 — 하단 바 바로 위 */}
      {driveStatus === 'error' && driveMessage && (
        <div
          data-testid="done-gdrive-error"
          role="alert"
          className="fixed inset-x-4 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-40 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-[12px] font-medium leading-relaxed break-keep text-red-700 shadow-sm md:hidden"
        >
          {driveMessage}
        </div>
      )}

      {/* 모바일 기본 하단 바 — `[←]`(이전 단계) + `[Drive 저장]` + `[↓ 다운로드]` */}
      <MobileActionBar testId="done-mobile-bar">
        <Button
          variant="secondary"
          size="lg"
          aria-label={t('action.prevStep')}
          title={t('action.prevStep')}
          data-testid="done-prev-button-mobile"
          className="h-12 w-12 shrink-0 border-slate-300 px-0"
          onClick={handlePrevStep}
        >
          <ArrowLeft className="h-[22px] w-[22px] shrink-0 text-slate-700" strokeWidth={2.2} aria-hidden />
        </Button>
        {renderDriveAction(true)}
        <Button
          size="lg"
          data-testid="done-download-mobile"
          data-download-state={isPdf ? undefined : mainDownload.state}
          aria-busy={!isPdf && mainDownload.state === 'downloading'}
          className={cn(
            'min-w-0 flex-1 px-3',
            !isPdf && mainDownload.state === 'done' && DOWNLOAD_DONE_CLASS,
          )}
          loading={!isPdf && mainDownload.state === 'downloading'}
          disabled={!isPdf && mainDownload.state === 'downloading'}
          onClick={handleDownloadDefault}
          icon={
            !isPdf && mainDownload.state === 'done' ? (
              <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden />
            ) : (
              <Download className="h-4 w-4" aria-hidden />
            )
          }
        >
          {isPdf ? t('action.download') : downloadLabel(mainDownload.state, t('action.download'))}
        </Button>
      </MobileActionBar>

      {/* 선택 1장 이상(이미지 모드) → 모바일 기본 바 위에 겹치지 않게 뜨는 다크 글래스 플로팅 선택 바 */}
      {!isPdf && selectedCount > 0 && (
        <FloatingSelectionBar
          selectedCount={selectedCount}
          onClose={clearSelection}
          onSelectAll={selectAll}
          raisedOnMobile
          actions={[
            {
              key: 'download',
              label: downloadLabel(selectionDownload.state, selectionDownloadLabel),
              testId: 'done-selection-download',
              tone: selectionDownload.state === 'done' ? 'success' : 'primary',
              disabled: selectionDownload.state === 'downloading',
              icon:
                selectionDownload.state === 'downloading' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
                ) : selectionDownload.state === 'done' ? (
                  <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.6} aria-hidden />
                ) : undefined,
              onClick: handleSelectionDownload,
            },
          ]}
        />
      )}
    </>
  );
}
