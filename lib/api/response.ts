import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError, isHttpError } from "@/lib/http-error";
import { logApiError, logApiInfo } from "@/lib/api/logger";
import { createRequestContext, getRequestLatencyMs, type RequestContext } from "@/lib/api/request-context";

export type ApiErrorPayload = {
  code: string;
  message: string;
  details?: unknown;
};

export type ApiErrorEnvelope = {
  ok: false;
  error: ApiErrorPayload;
  requestId: string;
};

export type ApiSuccessEnvelope<T> = {
  ok: true;
  data: T;
  requestId: string;
};

export type ApiLogContext = {
  userId?: string;
  leagueId?: string;
  teamId?: string;
  details?: unknown;
};

export type ApiHandlerResult<T> = {
  data: T;
  status?: number;
  headers?: HeadersInit;
  log?: ApiLogContext;
};

type ApiRouteOptions<T> = {
  request: Request;
  component: string;
  event: string;
  context?: RequestContext;
  handler: (context: RequestContext) => Promise<ApiHandlerResult<T>>;
  getErrorLogContext?: (error: unknown) => ApiLogContext | undefined;
};

type NormalizedError = {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  headers?: HeadersInit;
};

export function jsonSuccess<T>(context: RequestContext, data: T, init?: { status?: number; headers?: HeadersInit }) {
  const envelope: ApiSuccessEnvelope<T> = {
    ok: true,
    data,
    requestId: context.requestId,
  };

  return withRequestIdHeader(context.requestId, NextResponse.json(envelope, { status: init?.status ?? 200, headers: init?.headers }));
}

export function jsonError(context: RequestContext, status: number, error: ApiErrorPayload, init?: { headers?: HeadersInit }) {
  const envelope: ApiErrorEnvelope = {
    ok: false,
    error,
    requestId: context.requestId,
  };

  return withRequestIdHeader(context.requestId, NextResponse.json(envelope, { status, headers: init?.headers }));
}

export function withRequestIdHeader(requestId: string, response: NextResponse) {
  response.headers.set("x-request-id", requestId);
  return response;
}

export async function runApiRoute<T>(options: ApiRouteOptions<T>) {
  const context = options.context ?? createRequestContext(options.request);

  logApiInfo({
    component: options.component,
    event: `${options.event}_started`,
    requestId: context.requestId,
    method: context.method,
    path: context.path,
    success: true,
  });

  try {
    const result = await options.handler(context);
    const statusCode = result.status ?? 200;
    const latencyMs = getRequestLatencyMs(context);

    logApiInfo({
      component: options.component,
      event: `${options.event}_success`,
      requestId: context.requestId,
      method: context.method,
      path: context.path,
      statusCode,
      latencyMs,
      success: true,
      userId: result.log?.userId,
      leagueId: result.log?.leagueId,
      teamId: result.log?.teamId,
      details: result.log?.details,
    });

    return jsonSuccess(context, result.data, {
      status: statusCode,
      headers: result.headers,
    });
  } catch (error) {
    const normalized = normalizeApiError(error);
    const latencyMs = getRequestLatencyMs(context);
    const logContext = options.getErrorLogContext?.(error);

    logApiError({
      component: options.component,
      event: `${options.event}_error`,
      requestId: context.requestId,
      method: context.method,
      path: context.path,
      statusCode: normalized.status,
      latencyMs,
      success: false,
      errorCode: normalized.code,
      userId: logContext?.userId,
      leagueId: logContext?.leagueId,
      teamId: logContext?.teamId,
      details: logContext?.details,
    });

    return jsonError(
      context,
      normalized.status,
      {
        code: normalized.code,
        message: normalized.message,
        details: normalized.details,
      },
      { headers: normalized.headers }
    );
  }
}

export function normalizeApiError(error: unknown): NormalizedError {
  if (isHttpError(error)) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
      headers: error.headers,
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      code: "invalid_request",
      message: "Request validation failed.",
      details: error.flatten(),
    };
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return {
        status: 409,
        code: "unique_constraint",
        message: "Resource already exists.",
        details: error.meta,
      };
    }

    if (error.code === "P2025") {
      return {
        status: 404,
        code: "not_found",
        message: "Resource not found.",
      };
    }

    if (error.code === "P2034") {
      return {
        status: 409,
        code: "transaction_conflict",
        message: "Transaction conflict. Retry the request.",
        headers: { "Retry-After": "1" },
      };
    }
  }

  if (error instanceof Error) {
    return {
      status: 500,
      code: "server_error",
      message: error.message || "Internal server error.",
    };
  }

  return {
    status: 500,
    code: "server_error",
    message: "Internal server error.",
  };
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON body.", { code: "invalid_json" });
  }
}
