import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { logMetricCounter } from "@/lib/api/logger";
import type { RequestContext } from "@/lib/api/request-context";
import type { ApiHandlerResult } from "@/lib/api/response";
import { HttpError } from "@/lib/http-error";

const POLL_INTERVAL_MS = 100;

type IdempotencyOptions<T> = {
  request: Request;
  context: RequestContext;
  userId: string;
  route: string;
  component: string;
  body: unknown;
  execute: () => Promise<ApiHandlerResult<T>>;
};

function envFlag(name: string, defaultValue = false) {
  const value = process.env[name];
  if (!value) {
    return defaultValue;
  }

  return value.toLowerCase() === "true";
}

function envNumber(name: string, defaultValue: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : defaultValue;
}

function getRecordKey(options: IdempotencyOptions<unknown>, key: string) {
  return {
    userId_method_route_key: {
      userId: options.userId,
      method: options.context.method,
      route: options.route,
      key,
    },
  };
}

function hashBody(body: unknown) {
  const normalized = stableStringify(body);
  return createHash("sha256").update(normalized).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, val]) => `${JSON.stringify(key)}:${stableStringify(val)}`).join(",")}}`;
}

function buildExpiry() {
  const ttlHours = envNumber("IDEMPOTENCY_TTL_HOURS", 24);
  return new Date(Date.now() + ttlHours * 60 * 60 * 1000);
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function isIdempotencyEnforced() {
  return envFlag("IDEMPOTENCY_ENFORCED", false);
}

async function cleanupExpiredRecords() {
  await prisma.idempotencyRecord.deleteMany({
    where: {
      expiresAt: {
        lt: new Date(),
      },
    },
  });
}

async function waitForCompletion(options: IdempotencyOptions<unknown>, key: string, requestHash: string) {
  const timeoutMs = envNumber("IDEMPOTENCY_WAIT_TIMEOUT_MS", 5000);
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const record = await prisma.idempotencyRecord.findUnique({
      where: getRecordKey(options, key),
    });

    if (!record) {
      return null;
    }

    if (record.requestHash !== requestHash) {
      throw new HttpError(409, "Idempotency key was reused with a different payload.", {
        code: "idempotency_conflict",
      });
    }

    if (record.state === "COMPLETED") {
      return record;
    }

    if (record.state === "FAILED") {
      throw new HttpError(409, "A previous request with this idempotency key failed.", {
        code: "idempotency_conflict",
      });
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  logMetricCounter({
    component: options.component,
    event: "idempotency_timeout_count",
    requestId: options.context.requestId,
    method: options.context.method,
    path: options.context.path,
    userId: options.userId,
  });

  throw new HttpError(409, "Request still in progress for this idempotency key. Retry shortly.", {
    code: "idempotency_in_progress_timeout",
    headers: { "Retry-After": "1" },
  });
}

function replayFromRecord<T>(
  options: IdempotencyOptions<T>,
  record: {
    statusCode: number | null;
    responseBody: Prisma.JsonValue | null;
  }
): ApiHandlerResult<T> {
  logMetricCounter({
    component: options.component,
    event: "idempotency_replay_count",
    requestId: options.context.requestId,
    method: options.context.method,
    path: options.context.path,
    userId: options.userId,
  });

  return {
    status: record.statusCode ?? 200,
    data: (record.responseBody ?? null) as T,
    headers: {
      "x-idempotent-replay": "true",
    },
    log: {
      userId: options.userId,
      details: {
        idempotentReplay: true,
      },
    },
  };
}

export async function withIdempotency<T>(options: IdempotencyOptions<T>) {
  const key = options.request.headers.get("idempotency-key")?.trim();

  if (!key) {
    if (isIdempotencyEnforced()) {
      throw new HttpError(400, "Idempotency-Key header is required.", {
        code: "idempotency_key_required",
      });
    }

    return options.execute();
  }

  await cleanupExpiredRecords();
  const requestHash = hashBody(options.body);

  try {
    await prisma.idempotencyRecord.create({
      data: {
        userId: options.userId,
        method: options.context.method,
        route: options.route,
        key,
        requestHash,
        state: "IN_PROGRESS",
        expiresAt: buildExpiry(),
      },
    });
  } catch {
    const existing = await prisma.idempotencyRecord.findUnique({
      where: getRecordKey(options, key),
    });

    if (!existing) {
      throw new HttpError(409, "Unable to acquire idempotency key lock.", {
        code: "idempotency_conflict",
        headers: { "Retry-After": "1" },
      });
    }

    if (existing.requestHash !== requestHash) {
      logMetricCounter({
        component: options.component,
        event: "idempotency_hash_conflict_count",
        requestId: options.context.requestId,
        method: options.context.method,
        path: options.context.path,
        userId: options.userId,
      });

      throw new HttpError(409, "Idempotency key was reused with a different payload.", {
        code: "idempotency_conflict",
      });
    }

    if (existing.state === "COMPLETED") {
      return replayFromRecord(options, existing);
    }

    if (existing.state === "IN_PROGRESS") {
      logMetricCounter({
        component: options.component,
        event: "idempotency_in_progress_wait_count",
        requestId: options.context.requestId,
        method: options.context.method,
        path: options.context.path,
        userId: options.userId,
      });

      const completed = await waitForCompletion(options, key, requestHash);
      if (completed && completed.state === "COMPLETED") {
        return replayFromRecord(options, completed);
      }
    }

    throw new HttpError(409, "Idempotency key conflict.", {
      code: "idempotency_conflict",
      headers: { "Retry-After": "1" },
    });
  }

  try {
    const result = await options.execute();

    await prisma.idempotencyRecord.update({
      where: getRecordKey(options, key),
      data: {
        state: "COMPLETED",
        statusCode: result.status ?? 200,
        responseBody: toJsonValue(result.data),
        expiresAt: buildExpiry(),
      },
    });

    return result;
  } catch (error) {
    await prisma.idempotencyRecord.update({
      where: getRecordKey(options, key),
      data: {
        state: "FAILED",
      },
    });

    throw error;
  }
}
