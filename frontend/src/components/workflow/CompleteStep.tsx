import type { ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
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
import { usePdfWorkflowStore } from '../../store/usePdfWorkflowStore';
import { ko } from '../../i18n/ko';
import { downloadBlob } from '../../utils/download';
import { formatBytes, formatDuration, middleTruncate } from '../../utils/format';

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

  if (!result) return <Navigate to="/" replace />;

  const isPdf = result.kind === 'pdf';
  // 텍스트 인식은 Image → PDF 모드 전용이다. PDF → Image 결과 카드에서는 인식 행을 숨긴다.
  const showOcr = result.mode === 'image-to-pdf';

  const handleDownload = () => {
    downloadBlob(result.blob, result.fileName);
  };

  const handleRestart = () => {
    reset();
    navigate('/');
  };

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
            <div className="mb-3 flex items-center justify-between px-0.5 md:mb-4">
              <h2 className="text-sm font-semibold text-slate-800">미리보기</h2>
              <span className="text-[11px] font-medium text-slate-400 md:text-xs">
                {isPdf
                  ? `실제 생성된 PDF · ${result.pageCount}페이지`
                  : `변환된 이미지 · ${result.images.length}장`}
              </span>
            </div>

            <div className="rounded-xl bg-slate-100/80 p-3 md:p-4">
              {isPdf ? (
                <PdfPreview blob={result.blob} maxPages={6} />
              ) : (
                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 md:gap-4">
                  {result.images.slice(0, 6).map((image) => (
                    <figure
                      key={image.id}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm shadow-slate-200/60"
                    >
                      <div className="flex h-36 items-center justify-center bg-slate-50 p-2 sm:h-48">
                        <img
                          src={image.url}
                          alt={`${image.name} 미리보기`}
                          className="max-h-full max-w-full object-contain shadow-sm"
                        />
                      </div>
                      <figcaption className="flex items-center gap-1 border-t border-slate-100 py-1.5 pl-2.5 pr-1.5">
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-500" title={image.name}>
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
                  ))}
                </div>
              )}
            </div>
            {!isPdf && result.images.length > 6 && (
              <p className="mt-3 text-center text-[11px] text-slate-400">
                외 {result.images.length - 6}장은 ZIP에 모두 들어 있습니다.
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
                  {!isPdf && (
                    <span className="ml-1 text-[11px] font-normal text-slate-400">
                      (ZIP {formatBytes(result.blob.size)})
                    </span>
                  )}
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

              {/* 모바일에서는 하단 고정 바에만 버튼을 둔다 */}
              <div className="mt-4 hidden flex-col space-y-2 md:mt-5 md:flex">
                <Button
                  size="lg"
                  block
                  onClick={handleDownload}
                  icon={<Download className="h-4 w-4" aria-hidden />}
                >
                  {ko.actions.download}
                </Button>
                <Button
                  variant="secondary"
                  block
                  onClick={handleRestart}
                  icon={<RotateCcw className="h-4 w-4" aria-hidden />}
                >
                  {ko.actions.restart}
                </Button>
              </div>
              {!isPdf && (
                <p className="mt-2.5 text-center text-[11px] text-slate-400">
                  다운로드 버튼을 누르면 {result.images.length}장의 이미지가 ZIP 파일로 저장됩니다.
                </p>
              )}
            </div>

            {result.ocrApplied && result.ocrPages.length > 0 && (
              <details className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-800">
                  인식된 텍스트 보기
                  <span className="text-[11px] font-medium text-blue-600 group-open:hidden">펼치기</span>
                </summary>
                <div className="mt-3 max-h-56 space-y-3 overflow-auto pr-1">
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
              </details>
            )}
          </aside>
        </div>
      </div>

      {/* 모바일 하단 고정 CTA */}
      <MobileActionBar>
        <Button
          variant="secondary"
          size="lg"
          aria-label="새 작업 시작"
          className="w-12 px-0"
          onClick={handleRestart}
        >
          <RotateCcw className="h-5 w-5" aria-hidden />
        </Button>
        <Button size="lg" className="flex-1" onClick={handleDownload} icon={<Download className="h-4 w-4" aria-hidden />}>
          {ko.actions.download}
        </Button>
      </MobileActionBar>
    </>
  );
}
