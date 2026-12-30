import { create } from 'zustand';
import { prepareFiles } from '../utils/imageFiles';
import type { OcrLine } from '../utils/ocr';

export type WorkflowMode = 'image-to-pdf' | 'pdf-to-image';

/**
 * 워크플로의 항목 1개.
 * - `image-to-pdf`: 이미지 1장 = 항목 1개(`kind: 'image'`).
 * - `pdf-to-image`: PDF 1개의 **페이지 1장** = 항목 1개(`kind: 'pdf-page'`).
 *   `sourceFile`(원본 PDF File)은 같은 PDF 의 페이지 항목들이 공유하며, `previewUrl`(썸네일 ObjectURL)은 페이지마다 따로 만든다.
 */
export interface WorkflowFile {
  id: string;
  /** image: 첨부한 이미지 파일 / pdf-page: 페이지가 속한 원본 PDF File (공유 참조) */
  file: File;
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
export type OcrLanguage = 'ko+en' | 'ko' | 'en' | 'ja';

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
  /** PDF 결과 본문 · 이미지 모드에서는 ZIP Blob */
  blob: Blob;
  images: GeneratedImage[];
  pageCount: number;
  totalBytes: number;
  durationMs: number;
  ocrApplied: boolean;
  ocrPages: OcrPageResult[];
}

export interface WorkflowState {
  mode: WorkflowMode | null;
  files: WorkflowFile[];
  ocrEnabled: boolean;
  /**
   * API 키는 브라우저 메모리(Zustand 상태)에만 둔다. 저장소 · 서버로 보내지 않는다.
   * → 이 store 에는 persist 미들웨어를 붙이지 않는다(localStorage · sessionStorage 저장 금지).
   */
  ocrApiKey: string;
  ocrLanguage: OcrLanguage;
  ocrPages: OcrPageResult[];
  /** 텍스트 인식 큐가 실행 중인지 (새로고침 · 이탈 경고 훅에서 사용) */
  ocrRunning: boolean;
  pdfOptions: PdfOptions;
  imageOptions: ImageOptions;
  result: WorkflowResult | null;
}

export interface WorkflowActions {
  setMode: (mode: WorkflowMode) => void;
  attachFiles: (
    incoming: File[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<{ added: number; errors: string[] }>;
  removeFile: (id: string) => void;
  /** 기존 항목(같은 순서 · id 유지)을 보정한 새 이미지 파일로 교체한다. */
  replaceFile: (id: string, file: File) => Promise<boolean>;
  moveFilesTo: (ids: string[], targetId: string | null, before: boolean) => void;
  clearFiles: () => void;
  setApiKey: (value: string) => void;
  setOcrLanguage: (value: OcrLanguage) => void;
  setOcrRunning: (value: boolean) => void;
  applyOcr: (pages: OcrPageResult[]) => void;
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
    files: [],
    ocrEnabled: false,
    ocrApiKey: '',
    ocrLanguage: 'ko+en',
    ocrPages: [],
    ocrRunning: false,
    pdfOptions: { paper: 'a4', orientation: 'auto', margin: 'narrow' },
    imageOptions: { format: 'png', scale: 2 },
    result: null,
  };
}

/** 첨부 파일 미리보기용 ObjectURL 해제 */
function releaseFileUrls(files: WorkflowFile[]): void {
  for (const file of files) if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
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
 * - `/ocr`(텍스트 인식)은 Image → PDF 경로에서만 쓴다. PDF → Image 는 `/upload` → `/merge` → `/complete` 4단계다.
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

  attachFiles: async (incoming, onProgress) => {
    const mode = get().mode;
    if (!mode) return { added: 0, errors: ['먼저 작업 유형을 선택해 주세요.'] };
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

  replaceFile: async (id, file) => {
    const mode = get().mode;
    if (!mode) return false;
    const target = get().files.find((item) => item.id === id);
    if (!target) return false;
    const { ready } = await prepareFiles([file], mode);
    const replacement = ready[0];
    if (!replacement) return false;
    // 여전히 같은 위치에 항목이 있는지 다시 확인한다.
    const stillThere = get().files.some((item) => item.id === id);
    if (!stillThere) {
      if (replacement.previewUrl) URL.revokeObjectURL(replacement.previewUrl);
      return false;
    }
    set((state) => {
      const index = state.files.findIndex((item) => item.id === id);
      if (index < 0) return state;
      const next = [...state.files];
      next[index] = { ...replacement, id: target.id, kind: target.kind };
      return { files: next };
    });
    if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
    return true;
  },

  moveFilesTo: (ids, targetId, before) => {
    set((state) => {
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
      return { files };
    });
  },

  clearFiles: () => {
    const previous = get();
    releaseFileUrls(previous.files);
    releaseResultUrls(previous.result);
    set({ files: [], result: null, ocrPages: [] });
  },

  setApiKey: (value) => set({ ocrApiKey: value }),

  setOcrLanguage: (value) => set({ ocrLanguage: value }),

  setOcrRunning: (value) => set({ ocrRunning: value }),

  applyOcr: (pages) => set({ ocrEnabled: true, ocrPages: pages }),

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
