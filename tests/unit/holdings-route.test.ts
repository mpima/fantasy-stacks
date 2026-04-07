import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const {
  assertTeamAccess,
  createHolding,
  getRequiredUser,
  holdingFindUnique,
  holdingUpdate,
  withIdempotency,
} = vi.hoisted(() => {
  const hoistedAssertTeamAccess = vi.fn();
  const hoistedCreateHolding = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedHoldingFindUnique = vi.fn();
  const hoistedHoldingUpdate = vi.fn();
  const hoistedWithIdempotency = vi.fn();

  return {
    assertTeamAccess: hoistedAssertTeamAccess,
    createHolding: hoistedCreateHolding,
    getRequiredUser: hoistedGetRequiredUser,
    holdingFindUnique: hoistedHoldingFindUnique,
    holdingUpdate: hoistedHoldingUpdate,
    withIdempotency: hoistedWithIdempotency,
  };
});

vi.mock("@/lib/authz", () => ({
  assertTeamAccess,
  getRequiredUser,
}));

vi.mock("@/lib/db/holdings", () => ({
  createHolding,
  getHoldingsByTeam: vi.fn(),
}));

vi.mock("@/lib/api/idempotency", () => ({
  withIdempotency,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter: vi.fn(),
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: {
    holding: {
      findUnique: holdingFindUnique,
      update: holdingUpdate,
      updateMany: vi.fn(),
    },
  },
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe("holdings route", () => {
  it("disables raw holding creation in production by default", async () => {
    setNodeEnv("production");
    delete process.env.ENABLE_HOLDING_WRITE_API;
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/holdings/route");
    const response = await POST(
      new Request("http://localhost/api/holdings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 2,
          averageCost: 100,
        }),
      })
    );

    expect(response.status).toBe(403);
    expect(assertTeamAccess).not.toHaveBeenCalled();
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(createHolding).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("holding_write_disabled");
  });

  it("disables raw holding updates in production by default", async () => {
    setNodeEnv("production");
    delete process.env.ENABLE_HOLDING_WRITE_API;
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/holdings/route");
    const response = await PUT(
      new Request("http://localhost/api/holdings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 3,
          version: 1,
        }),
      })
    );

    expect(response.status).toBe(403);
    expect(assertTeamAccess).not.toHaveBeenCalled();
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(holdingFindUnique).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("holding_write_disabled");
  });

  it("keeps raw holding creation available outside production", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertTeamAccess.mockResolvedValue({
      id: "team-1",
      ownerId: "user-1",
      leagueId: "league-1",
      league: { ownerId: "user-1" },
    });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    createHolding.mockResolvedValue({
      id: "holding-1",
      teamId: "team-1",
      assetId: "asset-1",
      quantity: 2,
      averageCost: 100,
    });

    const { POST } = await import("@/app/api/holdings/route");
    const response = await POST(
      new Request("http://localhost/api/holdings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 2,
          averageCost: 100,
        }),
      })
    );

    expect(response.status).toBe(201);
    expect(assertTeamAccess).toHaveBeenCalledWith("user-1", "team-1");
    expect(createHolding).toHaveBeenCalledWith({
      teamId: "team-1",
      assetId: "asset-1",
      quantity: 2,
      averageCost: 100,
      lastPrice: undefined,
    });
  });
});
