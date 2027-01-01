import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface OcrToolPrepareModalProps {
  /** 0~100 진행률 */
  percent: number;
  /** 준비 중인 대상 언어 이름 (예: 한국어 · 영어) */
  langsLabel: string;
}

/**
 * 무료 텍스트 인식 도구 준비 팝업.
 *
 * - 선택한 언어의 인식 데이터가 아직 이 기기에 없어 실제로 내려받는 동안에만 뜬다
 *   (`localProgress.phase === 'downloading'`). 이미 저장돼 있으면 이 단계가 없어 깜빡임이 없다.
 * - 가운데 팝업에 제목 · 안내 문장과 0%→100% 진행률 바를 보여 주고, 내려받기가 끝나면
 *   (다음 단계로 넘어가면) 저절로 닫혀 각 페이지 타일 위 스피너 인식으로 이어진다.
 * - 화면 문구에 기술 용어를 쓰지 않는다.
 */
export default function OcrToolPrepareModal({ percent, langsLabel }: OcrToolPrepareModalProps) {
  const { t } = useTranslation();
  if (typeof document === 'undefined') return null;
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return createPortal(
    <div
      data-testid="ocr-tool-prepare-modal"
      data-percent={clamped}
      role="dialog"
      aria-modal="true"
      aria-label={t('ocr.tool.prepareAria')}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 px-6 backdrop-blur-sm"
    >
      <div
        data-testid="ocr-tool-prepare-dialog"
        className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-900/10 sm:max-w-sm sm:p-6"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p
              data-testid="ocr-tool-prepare-title"
              className="break-keep text-[14px] font-bold text-slate-900"
            >
              {t('ocr.tool.prepareTitle')}
            </p>
            <p className="mt-0.5 break-keep text-[11.5px] font-medium leading-snug text-slate-500">
              {t('ocr.tool.prepareDesc', { 0: langsLabel })}
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2.5">
          <div
            data-testid="ocr-tool-prepare-bar"
            role="progressbar"
            aria-label={t('ocr.tool.prepareAria')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped}
            className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100"
          >
            <span
              data-testid="ocr-tool-prepare-fill"
              style={{ width: `${clamped}%` }}
              className="block h-full rounded-full bg-blue-600 transition-[width] duration-200"
            />
          </div>
          <span
            data-testid="ocr-tool-prepare-percent"
            aria-live="polite"
            className="min-w-[38px] text-right text-[12px] font-bold tabular-nums text-blue-700"
          >
            {clamped}%
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
