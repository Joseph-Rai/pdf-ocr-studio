import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  RectangleHorizontal,
  RectangleVertical,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import MobileActionBar from '../ui/MobileActionBar';
import SegmentedControl, { type SegmentedOption } from '../ui/SegmentedControl';
import {
  usePdfWorkflowStore,
  type GeneratedImage,
  type MarginOption,
  type Orientation,
  type OutputFormat,
  type PaperSize,
  type WorkflowFile,
  type WorkflowMode,
} from '../../store/usePdfWorkflowStore';
import { ko } from '../../i18n/ko';
import { cn } from '../../utils/cn';
import {
  baseName,
  fileStamp,
  finalizeFileNamePart,
  middleTruncate,
  sanitizeFileNamePart,
} from '../../utils/format';

const PAPER_OPTIONS: Array<SegmentedOption<PaperSize>> = [
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'Letter' },
  { value: 'original', label: '원본 비율' },
];

const ORIENTATION_OPTIONS: Array<SegmentedOption<Orientation>> = [
  { value: 'portrait', label: '세로', icon: <RectangleVertical className="h-4 w-4" aria-hidden /> },
  { value: 'landscape', label: '가로', icon: <RectangleHorizontal className="h-4 w-4" aria-hidden /> },
  { value: 'auto', label: '자동', icon: <Sparkles className="h-4 w-4" aria-hidden /> },
];

const MARGIN_OPTIONS: Array<SegmentedOption<MarginOption>> = [
  { value: 'none', label: '없음' },
  { value: 'narrow', label: '좁게' },
  { value: 'normal', label: '보통' },
];

const FORMAT_OPTIONS: Array<SegmentedOption<OutputFormat>> = [
  { value: 'png', label: 'PNG', hint: '무손실' },
  { value: 'jpg', label: 'JPG', hint: '용량 작음' },
];

const SCALE_OPTIONS: Array<SegmentedOption<'1' | '2'>> = [
  { value: '1', label: '1x', hint: '108 DPI' },
  { value: '2', label: '2x', hint: '216 DPI' },
];

/** 첫 번째 PDF(페이지 항목의 원본 파일) 이름 — PDF → Image 기본 압축 파일명에 쓴다. */
function firstSourceBaseName(files: WorkflowFile[]): string {
  const first = files[0];
  if (!first) return 'PDF';
  const sourceName =
    first.kind === 'pdf-page' ? first.sourceFileName ?? first.file.name : first.file.name;
  return baseName(sourceName) || 'PDF';
}

/** 내보내기 파일명의 기본값(확장자 제외) */
function defaultBaseName(mode: WorkflowMode | null, files: WorkflowFile[]): string {
  const stamp = fileStamp();
  if (mode === 'pdf-to-image') return `${firstSourceBaseName(files)}_images`;
  return `PDF_OCR_Studio_${stamp}`;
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

/** 최종 페이지 순서를 보여 주는 읽기 전용 썸네일 */
function PagePreviewTile({ file, index }: { file: WorkflowFile; index: number }) {
  const isPdfPage = file.kind === 'pdf-page';
  const caption = isPdfPage
    ? `원본 p.${file.pageNumber ?? 1}`
    : middleTruncate(file.file.name, 18);
  const title = isPdfPage
    ? `${file.sourceFileName ?? file.file.name} · 원본 ${file.pageNumber ?? 1}페이지`
    : file.file.name;
  return (
    <li
      data-testid="merge-preview-tile"
      data-kind={file.kind}
      data-page-number={file.pageNumber ?? ''}
      data-source-name={isPdfPage ? file.sourceFileName ?? file.file.name : ''}
      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm shadow-slate-200/50"
    >
      <div className="relative aspect-[3/4] bg-slate-100">
        {file.previewUrl ? (
          <img
            src={file.previewUrl}
            alt={isPdfPage ? `${file.sourceFileName ?? file.file.name} ${file.pageNumber ?? 1}페이지` : file.file.name}
            className={cn(
              'absolute inset-0 h-full w-full',
              isPdfPage ? 'bg-white object-contain' : 'object-cover',
            )}
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">
            <FileText className="h-6 w-6 text-red-400" aria-hidden />
          </span>
        )}
        <span
          data-testid="merge-order-badge"
          className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white shadow ring-2 ring-white"
        >
          {index + 1}
        </span>
      </div>
      <p className="truncate px-1.5 py-1 text-[10.5px] font-medium text-slate-500" title={title}>
        {caption}
      </p>
    </li>
  );
}

export default function MergeStep() {
  const navigate = useNavigate();
  const {
    mode,
    files,
    pdfOptions,
    imageOptions,
    ocrEnabled,
    ocrPages,
    setPdfOptions,
    setImageOptions,
    setResult,
  } = usePdfWorkflowStore();

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [defaultBase] = useState(() => defaultBaseName(mode, files));
  const [fileNameInput, setFileNameInput] = useState(defaultBase);

  if (!mode) return <Navigate to="/" replace />;
  if (files.length === 0) return <Navigate to="/upload" replace />;

  const isImageMode = mode === 'image-to-pdf';
  const extension = isImageMode ? '.pdf' : '.zip';
  const finalBase = finalizeFileNamePart(fileNameInput, defaultBase, extension);
  const outputName = `${finalBase}${extension}`;
  // 텍스트 인식은 Image → PDF 모드의 선택 단계에서만 쓴다.
  const ocrActive = isImageMode && ocrEnabled && ocrPages.length > 0;
  const formatLabel = imageOptions.format.toUpperCase();
  const scaleLabel = imageOptions.scale === 2 ? '2x · 216 DPI' : '1x · 108 DPI';

  const handleBuildPdf = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    setProgress('PDF를 만드는 중…');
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
      setError(caught instanceof Error ? caught.message : 'PDF를 만드는 중 오류가 발생했습니다.');
    } finally {
      setRunning(false);
      setProgress('');
    }
  };

  const handleConvertImages = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    const started = performance.now();
    try {
      const { renderPdfPageRefsToImages } = await import('../../utils/pdfToImages');
      const { createZip } = await import('../../utils/zip');
      const totalPages = files.length;
      const pageRefs = files.map((file) => ({
        file: file.sourceFile ?? file.file,
        // 방어적으로, 페이지 번호가 없는 항목은 1페이지로 간주한다.
        pageNumber: file.pageNumber ?? 1,
      }));

      setProgress(`0 / ${totalPages} 페이지 변환 중…`);
      const rendered = await renderPdfPageRefsToImages(
        pageRefs,
        { format: imageOptions.format, scale: imageOptions.scale },
        (done, total) => setProgress(`${done} / ${total} 페이지 변환 중…`),
      );

      // 현재 사용자가 정한 순서 그대로 page-01, page-02 … 로 이름을 붙인다.
      const images: GeneratedImage[] = rendered.map((page, index) => {
        const source = files[index];
        return {
          id: `${source.id}-out-${index + 1}`,
          name: `page-${String(index + 1).padStart(2, '0')}.${imageOptions.format}`,
          blob: page.blob,
          url: page.url,
          width: page.width,
          height: page.height,
          pageIndex: source.pageNumber ?? page.pageIndex,
          sourceName: source.sourceFileName ?? source.file.name,
        };
      });

      setProgress('ZIP 파일로 묶는 중…');
      const zipEntries: Array<{ name: string; data: Blob | Uint8Array | string }> = images.map(
        (image) => ({ name: image.name, data: image.blob }),
      );
      const zipBlob = await createZip(zipEntries);

      setResult({
        kind: 'images',
        mode,
        fileName: outputName,
        blob: zipBlob,
        images,
        pageCount: images.length,
        totalBytes: images.reduce((sum, image) => sum + image.blob.size, 0),
        durationMs: performance.now() - started,
        ocrApplied: false,
        ocrPages: [],
      });
      navigate('/complete');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '이미지 변환 중 오류가 발생했습니다.');
    } finally {
      setRunning(false);
      setProgress('');
    }
  };

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-10">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
              {isImageMode ? 'PDF 합치기' : 'PDF → 이미지 변환'}
            </h1>
            {isImageMode && (
              <span
                data-testid="ocr-status-badge"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm md:px-3 md:py-1.5 md:text-xs"
              >
                {ocrActive ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                    텍스트 인식 적용 · {ocrPages.length}페이지
                  </>
                ) : (
                  <>
                    <ScanLine className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                    텍스트 인식 건너뜀
                  </>
                )}
              </span>
            )}
          </div>
          <p className="mt-1 break-keep text-[13px] text-slate-500 md:text-sm">
            {isImageMode
              ? '최종 페이지와 용지 설정을 확인하고 내보낼 파일명을 지정한 뒤 하나의 PDF로 합칩니다.'
              : '현재 순서대로 페이지를 확인하고 출력 형식 · 해상도와 압축 파일명을 지정한 뒤 ZIP으로 내보냅니다.'}
          </p>
        </div>

        <div className="mt-4 grid gap-4 md:mt-6 md:grid-cols-[minmax(0,1fr)_340px] md:gap-5">
          {/* 왼쪽: 최종 페이지 미리보기 (읽기 전용 · 현재 순서) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-800">최종 페이지 미리보기</h2>
                <span
                  data-testid="merge-preview-count"
                  className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-600"
                >
                  총 {files.length}페이지
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
              >
                <GripVertical className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                순서 바꾸기
              </button>
            </div>
            <ul
              data-testid="merge-preview-grid"
              className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:mt-4 md:gap-2.5 lg:grid-cols-5"
            >
              {files.map((file, index) => (
                <PagePreviewTile key={file.id} file={file} index={index} />
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-500 md:text-xs">
              {isImageMode ? (
                <>
                  <span>
                    <strong className="font-semibold text-slate-700">{files.length}장</strong>의 이미지
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    용지{' '}
                    <strong className="font-semibold text-slate-700">
                      {pdfOptions.paper === 'a4'
                        ? 'A4'
                        : pdfOptions.paper === 'letter'
                          ? 'Letter'
                          : '원본 비율'}
                    </strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    {pdfOptions.paper === 'original'
                      ? '이미지 방향 그대로'
                      : pdfOptions.orientation === 'portrait'
                        ? '세로'
                        : pdfOptions.orientation === 'landscape'
                          ? '가로'
                          : '방향 자동'}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>여백 {pdfOptions.margin === 'none' ? '없음' : pdfOptions.margin === 'narrow' ? '좁게' : '보통'}</span>
                </>
              ) : (
                <>
                  <span>
                    <strong className="font-semibold text-slate-700">{files.length}장</strong>의 이미지
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    포맷 <strong className="font-semibold text-slate-700">{formatLabel}</strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    해상도 <strong className="font-semibold text-slate-700">{scaleLabel}</strong>
                  </span>
                </>
              )}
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

          {/* 오른쪽: 파일명 + 설정 + 실행 */}
          <aside className="flex flex-col gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
              <label
                htmlFor="export-filename"
                className="block text-[13px] font-semibold text-slate-700"
              >
                {isImageMode ? '내보내기 파일명' : '압축 파일명'}
              </label>
              <div className="mt-2 flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/20">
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
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                파일은 브라우저 기본 다운로드 경로로 저장됩니다.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:space-y-5 md:p-5">
              {isImageMode ? (
                <>
                  <SettingBlock label="용지 크기">
                    <SegmentedControl
                      ariaLabel="용지 크기"
                      options={PAPER_OPTIONS}
                      value={pdfOptions.paper}
                      onChange={(paper) => setPdfOptions({ paper })}
                    />
                  </SettingBlock>
                  <SettingBlock
                    label="방향"
                    hint={
                      pdfOptions.paper === 'original'
                        ? '원본 비율에서는 이미지 방향을 그대로 따릅니다.'
                        : undefined
                    }
                  >
                    <SegmentedControl
                      ariaLabel="방향"
                      options={ORIENTATION_OPTIONS}
                      value={pdfOptions.orientation}
                      onChange={(orientation) => setPdfOptions({ orientation })}
                      disabled={pdfOptions.paper === 'original'}
                    />
                  </SettingBlock>
                  <SettingBlock label="여백">
                    <SegmentedControl
                      ariaLabel="여백"
                      options={MARGIN_OPTIONS}
                      value={pdfOptions.margin}
                      onChange={(margin) => setPdfOptions({ margin })}
                    />
                  </SettingBlock>
                </>
              ) : (
                <>
                  <SettingBlock label="출력 포맷">
                    <SegmentedControl
                      ariaLabel="출력 포맷"
                      options={FORMAT_OPTIONS}
                      value={imageOptions.format}
                      onChange={(format) => setImageOptions({ format })}
                    />
                  </SettingBlock>
                  <SettingBlock label="해상도 · 배율">
                    <SegmentedControl
                      ariaLabel="해상도 · 배율"
                      options={SCALE_OPTIONS}
                      value={imageOptions.scale === 2 ? '2' : '1'}
                      onChange={(scale) => setImageOptions({ scale: scale === '2' ? 2 : 1 })}
                    />
                  </SettingBlock>
                </>
              )}
            </div>

            {/* 실행 카드 (데스크톱) */}
            <div className="hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:block md:p-5">
              <div className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-slate-500">결과 파일</span>
                  <span className="font-semibold text-slate-800">
                    {isImageMode
                      ? `${files.length}장 → PDF 1개`
                      : `${files.length}페이지 → 이미지 + ZIP`}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-slate-500">저장 이름</span>
                  <span
                    className="min-w-0 break-all text-right text-[12px] font-semibold text-slate-700"
                    title={outputName}
                  >
                    {outputName}
                  </span>
                </div>
                {isImageMode && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">텍스트 인식</span>
                    <span className={ocrActive ? 'font-semibold text-blue-600' : 'font-medium text-slate-500'}>
                      {ocrActive ? '적용됨' : '건너뜀'}
                    </span>
                  </div>
                )}
              </div>
              <Button
                size="lg"
                block
                className="mt-4"
                loading={running}
                onClick={() => void (isImageMode ? handleBuildPdf() : handleConvertImages())}
                icon={isImageMode ? <Layers className="h-4 w-4" aria-hidden /> : <ImageIcon className="h-4 w-4" aria-hidden />}
              >
                {running
                  ? isImageMode
                    ? 'PDF 만드는 중…'
                    : 'ZIP 만드는 중…'
                  : isImageMode
                    ? ko.actions.merge
                    : ko.actions.convert}
              </Button>
              <Button
                variant="ghost"
                block
                className="mt-2"
                disabled={running}
                onClick={() => navigate(isImageMode ? '/ocr' : '/upload')}
                icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
              >
                이전
              </Button>
            </div>
          </aside>
        </div>
      </div>

      {/* 모바일 하단 고정 CTA */}
      <MobileActionBar>
        <Button
          variant="secondary"
          size="lg"
          aria-label="이전"
          className="w-12 px-0"
          disabled={running}
          onClick={() => navigate(isImageMode ? '/ocr' : '/upload')}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </Button>
        <Button
          size="lg"
          className="flex-1"
          loading={running}
          onClick={() => void (isImageMode ? handleBuildPdf() : handleConvertImages())}
          icon={isImageMode ? <Layers className="h-4 w-4" aria-hidden /> : <ImageIcon className="h-4 w-4" aria-hidden />}
        >
          {running ? (isImageMode ? 'PDF 만드는 중…' : 'ZIP 만드는 중…') : isImageMode ? ko.actions.merge : ko.actions.convert}
        </Button>
      </MobileActionBar>
    </>
  );
}
