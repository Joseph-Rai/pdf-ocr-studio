/**
 * SweetAlert2(swal2) 공통 알림 헬퍼.
 *
 * - 앱 디자인 톤(둥근 모서리 · 파란 확인 버튼 · 깔끔한 한글 `break-keep`)에 맞춘 기본 테마를 쓴다.
 * - 새로고침/이탈 경고, 스캔 설정(카메라 자동 보정 기본값), 별도 보정 확인(항목 선택), 작업 취소 확인,
 *   오류 알림을 제공한다.
 * - 화면에 보이는 문구에는 내부 구현 용어(모델명·엔진명·용량·단위 등)를 쓰지 않고 쉬운 한국어만 쓴다.
 */
import type { SweetAlertOptions } from 'sweetalert2';
import i18n from '../i18n';
import type { ScanFilterMode } from './docScan';
import { finalizeFileNamePart } from './format';

export type BatchFilterOption = ScanFilterMode;

/** 스캔 보정 옵션 — 실제 파이프라인 순서(① 기울기 보정 → ② 곡면 → ③ 손가락 → ④ 그림자)대로 적용된다. */
export interface BatchEnhanceChoice {
  usePerspective: boolean;
  useUvdoc: boolean;
  removeFinger: boolean;
  removeShadow: boolean;
  filter: ScanFilterMode;
}

/** 카메라 자동 보정 · 별도 보정 모달의 기본값 — 개별 보정 모달과 같은 기본값(기울기 ON · 곡면 OFF · 손가락 ON · 그림자 ON · 컬러(추천)). */
export const DEFAULT_BATCH_ENHANCE_CHOICE: BatchEnhanceChoice = {
  usePerspective: true,
  useUvdoc: false,
  removeFinger: true,
  removeShadow: true,
  filter: 'color',
};

interface EnhanceToggleDef {
  key: keyof Pick<BatchEnhanceChoice, 'usePerspective' | 'useUvdoc' | 'removeFinger' | 'removeShadow'>;
  /** input name · data-testid 접미사 (내부 식별자 — 화면에 보이지 않음) */
  slug: 'perspective' | 'uvdoc' | 'finger' | 'shadow';
  step: string;
  labelKey: string;
  descriptionKey: string;
}

const ENHANCE_TOGGLES: EnhanceToggleDef[] = [
  {
    key: 'usePerspective',
    slug: 'perspective',
    step: '①',
    labelKey: 'alert.enhance.perspective.label',
    descriptionKey: 'alert.enhance.perspective.desc',
  },
  {
    key: 'useUvdoc',
    slug: 'uvdoc',
    step: '②',
    labelKey: 'alert.enhance.uvdoc.label',
    descriptionKey: 'alert.enhance.uvdoc.desc',
  },
  {
    key: 'removeFinger',
    slug: 'finger',
    step: '③',
    labelKey: 'alert.enhance.finger.label',
    descriptionKey: 'alert.enhance.finger.desc',
  },
  {
    key: 'removeShadow',
    slug: 'shadow',
    step: '④',
    labelKey: 'alert.enhance.shadow.label',
    descriptionKey: 'alert.enhance.shadow.desc',
  },
];

const FILTER_ITEMS: Array<{ value: BatchFilterOption; labelKey: string; recommended?: boolean }> = [
  { value: 'original', labelKey: 'alert.filter.original' },
  { value: 'color', labelKey: 'alert.filter.color', recommended: true },
  { value: 'gray', labelKey: 'alert.filter.gray' },
  { value: 'bw', labelKey: 'alert.filter.bw' },
];

const POPUP_CLASS =
  '!w-[min(92vw,26rem)] !rounded-3xl !border !border-slate-200 !bg-white !px-4 !pb-5 !pt-6 !font-sans !text-slate-900 !shadow-2xl sm:!px-6';
const TITLE_CLASS = '!break-keep !text-[17px] !font-bold !leading-snug !text-slate-900';
const HTML_CLASS = '!break-keep !text-[13px] !leading-relaxed !text-slate-600';
const ACTIONS_CLASS = '!mt-5 !flex !w-full !gap-2';
const CONFIRM_CLASS =
  '!inline-flex !h-11 !flex-1 !items-center !justify-center !rounded-xl !bg-blue-600 !px-4 !text-[13px] !font-semibold !text-white !shadow-sm !shadow-blue-600/25 transition-colors hover:!bg-blue-700 focus-visible:!outline-none focus-visible:!ring-2 focus-visible:!ring-blue-500/40';
const CANCEL_CLASS =
  '!inline-flex !h-11 !flex-1 !items-center !justify-center !rounded-xl !border !border-slate-200 !bg-white !px-4 !text-[13px] !font-semibold !text-slate-600 transition-colors hover:!border-slate-300 hover:!bg-slate-50 focus-visible:!outline-none focus-visible:!ring-2 focus-visible:!ring-blue-500/40';

const BASE_OPTIONS: SweetAlertOptions = {
  buttonsStyling: false,
  reverseButtons: true,
  focusCancel: false,
  allowOutsideClick: false,
  customClass: {
    popup: POPUP_CLASS,
    title: TITLE_CLASS,
    htmlContainer: HTML_CLASS,
    actions: ACTIONS_CLASS,
    confirmButton: CONFIRM_CLASS,
    cancelButton: CANCEL_CLASS,
  },
};

/**
 * SweetAlert2(JS + CSS)는 확인 · 경고 모달을 실제로 열 때만 지연 로드한다 —
 * 첫 화면(작업 선택 · 파일 첨부)의 초기 번들에서 빠지고, 한 번 불러오면 캐시된 모듈을 재사용한다.
 */
let swalLoader: Promise<typeof import('sweetalert2')['default']> | null = null;
function loadSwal() {
  if (!swalLoader) {
    swalLoader = Promise.all([
      import('sweetalert2'),
      import('sweetalert2/dist/sweetalert2.min.css'),
    ]).then(([mod]) => mod.default);
  }
  return swalLoader;
}

interface SwalResult<T> {
  isConfirmed: boolean;
  value?: T;
}

async function fireSwal<T = unknown>(options: SweetAlertOptions): Promise<SwalResult<T>> {
  const Swal = await loadSwal();
  const result = await Swal.fire(options);
  return { isConfirmed: result.isConfirmed, value: result.value as T | undefined };
}

/**
 * 새로고침 경고 (F5 · Ctrl+R · Cmd+R 가로채기).
 * 확인(`새로고침`)을 누른 경우에만 true 를 돌려준다.
 */
export async function confirmReloadWarning(): Promise<boolean> {
  const result = await fireSwal({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: i18n.t('alert.reload.title'),
    text: i18n.t('alert.reload.text'),
    confirmButtonText: i18n.t('alert.reload.confirm'),
    cancelButtonText: i18n.t('alert.reload.cancel'),
    showCancelButton: true,
    focusCancel: true,
  });
  return result.isConfirmed;
}

/**
 * 일괄 스캔 보정 취소 확인.
 * 취소(`작업 취소`)를 누른 경우에만 true 를 돌려준다.
 */
export async function confirmCancelBatch(remainingCount: number): Promise<boolean> {
  const safeCount = Math.max(0, Math.round(remainingCount));
  const result = await fireSwal({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: i18n.t('alert.cancelBatch.title'),
    html: i18n.t('alert.cancelBatch.html', { 0: safeCount }),
    confirmButtonText: i18n.t('alert.cancelBatch.confirm'),
    cancelButtonText: i18n.t('alert.cancelBatch.cancel'),
    showCancelButton: true,
    focusCancel: true,
  });
  return result.isConfirmed;
}

/**
 * 목록 선택 툴바 일괄 `원본 되돌리기` 확인.
 * `원본 되돌리기`를 누른 경우에만 true 를 돌려준다.
 */
export async function confirmRestoreOriginals(count: number): Promise<boolean> {
  const safeCount = Math.max(0, Math.round(count));
  const result = await fireSwal({
    ...BASE_OPTIONS,
    icon: 'question',
    iconColor: '#4f46e5',
    title: i18n.t('alert.restore.title'),
    html: i18n.t('alert.restore.html', { 0: safeCount }),
    confirmButtonText: i18n.t('alert.restore.confirm'),
    cancelButtonText: i18n.t('action.cancel'),
    showCancelButton: true,
    focusCancel: true,
  });
  return result.isConfirmed;
}

function toggleOptionHtml(prefix: string, option: EnhanceToggleDef, checked: boolean): string {
  return `
    <label class="flex cursor-pointer select-none items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-blue-200 has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
      <input type="checkbox" name="${prefix}-${option.slug}" data-testid="${prefix}-option-${option.slug}"${checked ? ' checked' : ''} class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600" />
      <span class="min-w-0 flex-1">
        <span class="flex flex-wrap items-center gap-x-1 gap-y-0.5 break-keep text-[12.5px] font-semibold leading-snug text-slate-800">
          <span class="text-[11px] font-bold text-slate-400" aria-hidden="true">${option.step}</span>
          <span>${i18n.t(option.labelKey)}</span>
        </span>
        <span class="mt-0.5 block break-keep text-[11px] leading-snug text-slate-500">${i18n.t(option.descriptionKey)}</span>
      </span>
    </label>`;
}

function filterOptionHtml(
  prefix: string,
  value: BatchFilterOption,
  labelKey: string,
  checked: boolean,
  recommended = false,
): string {
  return `
    <label class="relative flex cursor-pointer select-none items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-2 text-center text-[12px] font-semibold text-slate-600 transition-colors hover:border-blue-200 has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-700">
      <input type="radio" name="${prefix}-filter" value="${value}"${checked ? ' checked' : ''} class="sr-only" data-testid="${prefix}-filter-${value}" />
      <span class="whitespace-nowrap">${i18n.t(labelKey)}</span>
      ${recommended ? `<span class="rounded bg-blue-600 px-1 py-0.5 text-[9.5px] font-bold text-white">${i18n.t('alert.recommended')}</span>` : ''}
    </label>`;
}

/** 보정 단계 체크박스 4종 + 스캔 필터 4종 HTML (초기값 반영). */
function buildEnhanceFieldsHtml(prefix: string, initial: BatchEnhanceChoice): string {
  return `
        <fieldset class="mt-3.5">
          <legend class="mb-1.5 break-keep text-[12px] font-semibold text-slate-700">
            ${i18n.t('alert.enhance.steps')} <span class="font-normal text-slate-400">${i18n.t('alert.enhance.stepsHint')}</span>
          </legend>
          <div class="space-y-1.5">
            ${ENHANCE_TOGGLES.map((option) => toggleOptionHtml(prefix, option, initial[option.key])).join('')}
          </div>
        </fieldset>
        <fieldset class="mt-3">
          <legend class="mb-1.5 text-[12px] font-semibold text-slate-700">${i18n.t('alert.enhance.filterTitle')}</legend>
          <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            ${FILTER_ITEMS.map((item) =>
              filterOptionHtml(prefix, item.value, item.labelKey, initial.filter === item.value, item.recommended),
            ).join('')}
          </div>
          <p class="mt-1.5 break-keep text-[11px] leading-snug text-slate-500">${i18n.t('alert.enhance.filterNote')}</p>
        </fieldset>`;
}

function normalizeBatchFilter(value: string | undefined, fallback: ScanFilterMode = 'color'): ScanFilterMode {
  return value === 'original' || value === 'gray' || value === 'color' || value === 'bw' ? value : fallback;
}

/** 모달 안의 체크 상태를 읽어 보정 옵션으로 돌려준다. */
function readEnhanceChoice(prefix: string, fallback: BatchEnhanceChoice): BatchEnhanceChoice {
  const popup = document.querySelector('.swal2-popup');
  const checkbox = (slug: EnhanceToggleDef['slug']) =>
    popup?.querySelector<HTMLInputElement>(`input[name="${prefix}-${slug}"]`);
  const filterChecked = popup?.querySelector<HTMLInputElement>(`input[name="${prefix}-filter"]:checked`);
  return {
    usePerspective: checkbox('perspective')?.checked ?? fallback.usePerspective,
    useUvdoc: checkbox('uvdoc')?.checked ?? fallback.useUvdoc,
    removeFinger: checkbox('finger')?.checked ?? fallback.removeFinger,
    removeShadow: checkbox('shadow')?.checked ?? fallback.removeShadow,
    filter: normalizeBatchFilter(filterChecked?.value ?? fallback.filter, fallback.filter),
  };
}

/**
 * 스캔 설정 모달 — 카메라로 촬영했을 때 자동으로 적용할 기본 보정값을 수정한다.
 * (파일로 추가한 이미지에는 적용되지 않고, `보정하기` 모달의 초기값으로도 쓰인다.)
 * 취소하면 null, 저장하면 선택한 옵션을 돌려준다.
 */
export async function openScanDefaultsModal(
  currentDefaults: BatchEnhanceChoice = DEFAULT_BATCH_ENHANCE_CHOICE,
): Promise<BatchEnhanceChoice | null> {
  const initial: BatchEnhanceChoice = { ...DEFAULT_BATCH_ENHANCE_CHOICE, ...currentDefaults };
  const result = await fireSwal<BatchEnhanceChoice>({
    ...BASE_OPTIONS,
    title: i18n.t('alert.scanDefaults.title'),
    html: i18n.t('alert.scanDefaults.html', { 0: buildEnhanceFieldsHtml('scan-default', initial) }),
    confirmButtonText: i18n.t('alert.scanDefaults.confirm'),
    cancelButtonText: i18n.t('action.cancel'),
    showCancelButton: true,
    focusConfirm: false,
    preConfirm: () => readEnhanceChoice('scan-default', initial),
  });
  if (!result.isConfirmed || !result.value) return null;
  return {
    usePerspective: result.value.usePerspective !== false,
    useUvdoc: result.value.useUvdoc !== false,
    removeFinger: result.value.removeFinger === true,
    removeShadow: result.value.removeShadow !== false,
    filter: normalizeBatchFilter(result.value.filter, initial.filter),
  };
}

/**
 * 별도(일괄) 스캔 보정 시작 확인 (대상 장수 + 보정 단계 체크박스 4종 + 스캔 필터 4종).
 * `initialOptions`(보통 스캔 기본 설정)가 미리 체크된 상태로 열린다.
 * 취소하면 null, 확인하면 선택한 옵션을 돌려준다.
 */
export async function confirmBatchEnhance(
  targetCount: number,
  initialOptions: BatchEnhanceChoice = DEFAULT_BATCH_ENHANCE_CHOICE,
): Promise<BatchEnhanceChoice | null> {
  const safeCount = Math.max(0, Math.round(targetCount));
  const initial: BatchEnhanceChoice = { ...DEFAULT_BATCH_ENHANCE_CHOICE, ...initialOptions };
  const result = await fireSwal<BatchEnhanceChoice>({
    ...BASE_OPTIONS,
    icon: 'question',
    iconColor: '#4f46e5',
    title: i18n.t('alert.batch.title'),
    html: i18n.t('alert.batch.html', {
      0: safeCount,
      1: buildEnhanceFieldsHtml('scan-batch', initial),
    }),
    confirmButtonText: i18n.t('alert.batch.confirm'),
    cancelButtonText: i18n.t('action.cancel'),
    showCancelButton: true,
    focusConfirm: false,
    preConfirm: () => readEnhanceChoice('scan-batch', initial),
  });
  if (!result.isConfirmed || !result.value) return null;
  return {
    usePerspective: result.value.usePerspective !== false,
    useUvdoc: result.value.useUvdoc !== false,
    removeFinger: result.value.removeFinger === true,
    removeShadow: result.value.removeShadow !== false,
    filter: normalizeBatchFilter(result.value.filter, initial.filter),
  };
}

/**
 * 손가락 지우기 결과를 원본에서 다시 계산해야 하는 변경(곡면 펴기 중 지운 상태에서 기울기 · 곡면 · 모서리 변경)을 확인한다.
 * 확인(`계속`)을 누른 경우에만 true 를 돌려준다.
 */
export type OriginalRecomputeReason = 'perspective' | 'uvdoc' | 'corners';

export async function confirmResetInpaintForOriginal(
  reason: OriginalRecomputeReason = 'perspective',
): Promise<boolean> {
  const lead = i18n.t(`alert.recompute.${reason}`);
  const result = await fireSwal({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: i18n.t('alert.recompute.title'),
    html: i18n.t('alert.recompute.html', { 0: lead }),
    confirmButtonText: i18n.t('alert.recompute.confirm'),
    cancelButtonText: i18n.t('action.cancel'),
    showCancelButton: true,
    focusCancel: true,
  });
  return result.isConfirmed;
}

/**
 * ZIP 다운로드 파일명 입력 모달 (ZIP 다운로드 시에만 연다).
 * 기본 ZIP 이름이 자동으로 채워지고, 확인하면 확장자를 뺀 최종 이름을 돌려준다. 취소하면 null.
 */
export async function promptZipFileName(defaultBase: string): Promise<string | null> {
  const fallback = finalizeFileNamePart(defaultBase, 'images', '.zip');
  const result = await fireSwal<string>({
    ...BASE_OPTIONS,
    title: i18n.t('alert.zip.title'),
    html: i18n.t('alert.zip.html'),
    input: 'text',
    inputValue: fallback,
    inputPlaceholder: i18n.t('alert.zip.placeholder'),
    inputAttributes: {
      'aria-label': i18n.t('alert.zip.title'),
      'data-testid': 'zip-filename-input',
      maxlength: '80',
      autocapitalize: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
    },
    confirmButtonText: i18n.t('action.download'),
    cancelButtonText: i18n.t('action.cancel'),
    showCancelButton: true,
    focusConfirm: false,
    inputValidator: (value) =>
      finalizeFileNamePart(value ?? '', '', '.zip') ? null : i18n.t('alert.zip.required'),
    preConfirm: (value) => finalizeFileNamePart(value ?? '', fallback, '.zip'),
  });
  if (!result.isConfirmed || !result.value) return null;
  return result.value;
}

/** 지금 확인(알림) 창이 열려 있는지 — 모달의 Esc 닫기가 확인 창을 함께 닫지 않게 한다 */
export function isAlertOpen(): boolean {
  return Boolean(document.querySelector('.swal2-container.swal2-shown, .swal2-container.swal2-backdrop-show'));
}

/** 오류 알림 (확인 버튼 하나) */
export async function showErrorAlert(title: string, text: string): Promise<void> {
  await fireSwal({
    ...BASE_OPTIONS,
    icon: 'error',
    iconColor: '#dc2626',
    title,
    text,
    confirmButtonText: i18n.t('alert.ok'),
    showCancelButton: false,
  });
}
