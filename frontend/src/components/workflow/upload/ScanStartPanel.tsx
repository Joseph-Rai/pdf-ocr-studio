import { Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';

interface ScanStartPanelProps {
  onOpenCamera: () => void;
}

/**
 * Doc Scanner 빈 화면 — 파일 첨부 · 드래그 앤 드롭 없이 **카메라 촬영만** 안내한다.
 * (`Image → PDF` · `PDF → Image` 의 `ImageDropZone` 과 달리 끌어다 놓기 · `파일 추가` · 이미지 안내가 없다)
 */
export default function ScanStartPanel({ onOpenCamera }: ScanStartPanelProps) {
  const { t } = useTranslation();
  return (
    <div
      data-testid="scan-start-panel"
      className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-10 text-center md:py-14"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 md:h-16 md:w-16">
        <Camera className="h-7 w-7 md:h-8 md:w-8" aria-hidden />
      </span>
      <p className="mt-3.5 text-[15px] font-semibold text-slate-800 md:mt-4 md:text-lg">
        {t('upload.scan.startTitle')}
      </p>
      <p className="mt-1 break-keep text-[12px] text-slate-500 md:text-sm">
        {t('upload.scan.startDesc')}
      </p>
      <Button
        variant="accent"
        size="lg"
        data-testid="upload-camera-empty"
        onClick={onOpenCamera}
        icon={<Camera className="h-5 w-5" aria-hidden />}
        className="mt-4 px-5 md:mt-5"
      >
        {t('upload.camera')}
      </Button>
    </div>
  );
}
