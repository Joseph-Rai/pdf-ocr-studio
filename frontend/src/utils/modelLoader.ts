/**
 * CDN 모델 지연 로더 유틸 (향후 `UVDoc` ~30MB · LaMa ONNX 연결용).
 *
 * - 앱 정적 번들 · 서버에 모델을 포함하지 않고 **외부 CDN 전용**으로 내려받는다.
 * - `ReadableStream` 스트리밍 바이트 카운트로 `{ percent, loadedBytes, totalBytes, phase }`
 *   진행률 콜백을 호출한다 (`downloading` → `verifying` → `caching` → `ready`).
 * - `AbortSignal` 취소 지원.
 * - `Cache API` 영구 캐싱 (이미 있으면 즉시 반환).
 * - `crypto.subtle.digest('SHA-256', ...)` 무결성 검증 옵션.
 */

export type ModelLoadPhase =
  | 'checking'
  | 'downloading'
  | 'verifying'
  | 'caching'
  | 'initializing'
  | 'running'
  | 'ready';

/**
 * 아직 준비가 끝나지 않은 단계인지 — 다운로드(네트워크) · 캐시 확인 · RAM 초기화.
 * `running`(실제 추론) · `ready` 는 준비 완료 이후 단계다.
 */
export function isModelPreparePhase(phase: ModelLoadPhase | null | undefined): boolean {
  return (
    phase === 'checking' ||
    phase === 'downloading' ||
    phase === 'verifying' ||
    phase === 'caching' ||
    phase === 'initializing'
  );
}

export interface ModelProgress {
  /** 0~100 */
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  phase: ModelLoadPhase;
  /** 진행률을 내는 모델 — UI 가 문구를 고를 때만 쓴다(값 자체는 화면에 노출하지 않는다) */
  model?: 'lama' | 'uvdoc' | 'docaligner';
}

export interface FetchModelOptions {
  url: string;
  expectedSha256?: string;
  signal?: AbortSignal;
  onProgress?: (progress: ModelProgress) => void;
  /** Cache API 이름 (기본 `pdf-ocr-models-v1`) */
  cacheName?: string;
  /**
   * 응답 헤더에서 `Content-Length` 를 읽을 수 없을 때(CORS 비노출 · chunked · 압축 전송)
   * 진행률 나눗셈 기준으로 쓸 전체 바이트 수 — 호출부가 알고 있는 모델 파일 크기 상수.
   */
  expectedTotalBytes?: number;
}

export const DEFAULT_MODEL_CACHE_NAME = 'pdf-ocr-models-v1';

/** 진행률 콜백 최소 간격(ms) — 잦은 청크로 인한 리렌더 폭주를 막는다. */
const PROGRESS_EMIT_INTERVAL_MS = 80;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('모델 다운로드가 취소되었습니다.', 'AbortError');
  }
  const error = new Error('모델 다운로드가 취소되었습니다.');
  error.name = 'AbortError';
  return error;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('SHA-256 무결성 검증을 사용할 수 없는 환경입니다.');
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function openModelCache(cacheName: string): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined') return null;
    return await caches.open(cacheName);
  } catch {
    return null;
  }
}

/**
 * CDN 에서 모델을 내려받아 ArrayBuffer 로 돌려준다.
 * Cache API 에 있으면 즉시 캐시에서 반환한다(진행률 phase: 'ready', percent: 100).
 */
export async function fetchModelWithProgress(options: FetchModelOptions): Promise<ArrayBuffer> {
  const { url, expectedSha256, signal, onProgress } = options;
  const cacheName = options.cacheName ?? DEFAULT_MODEL_CACHE_NAME;
  const emit = (progress: ModelProgress) => onProgress?.(progress);

  if (signal?.aborted) throw createAbortError();

  const cache = await openModelCache(cacheName);
  if (cache) {
    try {
      const cached = await cache.match(url);
      if (cached) {
        const buffer = await cached.arrayBuffer();
        emit({
          percent: 100,
          loadedBytes: buffer.byteLength,
          totalBytes: buffer.byteLength,
          phase: 'ready',
        });
        return buffer;
      }
    } catch {
      // 캐시 조회 실패는 무시하고 네트워크로 진행
    }
  }

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`모델 파일을 내려받지 못했습니다. (HTTP ${response.status})`);
  }

  const headerTotal = Number(response.headers.get('content-length')) || 0;
  const expectedTotal =
    typeof options.expectedTotalBytes === 'number' &&
    Number.isFinite(options.expectedTotalBytes) &&
    options.expectedTotalBytes > 0
      ? Math.floor(options.expectedTotalBytes)
      : 0;
  // CDN 이 CORS 로 Content-Length 를 노출하지 않거나 chunked/compressed 로 내려보내면
  // headerTotal 이 0 이 되어 진행률이 0% 에 고정된다 → 호출부가 아는 모델 크기로 폴백한다.
  let totalBytes = headerTotal > 0 ? headerTotal : expectedTotal;
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  let lastEmitAt = Number.NEGATIVE_INFINITY;
  let lastEmitLoadedBytes = -1;
  let lastEmitPercent = -1;

  if (response.body) {
    const reader = response.body.getReader();
    try {
      for (;;) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => undefined);
          throw createAbortError();
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        chunks.push(value);
        loadedBytes += value.byteLength;
        const percent =
          totalBytes > 0 ? Math.min(99, Math.floor((loadedBytes / totalBytes) * 100)) : 0;
        // 80ms 스로틀: 청크가 잦아도 리렌더가 폭주하지 않게 한다.
        // 마지막 99% 는 간격과 무관하게 즉시 emit 한다. totalBytes 가 0 이어도
        // loadedBytes 는 계속 emit 해 UI 가 받은 용량(MB)으로 진행을 보여 줄 수 있다.
        const at = nowMs();
        const isFinalPercent = totalBytes > 0 && percent >= 99 && lastEmitPercent < 99;
        if (
          isFinalPercent ||
          (loadedBytes !== lastEmitLoadedBytes && at - lastEmitAt >= PROGRESS_EMIT_INTERVAL_MS)
        ) {
          lastEmitAt = at;
          lastEmitLoadedBytes = loadedBytes;
          lastEmitPercent = percent;
          emit({ percent, loadedBytes, totalBytes, phase: 'downloading' });
        }
      }
    } finally {
      reader.releaseLock?.();
    }
  } else {
    const buffer = await response.arrayBuffer();
    if (signal?.aborted) throw createAbortError();
    chunks.push(new Uint8Array(buffer));
    loadedBytes = buffer.byteLength;
  }

  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const buffer = merged.buffer;
  if (totalBytes <= 0) totalBytes = loadedBytes;
  emit({ percent: 100, loadedBytes, totalBytes, phase: 'verifying' });

  if (expectedSha256) {
    const actual = await sha256Hex(buffer);
    if (actual.toLowerCase() !== expectedSha256.trim().toLowerCase()) {
      throw new Error('모델 무결성 검증에 실패했습니다. (SHA-256 불일치)');
    }
  }

  if (signal?.aborted) throw createAbortError();
  emit({ percent: 100, loadedBytes, totalBytes, phase: 'caching' });
  if (cache) {
    try {
      await cache.put(
        url,
        new Response(buffer.slice(0), {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(buffer.byteLength),
          },
        }),
      );
    } catch {
      // 저장 공간 부족 등 캐시 저장 실패는 다운로드 성공을 막지 않는다.
    }
  }

  emit({ percent: 100, loadedBytes, totalBytes, phase: 'ready' });
  return buffer;
}
