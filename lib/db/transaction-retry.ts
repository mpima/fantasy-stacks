import { Prisma, type PrismaClient } from "@prisma/client";
import { logMetricCounter } from "@/lib/api/logger";
import { prisma } from "@/lib/db/client";

type RetryMeta = {
  component: string;
  requestId?: string;
  method?: string;
  path?: string;
  userId?: string;
};

type TransactionOptions = {
  client?: PrismaClient;
  retries?: number;
  retryMeta?: RetryMeta;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryCount(explicit?: number) {
  if (typeof explicit === "number" && explicit >= 0) {
    return explicit;
  }

  const parsed = Number(process.env.TX_SERIALIZABLE_RETRIES);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }

  return 3;
}

function isSerializableConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034";
  }

  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2034"
  );
}

export async function runSerializableTransaction<T>(
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: TransactionOptions
): Promise<T> {
  const client = options?.client ?? prisma;
  const retries = getRetryCount(options?.retries);

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await client.$transaction(callback, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const shouldRetry = isSerializableConflict(error) && attempt < retries;
      if (!shouldRetry) {
        throw error;
      }

      const backoff = Math.min(1000, 60 * 2 ** attempt);
      const jitter = Math.floor(Math.random() * 50);

      if (options?.retryMeta) {
        logMetricCounter({
          component: options.retryMeta.component,
          event: "tx_retry_count",
          requestId: options.retryMeta.requestId ?? "tx-retry",
          method: options.retryMeta.method ?? "N/A",
          path: options.retryMeta.path ?? "N/A",
          userId: options.retryMeta.userId,
          details: {
            attempt: attempt + 1,
            backoffMs: backoff + jitter,
          },
        });
      }

      await sleep(backoff + jitter);
    }
  }

  throw new Error("Serializable transaction retry exhausted");
}
