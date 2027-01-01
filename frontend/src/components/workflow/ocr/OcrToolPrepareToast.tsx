import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface OcrToolPrepareToastProps {
  /** 0~100 진행률 */
  percent: number;
  /** 준비 중인 대상 언어 이름 (예: 한국어 (영어 포함)) */
  langsLabel: string;
  /** 내려받은 바이트 — 있으면 실제 MB 진행을 함께 보여 준다 */
  loadedBytes?: number;
  /** 전체 바이트 */
  totalBytes?: number;
}

function formatMb(bytes: number): string {
  return (Math.max(0, bytes) / (1024 * 1024)).toFixed(1);
}

/**
 * 무료 AI 텍스트 인식 도구 준비 상단 토스트 배너.
 *
 * - `ModelProgressBar` · `ScanQueueProgressBar` 와 같은 상단 고정(`fixed`) 논블로킹 토스트 레이어
 *   (`pointer-events-none`, 화면을 어둡게 가리지 않는다)로 띄운다.
 * - 선택한 언어의 인식 모델이 아직 이 기기에 없어 실제로 내려받는 동안에만 뜬다
 *   (`localProgress.phase === 'downloading'`). 이미 저장돼 있으면 이 단계가 없어 깜빡임이 없다.
 * - 제목 · 짧은 안내 문장과 0%→100% 진행률 바를 보여 주고, 내려받은 용량(MB)을 함께 표시한다
 *   (예: `3.2 / 18.2 MB · 18%`). 내려받기가 끝나면 저절로 사라져 각 페이지 타일 위 스피너 인식으로 이어진다.
 * - 화면 문구에 기술 용어를 쓰지 않는다.
 */
export default function OcrToolPrepareToast({
  percent,
  langsLabel,
  loadedBytes,
  totalBytes,
}: OcrToolPrepareToastProps) {
  const { t } = useTranslation();
  if (typeof document === 'undefined') return null;
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(percent) ? percent : 0)));
  const hasBytes =
    typeof loadedBytes === 'number' &&
    typeof totalBytes === 'number' &&
    Number.isFinite(loadedBytes) &&
    Number.isFinite(totalBytes) &&
    totalBytes > 0;
  const progressText = hasBytes
    ? `${formatMb(loadedBytes)} / ${formatMb(totalBytes)} MB · ${clamped}%`
    : `${clamped}%`;

  return createPortal(
    <div
      data-testid="ocr-tool-prepare-toast-layer"
      className="pointer-events-none fixed inset-x-0 top-14 z-50 flex justify-center px-3 pt-1.5 md:top-16 md:pt-2"
    >
      <div
        data-testid="ocr-tool-prepare-toast"
        data-percent={clamped}
        data-loaded-bytes={hasBytes ? Math.round(loadedBytes) : undefined}
        data-total-bytes={hasBytes ? Math.round(totalBytes) : undefined}
        role="status"
        aria-live="polite"
        aria-label={t('ocr.tool.prepareAria')}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-blue-200 bg-white/95 px-3.5 py-2.5 text-slate-700 shadow-lg shadow-blue-900/15 backdrop-blur-md"
      >
        <div className="flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" aria-hidden />
          <p
            data-testid="ocr-tool-prepare-title"
            className="min-w-0 flex-1 break-keep text-[12.5px] font-semibold text-slate-800"
          >
            {t('ocr.tool.prepareTitle')}{' '}
            <span data-testid="ocr-tool-prepare-percent" className="tabular-nums text-blue-700">
              ({progressText})
            </span>
          </p>
        </div>
        <p
          data-testid="ocr-tool-prepare-desc"
          className="mt-0.5 break-keep pl-5 text-[11px] leading-4 text-slate-500"
        >
          {t('ocr.tool.prepareDesc', { 0: langsLabel })}
        </p>
        <div
          data-testid="ocr-tool-prepare-bar"
          role="progressbar"
          aria-label={t('ocr.tool.prepareAria')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clamped}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100"
        >
          <div
            data-testid="ocr-tool-prepare-fill"
            style={{ width: `${clamped}%` }}
            className="h-full rounded-full bg-blue-600 transition-[width] duration-150"
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
