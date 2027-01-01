/**
 * 범용 슬라이딩 윈도우 비동기 POST 태스크 큐.
 *
 * - 모든 POST 요청을 `{ key, url, request, timeoutMs?, parseResponse }` 형태의
 *   `QueuedPostTask` 객체로 변수화해 큐에 적재한다(`tasksByKey`).
 * - `concurrency`(기본 5)만큼 동시에 실행하고, **1개가 끝나는 즉시(성공·실패 무관)**
 *   대기 중인 다음 태스크를 바로 시작한다. (`Promise.all` 청크 방식이 아니다)
 * - 태스크 상태 변화는 `onTaskUpdate(key, { status, error?, attempt?, result? })` 로 알린다.
 * - 실패한 태스크는 `retryFailed(keys?)` 로 선택한 key의 **원본 태스크 객체를 그대로**
 *   다시 큐에 투입한다. 이미 성공한 태스크는 다시 호출하지 않는다.
 * - `retryFailed(keys?)` 는 다른 태스크가 진행 중일 때도 호출할 수 있다(live re-enqueue).
 *   현재 상태가 `error` 인 항목만 `queued` 로 되돌려 기존 pending 큐에 합류시키므로
 *   새 큐 · 새 워커를 만들지 않고 동시 실행 수(`concurrency`)도 그대로 지킨다.
 *   `queued` · `running` · `success` 항목은 중복 투입하지 않는다.
 * - 모든 pending · active 태스크가 0이 될 때만 실행 상태가 끝나며, 그때 `onIdle` 이 한 번
 *   호출된다(`isRunning` 으로 현재 진행 여부 확인).
 * - `cancel()` 또는 외부 `AbortSignal` 로 페이지 이탈 · 언마운트 시 진행 중인 요청과
 *   대기 중인 태스크를 안전하게 중단한다.
 *
 * 주의: API 키가 담긴 URL 이 태스크 객체에 들어 있으므로 이 객체는 브라우저 메모리에서만
 * 다루고 저장소(localStorage · sessionStorage) · 서버로 보내지 않는다.
 */

export type TaskStatus = 'queued' | 'running' | 'success' | 'error';

export interface QueuedTaskBase {
  /** 태스크 고유 식별자 (예: 파일 ID) */
  key: string;
  /** 타임아웃(ms, 기본 30000) */
  timeoutMs?: number;
}

export interface QueuedPostTask<TResult = unknown> extends QueuedTaskBase {
  /** 요청 대상 URL */
  url: string;
  /** fetch 요청 설정 (method, headers, body 등) */
  request: Omit<RequestInit, 'signal'>;
  /** 응답 JSON 파싱 함수 */
  parseResponse: (json: unknown) => TResult;
}

/**
 * fetch 대신 브라우저 안에서 직접 실행하는 태스크 (로컬 텍스트 인식 등).
 * `execute` 는 큐의 타임아웃 · 취소 신호를 받아 직접 정리한다.
 */
export interface QueuedRunTask<TResult = unknown> extends QueuedTaskBase {
  execute: (signal: AbortSignal) => Promise<TResult>;
}

export type QueuedTask<TResult = unknown> = QueuedPostTask<TResult> | QueuedRunTask<TResult>;

export interface TaskUpdate<TResult = unknown> {
  status: TaskStatus;
  error?: unknown;
  attempt?: number;
  result?: TResult;
}

export interface TaskQueueOptions<TResult = unknown> {
  /** 동시에 실행할 최대 개수 (기본 5) */
  concurrency?: number;
  onTaskUpdate?: (key: string, update: TaskUpdate<TResult>) => void;
  /** 대기 · 진행 중 태스크가 하나도 남지 않았을 때 한 번 호출된다(재투입으로 pending 이 남아 있으면 호출되지 않는다) */
  onIdle?: () => void;
  /** 외부에서 취소할 때 사용하는 신호 (페이지 이탈 · 언마운트 등) */
  signal?: AbortSignal;
}

export const DEFAULT_TASK_TIMEOUT_MS = 30_000;
export const DEFAULT_TASK_CONCURRENCY = 5;

/** 요청이 제한 시간 안에 끝나지 않았을 때 던지는 오류 */
export class TaskTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`요청 시간이 ${Math.round(timeoutMs / 1000)}초를 초과했습니다.`);
    this.name = 'TaskTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/**
 * HTTP 오류(또는 API 응답 내 오류)를 구조화해 보관하는 오류.
 * 원본 HTTP 상태와 Google 응답의 `error.status` · `error.message` 를 보존한다.
 */
export class TaskHttpError extends Error {
  readonly httpStatus?: number;
  readonly apiStatus?: string;
  readonly rawMessage?: string;

  constructor(init: {
    httpStatus?: number;
    apiStatus?: string;
    message: string;
    rawMessage?: string;
  }) {
    super(init.message);
    this.name = 'TaskHttpError';
    this.httpStatus = init.httpStatus;
    this.apiStatus = init.apiStatus;
    this.rawMessage = init.rawMessage;
  }
}

interface ApiErrorInfo {
  message?: string;
  status?: string;
}

function extractReason(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  for (const item of value) {
    if (item && typeof item === 'object') {
      const reason = (item as { reason?: unknown }).reason;
      if (typeof reason === 'string' && reason.trim()) return reason;
    }
  }
  return undefined;
}

/** `{ error: { message, status, details: [{ reason }] } }` 형태의 API 오류 본문을 읽는다. */
function extractApiError(json: unknown): ApiErrorInfo | undefined {
  if (!json || typeof json !== 'object') return undefined;
  const error = (json as { error?: unknown }).error;
  if (!error || typeof error !== 'object') return undefined;
  const body = error as { message?: unknown; status?: unknown; details?: unknown; errors?: unknown };
  const status =
    typeof body.status === 'string' && body.status.trim()
      ? body.status
      : extractReason(body.details) ?? extractReason(body.errors);
  return {
    message:
      typeof body.message === 'string' && body.message.trim() ? body.message : undefined,
    status,
  };
}

function buildRawMessage(parts: {
  httpStatus?: number;
  apiStatus?: string;
  message?: string;
}): string {
  const head = [
    parts.httpStatus !== undefined ? `HTTP ${parts.httpStatus}` : undefined,
    parts.apiStatus,
  ]
    .filter(Boolean)
    .join(' · ');
  if (head && parts.message) return `${head} — ${parts.message}`;
  return head || parts.message || '';
}

/** 태스크 1건 실행: 타임아웃 AbortController 와 큐 신호를 연결해 fetch 한다. */
async function executePostTask<TResult>(
  task: QueuedPostTask<TResult>,
  runSignal: AbortSignal,
): Promise<TResult> {
  const timeoutMs = task.timeoutMs ?? DEFAULT_TASK_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const onRunAbort = () => controller.abort();

  if (runSignal.aborted) controller.abort();
  else runSignal.addEventListener('abort', onRunAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(task.url, { ...task.request, signal: controller.signal });

    let json: unknown;
    let bodyRead = false;
    try {
      json = await response.json();
      bodyRead = true;
    } catch {
      json = undefined;
    }

    if (!response.ok) {
      const apiError = extractApiError(json);
      const message =
        apiError?.message ?? `Google Vision API 요청에 실패했습니다. (HTTP ${response.status})`;
      throw new TaskHttpError({
        httpStatus: response.status,
        apiStatus: apiError?.status,
        message,
        rawMessage: buildRawMessage({
          httpStatus: response.status,
          apiStatus: apiError?.status,
          message: apiError?.message,
        }),
      });
    }

    if (!bodyRead) {
      throw new TaskHttpError({
        httpStatus: response.status,
        message: '응답 본문을 해석하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        rawMessage: buildRawMessage({
          httpStatus: response.status,
          message: '응답 본문이 비어 있거나 JSON 형식이 아닙니다.',
        }),
      });
    }

    return task.parseResponse(json);
  } catch (caught) {
    if (timedOut) throw new TaskTimeoutError(timeoutMs);
    throw caught;
  } finally {
    clearTimeout(timer);
    runSignal.removeEventListener('abort', onRunAbort);
  }
}

function raceWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/**
 * 태스크 1건 실행 — fetch 기반(`QueuedPostTask`)이면 기존 POST 실행을,
 * 직접 실행(`QueuedRunTask.execute`)이면 타임아웃 · 취소 신호를 연결해 실행한다.
 */
async function executeQueuedTask<TResult>(
  task: QueuedTask<TResult>,
  runSignal: AbortSignal,
): Promise<TResult> {
  if (!('execute' in task) || typeof task.execute !== 'function') {
    return executePostTask(task as QueuedPostTask<TResult>, runSignal);
  }
  const timeoutMs = task.timeoutMs ?? DEFAULT_TASK_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const onRunAbort = () => controller.abort();

  if (runSignal.aborted) controller.abort();
  else runSignal.addEventListener('abort', onRunAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const execution = task.execute(controller.signal);
    // 취소 · 타임아웃으로 큐가 먼저 실패해도 실행 쪽 정리가 끝난 뒤의 거부가 남지 않게 한다.
    execution.catch(() => undefined);
    return await raceWithSignal(execution, controller.signal);
  } catch (caught) {
    if (timedOut) throw new TaskTimeoutError(timeoutMs);
    throw caught;
  } finally {
    clearTimeout(timer);
    runSignal.removeEventListener('abort', onRunAbort);
  }
}

interface TaskRecord<TResult> {
  status: TaskStatus;
  attempt: number;
  error?: unknown;
  result?: TResult;
}

export class TaskQueue<
  TResult = unknown,
  TTask extends QueuedTask<TResult> = QueuedTask<TResult>,
> {
  private readonly concurrency: number;
  private readonly onTaskUpdate?: (key: string, update: TaskUpdate<TResult>) => void;
  private readonly onIdle?: () => void;
  /** 변수화된 태스크 객체 원본 보관 (재시도 시 그대로 재투입) */
  private readonly tasksByKey = new Map<string, TTask>();
  /** 등록 순서 (재시도 순서 · 진단 표시 순서 유지) */
  private readonly order: string[] = [];
  private readonly records = new Map<string, TaskRecord<TResult>>();
  private readonly pending: string[] = [];
  private readonly inFlight = new Set<string>();
  private readonly controller = new AbortController();
  private canceled = false;
  /** 실행 중(pending 또는 inFlight 존재) 상태를 거쳐 idle 로 전환됐는지 추적 */
  private wasBusy = false;

  constructor(options: TaskQueueOptions<TResult> = {}) {
    const concurrency = options.concurrency ?? DEFAULT_TASK_CONCURRENCY;
    this.concurrency = Math.max(1, Math.floor(concurrency));
    this.onTaskUpdate = options.onTaskUpdate;
    this.onIdle = options.onIdle;
    if (options.signal) {
      if (options.signal.aborted) this.cancel();
      else options.signal.addEventListener('abort', () => this.cancel(), { once: true });
    }
  }

  /** 모든 태스크를 큐에 적재하고 슬라이딩 윈도우를 시작한다. */
  enqueue(tasks: TTask[]): void {
    if (this.canceled) return;
    const queuedKeys: string[] = [];
    for (const task of tasks) {
      if (!this.tasksByKey.has(task.key)) this.order.push(task.key);
      this.tasksByKey.set(task.key, task);
      this.records.set(task.key, { status: 'queued', attempt: 0 });
      this.pending.push(task.key);
      queuedKeys.push(task.key);
    }
    for (const key of queuedKeys) {
      this.emit(key, { status: 'queued', attempt: this.records.get(key)?.attempt ?? 0 });
    }
    this.pump();
  }

  /**
   * 실패한 태스크 중 지정한 `keys` 들만 원본 태스크 객체 그대로 다시 큐에 투입한다.
   * `keys` 를 생략하면 실패한 모든 태스크를 재시도한다.
   * 이미 성공했거나 대기·진행 중인 태스크는 절대 다시 호출하지 않는다.
   *
   * 다른 태스크가 진행 중이어도 안전하게 호출할 수 있다(live re-enqueue).
   * - 새 큐 · 새 워커를 만들지 않고 기존 pending 큐 끝에 합류시킨 뒤 `pump()` 로 빈 슬롯만 채운다.
   * - 현재 상태가 `error` 인 항목만 `queued` 로 되돌리므로 중복 투입이 없고
   *   `inFlight.size <= concurrency` 가 항상 유지된다.
   * - `queued` · `running` · `success` 항목은 무시한다.
   * - `attempt` 카운터는 유지되어 재시작 시 `1 → 2 → 3` 으로 증가한다.
   */
  retryFailed(keys?: string[]): string[] {
    if (this.canceled) return [];
    const wanted = keys ? new Set(keys) : null;
    const targets = this.order.filter((key) => {
      const record = this.records.get(key);
      return (
        record?.status === 'error' &&
        !this.inFlight.has(key) &&
        (!wanted || wanted.has(key))
      );
    });
    if (targets.length === 0) return [];
    for (const key of targets) {
      const record = this.records.get(key);
      if (!record) continue;
      record.status = 'queued';
      record.error = undefined;
      this.pending.push(key);
    }
    for (const key of targets) {
      this.emit(key, { status: 'queued', attempt: this.records.get(key)?.attempt ?? 0 });
    }
    // 진행 중인 워커가 있으면 그 워커가 끝날 때 pump() 로 이어 받고,
    // 빈 슬롯이 있으면 여기서 즉시 시작된다. 어느 쪽이든 워커는 새로 만들지 않는다.
    this.wasBusy = true;
    this.pump();
    return targets;
  }

  /** 진행 중인 요청을 중단하고 대기 중인 태스크를 비운다. */
  cancel(): void {
    if (this.canceled) return;
    this.canceled = true;
    this.pending.length = 0;
    this.controller.abort();
  }

  get isCanceled(): boolean {
    return this.canceled;
  }

  /** 대기(pending) 또는 진행 중(inFlight) 태스크가 남아 있으면 true. 모두 0이 될 때만 false 가 된다. */
  get isRunning(): boolean {
    return !this.canceled && (this.inFlight.size > 0 || this.pending.length > 0);
  }

  /** 현재 대기 중인 태스크 수 */
  get pendingCount(): number {
    return this.pending.length;
  }

  /** 현재 진행 중인 태스크 수 */
  get inFlightCount(): number {
    return this.inFlight.size;
  }

  /** 슬라이딩 윈도우: 빈 슬롯이 생기는 즉시 대기 태스크를 채운다. */
  private pump(): void {
    if (this.canceled) return;
    while (this.inFlight.size < this.concurrency && this.pending.length > 0) {
      const key = this.pending.shift();
      if (key === undefined) break;
      const task = this.tasksByKey.get(key);
      const record = this.records.get(key);
      if (!task || !record || record.status !== 'queued') continue;
      // 같은 key 가 이미 진행 중이면 절대 중복 실행하지 않는다.
      if (this.inFlight.has(key)) continue;
      this.inFlight.add(key);
      this.wasBusy = true;
      void this.run(task);
    }
    this.checkIdle();
  }

  private async run(task: TTask): Promise<void> {
    const key = task.key;
    const record = this.records.get(key);
    if (!record || record.status !== 'queued') {
      this.inFlight.delete(key);
      this.pump();
      return;
    }
    const attempt = record.attempt + 1;
    record.attempt = attempt;
    record.status = 'running';
    record.error = undefined;
    this.emit(key, { status: 'running', attempt });

    let result: TResult | undefined;
    let success = false;
    let failure: unknown;
    try {
      result = await executeQueuedTask(task, this.controller.signal);
      success = true;
    } catch (error) {
      failure = error;
    }

    // emit 보다 먼저 슬롯을 반납한다. onTaskUpdate 콜백 안에서 즉시 retryFailed 가 호출되어도
    // 같은 key 가 inFlight 에 남아 중복 실행되거나 슬롯 계산이 어긋나지 않는다.
    this.inFlight.delete(key);

    if (this.canceled || this.controller.signal.aborted) return;

    if (success) {
      record.status = 'success';
      record.result = result;
      this.emit(key, { status: 'success', attempt, result });
    } else {
      record.status = 'error';
      record.error = failure;
      this.emit(key, { status: 'error', attempt, error: failure });
    }

    // 대기 중인 태스크(실행 중 재투입으로 추가된 항목 포함)가 있으면 이어서 채운다.
    this.pump();
  }

  /** pending · inFlight 가 모두 0이 됐을 때만 idle 로 전환하고 `onIdle` 을 한 번 알린다. */
  private checkIdle(): void {
    if (this.canceled) return;
    if (this.inFlight.size > 0 || this.pending.length > 0) {
      this.wasBusy = true;
      return;
    }
    if (this.wasBusy) {
      this.wasBusy = false;
      this.onIdle?.();
    }
  }

  private emit(key: string, update: TaskUpdate<TResult>): void {
    this.onTaskUpdate?.(key, update);
  }
}

export function createTaskQueue<
  TResult = unknown,
  TTask extends QueuedTask<TResult> = QueuedTask<TResult>,
>(options: TaskQueueOptions<TResult> = {}): TaskQueue<TResult, TTask> {
  return new TaskQueue<TResult, TTask>(options);
}
