import { TaskHttpError, TaskTimeoutError } from './taskQueue';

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
  | 'unknown';

export interface OcrErrorInfo {
  code: OcrErrorCode;
  /** 짧은 한국어 라벨 (예: '요청 한도 초과') */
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
  label: string;
  message: string;
  hint: string;
  retryable: boolean;
}

const TEMPLATES: Record<OcrErrorCode, OcrErrorTemplate> = {
  network: {
    label: '네트워크 오류',
    message: '인터넷 연결이 끊겼거나 요청이 차단되어 Google Vision API에 연결하지 못했습니다.',
    hint: "인터넷 연결을 확인하고, 잠시 후 '실패 항목 재시도'를 눌러 다시 시도하세요. 광고 차단기 · 보안 확장 프로그램이 vision.googleapis.com 요청을 막을 수 있습니다.",
    retryable: true,
  },
  timeout: {
    label: '응답 시간 초과',
    message: '30초 안에 Google Vision API 응답을 받지 못했습니다.',
    hint: "연결 상태를 확인한 뒤 '실패 항목 재시도'를 눌러 다시 시도하세요. 네트워크가 느리거나 이미지가 크면 시간이 더 걸릴 수 있습니다.",
    retryable: true,
  },
  rate_limit: {
    label: '요청 한도 초과',
    message: '분당 요청 수 · 할당량 한도를 초과해 Google Vision API가 요청을 거부했습니다.',
    hint: "잠시 기다렸다가 '실패 항목 재시도'를 누르세요. 반복되면 Google Cloud 콘솔에서 Vision API 할당량과 사용량을 확인하세요.",
    retryable: true,
  },
  auth: {
    label: 'API 키 · 권한 오류',
    message: 'API 키가 올바르지 않거나 Vision API를 사용할 권한이 없습니다.',
    hint: 'Google Cloud 콘솔에서 Vision AI API가 아닌 Cloud Vision API(vision.googleapis.com)가 사용 설정되어 있는지 확인하세요. 이름이 비슷한 Vision AI API는 다른 서비스예요. 발급한 키의 HTTP 리퍼러 제한에 현재 주소(localhost:5173 · 운영 도메인)가 포함되어 있는지도 확인하세요.',
    retryable: false,
  },
  bad_request: {
    label: '이미지 · 요청 오류',
    message: '이미지를 읽지 못했거나 요청 형식이 올바르지 않습니다. (손상된 파일 · 용량 초과 등)',
    hint: '손상되지 않은 이미지인지, 파일이 너무 크지 않은지 확인한 뒤 다시 시도하세요.',
    retryable: false,
  },
  server: {
    label: 'Google 서버 오류',
    message: 'Google 서버에서 일시적인 오류가 발생했습니다.',
    hint: "잠시 후 '실패 항목 재시도'를 눌러 다시 시도하세요. 계속되면 Google Cloud 상태 페이지를 확인하세요.",
    retryable: true,
  },
  unknown: {
    label: '알 수 없는 오류',
    message: '원인을 분류하지 못한 오류가 발생했습니다.',
    hint: "아래 원본 메시지를 확인한 뒤 '실패 항목 재시도'를 눌러 보세요. 계속되면 API 키 · 네트워크 · 이미지 형식을 차례로 점검하세요.",
    retryable: false,
  },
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

  if (error instanceof TaskHttpError) {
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
    if (error.message.includes('이미지를 읽지 못했습니다')) {
      code = 'bad_request';
    }
    rawMessage = `${error.name}: ${error.message}`;
  } else {
    rawMessage = String(error);
  }

  const template = TEMPLATES[code];
  return {
    code,
    label: template.label,
    message: template.message,
    hint: template.hint,
    httpStatus,
    rawMessage: rawMessage || undefined,
    retryable: template.retryable,
  };
}
