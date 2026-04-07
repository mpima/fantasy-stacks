import { afterEach, describe, expect, it, vi } from "vitest";

const {
  leagueFindUnique,
  getStoredQuotes,
  fetchQuotes,
  logMetricCounter,
  matchupUpdate,
  teamUpdate,
  runSerializableTransaction,
} = vi.hoisted(() => {
  const hoistedLeagueFindUnique = vi.fn();
  const hoistedGetStoredQuotes = vi.fn();
  const hoistedFetchQuotes = vi.fn();
  const hoistedLogMetricCounter = vi.fn();
  const hoistedMatchupUpdate = vi.fn();
  const hoistedTeamUpdate = vi.fn();
  const hoistedRunSerializableTransaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      matchup: { update: hoistedMatchupUpdate },
      team: { update: hoistedTeamUpdate },
    })
  );

  return {
    leagueFindUnique: hoistedLeagueFindUnique,
    getStoredQuotes: hoistedGetStoredQuotes,
    fetchQuotes: hoistedFetchQuotes,
    logMetricCounter: hoistedLogMetricCounter,
    matchupUpdate: hoistedMatchupUpdate,
    teamUpdate: hoistedTeamUpdate,
    runSerializableTransaction: hoistedRunSerializableTransaction,
  };
});

vi.mock("@/lib/db/client", () => ({
  prisma: {
    league: {
      findUnique: leagueFindUnique,
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/quote-store", () => ({
  getStoredQuotes,
}));

vi.mock("@/lib/finnhub", () => ({
  fetchQuotes,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter,
}));

vi.mock("@/lib/db/transaction-retry", () => ({
  runSerializableTransaction,
}));

import { runScoringCycle } from "@/lib/scoring";

function buildLeague() {
  const now = Date.now();
  return {
    id: "league-1",
    teams: [
      {
        id: "team-home",
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        streak: 0,
        holdings: [
          {
            quantity: 1,
            averageCost: 100,
            lastPrice: 100,
            asset: { symbol: "AAPL" },
          },
        ],
      },
      {
        id: "team-away",
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        streak: 0,
        holdings: [
          {
            quantity: 1,
            averageCost: 80,
            lastPrice: 80,
            asset: { symbol: "MSFT" },
          },
        ],
      },
    ],
    matchups: [
      {
        id: "matchup-1",
        status: "SCHEDULED" as "SCHEDULED" | "IN_PROGRESS" | "COMPLETED",
        startDate: new Date(now - 60_000),
        endDate: new Date(now + 60_000),
        homeTeamId: "team-home",
        awayTeamId: "team-away",
        scoreBreakdown: null,
      },
    ],
  };
}

afterEach(() => {
  leagueFindUnique.mockReset();
  getStoredQuotes.mockReset();
  fetchQuotes.mockReset();
  logMetricCounter.mockReset();
  matchupUpdate.mockReset();
  teamUpdate.mockReset();
  runSerializableTransaction.mockClear();
});

describe("scoring snapshots", () => {
  it("reuses the stored roster snapshot instead of current holdings", async () => {
    const league = buildLeague();

    leagueFindUnique.mockImplementation(async () => league);
    getStoredQuotes.mockResolvedValue({
      AAPL: { symbol: "AAPL", price: 110, source: "api", updatedAt: Date.now() },
      MSFT: { symbol: "MSFT", price: 90, source: "api", updatedAt: Date.now() },
    });
    fetchQuotes.mockResolvedValue({});

    await runScoringCycle({ leagueId: "league-1" });

    const firstPayload = matchupUpdate.mock.calls[0]?.[0]?.data;
    expect(firstPayload?.homeScore).toBe(110);
    expect(firstPayload?.awayScore).toBe(90);

    league.teams[0].holdings[0].quantity = 10;
    league.teams[1].holdings[0].quantity = 7;
    league.matchups[0].status = "IN_PROGRESS";
    league.matchups[0].scoreBreakdown = firstPayload?.scoreBreakdown ?? null;

    matchupUpdate.mockClear();
    teamUpdate.mockClear();

    await runScoringCycle({ leagueId: "league-1" });

    const secondPayload = matchupUpdate.mock.calls[0]?.[0]?.data;
    expect(secondPayload?.homeScore).toBe(110);
    expect(secondPayload?.awayScore).toBe(90);
  });

  it("freezes completed matchup valuations after the end date", async () => {
    const league = buildLeague();
    league.matchups[0].endDate = new Date(Date.now() - 60_000);

    leagueFindUnique.mockImplementation(async () => league);
    getStoredQuotes.mockResolvedValue({
      AAPL: { symbol: "AAPL", price: 110, source: "api", updatedAt: Date.now() },
      MSFT: { symbol: "MSFT", price: 90, source: "api", updatedAt: Date.now() },
    });
    fetchQuotes.mockResolvedValue({});

    await runScoringCycle({ leagueId: "league-1" });

    const firstPayload = matchupUpdate.mock.calls[0]?.[0]?.data;
    expect(firstPayload?.status).toBe("COMPLETED");
    expect(firstPayload?.homeScore).toBe(110);
    expect(firstPayload?.awayScore).toBe(90);
    expect(firstPayload?.scoreBreakdown?.valuation?.isFinal).toBe(true);

    league.matchups[0].scoreBreakdown = firstPayload?.scoreBreakdown ?? null;
    getStoredQuotes.mockResolvedValue({
      AAPL: { symbol: "AAPL", price: 200, source: "api", updatedAt: Date.now() },
      MSFT: { symbol: "MSFT", price: 40, source: "api", updatedAt: Date.now() },
    });

    matchupUpdate.mockClear();
    teamUpdate.mockClear();

    await runScoringCycle({ leagueId: "league-1" });

    const secondPayload = matchupUpdate.mock.calls[0]?.[0]?.data;
    expect(secondPayload?.status).toBe("COMPLETED");
    expect(secondPayload?.homeScore).toBe(110);
    expect(secondPayload?.awayScore).toBe(90);
  });
});
