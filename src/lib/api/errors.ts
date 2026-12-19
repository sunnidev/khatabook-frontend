/**
 * RFC 9457 application/problem+json parser matching backend/src/shared/problems.ts (§29).
 */

export interface FieldValidationError {
  readonly field: string;
  readonly message: string;
}

export interface ProblemDetails {
  readonly type: string;
  readonly code: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
  readonly requestId: string;
  readonly fields?: readonly FieldValidationError[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly requestId: string | null;
  readonly fields: readonly FieldValidationError[];
  readonly retryAfterSeconds: number | null;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;

  constructor(params: {
    status: number;
    code: string;
    title: string;
    detail: string;
    requestId?: string | null;
    fields?: readonly FieldValidationError[];
    retryAfterSeconds?: number | null;
    isNetworkError?: boolean;
    isTimeout?: boolean;
    cause?: unknown;
  }) {
    super(params.detail || params.title || params.code, { cause: params.cause });
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.title = params.title;
    this.detail = params.detail;
    this.requestId = params.requestId ?? null;
    this.fields = params.fields ?? [];
    this.retryAfterSeconds = params.retryAfterSeconds ?? null;
    this.isNetworkError = params.isNetworkError ?? false;
    this.isTimeout = params.isTimeout ?? false;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  get isRateLimited(): boolean {
    return this.status === 429;
  }

  get isUnavailable(): boolean {
    return this.status === 503 || this.isNetworkError;
  }

  get isUnknownOutcome(): boolean {
    return this.isNetworkError || this.isTimeout || this.status >= 500;
  }
}

export class StaleSessionError extends Error {
  constructor() {
    super('Response discarded because the active session or tenant context changed.');
    this.name = 'StaleSessionError';
  }
}

export function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    const delta = Math.ceil((timestamp - Date.now()) / 1000);
    return delta > 0 ? delta : 0;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractFields(raw: unknown): FieldValidationError[] {
  if (!Array.isArray(raw)) return [];
  const out: FieldValidationError[] = [];
  for (const item of raw) {
    if (isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string') {
      out.push({ field: item.field, message: item.message });
    }
  }
  return out;
}

const DEFAULT_CODES: Readonly<Record<number, string>> = {
  400: 'INVALID_REQUEST',
  401: 'AUTHENTICATION_REQUIRED',
  403: 'ACTION_DENIED',
  404: 'RESOURCE_UNAVAILABLE',
  409: 'STATE_CONFLICT',
  413: 'CONTENT_TOO_LARGE',
  414: 'URI_TOO_LONG',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'FIELD_INVALID',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'DEPENDENCY_UNAVAILABLE',
};

export async function parseProblemResponse(res: Response): Promise<ApiError> {
  const retryAfterSeconds = parseRetryAfter(res.headers.get('retry-after'));
  const headerReqId = res.headers.get('x-request-id');
  const fallbackCode = DEFAULT_CODES[res.status] ?? 'INTERNAL_ERROR';

  let parsed: unknown = null;
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('json')) {
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
  }

  if (isRecord(parsed)) {
    const code = typeof parsed.code === 'string' ? parsed.code : fallbackCode;
    const title = typeof parsed.title === 'string' ? parsed.title : res.statusText || 'Error';
    const detail = typeof parsed.detail === 'string' ? parsed.detail : title;
    const requestId = typeof parsed.requestId === 'string' ? parsed.requestId : headerReqId;
    const fields = extractFields(parsed.fields);
    return new ApiError({
      status: res.status,
      code,
      title,
      detail,
      requestId,
      fields,
      retryAfterSeconds,
    });
  }

  return new ApiError({
    status: res.status,
    code: fallbackCode,
    title: res.statusText || 'Request failed',
    detail: res.statusText || 'The request could not be completed.',
    requestId: headerReqId,
    retryAfterSeconds,
  });
}

export function createNetworkError(cause: unknown, isTimeout = false): ApiError {
  return new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    title: isTimeout ? 'Request timed out' : 'Network error',
    detail: isTimeout
      ? 'The request timed out before a response arrived.'
      : 'Unable to reach the KhataFlow API server.',
    isNetworkError: true,
    isTimeout,
    cause,
  });
}
