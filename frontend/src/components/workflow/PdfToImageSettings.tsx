import SegmentedControl, { type SegmentedOption } from '../ui/SegmentedControl';
import type { OutputFormat, WorkflowFile } from '../../store/usePdfWorkflowStore';
import { baseName } from '../../utils/format';

export const FORMAT_OPTIONS: Array<SegmentedOption<OutputFormat>> = [
  { value: 'png', label: 'PNG', hint: '무손실' },
  { value: 'jpg', label: 'JPG', hint: '용량 작음' },
];

export const SCALE_OPTIONS: Array<SegmentedOption<'1' | '2'>> = [
  { value: '1', label: '1x', hint: '108 DPI' },
  { value: '2', label: '2x', hint: '216 DPI' },
];

/** 첫 번째 PDF(페이지 항목의 원본 파일) 이름 — PDF → Image 기본 ZIP 파일명에 쓴다. */
export function firstSourceBaseName(files: WorkflowFile[]): string {
  const first = files[0];
  if (!first) return 'PDF';
  const sourceName =
    first.kind === 'pdf-page' ? first.sourceFileName ?? first.file.name : first.file.name;
  return baseName(sourceName) || 'PDF';
}

/** PDF → Image 기본 ZIP 파일명(확장자 제외) */
export function defaultPdfImageBaseName(files: WorkflowFile[]): string {
  return `${firstSourceBaseName(files)}_images`;
}

interface PdfToImageSettingsProps {
  format: OutputFormat;
  scale: 1 | 2;
  onFormatChange: (format: OutputFormat) => void;
  onScaleChange: (scale: 1 | 2) => void;
  fileName: string;
  defaultBase: string;
  onFileNameChange: (value: string) => void;
  onFileNameBlur: () => void;
  disabled?: boolean;
}

/**
 * PDF → Image 변환 설정 — 파일 첨부 화면(2단계)의 페이지 바둑판 바로 위에 붙는 컴팩트 설정 바.
 * 출력 포맷(PNG · JPG) · 해상도(1x · 2x) · 저장 파일명(.zip)을 한 줄(모바일 2줄)로 고른다.
 */
export default function PdfToImageSettings({
  format,
  scale,
  onFormatChange,
  onScaleChange,
  fileName,
  defaultBase,
  onFileNameChange,
  onFileNameBlur,
  disabled = false,
}: PdfToImageSettingsProps) {
  return (
    <section
      data-testid="pdf-to-image-settings"
      aria-label="이미지 변환 설정"
      className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3 md:mt-5 md:p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)] md:items-end md:gap-4">
        <div>
          <p className="mb-1.5 text-[12px] font-semibold text-slate-700">출력 포맷</p>
          <SegmentedControl
            ariaLabel="출력 포맷"
            options={FORMAT_OPTIONS}
            value={format}
            onChange={onFormatChange}
            disabled={disabled}
          />
        </div>
        <div>
          <p className="mb-1.5 text-[12px] font-semibold text-slate-700">해상도 · 배율</p>
          <SegmentedControl
            ariaLabel="해상도 · 배율"
            options={SCALE_OPTIONS}
            value={scale === 2 ? '2' : '1'}
            onChange={(value) => onScaleChange(value === '2' ? 2 : 1)}
            disabled={disabled}
          />
        </div>
        <div className="sm:col-span-2 md:col-span-1">
          <label htmlFor="pdf-to-image-filename" className="mb-1.5 block text-[12px] font-semibold text-slate-700">
            저장 파일명
          </label>
          <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/20">
            <input
              id="pdf-to-image-filename"
              data-testid="pdf-to-image-filename"
              type="text"
              value={fileName}
              placeholder={defaultBase}
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="done"
              disabled={disabled}
              onChange={(event) => onFileNameChange(event.target.value)}
              onBlur={onFileNameBlur}
              className="h-[42px] min-w-0 flex-1 bg-transparent px-3 text-[13px] font-semibold text-slate-800 outline-none placeholder:font-medium placeholder:text-slate-300 disabled:opacity-60"
            />
            <span className="flex shrink-0 items-center border-l border-slate-200 bg-slate-50 px-2.5 text-[12px] font-semibold text-slate-500">
              .zip
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
