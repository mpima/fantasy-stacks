import { describe, expect, it, vi } from "vitest";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";

describe("runSerializableTransaction", () => {
  it("retries on serializable conflicts and eventually succeeds", async () => {
    let attempts = 0;
    const client = {
      $transaction: vi.fn(async (callback: (tx: unknown) => Promise<string>) => {
        attempts += 1;
        if (attempts === 1) {
          throw { code: "P2034" };
        }

        return callback({});
      }),
    };

    const result = await runSerializableTransaction(async () => "ok", {
      client: client as never,
      retries: 2,
      retryMeta: {
        component: "transaction-retry-test",
        requestId: "req-1",
        method: "POST",
        path: "/api/test",
      },
    });

    expect(result).toBe("ok");
    expect(client.$transaction).toHaveBeenCalledTimes(2);
  });

  it("throws when retries are exhausted", async () => {
    const client = {
      $transaction: vi.fn(async () => {
        throw { code: "P2034" };
      }),
    };

    await expect(
      runSerializableTransaction(async () => "never", {
        client: client as never,
        retries: 1,
      })
    ).rejects.toEqual({ code: "P2034" });

    expect(client.$transaction).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-conflict errors", async () => {
    const client = {
      $transaction: vi.fn(async () => {
        throw new Error("boom");
      }),
    };

    await expect(
      runSerializableTransaction(async () => "never", {
        client: client as never,
        retries: 3,
      })
    ).rejects.toThrow("boom");

    expect(client.$transaction).toHaveBeenCalledTimes(1);
  });
});
