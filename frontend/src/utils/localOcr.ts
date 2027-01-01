import type { OcrPageResult } from '../store/usePdfWorkflowStore';
import type { OcrInputFile, OcrLine } from './ocr';
import type { QueuedRunTask } from './taskQueue';
import { fetchModelWithProgress } from './modelLoader';
import {
  LOCAL_OCR_LANG_BYTES,
  LOCAL_OCR_LANG_CACHE,
  localOcrLangBaseUrl,
  localOcrLangDataUrl,
  type LocalOcrLangCode,
} from './localOcrLanguages';

/**
 * 무료(브라우저 로컬) 텍스트 인식 — API 키 없이 기기 안에서 처리한다.
 *
 * - 인식 엔진은 동적 `import()` 로만 불러와(지연 로딩) 무료 인식을 쓰지 않는 사용자는 초기 번들 비용이 0 이다.
 * - 대상 언어 데이터(약 1.4~3MB)는 처음 한 번만 CDN 에서 내려받아 `Cache API(pdf-ocr-lang-v1)` 에 보관한다.
 *   → 앱 셸 PWA precache 에는 들어가지 않으며, IndexedDB · localStorage 는 쓰지 않는다.
 * - 같은 언어의 배치 실행 동안 워커 1개를 재사용하고, 언어를 바꾸거나 화면을 떠날 때 정리한다.
 * - 결과는 Google Vision 결과와 같은 `OcrPageResult` 모양(`text` + 단어별 `lines[].bbox`)으로 돌려준다.
 */

export type LocalOcrPhase = 'downloading' | 'preparing' | 'recognizing';

export interface LocalOcrProgress {
  phase: LocalOcrPhase;
  /** 0~100 (downloading · recognizing 단계에서 의미 있음) */
  percent: number;
}

export type LocalOcrProgressHandler = (progress: LocalOcrProgress) => void;

/** 페이지 1장 인식 최대 대기 시간 — 저사양 기기에서도 충분하도록 넉넉히 둔다. */
export const LOCAL_OCR_TASK_TIMEOUT_MS = 180_000;

/** 무료 인식 실패(네트워크 · 언어 데이터 · 엔진 초기화 등)를 구분하는 오류 */
export class LocalOcrError extends Error {
  readonly detail?: string;

  constructor(detail?: string) {
    super('local-ocr-failed');
    this.name = 'LocalOcrError';
    this.detail = detail;
  }
}

interface LocalWorkerLike {
  recognize: (
    image: File | Blob,
    options?: Record<string, unknown>,
    output?: Record<string, unknown>,
  ) => Promise<{ data: unknown }>;
  terminate: () => Promise<unknown>;
}

type CreateWorkerFn = (
  langs?: string,
  oem?: number,
  options?: Record<string, unknown>,
) => Promise<LocalWorkerLike>;

interface TesseractBboxLike {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TesseractWordLike {
  text?: string;
  bbox?: TesseractBboxLike;
}

interface TesseractLineLike {
  words?: TesseractWordLike[];
}

interface TesseractParagraphLike {
  lines?: TesseractLineLike[];
}

interface TesseractBlockLike {
  paragraphs?: TesseractParagraphLike[];
}

interface TesseractPageLike {
  text?: string;
  blocks?: TesseractBlockLike[] | null;
}

interface CreatingWorker {
  lang: LocalOcrLangCode;
  promise: Promise<LocalWorkerLike>;
}

let activeWorker: LocalWorkerLike | null = null;
let activeLang: LocalOcrLangCode | null = null;
let creating: CreatingWorker | null = null;
let activeProgressHandler: LocalOcrProgressHandler | null = null;
/** `disposeLocalOcrWorker()` 마다 올라간다 — 늦게 끝난 생성 작업이 워커를 되살리지 않게 한다. */
let generation = 0;

function createAbortError(): Error {
  const message = 'Local text recognition was canceled.';
  if (typeof DOMException !== 'undefined') return new DOMException(message, 'AbortError');
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
  );
}

function raceAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  onAbort?: () => void,
): Promise<T> {
  if (signal.aborted) {
    onAbort?.();
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const handleAbort = () => {
      onAbort?.();
      reject(createAbortError());
    };
    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      },
    );
  });
}

async function terminateWorker(worker: LocalWorkerLike): Promise<void> {
  if (activeWorker === worker) {
    activeWorker = null;
    activeLang = null;
  }
  try {
    await worker.terminate();
  } catch {
    // 이미 종료된 워커 정리 실패는 무시한다.
  }
}

/**
 * 진행 중인 로컬 인식 워커를 종료하고 상태를 비운다.
 * 언어를 바꾸거나 텍스트 인식 화면을 떠날 때 호출한다.
 */
export async function disposeLocalOcrWorker(): Promise<void> {
  generation += 1;
  const worker = activeWorker;
  activeWorker = null;
  activeLang = null;
  creating = null;
  activeProgressHandler = null;
  if (worker) await terminateWorker(worker);
}

/**
 * 해당 언어 데이터가 이미 이 기기에 저장돼 있는지(또는 방금 만든 워커가 있는지).
 * 처음 받아야 하는 언어일 때만 다운로드 안내를 보여 주기 위해 쓴다.
 */
export async function isLocalOcrLangReady(lang: LocalOcrLangCode): Promise<boolean> {
  if (activeWorker && activeLang === lang) return true;
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(LOCAL_OCR_LANG_CACHE);
    return Boolean(await cache.match(localOcrLangDataUrl(lang)));
  } catch {
    return false;
  }
}

function mapLoggerStatus(
  handler: LocalOcrProgressHandler | null,
  message: { status?: string; progress?: number },
): void {
  if (!handler) return;
  const status = String(message.status ?? '');
  const ratio = Number(message.progress);
  const percent = Number.isFinite(ratio) ? Math.max(0, Math.min(100, Math.round(ratio * 100))) : 0;
  if (status === 'recognizing text') {
    handler({ phase: 'recognizing', percent });
  } else {
    handler({ phase: 'preparing', percent });
  }
}

/**
 * 현재 언어의 워커를 가져온다(없으면 언어 데이터를 준비하고 새로 만든다).
 * 같은 언어의 워커는 배치가 끝나도 재사용한다.
 */
async function ensureWorker(
  lang: LocalOcrLangCode,
  signal: AbortSignal | undefined,
  onProgress: LocalOcrProgressHandler | undefined,
): Promise<LocalWorkerLike> {
  if (activeWorker && activeLang === lang) return activeWorker;
  if (creating && creating.lang === lang) {
    return raceAbort(creating.promise, signal ?? new AbortController().signal);
  }
  // 다른 언어 워커가 남아 있으면 정리한다.
  await disposeLocalOcrWorker();
  const gen = generation;
  const entry: CreatingWorker = {
    lang,
    promise: Promise.resolve(null as unknown as LocalWorkerLike),
  };
  const creation = (async (): Promise<LocalWorkerLike> => {
    try {
      onProgress?.({ phase: 'downloading', percent: 0 });
      let sawDownload = false;
      await fetchModelWithProgress({
        url: localOcrLangDataUrl(lang),
        cacheName: LOCAL_OCR_LANG_CACHE,
        expectedTotalBytes: LOCAL_OCR_LANG_BYTES[lang],
        signal,
        onProgress: (progress) => {
          if (progress.phase === 'downloading') {
            sawDownload = true;
            onProgress?.({ phase: 'downloading', percent: Math.min(99, progress.percent) });
          } else if (sawDownload) {
            onProgress?.({ phase: 'downloading', percent: 100 });
          }
        },
      });
      if (signal?.aborted || generation !== gen) throw createAbortError();
      onProgress?.({ phase: 'preparing', percent: 0 });
      const module = (await import('tesseract.js')) as unknown as { createWorker: CreateWorkerFn };
      if (signal?.aborted || generation !== gen) throw createAbortError();
      const worker = await module.createWorker(lang, 1, {
        langPath: localOcrLangBaseUrl(lang),
        gzip: true,
        // 캐시는 위에서 Cache API 로 직접 관리한다 — IndexedDB 캐시를 쓰지 않는다.
        cacheMethod: 'none',
        logger: (message: { status?: string; progress?: number }) => {
          mapLoggerStatus(activeProgressHandler ?? onProgress ?? null, message);
        },
        errorHandler: () => undefined,
      });
      if (signal?.aborted || generation !== gen) {
        await worker.terminate().catch(() => undefined);
        throw createAbortError();
      }
      activeWorker = worker;
      activeLang = lang;
      return worker;
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw error instanceof LocalOcrError
        ? error
        : new LocalOcrError(error instanceof Error ? error.message : String(error));
    } finally {
      if (creating === entry) creating = null;
    }
  })();
  entry.promise = creation;
  creating = entry;
  return raceAbort(creation, signal ?? new AbortController().signal);
}

function parseTesseractPage(data: unknown, item: OcrInputFile): OcrPageResult {
  const page = (data ?? {}) as TesseractPageLike;
  const lines: OcrLine[] = [];
  let maxX = 0;
  let maxY = 0;

  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? '').trim();
          const bbox = word.bbox;
          if (!text || !bbox) continue;
          const width = Math.max(0, bbox.x1 - bbox.x0);
          const height = Math.max(0, bbox.y1 - bbox.y0);
          if (width < 1 || height < 1) continue;
          lines.push({
            text,
            bbox: { x: bbox.x0, y: bbox.y0, width, height },
          });
          maxX = Math.max(maxX, bbox.x1);
          maxY = Math.max(maxY, bbox.y1);
        }
      }
    }
  }

  const text = String(page.text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  return {
    fileId: item.id,
    fileName: item.file.name,
    pageIndex: 1,
    text,
    lines,
    width: item.width && item.width > 0 ? item.width : Math.round(maxX),
    height: item.height && item.height > 0 ? item.height : Math.round(maxY),
  };
}

export interface LocalOcrQueuedTask extends QueuedRunTask<OcrPageResult> {
  fileId: string;
  fileName: string;
  /** 1-based 표시 순서 */
  order?: number;
}

/**
 * 이미지 1장에 대한 무료(로컬) 텍스트 인식 태스크를 만든다.
 * Google Vision 태스크와 같은 큐(`TaskQueue`)에 넣어 상태 · 재시도 흐름을 그대로 쓴다.
 */
export function createLocalOcrTask(
  item: OcrInputFile,
  lang: LocalOcrLangCode,
  onProgress?: LocalOcrProgressHandler,
): LocalOcrQueuedTask {
  return {
    key: item.id,
    fileId: item.id,
    fileName: item.file.name,
    timeoutMs: LOCAL_OCR_TASK_TIMEOUT_MS,
    execute: async (signal: AbortSignal): Promise<OcrPageResult> => {
      if (signal.aborted) throw createAbortError();
      activeProgressHandler = onProgress ?? null;
      try {
        const worker = await ensureWorker(lang, signal, onProgress);
        if (signal.aborted) throw createAbortError();
        const recognition = worker.recognize(item.file, {}, { text: true, blocks: true });
        // 취소 · 실패로 먼저 빠져나온 뒤의 거부가 처리되지 않은 채 남지 않게 한다.
        recognition.catch(() => undefined);
        let response: { data: unknown };
        try {
          response = await raceAbort(recognition, signal, () => {
            void terminateWorker(worker);
          });
        } catch (error) {
          if (!isAbortError(error)) await terminateWorker(worker);
          throw error;
        }
        const result = parseTesseractPage(response.data, item);
        onProgress?.({ phase: 'recognizing', percent: 100 });
        return result;
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw error instanceof LocalOcrError
          ? error
          : new LocalOcrError(error instanceof Error ? error.message : String(error));
      } finally {
        if (activeProgressHandler === onProgress) activeProgressHandler = null;
      }
    },
  };
}
