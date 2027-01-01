import { TaskHttpError, TaskTimeoutError } from './taskQueue';
import { LocalOcrError } from './localOcr';
import i18n from '../i18n';

/**
 * 텍스트 인식(Google Cloud Vision) 실패 원인 분류.
 *
 * 실패를 `{ code, label, message, hint, httpStatus?, rawMessage?, retryable }` 구조로
 * 정리해, 어떤 실패인지(네트워크 · 한도 초과 · 키/권한 · 서버 오류 등) 사용자가 바로
 * 이해하고 다음 행동을 고를 수 있게 한다.
 */

export type OcrErrorCode =
  | 'network'
  | 'timeout'
  | 'rate_limit'
  | 'auth'
  | 'bad_request'
  | 'server'
  | 'local'
  | 'unknown';

export interface OcrErrorInfo {
  code: OcrErrorCode;
  /** 짧은 라벨 (예: '요청 한도 초과') */
  label: string;
  /** 원인 설명 */
  message: string;
  /** 구체적인 해결 안내 */
  hint: string;
  /** HTTP 상태 코드 (응답이 없는 오류는 undefined) */
  httpStatus?: number;
  /** HTTP 상태 · Google error.message 등 원본 메시지 */
  rawMessage?: string;
  /** 다시 시도해 볼 만한 일시적 오류인지 */
  retryable: boolean;
}

interface OcrErrorTemplate {
  retryable: boolean;
}

/** 실패 원인별 재시도 가능 여부 — 라벨 · 설명 · 해결 안내 문구는 `ocr.error.<code>.*` 메시지 키에서 가져온다. */
const TEMPLATES: Record<OcrErrorCode, OcrErrorTemplate> = {
  network: { retryable: true },
  timeout: { retryable: true },
  rate_limit: { retryable: true },
  auth: { retryable: false },
  bad_request: { retryable: false },
  server: { retryable: true },
  local: { retryable: true },
  unknown: { retryable: false },
};

/**
 * 임의의 실패를 텍스트 인식 오류 진단 정보로 분류한다.
 * @param error fetch · 태스크 큐 · 응답 파싱에서 올라온 오류
 * @param options.online 온라인 여부를 직접 넘길 때 사용 (기본: `navigator.onLine`)
 */
export function classifyOcrError(
  error: unknown,
  options?: { online?: boolean },
): OcrErrorInfo {
  const online =
    options?.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine);

  let code: OcrErrorCode = 'unknown';
  let httpStatus: number | undefined;
  let rawMessage: string | undefined;

  if (error instanceof LocalOcrError) {
    // 무료(브라우저 로컬) 인식 실패 — 원문 진단에는 내부 주소가 섞일 수 있어 노출하지 않는다.
    code = 'local';
  } else if (error instanceof TaskHttpError) {
    httpStatus = error.httpStatus;
    rawMessage = error.rawMessage ?? error.message;
    const apiStatus = (error.apiStatus ?? '').toUpperCase();
    const haystack = `${apiStatus} ${error.rawMessage ?? ''} ${error.message}`.toUpperCase();

    if (
      httpStatus === 429 ||
      /RESOURCE_EXHAUSTED|QUOTA[_ ]?EXCEEDED|RATE[_ ]?LIMIT/.test(haystack)
    ) {
      code = 'rate_limit';
    } else if (
      httpStatus === 401 ||
      httpStatus === 403 ||
      /API_KEY_INVALID|API KEY NOT VALID|PERMISSION_DENIED|UNAUTHENTICATED/.test(haystack)
    ) {
      code = 'auth';
    } else if (
      httpStatus === 400 ||
      httpStatus === 413 ||
      /INVALID_ARGUMENT|FAILED_PRECONDITION|OUT_OF_RANGE/.test(apiStatus)
    ) {
      code = 'bad_request';
    } else if (
      (httpStatus !== undefined && httpStatus >= 500 && httpStatus <= 504) ||
      /INTERNAL|UNAVAILABLE|DEADLINE_EXCEEDED/.test(apiStatus)
    ) {
      code = 'server';
    } else {
      code = 'unknown';
    }
  } else if (
    error instanceof TaskTimeoutError ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
  ) {
    code = 'timeout';
    rawMessage = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  } else if (error instanceof TypeError || !online) {
    code = 'network';
    rawMessage =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : online
          ? String(error)
          : 'navigator.onLine = false';
  } else if (error instanceof Error) {
    if (error.name === 'ImageReadError' || error.message === i18n.t('ocr.error.readImageFailed')) {
      code = 'bad_request';
    }
    rawMessage = `${error.name}: ${error.message}`;
  } else {
    rawMessage = String(error);
  }

  const template = TEMPLATES[code];
  return {
    code,
    label: i18n.t(`ocr.error.${code}.label`),
    message: i18n.t(`ocr.error.${code}.message`),
    hint: i18n.t(`ocr.error.${code}.hint`),
    httpStatus,
    rawMessage: rawMessage || undefined,
    retryable: template.retryable,
  };
}
