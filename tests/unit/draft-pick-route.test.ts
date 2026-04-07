import { afterEach, describe, expect, it, vi } from "vitest";

const {
  assertLeagueAccess,
  assertTeamInLeague,
  fetchQuote,
  getAssetBySymbol,
  getLeagueDashboard,
  getRequiredUser,
  runSerializableTransaction,
  withIdempotency,
} = vi.hoisted(() => {
  const hoistedAssertLeagueAccess = vi.fn();
  const hoistedAssertTeamInLeague = vi.fn();
  const hoistedFetchQuote = vi.fn();
  const hoistedGetAssetBySymbol = vi.fn();
  const hoistedGetLeagueDashboard = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedRunSerializableTransaction = vi.fn();
  const hoistedWithIdempotency = vi.fn();

  return {
    assertLeagueAccess: hoistedAssertLeagueAccess,
    assertTeamInLeague: hoistedAssertTeamInLeague,
    fetchQuote: hoistedFetchQuote,
    getAssetBySymbol: hoistedGetAssetBySymbol,
    getLeagueDashboard: hoistedGetLeagueDashboard,
    getRequiredUser: hoistedGetRequiredUser,
    runSerializableTransaction: hoistedRunSerializableTransaction,
    withIdempotency: hoistedWithIdempotency,
  };
});

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess,
  assertTeamInLeague,
  getRequiredUser,
}));

vi.mock("@/lib/db/assets", () => ({
  getAssetBySymbol,
}));

vi.mock("@/lib/db/leagues", () => ({
  getLeagueDashboard,
}));

vi.mock("@/lib/db/transaction-retry", () => ({
  runSerializableTransaction,
}));

vi.mock("@/lib/finnhub", () => ({
  fetchQuote,
}));

vi.mock("@/lib/api/idempotency", () => ({
  withIdempotency,
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("draft pick route", () => {
  it("records a draft acquisition ledger entry inside pick settlement", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ ownerId: "user-1" });
    assertTeamInLeague.mockResolvedValue({ id: "team-1", ownerId: "user-1", leagueId: "league-1" });
    getAssetBySymbol.mockResolvedValue({
      id: "asset-1",
      symbol: "AAPL",
      isActive: true,
    });
    fetchQuote.mockResolvedValue({ price: 150 });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    getLeagueDashboard.mockResolvedValue({ id: "league-1" });

    const tx = {
      league: {
        findUnique: vi.fn().mockResolvedValue({
          teams: [
            {
              id: "team-1",
              ownerId: "user-1",
              wins: 0,
              pointsFor: 0,
              draftBudgetRemaining: 1000,
            },
          ],
          draftPicks: [],
        }),
      },
      asset: {
        findUnique: vi.fn().mockResolvedValue({
          id: "asset-1",
          isActive: true,
        }),
      },
      holding: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "holding-1" }),
      },
      team: {
        update: vi.fn().mockResolvedValue({ id: "team-1" }),
      },
      draftPick: {
        create: vi.fn().mockResolvedValue({
          id: "draft-pick-1",
          madeAt: new Date("2026-03-24T12:00:00.000Z"),
        }),
      },
      ledgerEntry: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };

    runSerializableTransaction.mockImplementation(async (callback: (value: typeof tx) => Promise<unknown>) =>
      callback(tx)
    );

    const { POST } = await import("@/app/api/leagues/[leagueId]/draft/pick/route");
    const response = await POST(
      new Request("http://localhost/api/leagues/league-1/draft/pick", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "pick-1",
        },
        body: JSON.stringify({
          teamId: "team-1",
          symbol: "AAPL",
        }),
      }),
      {
        params: Promise.resolve({ leagueId: "league-1" }),
      }
    );

    expect(response.status).toBe(200);
    expect(tx.draftPick.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: "league-1",
          teamId: "team-1",
          assetId: "asset-1",
          madeAt: expect.any(Date),
        }),
      })
    );
    expect(tx.ledgerEntry.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          entryType: "DRAFT_ACQUISITION",
          sourceType: "DRAFT_PICK",
          sourceId: "draft-pick-1",
          leagueId: "league-1",
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
          price: 150,
          cashDelta: -150,
          occurredAt: new Date("2026-03-24T12:00:00.000Z"),
        }),
      ],
      skipDuplicates: true,
    });
  });

  it("rejects symbols that are not active draft-board assets", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ ownerId: "user-1" });
    assertTeamInLeague.mockResolvedValue({ id: "team-1", ownerId: "user-1", leagueId: "league-1" });
    getAssetBySymbol.mockResolvedValue({
      id: "asset-1",
      symbol: "AAPL",
      isActive: false,
    });

    const { POST } = await import("@/app/api/leagues/[leagueId]/draft/pick/route");
    const response = await POST(
      new Request("http://localhost/api/leagues/league-1/draft/pick", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: "team-1",
          symbol: "AAPL",
        }),
      }),
      {
        params: Promise.resolve({ leagueId: "league-1" }),
      }
    );

    expect(response.status).toBe(404);
    expect(fetchQuote).not.toHaveBeenCalled();
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(runSerializableTransaction).not.toHaveBeenCalled();
    expect(getLeagueDashboard).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("asset_not_draftable");
  });
});
