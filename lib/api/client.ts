import type { ApiErrorEnvelope, ApiSuccessEnvelope } from "@/lib/api/response";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    details?: unknown;
    requestId?: string;
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

function isEnvelope(payload: unknown): payload is ApiSuccessEnvelope<unknown> | ApiErrorEnvelope {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const record = payload as Record<string, unknown>;
  return typeof record.ok === "boolean" && typeof record.requestId === "string";
}

function parseRetryAfter(headerValue: string | null) {
  if (!headerValue) {
    return undefined;
  }

  const parsed = Number(headerValue);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function parseApiResponse<T>(response: Response): Promise<{ data: T; requestId?: string }> {
  const payload = (await response.json().catch(() => null)) as unknown;

  if (isEnvelope(payload)) {
    if (payload.ok) {
      return {
        data: payload.data as T,
        requestId: payload.requestId,
      };
    }

    throw new ApiClientError({
      status: response.status,
      code: payload.error.code,
      message: payload.error.message,
      details: payload.error.details,
      requestId: payload.requestId,
      retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
    });
  }

  if (!response.ok) {
    throw new ApiClientError({
      status: response.status,
      code: "request_failed",
      message: "Request failed.",
      requestId: response.headers.get("x-request-id") ?? undefined,
      retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
      details: payload,
    });
  }

  return {
    data: payload as T,
    requestId: response.headers.get("x-request-id") ?? undefined,
  };
}

export function createIdempotencyKey(prefix = "fs") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function resolveApiConflictMessage(error: ApiClientError) {
  if (error.status !== 409) {
    return error.message;
  }

  if (error.code === "version_conflict") {
    return "Data changed. Refresh and retry.";
  }

  if (error.code === "idempotency_in_progress_timeout") {
    const retryAfter = error.retryAfterSeconds ?? 1;
    return `Previous request is still processing. Retry in ${retryAfter}s.`;
  }

  if (error.code === "idempotency_conflict") {
    return "Duplicate request conflict. Retry with a new attempt.";
  }

  return error.message;
}
