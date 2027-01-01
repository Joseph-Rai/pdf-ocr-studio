import i18n from '../i18n';
import { downloadBlob } from './download';
import { baseName } from './format';

/** 인식된 텍스트를 UTF-8 `.txt` 파일로 저장한다. 서버를 거치지 않는다. */
export function downloadTextFile(text: string, fileName: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, fileName);
}

/** 원본 파일 이름에서 `.txt` 다운로드 파일명을 만든다. (예: `receipt.png` → `receipt.txt`) */
export function ocrTxtFileName(sourceName: string, fallback = 'ocr-text'): string {
  const stem = baseName(sourceName).trim();
  return `${stem || fallback}.txt`;
}

/** 완료 화면의 페이지별 인식 텍스트를 페이지 구분선(`--- 1페이지 ---`)과 함께 하나의 `.txt` 본문으로 합친다. */
export function buildCombinedOcrText(pages: { text: string }[]): string {
  const sections = pages.map(
    (page, index) => `${i18n.t('ocr.txtPageDivider', { 0: index + 1 })}\n${page.text.trim()}`,
  );
  return `${sections.join('\n\n')}\n`;
}
