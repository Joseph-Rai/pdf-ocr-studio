import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudUpload,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  HardDrive,
  RotateCcw,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import MobileActionBar from '../ui/MobileActionBar';
import PdfPreview from './PdfPreview';
import FloatingSelectionBar from './FloatingSelectionBar';
import { usePdfWorkflowStore, type GeneratedImage } from '../../store/usePdfWorkflowStore';
import { useGoogleAuthStore } from '../../store/useGoogleAuthStore';
import { ko } from '../../i18n/ko';
import { cn } from '../../utils/cn';
import { promptZipFileName } from '../../utils/alerts';
import { downloadBlob } from '../../utils/download';
import { GoogleDriveError } from '../../utils/googleDrive';
import { baseName, formatBytes, formatDuration, middleTruncate } from '../../utils/format';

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

export default function CompleteStep() {
  const navigate = useNavigate();
  const { result, reset } = usePdfWorkflowStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [ocrOpen, setOcrOpen] = useState(false);
  const [driveStatus, setDriveStatus] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [driveLink, setDriveLink] = useState<string | null>(null);
  const [driveMessage, setDriveMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds(new Set());
    setOcrOpen(false);
    setDriveStatus('idle');
    setDriveLink(null);
    setDriveMessage(null);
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

  /** ZIP 다운로드 — 이때만 SweetAlert2 모달로 ZIP 파일명(기본값 자동 채움)을 입력받는다. */
  const downloadZip = async (images: GeneratedImage[]) => {
    if (images.length === 0) return;
    const entered = await promptZipFileName(defaultZipBase);
    if (!entered) return;
    const { createZip } = await import('../../utils/zip');
    const zipBlob = await createZip(
      images.map((image) => ({ name: image.name, data: image.blob })),
    );
    downloadBlob(zipBlob, `${entered}.zip`);
  };

  const handleDownloadDefault = () => {
    if (isPdf) {
      if (result.blob) downloadBlob(result.blob, result.fileName);
      return;
    }
    // 이미지 모드: 선택 0장 → 전체 다운로드 (ZIP)
    void downloadZip(imageList);
  };

  const handleSelectionDownload = () => {
    if (selectedCount === 1) {
      // 1장은 모달 없이 즉시 다운로드
      downloadBlob(selectedImages[0].blob, selectedImages[0].name);
      return;
    }
    if (selectedCount >= 2) void downloadZip(selectedImages);
  };

  const handleRestart = () => {
    reset();
    navigate('/');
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
      setDriveMessage('Google Drive 저장 기능이 아직 설정되지 않았어요.');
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
    } catch (error) {
      setDriveStatus('error');
      setDriveMessage(
        error instanceof GoogleDriveError
          ? error.message
          : 'Google Drive에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    }
  };

  const defaultPdfLabel = ko.actions.download;
  const selectionDownloadLabel =
    selectedCount <= 1 ? '다운로드' : `선택한 ${selectedCount}장 다운로드 (ZIP)`;

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-10">
        {/* 완료 헤더 */}
        <div className="flex items-start gap-3.5 md:gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 md:h-14 md:w-14">
            <CheckCircle2 className="h-6 w-6 md:h-7 md:w-7" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
                변환이 완료되었습니다
              </h1>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {ko.mode[result.mode]}
              </span>
              {result.ocrApplied && (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  <Sparkles className="h-3 w-3" aria-hidden />
                  {isPdf ? 'Searchable PDF' : '텍스트 인식 포함'}
                </span>
              )}
            </div>
            <p className="mt-1 text-[12px] text-slate-500 md:text-sm">
              파일은 브라우저에서만 생성되었습니다. 지금 다운로드해 보관하세요.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:mt-8 md:grid-cols-[minmax(0,1fr)_340px] md:gap-5">
          {/* 미리보기 (모바일에서는 요약 아래) */}
          <section className="order-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm shadow-slate-200/60 md:order-1 md:p-5">
            <div className="mb-3 flex items-center justify-between gap-2 px-0.5 md:mb-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                {isPdf ? '미리보기' : '변환된 이미지'}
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
                  실제 생성된 PDF · {result.pageCount}페이지
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="done-select-all"
                  onClick={() => (allSelected ? clearSelection() : selectAll())}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  {allSelected ? '전체 해제' : '전체 선택'}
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
                            aria-label={`${image.name} ${selected ? '선택 해제' : '선택'}`}
                            onClick={() => toggleSelect(image.id)}
                            className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                          >
                            <span className="relative flex h-36 items-center justify-center bg-slate-50 p-2 sm:h-44">
                              <img
                                src={image.url}
                                alt={`${image.name} 미리보기`}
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
                            <IconButton
                              label={`${image.name} 다운로드`}
                              size="sm"
                              tone="primary"
                              onClick={() => downloadBlob(image.blob, image.name)}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden />
                            </IconButton>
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
                여러 장을 내려받으면 ZIP 파일로 묶어 저장합니다. ZIP 파일명은 다운로드할 때 지정합니다.
              </p>
            )}
          </section>

          {/* 요약 + 다운로드 */}
          <aside className="order-1 flex flex-col gap-4 md:order-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
              <h2 className="text-sm font-semibold text-slate-800">변환 결과</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 md:mt-4 md:grid-cols-1 md:gap-y-3">
                <div className="col-span-2 md:col-span-1">
                  <SummaryRow icon={<FileCheck2 className="h-4 w-4" aria-hidden />} label="파일명">
                    <span className="break-all" title={result.fileName}>
                      {result.fileName}
                    </span>
                  </SummaryRow>
                </div>
                <SummaryRow icon={<FileText className="h-4 w-4" aria-hidden />} label="페이지 수">
                  {result.pageCount}페이지
                </SummaryRow>
                <SummaryRow icon={<HardDrive className="h-4 w-4" aria-hidden />} label="파일 크기">
                  {formatBytes(result.totalBytes)}
                </SummaryRow>
                <SummaryRow icon={<Clock className="h-4 w-4" aria-hidden />} label="처리 시간">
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
                    label="텍스트 인식"
                  >
                    {result.ocrApplied
                      ? `${isPdf ? 'Searchable PDF 적용' : '텍스트(.txt) 포함'} · ${result.ocrPages.length}페이지`
                      : '건너뜀'}
                  </SummaryRow>
                )}
              </dl>

              {/* 데스크톱: 다운로드 버튼 왼쪽에 존재감 있는 `새로 시작` 버튼 */}
              <div className="mt-4 hidden items-center gap-2 md:mt-5 md:flex">
                <Button
                  variant="secondary"
                  size="lg"
                  data-testid="done-restart-button"
                  aria-label="새로 시작"
                  className="shrink-0 border-slate-300 px-4"
                  onClick={handleRestart}
                  icon={<RotateCcw className="h-5 w-5" aria-hidden />}
                >
                  새로 시작
                </Button>
                <Button
                  size="lg"
                  data-testid="done-download-button"
                  className="min-w-0 flex-1"
                  onClick={handleDownloadDefault}
                  icon={<Download className="h-4 w-4" aria-hidden />}
                >
                  {isPdf ? defaultPdfLabel : '전체 다운로드 (ZIP)'}
                </Button>
              </div>
            </div>

            {/* Google Drive에 저장 — 다운로드 흐름과 별개로 선택해서 쓰는 저장 버튼 */}
            <div
              data-testid="done-gdrive-card"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5"
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <CloudUpload className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
                Google Drive에 저장
              </h2>
              {driveStatus === 'done' ? (
                <div
                  data-testid="done-gdrive-success"
                  role="status"
                  className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3"
                >
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                    Drive에 저장되었습니다
                  </p>
                  {driveLink && (
                    <a
                      data-testid="done-gdrive-open"
                      href={driveLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-[12.5px] font-semibold text-emerald-700 shadow-sm transition-colors hover:border-emerald-400 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                    >
                      Drive에서 열기
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              ) : (
                <>
                  <p className="mt-1 break-keep text-[11.5px] leading-relaxed text-slate-500">
                    완성된 {isPdf ? 'PDF 파일' : '이미지 ZIP 파일'}을 내 Google Drive에 바로 저장합니다.
                  </p>
                  <Button
                    variant="secondary"
                    size="md"
                    block
                    data-testid="done-gdrive-save"
                    loading={driveStatus === 'uploading'}
                    onClick={() => void handleSaveToDrive()}
                    icon={<CloudUpload className="h-4 w-4 shrink-0" aria-hidden />}
                    className="mt-3 border-blue-200 text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                  >
                    {driveStatus === 'uploading' ? 'Drive에 저장 중…' : 'Google Drive에 저장'}
                  </Button>
                </>
              )}
              {driveStatus === 'error' && driveMessage && (
                <p
                  data-testid="done-gdrive-error"
                  role="alert"
                  className="mt-2 break-keep text-[11.5px] leading-relaxed text-red-600"
                >
                  {driveMessage}
                </p>
              )}
            </div>

            {result.ocrApplied && result.ocrPages.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
                <button
                  type="button"
                  data-testid="done-ocr-toggle"
                  aria-expanded={ocrOpen}
                  aria-controls="done-ocr-text-panel"
                  onClick={() => setOcrOpen((prev) => !prev)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                >
                  인식된 텍스트 보기
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-blue-600">
                    {ocrOpen ? '접기' : '펼치기'}
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform duration-200',
                        ocrOpen && 'rotate-180',
                      )}
                      aria-hidden
                    />
                  </span>
                </button>
                <div
                  id="done-ocr-text-panel"
                  data-testid="done-ocr-text-panel"
                  hidden={!ocrOpen}
                  className="mt-3 max-h-56 space-y-3 overflow-auto pr-1"
                >
                  {result.ocrPages.map((page) => (
                    <div key={`${page.fileId}-${page.pageIndex}`}>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {middleTruncate(page.fileName, 24)} · {page.pageIndex}페이지
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2.5 text-[12px] leading-relaxed text-slate-600">
                        {page.text || '(인식된 텍스트가 없습니다)'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* 모바일 기본 하단 바 — 커진 `새로 시작` + 다운로드 (이미지 모드는 전체 다운로드 ZIP) */}
      <MobileActionBar testId="done-mobile-bar">
        <Button
          variant="secondary"
          size="lg"
          aria-label="새로 시작"
          data-testid="done-restart-mobile"
          className="shrink-0 border-slate-300 px-4"
          onClick={handleRestart}
          icon={<RotateCcw className="h-5 w-5" aria-hidden />}
        >
          새로 시작
        </Button>
        <Button
          size="lg"
          data-testid="done-download-mobile"
          className="min-w-0 flex-1"
          onClick={handleDownloadDefault}
          icon={<Download className="h-4 w-4" aria-hidden />}
        >
          {isPdf ? defaultPdfLabel : '전체 다운로드 (ZIP)'}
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
              label: selectionDownloadLabel,
              testId: 'done-selection-download',
              tone: 'primary',
              onClick: handleSelectionDownload,
            },
          ]}
        />
      )}
    </>
  );
}
