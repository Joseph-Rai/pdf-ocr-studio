/**
 * SweetAlert2(swal2) 공통 알림 헬퍼.
 *
 * - 앱 디자인 톤(둥근 모서리 · 파란 확인 버튼 · 깔끔한 한글 `break-keep`)에 맞춘 기본 테마를 쓴다.
 * - 새로고침/이탈 경고, 스캔 설정(카메라 자동 보정 기본값), 별도 보정 확인(항목 선택), 작업 취소 확인,
 *   오류 알림을 제공한다.
 * - 화면에 보이는 문구에는 내부 구현 용어(모델명·엔진명·용량·단위 등)를 쓰지 않고 쉬운 한국어만 쓴다.
 */
import Swal, { type SweetAlertOptions } from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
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

/** 카메라 자동 보정 · 별도 보정 모달의 기본값 — 개별 보정 모달과 같은 기본값(기울기 ON · 곡면 OFF · 손가락 OFF · 그림자 ON · 컬러(추천)). */
export const DEFAULT_BATCH_ENHANCE_CHOICE: BatchEnhanceChoice = {
  usePerspective: true,
  useUvdoc: false,
  removeFinger: false,
  removeShadow: true,
  filter: 'color',
};

interface EnhanceToggleDef {
  key: keyof Pick<BatchEnhanceChoice, 'usePerspective' | 'useUvdoc' | 'removeFinger' | 'removeShadow'>;
  /** input name · data-testid 접미사 (내부 식별자 — 화면에 보이지 않음) */
  slug: 'perspective' | 'uvdoc' | 'finger' | 'shadow';
  step: string;
  label: string;
  description: string;
}

const ENHANCE_TOGGLES: EnhanceToggleDef[] = [
  {
    key: 'usePerspective',
    slug: 'perspective',
    step: '①',
    label: '기울기 보정 (테두리 자르기)',
    description: '기울어진 문서의 모서리를 찾아 배경을 잘라 냅니다',
  },
  {
    key: 'useUvdoc',
    slug: 'uvdoc',
    step: '②',
    label: '곡면 펴기',
    description: '휘어진 책 페이지와 기울기를 반듯하게 폅니다',
  },
  {
    key: 'removeFinger',
    slug: 'finger',
    step: '③',
    label: '손가락 자동 제거',
    description: '가장자리에 잡힌 손가락을 자동으로 지웁니다',
  },
  {
    key: 'removeShadow',
    slug: 'shadow',
    step: '④',
    label: '그림자 제거',
    description: '어두운 그늘과 조명을 밝고 균일하게 폅니다',
  },
];

const FILTER_ITEMS: Array<{ value: BatchFilterOption; label: string; recommended?: boolean }> = [
  { value: 'original', label: '원본' },
  { value: 'color', label: '컬러', recommended: true },
  { value: 'gray', label: '그레이' },
  { value: 'bw', label: '흑백' },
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
 * 새로고침 경고 (F5 · Ctrl+R · Cmd+R 가로채기).
 * 확인(`새로고침`)을 누른 경우에만 true 를 돌려준다.
 */
export async function confirmReloadWarning(): Promise<boolean> {
  const result = await Swal.fire({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: '새로고침하시겠습니까?',
    text: '새로고침하면 진행 중인 작업이 모두 사라집니다. 계속할까요?',
    confirmButtonText: '새로고침',
    cancelButtonText: '계속 작업하기',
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
  const result = await Swal.fire({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: '스캔 보정을 취소할까요?',
    html: `<p class="break-keep">남은 <strong class="font-semibold text-slate-700">${safeCount}장</strong>의 작업이 취소됩니다.<br/>지금 처리 중인 한 장은 마무리될 수 있습니다.</p>`,
    confirmButtonText: '작업 취소',
    cancelButtonText: '계속 진행',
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
  const result = await Swal.fire({
    ...BASE_OPTIONS,
    icon: 'question',
    iconColor: '#4f46e5',
    title: '원본으로 되돌릴까요?',
    html: `<p class="break-keep">선택한 <strong class="font-semibold text-slate-700">${safeCount}장</strong>의 보정을 모두 지우고<br/>첨부한 원본(카메라 촬영본은 사각 스캔본)으로 되돌립니다.</p>`,
    confirmButtonText: '원본 되돌리기',
    cancelButtonText: '취소',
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
          <span>${option.label}</span>
        </span>
        <span class="mt-0.5 block break-keep text-[11px] leading-snug text-slate-500">${option.description}</span>
      </span>
    </label>`;
}

function filterOptionHtml(
  prefix: string,
  value: BatchFilterOption,
  label: string,
  checked: boolean,
  recommended = false,
): string {
  return `
    <label class="relative flex cursor-pointer select-none items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-2 text-center text-[12px] font-semibold text-slate-600 transition-colors hover:border-blue-200 has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-700">
      <input type="radio" name="${prefix}-filter" value="${value}"${checked ? ' checked' : ''} class="sr-only" data-testid="${prefix}-filter-${value}" />
      <span class="whitespace-nowrap">${label}</span>
      ${recommended ? '<span class="rounded bg-blue-600 px-1 py-0.5 text-[9.5px] font-bold text-white">추천</span>' : ''}
    </label>`;
}

/** 보정 단계 체크박스 4종 + 스캔 필터 4종 HTML (초기값 반영). */
function buildEnhanceFieldsHtml(prefix: string, initial: BatchEnhanceChoice): string {
  return `
        <fieldset class="mt-3.5">
          <legend class="mb-1.5 break-keep text-[12px] font-semibold text-slate-700">
            보정 단계 <span class="font-normal text-slate-400">(위에서부터 순서대로 적용)</span>
          </legend>
          <div class="space-y-1.5">
            ${ENHANCE_TOGGLES.map((option) => toggleOptionHtml(prefix, option, initial[option.key])).join('')}
          </div>
        </fieldset>
        <fieldset class="mt-3">
          <legend class="mb-1.5 text-[12px] font-semibold text-slate-700">스캔 필터</legend>
          <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            ${FILTER_ITEMS.map((item) =>
              filterOptionHtml(prefix, item.value, item.label, initial.filter === item.value, item.recommended),
            ).join('')}
          </div>
          <p class="mt-1.5 break-keep text-[11px] leading-snug text-slate-500">‘원본’은 색감·명암 필터 없이 원본 색감을 유지합니다 (선택한 기울기·곡면·손가락·그림자 보정은 그대로 적용).</p>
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
  const result = await Swal.fire<BatchEnhanceChoice>({
    ...BASE_OPTIONS,
    title: '스캔 설정',
    html: `
      <div class="text-left">
        <p class="break-keep text-[13px] leading-relaxed text-slate-600">
          카메라로 촬영하면 문서 테두리를 따라 <strong class="font-semibold text-slate-800">사각 스캔본</strong>으로 추가한 뒤<br/>
          아래 설정으로 <strong class="font-semibold text-slate-800">자동 보정</strong>됩니다.<br/>
          파일로 추가한 이미지는 원본 그대로 추가됩니다.
        </p>
        ${buildEnhanceFieldsHtml('scan-default', initial)}
      </div>`,
    confirmButtonText: '저장',
    cancelButtonText: '취소',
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
  const result = await Swal.fire<BatchEnhanceChoice>({
    ...BASE_OPTIONS,
    icon: 'question',
    iconColor: '#4f46e5',
    title: '스캔 보정',
    html: `
      <div class="text-left">
        <p class="break-keep text-[13px] leading-relaxed text-slate-600">
          이미지 <strong class="font-semibold text-slate-800">${safeCount}장</strong>을 한 장씩 순서대로 보정합니다.<br/>
          적용할 항목을 확인한 뒤 시작하세요. 페이지를 이동해도 작업이 계속 진행됩니다.
        </p>
        ${buildEnhanceFieldsHtml('scan-batch', initial)}
      </div>`,
    confirmButtonText: '시작',
    cancelButtonText: '취소',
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
  const lead =
    reason === 'uvdoc'
      ? '곡면 펴기를 바꾸면 원본에서 다시 계산해야 해서 <strong class="font-semibold text-slate-700">지운 손가락이 다시 나타납니다.</strong>'
      : reason === 'perspective'
        ? '기울기 보정을 끄면 잘라 낸 바깥 영역까지 원본에서 다시 꺼내야 해서 <strong class="font-semibold text-slate-700">지운 손가락이 다시 나타납니다.</strong>'
        : '모서리를 바꾸면 원본에서 다시 계산해야 해서 <strong class="font-semibold text-slate-700">지운 손가락이 다시 나타납니다.</strong>';
  const result = await Swal.fire({
    ...BASE_OPTIONS,
    icon: 'warning',
    iconColor: '#f59e0b',
    title: '원본에서 다시 계산할까요?',
    html: `<p class="break-keep">${lead}<br/>원본에서 다시 계산하면 지운 손가락을 다시 지워야 합니다. 계속할까요?</p>`,
    confirmButtonText: '계속',
    cancelButtonText: '취소',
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
  const result = await Swal.fire<string>({
    ...BASE_OPTIONS,
    title: 'ZIP 파일명',
    html: `<p class="break-keep">저장할 ZIP 파일 이름을 입력하세요.</p>`,
    input: 'text',
    inputValue: fallback,
    inputPlaceholder: '예: 스캔파일',
    inputAttributes: {
      'aria-label': 'ZIP 파일명',
      'data-testid': 'zip-filename-input',
      maxlength: '80',
      autocapitalize: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
    },
    confirmButtonText: '다운로드',
    cancelButtonText: '취소',
    showCancelButton: true,
    focusConfirm: false,
    inputValidator: (value) =>
      finalizeFileNamePart(value ?? '', '', '.zip') ? null : '파일명을 입력해 주세요.',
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
  await Swal.fire({
    ...BASE_OPTIONS,
    icon: 'error',
    iconColor: '#dc2626',
    title,
    text,
    confirmButtonText: '확인',
    showCancelButton: false,
  });
}
