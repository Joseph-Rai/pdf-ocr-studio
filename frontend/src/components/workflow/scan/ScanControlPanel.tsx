import {
  AlertCircle,
  BookOpen,
  Check,
  Crop,
  RefreshCw,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import Button from '../../ui/Button';
import ModelProgressBar from '../ModelProgressBar';
import { cn } from '../../../utils/cn';
import type { ScanFilterMode } from '../../../utils/docScan';
import type { ModelProgress } from '../../../utils/modelLoader';
import { modelProgressLabel } from '../../../utils/modelProgressCopy';
import { UVDOC_MODEL_SIZE_BYTES } from '../../../utils/uvdoc';

export type BrushMode = 'none' | 'add' | 'erase';
export type ActiveBrushMode = Exclude<BrushMode, 'none'>;

export const FILTER_OPTIONS: Array<{ mode: ScanFilterMode; label: string; recommended?: boolean }> = [
  { mode: 'original', label: '원본' },
  { mode: 'color', label: '컬러', recommended: true },
  { mode: 'gray', label: '그레이' },
  { mode: 'bw', label: '흑백' },
];

export const FILTER_LABEL: Record<ScanFilterMode, string> = {
  original: '원본',
  color: '컬러',
  gray: '그레이',
  bw: '흑백',
};

function Switch({
  checked,
  onChange,
  testId,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  testId: string;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      data-disabled={disabled ? 'true' : 'false'}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
        disabled && 'cursor-not-allowed opacity-50',
        checked ? 'bg-blue-600' : 'bg-slate-300',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
        )}
      />
    </button>
  );
}

export interface ScanControlPanelProps {
  perspectiveOn: boolean;
  onPerspectiveChange: (next: boolean) => void;
  detection: { detected: boolean; confidence: number } | null;
  /** 카메라 촬영 순간 이미 사각 크롭된 스캔본 — 테두리가 곳 문서 영역 */
  croppedSource?: boolean;
  uvdocOn: boolean;
  uvdocReady: boolean;
  uvdocPreparing: boolean;
  uvdocProgress: ModelProgress | null;
  uvdocRunning: boolean;
  uvdocElapsedMs: number | null;
  uvdocError: string | null;
  onToggleUvdoc: (next: boolean) => void;
  adjustingCorners: boolean;
  onOpenCornerAdjust: () => void;
  onApplyCorners: () => void;
  onCancelCorners: () => void;
  onResetCorners: () => void;
  /** `모서리 다시 맞추기` 안의 `자동 인식` 진행 중 여부 */
  cornerAutoBusy?: boolean;
  /** `모서리 다시 맞추기` 안의 `자동 인식` 결과 안내 */
  cornerAutoStatus?: string | null;
  onAutoDetectCorners?: () => void;
  removeShadow: boolean;
  onRemoveShadowChange: (next: boolean) => void;
  filterMode: ScanFilterMode;
  onFilterModeChange: (mode: ScanFilterMode) => void;
}

/**
 * 우측/하단 컨트롤 패널 — 핵심 카드 3개만 둔다: 기울기 보정 · 곡면 펴기 · 그림자 제거/스캔 필터.
 *
 * 손가락 지우기 조작(`자동 · 브러쉬 · 지우개 · 되돌리기 · 지우기`)은 사진 바로 아래 별도 행의 1줄 스마트 툴바(`ScanPreviewCanvas` — 이미지를 가리지 않는다),
 * 진행/완료/취소/실패 표시는 상단 고정 배너(`FingerProgressBanner`)가 담당한다 — 중복 카드를 두지 않는다.
 */
export default function ScanControlPanel({
  perspectiveOn,
  onPerspectiveChange,
  detection,
  croppedSource = false,
  uvdocOn,
  uvdocReady,
  uvdocPreparing,
  uvdocProgress,
  uvdocRunning,
  uvdocElapsedMs,
  uvdocError,
  onToggleUvdoc,
  adjustingCorners,
  onOpenCornerAdjust,
  onApplyCorners,
  onCancelCorners,
  onResetCorners,
  cornerAutoBusy = false,
  cornerAutoStatus = null,
  onAutoDetectCorners,
  removeShadow,
  onRemoveShadowChange,
  filterMode,
  onFilterModeChange,
}: ScanControlPanelProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <section
        data-testid="perspective-section"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
            <ScanLine className="h-4 w-4 text-blue-600" aria-hidden />
            기울기 보정
          </h3>
          <Switch
            checked={perspectiveOn}
            onChange={onPerspectiveChange}
            testId="toggle-perspective"
            label="기울기 보정"
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="break-keep text-[11.5px] text-slate-500">
            {croppedSource
              ? '촬영할 때 문서 테두리로 이미 잘라 낸 상태입니다'
              : detection?.detected
                ? '문서 모서리 자동 감지됨'
                : '자동 감지 실패 — 기본 영역'}
          </p>
        </div>
        {adjustingCorners ? (
          <div className="mt-2.5 space-y-2">
            <p className="break-keep rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-blue-700 ring-1 ring-blue-200">
              {uvdocOn
                ? '곡면을 편 이미지 위의 파란 핸들 4개를 문서 모서리에 맞춘 뒤 적용하세요. 취소하면 변경한 모서리가 되돌아갑니다.'
                : '원본 이미지 위의 파란 핸들 4개를 문서 모서리에 맞춘 뒤 적용하세요. 취소하면 변경한 모서리가 되돌아갑니다.'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="soft"
                size="sm"
                data-testid="corner-auto-detect"
                disabled={cornerAutoBusy}
                loading={cornerAutoBusy}
                onClick={onAutoDetectCorners}
                icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
              >
                자동 인식
              </Button>
              <Button
                size="sm"
                data-testid="corner-apply"
                onClick={onApplyCorners}
                icon={<Check className="h-3.5 w-3.5" aria-hidden />}
              >
                기울기 보정 적용
              </Button>
              <Button variant="secondary" size="sm" data-testid="corner-cancel" onClick={onCancelCorners}>
                취소
              </Button>
              <button
                type="button"
                data-testid="corner-reset"
                onClick={onResetCorners}
                className="ml-auto text-[11px] font-semibold text-blue-600 hover:underline"
              >
                모서리 초기화
              </button>
            </div>
            {cornerAutoStatus && (
              <p
                data-testid="corner-auto-status"
                role="status"
                data-tone={cornerAutoStatus.startsWith('자동으로 찾지 못') ? 'warn' : 'ok'}
                className={cn(
                  'break-keep rounded-lg px-2.5 py-1.5 text-[11.5px] leading-relaxed ring-1',
                  cornerAutoStatus.startsWith('자동으로 찾지 못')
                    ? 'bg-amber-50 text-amber-700 ring-amber-200'
                    : 'bg-emerald-50 text-emerald-700 ring-emerald-200',
                )}
              >
                {cornerAutoStatus}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              data-testid="corner-adjust-open"
              onClick={onOpenCornerAdjust}
              icon={<Crop className="h-3.5 w-3.5" aria-hidden />}
            >
              모서리 다시 맞추기
            </Button>
            <p className="min-w-0 flex-1 basis-40 break-keep text-[11px] leading-snug text-slate-500">
              {uvdocOn
                ? '자동 감지가 어긋났다면 곡면을 편 이미지 위에서 모서리를 직접 조정해 배경을 잘라냅니다.'
                : '자동 감지가 어긋났다면 원본 위에서 모서리를 직접 조정합니다.'}
            </p>
          </div>
        )}
        {!adjustingCorners && !croppedSource && detection && !detection.detected && (
          <p
            data-testid="detect-hint"
            className="mt-1.5 break-keep rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-amber-700 ring-1 ring-amber-200"
          >
            문서 모서리를 자동으로 찾지 못했습니다. 모서리 다시 맞추기를 눌러 파란 핸들 4개를 문서
            영역에 맞춰 주세요.
          </p>
        )}
      </section>

      <section
        data-testid="uvdoc-section"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-800">
            <BookOpen className="h-4 w-4 text-indigo-600" aria-hidden />
            곡면 펴기
          </h3>
          <Switch
            checked={uvdocOn}
            onChange={onToggleUvdoc}
            testId="toggle-uvdoc"
            label="곡면 펴기"
          />
        </div>
        <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
          휘어진 책 페이지와 기울기를 반듯하게 폅니다. 처음 한 번만 준비하고, 다음부터는 바로
          적용됩니다.
        </p>

        {uvdocPreparing && uvdocProgress && (
          <div className="mt-2.5 space-y-1.5">
            <ModelProgressBar
              percent={uvdocProgress.percent}
              loadedBytes={uvdocProgress.loadedBytes}
              totalBytes={uvdocProgress.totalBytes || UVDOC_MODEL_SIZE_BYTES}
              phase={uvdocProgress.phase}
              label={modelProgressLabel('uvdoc', uvdocProgress.phase)}
              ariaLabel="곡면 펴기 준비 진행률"
              onCancel={() => onToggleUvdoc(false)}
            />
            <p className="break-keep text-[11px] leading-snug text-slate-500">
              준비가 끝나면{' '}
              <strong className="font-semibold text-slate-600">
                곡면 펴기 → 모서리 크롭 → 손가락 지우기 → 그림자 제거·스캔 필터
              </strong>{' '}
              순서로 자동 적용됩니다. 취소하면 기존 보정 상태가 그대로 유지됩니다.
            </p>
          </div>
        )}

        {uvdocError && (
          <div
            data-testid="uvdoc-error"
            role="alert"
            className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-red-700"
          >
            <p className="flex items-start gap-1.5 break-keep font-medium">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{uvdocError}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                variant="soft"
                size="sm"
                data-testid="uvdoc-retry"
                onClick={() => onToggleUvdoc(true)}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />}
              >
                다시 시도
              </Button>
              <span className="break-keep text-[11px] text-red-600/80">
                토글을 끄면 기존 보정 설정으로 그대로 돌아갑니다.
              </span>
            </div>
          </div>
        )}

        {uvdocOn && uvdocReady ? (
          <p
            data-testid="uvdoc-status"
            className="mt-2.5 break-keep rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-indigo-700 ring-1 ring-indigo-200"
          >
            {uvdocRunning
              ? '곡면 펴는 중…'
              : uvdocElapsedMs !== null
                ? '곡면 펴기 적용 완료'
                : '곡면 펴기 사용 중'}
          </p>
        ) : (
          !uvdocPreparing &&
          !uvdocError &&
          uvdocReady && (
            <p data-testid="uvdoc-status" className="mt-2 text-[11px] text-slate-500">
              준비 완료 · 다시 켜면 바로 적용됩니다.
            </p>
          )
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
            <SlidersHorizontal className="h-4 w-4 text-blue-600" aria-hidden />
            그림자 제거 · 스캔 필터
          </h3>
          <Switch
            checked={removeShadow}
            onChange={onRemoveShadowChange}
            testId="toggle-shadow"
            label="그림자 제거"
          />
        </div>
        <div className="mt-2.5 grid grid-cols-4 gap-1.5" role="group" aria-label="스캔 필터">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.mode}
              type="button"
              data-testid={`filter-${option.mode}`}
              data-recommended={option.recommended ? 'true' : 'false'}
              aria-pressed={filterMode === option.mode}
              onClick={() => onFilterModeChange(option.mode)}
              className={cn(
                'relative h-8 rounded-lg border text-[12px] font-semibold transition-colors',
                filterMode === option.mode
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700',
              )}
            >
              {option.label}
              {option.recommended && (
                <span
                  data-testid="filter-recommended-badge"
                  className="pointer-events-none absolute -right-1 -top-1.5 rounded bg-blue-600 px-1 py-px text-[8.5px] font-bold leading-none text-white shadow-sm"
                >
                  추천
                </span>
              )}
            </button>
          ))}
        </div>
        <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-slate-500">
          어두운 그늘과 조명 차이를 밝고 균일하게 폅니다. 기본 추천은 도장과 빨간 글씨 색까지 그대로
          살리는 ‘컬러’입니다. ‘원본’은 색감·명암 필터 없이 원본 색감을 유지합니다 (선택한 기울기·곡면·손가락·그림자
          보정은 그대로 적용).
        </p>
      </section>

    </div>
  );
}
