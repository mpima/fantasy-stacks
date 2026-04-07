import { randomUUID } from "node:crypto";

export type RequestContext = {
  requestId: string;
  startedAt: number;
  path: string;
  method: string;
};

function readRequestId(request: Request) {
  const provided = request.headers.get("x-request-id")?.trim();
  if (provided && provided.length <= 128) {
    return provided;
  }

  return randomUUID();
}

export function createRequestContext(request: Request): RequestContext {
  const url = new URL(request.url);

  return {
    requestId: readRequestId(request),
    startedAt: Date.now(),
    path: url.pathname,
    method: request.method.toUpperCase(),
  };
}

export function getRequestLatencyMs(context: RequestContext) {
  return Date.now() - context.startedAt;
}
