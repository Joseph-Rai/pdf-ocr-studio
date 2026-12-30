/**
 * onnxruntime-web 추론 직렬화 락 (전역 promise 체인).
 *
 * - `docAligner`(카메라 실시간 테두리 감지 · 스캔 보정 큐)와 `uvdoc`(곡면 펴기)은
 *   같은 `onnxruntime-web` 런타임(단일 스레드 WASM · `proxy: false`)을 공유한다.
 * - 카메라 감지 루프와 스캔 보정 큐가 동시에 `session.run()` 을 호출하면 같은 세션 · 같은
 *   런타임의 내부 버퍼 · 힙 상태가 겹칠 수 있으므로, 모든 추론 호출을 이 체인으로 직렬화해
 *   **어떤 경우에도 동시에 한 개의 추론만 실행**되도록 한다.
 * - 태스크가 실패해도 체인은 이어지고, 실패는 호출부의 promise 로 그대로 전달된다.
 */
let tail: Promise<void> = Promise.resolve();

export function runOrtExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
