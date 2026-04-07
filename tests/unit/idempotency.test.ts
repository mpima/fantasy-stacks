import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http-error";

const prismaMock = {
  idempotencyRecord: {
    deleteMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
};

vi.mock("@/lib/db/client", () => ({
  prisma: prismaMock,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter: vi.fn(),
}));

const originalEnv = { ...process.env };

function makeRequest(key?: string) {
  const headers = new Headers();
  if (key) {
    headers.set("Idempotency-Key", key);
  }

  return new Request("http://localhost/api/leagues", {
    method: "POST",
    headers,
  });
}

function hashString(value: string) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

describe("withIdempotency", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      IDEMPOTENCY_ENFORCED: "true",
      IDEMPOTENCY_WAIT_TIMEOUT_MS: "200",
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("replays completed responses for duplicate idempotency keys", async () => {
    const { withIdempotency } = await import("@/lib/api/idempotency");
    const execute = vi.fn().mockResolvedValue({ status: 201, data: { id: "league-1" } });

    prismaMock.idempotencyRecord.create.mockResolvedValueOnce({ id: "record-1" });
    prismaMock.idempotencyRecord.update.mockResolvedValueOnce({ id: "record-1" });

    const first = await withIdempotency({
      request: makeRequest("fixed-key"),
      context: {
        requestId: "req-1",
        startedAt: Date.now(),
        path: "/api/leagues",
        method: "POST",
      },
      userId: "user-1",
      route: "/api/leagues",
      component: "test",
      body: "payload",
      execute,
    });

    expect(first.status).toBe(201);
    expect(execute).toHaveBeenCalledTimes(1);

    prismaMock.idempotencyRecord.create.mockRejectedValueOnce(new Error("duplicate"));
    prismaMock.idempotencyRecord.findUnique.mockResolvedValueOnce({
      id: "record-1",
      userId: "user-1",
      method: "POST",
      route: "/api/leagues",
      key: "fixed-key",
      requestHash: hashString("payload"),
      state: "COMPLETED",
      statusCode: 201,
      responseBody: { id: "league-1" },
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const replay = await withIdempotency({
      request: makeRequest("fixed-key"),
      context: {
        requestId: "req-2",
        startedAt: Date.now(),
        path: "/api/leagues",
        method: "POST",
      },
      userId: "user-1",
      route: "/api/leagues",
      component: "test",
      body: "payload",
      execute,
    });

    expect(replay.status).toBe(201);
    expect(replay.data).toEqual({ id: "league-1" });
    const replayHeader =
      replay.headers instanceof Headers
        ? replay.headers.get("x-idempotent-replay")
        : ((replay.headers as Record<string, string> | undefined)?.["x-idempotent-replay"] ?? null);
    expect(replayHeader).toBe("true");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("returns 409 when idempotency key payload hash does not match", async () => {
    const { withIdempotency } = await import("@/lib/api/idempotency");

    prismaMock.idempotencyRecord.create.mockRejectedValueOnce(new Error("duplicate"));
    prismaMock.idempotencyRecord.findUnique.mockResolvedValueOnce({
      id: "record-1",
      userId: "user-1",
      method: "POST",
      route: "/api/leagues",
      key: "fixed-key",
      requestHash: hashString("different"),
      state: "COMPLETED",
      statusCode: 201,
      responseBody: { id: "league-1" },
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      withIdempotency({
        request: makeRequest("fixed-key"),
        context: {
          requestId: "req-3",
          startedAt: Date.now(),
          path: "/api/leagues",
          method: "POST",
        },
        userId: "user-1",
        route: "/api/leagues",
        component: "test",
        body: "payload",
        execute: vi.fn(),
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "idempotency_conflict",
    } satisfies Partial<HttpError>);
  });

  it("returns timeout conflict when a duplicate request remains in progress", async () => {
    const { withIdempotency } = await import("@/lib/api/idempotency");

    prismaMock.idempotencyRecord.create.mockRejectedValueOnce(new Error("duplicate"));
    prismaMock.idempotencyRecord.findUnique.mockResolvedValue({
      id: "record-1",
      userId: "user-1",
      method: "POST",
      route: "/api/leagues",
      key: "fixed-key",
      requestHash: hashString("payload"),
      state: "IN_PROGRESS",
      statusCode: null,
      responseBody: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      withIdempotency({
        request: makeRequest("fixed-key"),
        context: {
          requestId: "req-4",
          startedAt: Date.now(),
          path: "/api/leagues",
          method: "POST",
        },
        userId: "user-1",
        route: "/api/leagues",
        component: "test",
        body: "payload",
        execute: vi.fn(),
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "idempotency_in_progress_timeout",
    } satisfies Partial<HttpError>);
  });
});
