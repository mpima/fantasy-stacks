import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const {
  assertLeagueAccess,
  assertTeamInLeague,
  createTradeProposal,
  getRequiredUser,
  logMetricCounter,
  withIdempotency,
} = vi.hoisted(() => {
  const hoistedAssertLeagueAccess = vi.fn();
  const hoistedAssertTeamInLeague = vi.fn();
  const hoistedCreateTradeProposal = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedLogMetricCounter = vi.fn();
  const hoistedWithIdempotency = vi.fn();

  return {
    assertLeagueAccess: hoistedAssertLeagueAccess,
    assertTeamInLeague: hoistedAssertTeamInLeague,
    createTradeProposal: hoistedCreateTradeProposal,
    getRequiredUser: hoistedGetRequiredUser,
    logMetricCounter: hoistedLogMetricCounter,
    withIdempotency: hoistedWithIdempotency,
  };
});

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess,
  assertTeamAccess: vi.fn(),
  assertTeamInLeague,
  getRequiredUser,
}));

vi.mock("@/lib/db/transactions", () => ({
  createTradeProposal,
  getTransactionsByLeague: vi.fn(),
  getTransactionsByTeam: vi.fn(),
}));

vi.mock("@/lib/api/idempotency", () => ({
  withIdempotency,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter,
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe("transactions route", () => {
  it("requires the requesting user to own the proposing team", async () => {
    setNodeEnv("development");
    delete process.env.TRADE_IDEMPOTENCY_REQUIRED;
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    assertTeamInLeague
      .mockResolvedValueOnce({ id: "team-1", ownerId: "user-2", leagueId: "league-1" })
      .mockResolvedValueOnce({ id: "team-2", ownerId: "user-3", leagueId: "league-1" });

    const { POST } = await import("@/app/api/transactions/route");
    const response = await POST(
      new Request("http://localhost/api/transactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "trade-1",
        },
        body: JSON.stringify({
          leagueId: "league-1",
          teamId: "team-1",
          counterpartyTeamId: "team-2",
          assetId: "asset-1",
          quantity: 1,
          price: 100,
        }),
      })
    );

    expect(response.status).toBe(403);
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(createTradeProposal).not.toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "transactions-route",
        event: "trade_request_blocked_count",
        userId: "user-1",
        leagueId: "league-1",
        teamId: "team-1",
        details: expect.objectContaining({
          reason: "proposal_owner_required",
          counterpartyTeamId: "team-2",
        }),
      })
    );

    const payload = (await response.json()) as {
      ok: boolean;
      error: { code: string; details?: { teamId?: string } };
    };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("trade_proposal_owner_required");
    expect(payload.error.details?.teamId).toBe("team-1");
  });

  it("requires an idempotency key for trade proposals in production", async () => {
    setNodeEnv("production");
    delete process.env.TRADE_IDEMPOTENCY_REQUIRED;
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    assertTeamInLeague
      .mockResolvedValueOnce({ id: "team-1", ownerId: "user-1", leagueId: "league-1" })
      .mockResolvedValueOnce({ id: "team-2", ownerId: "user-2", leagueId: "league-1" });

    const { POST } = await import("@/app/api/transactions/route");
    const response = await POST(
      new Request("http://localhost/api/transactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leagueId: "league-1",
          teamId: "team-1",
          counterpartyTeamId: "team-2",
          assetId: "asset-1",
          quantity: 1,
          price: 100,
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(createTradeProposal).not.toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "transactions-route",
        event: "trade_request_blocked_count",
        userId: "user-1",
        details: expect.objectContaining({
          reason: "idempotency_key_required",
        }),
      })
    );

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("trade_idempotency_key_required");
  });

  it("creates a pending trade proposal when the requester owns the source team", async () => {
    setNodeEnv("development");
    delete process.env.TRADE_IDEMPOTENCY_REQUIRED;
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    assertTeamInLeague
      .mockResolvedValueOnce({ id: "team-1", ownerId: "user-1", leagueId: "league-1" })
      .mockResolvedValueOnce({ id: "team-2", ownerId: "user-2", leagueId: "league-1" });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    createTradeProposal.mockResolvedValue({ id: "txn-1", status: "PENDING" });

    const { POST } = await import("@/app/api/transactions/route");
    const response = await POST(
      new Request("http://localhost/api/transactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "trade-2",
        },
        body: JSON.stringify({
          leagueId: "league-1",
          teamId: "team-1",
          counterpartyTeamId: "team-2",
          assetId: "asset-1",
          quantity: 1,
          price: 100,
        }),
      })
    );

    expect(response.status).toBe(201);
    expect(withIdempotency).toHaveBeenCalled();
    expect(createTradeProposal).toHaveBeenCalledWith({
      leagueId: "league-1",
      teamId: "team-1",
      counterpartyTeamId: "team-2",
      assetId: "asset-1",
      quantity: 1,
      price: 100,
      proposedByUserId: "user-1",
    });
  });
});
