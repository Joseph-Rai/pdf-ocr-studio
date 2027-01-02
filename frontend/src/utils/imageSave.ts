/**
 * 워크플로 이미지 저장 공용 헬퍼 — Doc Scanner · Image → PDF 의 모든 선택/확대 UI 가 함께 쓴다.
 *
 * - **1장**: 모달 없이 즉시 이미지 파일(원본 그대로 또는 보정된 JPG)을 내려받는다.
 * - **2장 이상**: SweetAlert2 ZIP 파일명 입력 모달(`promptZipFileName`)을 거쳐 ZIP 으로 묶어 내려받는다.
 *   (브라우저 다중 다운로드 차단을 피하려고 개별 연속 다운로드는 쓰지 않는다)
 * - 모든 처리는 브라우저 안에서만 이뤄지며 파일은 서버로 보내지 않는다.
 */
import { promptZipFileName } from './alerts';
import { trackEvent } from './analytics';
import { downloadBlob } from './download';
import { baseName } from './format';
import type { WorkflowFile } from '../store/usePdfWorkflowStore';

/** 저장할 수 있는 항목인지 — 이미지 타일만 대상(PDF 페이지 타일은 제외). */
export function isSavableImage(file: WorkflowFile): boolean {
  return file.kind === 'image';
}

/** 다운로드 파일명 — 보정본이면 보정된 JPG 이름, 아니면 첨부 원본 이름. */
export function imageDownloadName(file: WorkflowFile): string {
  const name = file.file.name?.trim();
  return name || 'image.jpg';
}

/** ZIP 파일명 기본값(확장자 제외) — 첫 이미지 이름에서 확장자를 뗀 값, 없으면 `images`. */
export function defaultImageZipBase(files: WorkflowFile[]): string {
  const first = files[0];
  const base = first ? baseName(imageDownloadName(first)).trim() : '';
  return base || 'images';
}

/** ZIP 안에서 이름이 겹치지 않게 `name`, `name-2`, `name-3` … 으로 구분한다. */
export function uniqueImageEntryNames(files: WorkflowFile[]): string[] {
  const used = new Set<string>();
  return files.map((file) => {
    const original = imageDownloadName(file);
    const dot = original.lastIndexOf('.');
    const stem = dot > 0 ? original.slice(0, dot) : original;
    const ext = dot > 0 ? original.slice(dot) : '';
    let candidate = original;
    let index = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${stem}-${index}${ext}`;
      index += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export type ImageSaveOutcome = 'empty' | 'single' | 'zip' | 'canceled';

/**
 * 이미지 항목들을 저장한다.
 * - 1장 → 즉시 다운로드
 * - 2장 이상 → ZIP 파일명 모달 → ZIP 다운로드 (취소하면 아무것도 하지 않는다)
 */
export async function saveWorkflowImages(files: WorkflowFile[]): Promise<ImageSaveOutcome> {
  const targets = files.filter(isSavableImage);
  if (targets.length === 0) return 'empty';

  if (targets.length === 1) {
    downloadBlob(targets[0].file, imageDownloadName(targets[0]));
    trackEvent('image_download', { count: 1, method: 'single' });
    return 'single';
  }

  const defaultBase = defaultImageZipBase(targets);
  const entered = await promptZipFileName(defaultBase);
  if (!entered) return 'canceled';

  const { createZip } = await import('./zip');
  const names = uniqueImageEntryNames(targets);
  const zipBlob = await createZip(
    targets.map((file, index) => ({ name: names[index], data: file.file })),
  );
  downloadBlob(zipBlob, `${entered}.zip`);
  trackEvent('zip_download', { image_count: targets.length, source: 'image_save' });
  return 'zip';
}
