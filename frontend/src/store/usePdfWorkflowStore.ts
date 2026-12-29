import { create } from 'zustand';
import { prepareFiles, type PreparedFile } from '../utils/imageFiles';
import type { OcrLine } from '../utils/ocr';

export type WorkflowMode = 'image-to-pdf' | 'pdf-to-image';

export interface WorkflowFile {
  id: string;
  file: File;
  kind: 'image' | 'pdf';
  previewUrl?: string;
  width?: number;
  height?: number;
  pageCount?: number;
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
  pdfOptions: PdfOptions;
  imageOptions: ImageOptions;
  result: WorkflowResult | null;
}

export interface WorkflowActions {
  setMode: (mode: WorkflowMode) => void;
  attachFiles: (incoming: File[]) => Promise<{ added: number; errors: string[] }>;
  removeFile: (id: string) => void;
  moveFile: (id: string, direction: -1 | 1) => void;
  moveFilesTo: (ids: string[], targetId: string | null, before: boolean) => void;
  clearFiles: () => void;
  setApiKey: (value: string) => void;
  setOcrLanguage: (value: OcrLanguage) => void;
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
 * 5단계 PDF 변환 · OCR 워크플로 전역 상태 (여러 라우트에 걸친 클라이언트 상태).
 *
 * - React Context 대신 Zustand 로 두어, `/` → `/upload` → `/ocr` → `/merge` → `/complete`
 *   라우트를 옮겨 다녀도 상태(작업 유형 · 첨부 파일 · OCR 설정 · 변환 옵션 · 결과)가 유지된다.
 * - **메모리 전용**: OCR API 키와 파일은 저장소 · 서버에 남기지 않는다. persist 미들웨어 금지.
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

  attachFiles: async (incoming) => {
    const mode = get().mode;
    if (!mode) return { added: 0, errors: ['먼저 작업 유형을 선택해 주세요.'] };
    const { ready, errors } = await prepareFiles(incoming, mode);
    if (ready.length > 0) {
      set((state) => ({ files: [...state.files, ...(ready as PreparedFile[])] }));
    }
    return { added: ready.length, errors };
  },

  removeFile: (id) => {
    const target = get().files.find((file) => file.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    set((state) => ({ files: state.files.filter((file) => file.id !== id) }));
  },

  moveFile: (id, direction) => {
    set((state) => {
      const index = state.files.findIndex((file) => file.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= state.files.length) return state;
      const files = [...state.files];
      [files[index], files[target]] = [files[target], files[index]];
      return { files };
    });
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
