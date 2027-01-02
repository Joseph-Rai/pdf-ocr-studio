import { create } from 'zustand';
import { prepareFiles, readImageSize } from '../utils/imageFiles';
import type { OcrLine } from '../utils/ocr';
import { rebuildEditedOcrLines } from '../utils/ocrTextEdit';
import type { ScanFilterMode } from '../utils/docScan';
import { defaultLocalOcrLangFor, type LocalOcrLangCode } from '../utils/localOcrLanguages';
import i18n, { currentLanguage } from '../i18n';

export type WorkflowMode = 'image-to-pdf' | 'pdf-to-image' | 'scan';

/** 텍스트 인식 방식 — 무료(브라우저 로컬) / Google API(고품질) */
export type OcrEngine = 'free' | 'google';

/**
 * 마지막으로 저장/일괄 적용된 스캔 보정 옵션 스냅샷 — `baseFile`(필터·그림자 전 컬러본)과 함께 저장해
 * 보정 모달을 다시 열 때 재추론 없이(`LaMa` · `UVDoc` · `DocAligner` 0회) 같은 화면에서 이어 작업한다.
 */
export interface ScanOptionsSnapshot {
  usePerspective: boolean;
  useUvdoc: boolean;
  removeShadow: boolean;
  filter: ScanFilterMode;
  /** 손가락 지우기 결과가 적용된 컬러 기하 보정본인지 */
  inpainted: boolean;
}

/** `replaceFile` 호출 시 함께 넘기는 1층(baseFile) · 옵션 스냅샷. `null`/undefined 이면 초기화한다. */
export interface ScanResultMeta {
  baseFile?: File | null;
  lastScanOptions?: ScanOptionsSnapshot | null;
}

/**
 * 워크플로의 항목 1개.
 * - `image-to-pdf`: 이미지 1장 = 항목 1개(`kind: 'image'`).
 * - `scan`(Doc Scanner): 이미지 1장 = 항목 1개(`kind: 'image'`) — 촬영·첨부 → 보정 → 이미지 저장까지 짧은 동선.
 *   `PDF로 합치기`를 누르면 `promoteScanToPdf`로 파일을 그대로 둔 채 `image-to-pdf`로 이어 간다.
 * - `pdf-to-image`: PDF 1개의 **페이지 1장** = 항목 1개(`kind: 'pdf-page'`).
 *   `sourceFile`(원본 PDF File)은 같은 PDF 의 페이지 항목들이 공유하며, `previewUrl`(썸네일 ObjectURL)은 페이지마다 따로 만든다.
 */
export interface WorkflowFile {
  id: string;
  /** image: 현재 항목의 이미지 파일(보정 후에는 보정 결과) / pdf-page: 페이지가 속한 원본 PDF File (공유 참조) */
  file: File;
  /**
   * image: 최초 첨부·촬영 시점의 **컬러 원본** 스냅샷.
   * 스캔 보정(`replaceFile`)으로 `file`이 보정 결과로 바뀌어도 원본은 여기 그대로 보존된다.
   * → 일괄 보정 큐 · 개별 보정 모달은 항상 이 원본을 입력으로 다시 보정하고,
   *   `원본 되돌리기`(`restoreOriginalFiles`)는 이 파일로 되돌린다. (pdf-page 에는 없다)
   */
  originalFile?: File;
  /**
   * **1층 캐시** — `기울기` + `곡면 펴기` + `손가락 지우기` 가 끝난 **필터 · 그림자 전 컬러본**.
   * 실제 보정/손가락 지우기가 적용된 장에만 저장한다. 보정 모달을 다시 열면 이 파일 + `lastScanOptions`
   * 로 즉시 열어 초기 화면이 `file`(타일 · 돋보기)과 일치하고, 필터 · 그림자 제거만 바꿀 때는
   * 이 캔버스에 필터만 다시 입혀 재추론(`LaMa` · `UVDoc` · `DocAligner`) 0회로 반영한다.
   * `원본 되돌리기`(개별 · 일괄) 시 `undefined` 로 초기화한다. (브라우저 메모리 전용 — 저장소에 남기지 않는다)
   */
  baseFile?: File;
  /** 마지막으로 저장/일괄 적용된 보정 옵션 스냅샷 — `baseFile` 과 함께만 쓰인다. */
  lastScanOptions?: ScanOptionsSnapshot;
  /**
   * 카메라로 촬영한 순간 이미 문서 테두리로 사각 크롭된 스캔본인지.
   * true 면 `originalFile` 이 곧 사각 컬러 스캔본이다 — 다시 4점 크롭하지 않고(테두리 그대로) 보정한다.
   * (파일 첨부로 올린 사진은 false/없음 → 원래 파일 그대로 유지)
   */
  croppedSource?: boolean;
  /** pdf-page: 원본 PDF File 참조 — 여러 페이지 항목이 같은 File 객체를 공유한다 */
  sourceFile?: File;
  kind: 'image' | 'pdf-page';
  /** 타일 미리보기 ObjectURL (이미지: 원본 이미지, PDF 페이지: 썸네일 Blob) */
  previewUrl?: string;
  /** 원본 페이지 · 이미지의 크기(px) */
  width?: number;
  height?: number;
  /** pdf-page: 원본 PDF 파일명 */
  sourceFileName?: string;
  /** pdf-page: 원본 PDF 의 1-based 페이지 번호 */
  pageNumber?: number;
  /** pdf-page: 원본 PDF 전체 페이지 수 */
  sourcePageCount?: number;
  /** pdf-page: 썸네일 이미지 크기(바이트) */
  size?: number;
}

export type PaperSize = 'a4' | 'letter' | 'original';
export type Orientation = 'portrait' | 'landscape' | 'auto';
export type MarginOption = 'none' | 'narrow' | 'normal';
export type OutputFormat = 'png' | 'jpg';
/**
 * 정렬 기준 — 직접(manual, 첨부·이동한 현재 순서 유지) / 이름순(자연 정렬) / 날짜순(파일 수정 시각).
 * `name` · `date` 상태에서 순서를 직접 바꾸면 자동으로 `manual` 로 전환된다.
 */
export type SortCriterion = 'manual' | 'name' | 'date';
/** 정렬 방향 — 오름차순 / 내림차순 */
export type SortDirection = 'asc' | 'desc';
export interface PdfOptions {
  paper: PaperSize;
  orientation: Orientation;
  margin: MarginOption;
}

export interface ImageOptions {
  format: OutputFormat;
  scale: 1 | 2;
}

export interface OcrPageResult {
  fileId: string;
  fileName: string;
  pageIndex: number;
  text: string;
  lines: OcrLine[];
  width: number;
  height: number;
}

export interface GeneratedImage {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  pageIndex: number;
  sourceName: string;
}

export interface WorkflowResult {
  kind: 'pdf' | 'images';
  mode: WorkflowMode;
  /** 다운로드 파일명 (PDF 파일명 또는 ZIP 파일명) */
  fileName: string;
  /** PDF 결과 본문 · 이미지 모드에서는 null (ZIP 은 완료 화면 다운로드 때 선택한 페이지로 만든다) */
  blob: Blob | null;
  images: GeneratedImage[];
  pageCount: number;
  totalBytes: number;
  durationMs: number;
  ocrApplied: boolean;
  ocrPages: OcrPageResult[];
}

export interface WorkflowState {
  mode: WorkflowMode | null;
  /**
   * 메인 화면에서 `Doc Scanner` 카드를 눌러 바로 들어왔을 때 카메라 스캔 모달을 **1회만** 자동으로 연다.
   * `/upload`(UploadStep)가 마운트되면 `consumeScanCameraAutoOpen` 으로 즉시 꺼 버려서
   * 뒤로가기 · 새로고침 · 재진입 때 다시 열리지 않는다. (메모리 전용 — persist 금지)
   */
  scanCameraAutoOpen: boolean;
  files: WorkflowFile[];
  ocrEnabled: boolean;
  /**
   * API 키는 브라우저 메모리(Zustand 상태)에만 둔다. 저장소 · 서버로 보내지 않는다.
   * → 이 store 에는 persist 미들웨어를 붙이지 않는다(localStorage · sessionStorage 저장 금지).
   */
  ocrApiKey: string;
  /** 선택한 텍스트 인식 방식 — 아직 고르지 않았으면 null(첫 화면에서 두 카드 중 선택) */
  ocrEngine: OcrEngine | null;
  /**
   * 무료 AI 인식의 대상 언어(단일 선택) — 앱 UI 언어와 별개로 고르며,
   * 초기값은 사이트 언어와 자동으로 맞춘 기본 언어 하나다.
   */
  ocrLang: LocalOcrLangCode;
  ocrPages: OcrPageResult[];
  /** 텍스트 인식 큐가 실행 중인지 (새로고침 · 이탈 경고 훅에서 사용) */
  ocrRunning: boolean;
  /** 현재 파일 순서의 정렬 기준 — 초기값 `manual`(직접, 첨부 순서 그대로) */
  sortCriterion: SortCriterion;
  /** 이름순 · 날짜순일 때의 정렬 방향 — 초기값 오름차순 */
  sortDirection: SortDirection;
  pdfOptions: PdfOptions;
  imageOptions: ImageOptions;
  result: WorkflowResult | null;
}

export interface WorkflowActions {
  setMode: (mode: WorkflowMode) => void;
  /** `Doc Scanner` 카드 클릭 흐름에서 카메라 스캔 모달 자동 오픈을 1회 예약한다. */
  requestScanCameraAutoOpen: () => void;
  /** 예약된 자동 오픈이 있으면 꺼 버리고 `true` — 없으면 `false` (1회성 소비). */
  consumeScanCameraAutoOpen: () => boolean;
  /** Doc Scanner(`scan`)로 모은 이미지를 그대로 둔 채 `image-to-pdf`(OCR/병합) 단계로 넘긴다. */
  promoteScanToPdf: () => void;
  attachFiles: (
    incoming: File[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<{ added: number; errors: string[] }>;
  removeFile: (id: string) => void;
  /**
   * 기존 항목(같은 순서 · id 유지)을 보정한 새 이미지 파일로 교체한다. 최초 보정이면 지금 파일을 `originalFile`로 스냅샷한다.
   * `meta` 를 넘기면 1층 `baseFile` · `lastScanOptions` 를 함께 저장한다(`null`/undefined 이면 초기화).
   * `meta` 를 생략하면 기존 `baseFile` · `lastScanOptions` 를 그대로 둔다.
   */
  replaceFile: (id: string, file: File, meta?: ScanResultMeta | null) => Promise<boolean>;
  /**
   * 선택한 이미지 항목 중 보정된 항목들을 `originalFile`(첨부 원본 / 카메라 사각 컬러 스캔본)로 한 번에 되돌린다.
   * 순서 · id · `originalFile` 은 그대로 유지하고, 이전 미리보기 ObjectURL 은 1초 뒤 해제한다.
   * 되돌린 장수를 돌려준다. (상태는 브라우저 메모리 전용)
   */
  restoreOriginalFiles: (ids: string[]) => Promise<number>;
  /** 항목을 '카메라 촬영 순간 사각 크롭된 스캔본'으로 표시한다 — 다시 4점 크롭하지 않는다. */
  markCroppedSource: (id: string) => void;
  /** 순서를 옮긴다(드래그 · 묶음 드래그 · 선택 툴바 이동). 순서가 실제로 바뀌면 정렬 기준이 `manual` 로 전환된다. */
  moveFilesTo: (ids: string[], targetId: string | null, before: boolean) => void;
  /** 정렬 기준을 바꾼다. `name` · `date` 는 즉시 1회 재정렬, `manual` 은 현재 순서를 그대로 유지한다. */
  setSortCriterion: (criterion: SortCriterion) => void;
  /** 오름차순 ↔ 내림차순. `name` · `date` 상태이면 즉시 1회 재정렬한다. */
  toggleSortDirection: () => void;
  clearFiles: () => void;
  setApiKey: (value: string) => void;
  setOcrEngine: (engine: OcrEngine) => void;
  setOcrLang: (lang: LocalOcrLangCode) => void;
  setOcrRunning: (value: boolean) => void;
  applyOcr: (pages: OcrPageResult[]) => void;
  /**
   * 인식된 텍스트를 이용자가 직접 고친 결과를 반영한다 — `.txt`(text) 와 Searchable PDF 텍스트 레이어(`lines`)를
   * 함께 갱신하고, 줄 수가 그대로면 원본 줄의 Bounding Box 위치를 그대로 보존한다.
   */
  updateOcrText: (fileId: string, text: string) => void;
  /**
   * 이미지 위 편집기에서 고친 결과를 반영한다 — 각 줄의 원본 `bbox` 를 그대로 유지한 `lines` 를
   * 함께 받아 `.txt`(text) 와 Searchable PDF 텍스트 레이어(`lines`)를 정확히 1:1 로 바꾼다.
   */
  updateOcrLines: (fileId: string, text: string, lines: OcrLine[]) => void;
  skipOcr: () => void;
  setPdfOptions: (value: Partial<PdfOptions>) => void;
  setImageOptions: (value: Partial<ImageOptions>) => void;
  setResult: (result: WorkflowResult) => void;
  reset: () => void;
}

export type PdfWorkflowStore = WorkflowState & WorkflowActions;

function createInitialState(): WorkflowState {
  return {
    mode: null,
    scanCameraAutoOpen: false,
    files: [],
    ocrEnabled: false,
    ocrApiKey: '',
    ocrEngine: null,
    ocrLang: defaultLocalOcrLangFor(currentLanguage()),
    ocrPages: [],
    ocrRunning: false,
    sortCriterion: 'manual',
    sortDirection: 'asc',
    pdfOptions: { paper: 'a4', orientation: 'auto', margin: 'none' },
    imageOptions: { format: 'png', scale: 2 },
    result: null,
  };
}

/** 첨부 파일 미리보기용 ObjectURL 해제 */
function releaseFileUrls(files: WorkflowFile[]): void {
  for (const file of files) if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
}

/**
 * 정렬에 쓰는 표시 이름.
 * - 이미지: 파일명 그대로
 * - PDF 페이지: 원본 PDF 파일명 + 페이지 번호(0 채움) — 같은 PDF 안에서는 페이지 순서를 따릅니다.
 */
function sortName(file: WorkflowFile): string {
  if (file.kind === 'pdf-page') {
    return `${file.sourceFileName ?? file.file.name} ${String(file.pageNumber ?? 1).padStart(6, '0')}`;
  }
  return file.file.name;
}

/** 이름순(자연 정렬: img_2 < img_10) · 날짜순(파일 수정 시각) 비교 */
function compareFiles(
  a: WorkflowFile,
  b: WorkflowFile,
  criterion: Exclude<SortCriterion, 'manual'>,
): number {
  if (criterion === 'name') {
    return sortName(a).localeCompare(sortName(b), 'ko', { numeric: true, sensitivity: 'base' });
  }
  return a.file.lastModified - b.file.lastModified;
}

/** 현재 파일 배열을 기준 · 방향대로 정렬한 결과(순서가 그대로면 빈 객체). */
function sortedFilesState(
  files: WorkflowFile[],
  criterion: Exclude<SortCriterion, 'manual'>,
  direction: SortDirection,
): Partial<WorkflowState> {
  const factor = direction === 'asc' ? 1 : -1;
  // 같은 값(예: 같은 PDF 의 페이지 · 같은 수정 시각)은 방향과 무관하게 원래 상대 순서를 유지한다.
  const indexed = files.map((file, index) => ({ file, index }));
  indexed.sort((a, b) => {
    const diff = compareFiles(a.file, b.file, criterion);
    if (diff !== 0) return diff * factor;
    return a.index - b.index;
  });
  const sorted = indexed.map((entry) => entry.file);
  if (sorted.every((file, index) => file.id === files[index].id)) return {};
  return { files: sorted };
}

/** 생성 결과(이미지 모드)의 ObjectURL 해제 */
function releaseResultUrls(result: WorkflowResult | null): void {
  if (!result) return;
  for (const image of result.images) URL.revokeObjectURL(image.url);
}

/**
 * PDF 변환 · 텍스트 인식 워크플로 전역 상태 (여러 라우트에 걸친 클라이언트 상태).
 *
 * - React Context 대신 Zustand 로 두어, `/` → `/upload` → (`/ocr`) → `/merge` → `/complete`
 *   라우트를 옮겨 다녀도 상태(작업 유형 · 첨부 파일 · 텍스트 인식 설정 · 변환 옵션 · 결과)가 유지된다.
 * - `/ocr`(텍스트 인식)은 Image → PDF 경로에서만 쓴다. PDF → Image 는 `/upload` 에서 바로 변환하는 3단계(`/` → `/upload` → `/complete`)다.
 * - **메모리 전용**: Vision API 키와 파일은 저장소 · 서버에 남기지 않는다. persist 미들웨어 금지.
 * - 새로고침 또는 페이지 이탈 시 초기화된다.
 */
export const usePdfWorkflowStore = create<PdfWorkflowStore>()((set, get) => ({
  ...createInitialState(),

  setMode: (mode) => {
    const previous = get();
    // 같은 작업 유형이면 기존 상태(파일 · 결과)를 그대로 둔다.
    if (previous.mode === mode) return;
    releaseFileUrls(previous.files);
    releaseResultUrls(previous.result);
    set({ ...createInitialState(), mode });
  },

  requestScanCameraAutoOpen: () => set({ scanCameraAutoOpen: true }),

  consumeScanCameraAutoOpen: () => {
    if (!get().scanCameraAutoOpen) return false;
    set({ scanCameraAutoOpen: false });
    return true;
  },

  promoteScanToPdf: () => {
    const current = get();
    if (current.mode !== 'scan') return;
    // 파일 · 보정 결과를 그대로 안고 image-to-pdf 흐름으로 이어 간다(초기화하지 않는다).
    set({ mode: 'image-to-pdf' });
  },

  attachFiles: async (incoming, onProgress) => {
    const mode = get().mode;
    if (!mode) return { added: 0, errors: [i18n.t('store.selectModeFirst')] };
    const { ready, errors } = await prepareFiles(incoming, mode, onProgress);
    if (ready.length > 0) {
      set((state) => ({ files: [...state.files, ...ready] }));
    }
    return { added: ready.length, errors };
  },

  removeFile: (id) => {
    // PDF 페이지 항목은 자기 썸네일 previewUrl 만 해제한다. (공유 sourceFile 은 ObjectURL 이 아니다)
    const target = get().files.find((file) => file.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    set((state) => ({ files: state.files.filter((file) => file.id !== id) }));
  },

  replaceFile: async (id, file, meta) => {
    const mode = get().mode;
    if (!mode) return false;
    const target = get().files.find((item) => item.id === id);
    if (!target) return false;
    const { ready } = await prepareFiles([file], mode);
    const replacement = ready[0];
    if (!replacement) return false;
    // 여전히 같은 위치에 항목이 있는지 다시 확인한다.
    const stillThere = get().files.find((item) => item.id === id);
    if (!stillThere) {
      if (replacement.previewUrl) URL.revokeObjectURL(replacement.previewUrl);
      return false;
    }
    // 최초 보정 전이면 지금 파일을 컬러 원본으로 스냅샷해 둔다 — 이후 보정은 항상 이 원본에서 다시 시작한다.
    // (이미 원본이 있으면 그대로 유지해, 여러 번 보정해도 최초 원본이 손실되지 않는다)
    const originalFile =
      target.kind === 'image' ? (target.originalFile ?? target.file) : undefined;
    const croppedSource = target.kind === 'image' ? target.croppedSource : undefined;
    set((state) => {
      const index = state.files.findIndex((item) => item.id === id);
      if (index < 0) return state;
      const next = [...state.files];
      // 1층(baseFile) · 옵션 스냅샷 — meta 를 넘긴 경우에만 바꾼다(생략 시 기존 값 유지).
      const hasMeta = meta !== undefined;
      const baseFile = hasMeta ? (meta?.baseFile ?? undefined) : target.baseFile;
      const lastScanOptions = hasMeta ? (meta?.lastScanOptions ?? undefined) : target.lastScanOptions;
      next[index] = {
        ...replacement,
        id: target.id,
        kind: target.kind,
        ...(originalFile ? { originalFile } : {}),
        ...(croppedSource ? { croppedSource } : {}),
        ...(baseFile ? { baseFile } : {}),
        ...(lastScanOptions ? { lastScanOptions } : {}),
      };
      return { files: next };
    });
    // 이전 미리보기 ObjectURL 은 새 미리보기로 타일 DOM(<img src>)이 바뀐 뒤에 해제한다.
    // (set 직후 즉시 해제하면 아직 불러오는 중인 썸네일이 해제된 주소를 읽어 콘솔 ERR_FILE_NOT_FOUND 가 난다)
    const stalePreviewUrl = stillThere.previewUrl;
    if (stalePreviewUrl) {
      window.setTimeout(() => URL.revokeObjectURL(stalePreviewUrl), 1000);
    }
    return true;
  },

  restoreOriginalFiles: async (ids) => {
    if (ids.length === 0) return 0;
    const idSet = new Set(ids);
    const targets = get().files.filter(
      (item) =>
        idSet.has(item.id) &&
        item.kind === 'image' &&
        item.originalFile !== undefined &&
        item.file !== item.originalFile,
    );
    if (targets.length === 0) return 0;
    const prepared: Array<{ id: string; file: File; previewUrl: string; width: number; height: number }> =
      [];
    for (const target of targets) {
      const original = target.originalFile;
      if (!original) continue;
      const previewUrl = URL.createObjectURL(original);
      try {
        const size = await readImageSize(previewUrl);
        prepared.push({
          id: target.id,
          file: original,
          previewUrl,
          width: size.width,
          height: size.height,
        });
      } catch {
        // 읽지 못한 항목은 되돌리지 않는다.
        URL.revokeObjectURL(previewUrl);
      }
    }
    if (prepared.length === 0) return 0;
    const byId = new Map(prepared.map((entry) => [entry.id, entry]));
    const stalePreviewUrls: string[] = [];
    set((state) => {
      let changed = false;
      const files = state.files.map((item) => {
        const next = byId.get(item.id);
        if (!next || item.kind !== 'image') return item;
        changed = true;
        if (item.previewUrl) stalePreviewUrls.push(item.previewUrl);
        // 1층(baseFile) · 옵션 스냅샷도 함께 초기화한다 — 원본으로 되돌린 뒤에는 재추론 없이 열 캐시가 없다.
        const restored: WorkflowFile = {
          ...item,
          file: next.file,
          previewUrl: next.previewUrl,
          width: next.width,
          height: next.height,
        };
        delete restored.baseFile;
        delete restored.lastScanOptions;
        return restored;
      });
      return changed ? { files } : state;
    });
    // 적용되지 않은 새 ObjectURL(그사이 삭제된 항목)은 즉시 해제한다.
    const current = get().files;
    for (const entry of prepared) {
      const item = current.find((file) => file.id === entry.id);
      if (!item || item.previewUrl !== entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    }
    // 이전 미리보기 ObjectURL 은 새 미리보기로 타일 DOM(<img src>)이 바뀐 뒤에 해제한다.
    for (const url of stalePreviewUrls) {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return stalePreviewUrls.length;
  },

  markCroppedSource: (id) => {
    set((state) => {
      const index = state.files.findIndex((item) => item.id === id);
      if (index < 0 || state.files[index].croppedSource) return state;
      const next = [...state.files];
      next[index] = { ...next[index], croppedSource: true };
      return { files: next };
    });
  },

  moveFilesTo: (ids, targetId, before) => {    set((state) => {
      const movingIds = new Set(ids);
      // 선택한 카드들의 기존 상대 순서를 그대로 유지한다.
      const moving = state.files.filter((file) => movingIds.has(file.id));
      if (moving.length === 0) return state;
      if (targetId && movingIds.has(targetId)) return state;
      const remaining = state.files.filter((file) => !movingIds.has(file.id));
      let insertAt = remaining.length;
      if (targetId) {
        const targetIndex = remaining.findIndex((file) => file.id === targetId);
        if (targetIndex < 0) return state;
        insertAt = before ? targetIndex : targetIndex + 1;
      }
      const files = [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];
      if (files.every((file, index) => file.id === state.files[index].id)) return state;
      // 수동 이동으로 순서가 실제로 바뀌면 자동으로 '직접' 정렬로 전환한다.
      return { files, sortCriterion: 'manual' };
    });
  },

  setSortCriterion: (criterion) => {
    set((state) => {
      // '직접'은 지금 보이는 순서를 그대로 유지한다(재정렬 없음).
      if (criterion === 'manual') {
        return state.sortCriterion === 'manual' ? state : { sortCriterion: 'manual' };
      }
      return {
        sortCriterion: criterion,
        ...sortedFilesState(state.files, criterion, state.sortDirection),
      };
    });
  },

  toggleSortDirection: () => {
    set((state) => {
      const direction: SortDirection = state.sortDirection === 'asc' ? 'desc' : 'asc';
      if (state.sortCriterion === 'manual') return { sortDirection: direction };
      return {
        sortDirection: direction,
        ...sortedFilesState(state.files, state.sortCriterion, direction),
      };
    });
  },

  clearFiles: () => {
    const previous = get();
    releaseFileUrls(previous.files);
    releaseResultUrls(previous.result);
    set({ files: [], result: null, ocrPages: [], sortCriterion: 'manual', sortDirection: 'asc' });
  },

  setApiKey: (value) => set({ ocrApiKey: value }),

  setOcrEngine: (engine) => set({ ocrEngine: engine }),

  setOcrLang: (lang) => set({ ocrLang: lang }),

  setOcrRunning: (value) => set({ ocrRunning: value }),

  applyOcr: (pages) => set({ ocrEnabled: true, ocrPages: pages }),

  updateOcrText: (fileId, text) => {
    const nextText = text.replace(/\r\n?/g, '\n');
    set((state) => ({
      ocrPages: state.ocrPages.map((page) => {
        if (page.fileId !== fileId || page.text === nextText) return page;
        return {
          ...page,
          text: nextText,
          lines: rebuildEditedOcrLines(page.text, page.lines, nextText, page.width, page.height),
        };
      }),
    }));
  },

  updateOcrLines: (fileId, text, lines) => {
    const nextText = text.replace(/\r\n?/g, '\n');
    set((state) => ({
      ocrPages: state.ocrPages.map((page) => {
        if (page.fileId !== fileId) return page;
        return { ...page, text: nextText, lines };
      }),
    }));
  },

  skipOcr: () => set({ ocrEnabled: false, ocrPages: [] }),

  setPdfOptions: (value) => set((state) => ({ pdfOptions: { ...state.pdfOptions, ...value } })),

  setImageOptions: (value) => set((state) => ({ imageOptions: { ...state.imageOptions, ...value } })),

  setResult: (result) => {
    releaseResultUrls(get().result);
    set({ result });
  },

  reset: () => {
    const previous = get();
    releaseFileUrls(previous.files);
    releaseResultUrls(previous.result);
    set(createInitialState());
  },
}));
