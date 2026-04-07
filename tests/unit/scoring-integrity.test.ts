import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const {
  leagueFindMany,
  leagueFindUnique,
  getStoredQuotes,
  fetchQuotes,
  logMetricCounter,
  matchupUpdate,
  teamUpdate,
  runSerializableTransaction,
} = vi.hoisted(() => {
  const hoistedLeagueFindMany = vi.fn();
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
    leagueFindMany: hoistedLeagueFindMany,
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
      findMany: leagueFindMany,
      findUnique: leagueFindUnique,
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

function buildCorruptLeague() {
  const now = Date.now();
  return {
    id: "league-1",
    teams: [
      {
        id: "team-home",
        draftBudgetRemaining: 1000,
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        streak: 0,
        holdings: [
          {
            assetId: "asset-aapl",
            quantity: 5,
            averageCost: 100,
            lastPrice: 110,
            asset: { symbol: "AAPL" },
          },
        ],
      },
      {
        id: "team-away",
        draftBudgetRemaining: 1000,
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        streak: 0,
        holdings: [],
      },
    ],
    matchups: [
      {
        id: "matchup-1",
        week: 1,
        status: "SCHEDULED" as const,
        startDate: new Date(now - 60_000),
        endDate: new Date(now + 60_000),
        homeTeamId: "team-home",
        awayTeamId: "team-away",
        scoreBreakdown: null,
        participants: [
          {
            matchupId: "matchup-1",
            leagueId: "league-1",
            teamId: "team-home",
            week: 1,
            slot: "HOME" as const,
            startDate: new Date(now - 60_000),
            endDate: new Date(now + 60_000),
          },
          {
            matchupId: "matchup-1",
            leagueId: "league-1",
            teamId: "team-away",
            week: 1,
            slot: "AWAY" as const,
            startDate: new Date(now - 60_000),
            endDate: new Date(now + 60_000),
          },
        ],
      },
    ],
    draftPicks: [],
    transactions: [],
    ledgerEntries: [],
  };
}

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

describe("scoring integrity guard", () => {
  it("detects orphan holdings and blocks scoring when the guard is enabled", async () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    leagueFindUnique.mockResolvedValue(buildCorruptLeague());
    getStoredQuotes.mockResolvedValue({});
    fetchQuotes.mockResolvedValue({});

    const summary = await runScoringCycle({ leagueId: "league-1" });

    expect(summary.matchupsUpdated).toBe(0);
    expect(summary.teamsUpdated).toBe(0);
    expect(summary.integrityGuardEnforced).toBe(true);
    expect(summary.integrityIssuesDetected).toBeGreaterThan(0);
    expect(summary.integrityGuardBlockedLeagues).toBe(1);
    expect(summary.integrityGuardBlockedLeagueIds).toEqual(["league-1"]);
    expect(summary.leagues[0]?.integrityGuardBlocked).toBe(true);
    expect(summary.leagues[0]?.integrityIssueCount).toBeGreaterThan(0);
    expect(summary.leagues[0]?.integrityIssuesSample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "orphan_holding",
          teamId: "team-home",
        }),
      ])
    );
    expect(getStoredQuotes).not.toHaveBeenCalled();
    expect(fetchQuotes).not.toHaveBeenCalled();
    expect(runSerializableTransaction).not.toHaveBeenCalled();
    expect(matchupUpdate).not.toHaveBeenCalled();
    expect(teamUpdate).not.toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "integrity_issue_count",
      })
    );
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "integrity_guard_blocked_count",
      })
    );
  });

  it("detects duplicate weekly matchup participation and blocks standings recompute", async () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    const corruptLeague = buildCorruptLeague();
    corruptLeague.teams.push({
      id: "team-third",
      draftBudgetRemaining: 1000,
      wins: 0,
      losses: 0,
      ties: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      streak: 0,
      holdings: [],
    });
    corruptLeague.teams[0].holdings = [];
    corruptLeague.matchups.push({
      id: "matchup-2",
      week: 1,
      status: "SCHEDULED" as const,
      startDate: new Date(Date.now() - 60_000),
      endDate: new Date(Date.now() + 60_000),
      homeTeamId: "team-home",
      awayTeamId: "team-third",
      scoreBreakdown: null,
      participants: [
        {
          matchupId: "matchup-2",
          leagueId: "league-1",
          teamId: "team-home",
          week: 1,
          slot: "HOME" as const,
          startDate: new Date(Date.now() - 60_000),
          endDate: new Date(Date.now() + 60_000),
        },
        {
          matchupId: "matchup-2",
          leagueId: "league-1",
          teamId: "team-third",
          week: 1,
          slot: "AWAY" as const,
          startDate: new Date(Date.now() - 60_000),
          endDate: new Date(Date.now() + 60_000),
        },
      ],
    });

    leagueFindUnique.mockResolvedValue(corruptLeague);
    getStoredQuotes.mockResolvedValue({});
    fetchQuotes.mockResolvedValue({});

    const summary = await runScoringCycle({ leagueId: "league-1" });

    expect(summary.matchupsUpdated).toBe(0);
    expect(summary.teamsUpdated).toBe(0);
    expect(summary.integrityGuardBlockedLeagueIds).toEqual(["league-1"]);
    expect(summary.integrityGuardBlockedLeagues).toBe(1);
    expect(summary.leagues[0]?.integrityIssuesSample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "duplicate_weekly_team",
          teamId: "team-home",
          week: 1,
        }),
      ])
    );
    expect(runSerializableTransaction).not.toHaveBeenCalled();
    expect(matchupUpdate).not.toHaveBeenCalled();
    expect(teamUpdate).not.toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "integrity_issue_count",
        details: expect.objectContaining({
          sample: expect.arrayContaining([
            expect.objectContaining({
              code: "duplicate_weekly_team",
              teamId: "team-home",
              week: 1,
            }),
          ]),
        }),
      })
    );
  });

  it("reports incomplete ledger history without blocking scoring when primary integrity is clean", async () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    const now = Date.now();
    leagueFindUnique.mockResolvedValue({
      id: "league-1",
      teams: [
        {
          id: "team-home",
          draftBudgetRemaining: 900,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [
            {
              assetId: "asset-aapl",
              quantity: 1,
              averageCost: 100,
              lastPrice: 110,
              asset: { symbol: "AAPL" },
            },
          ],
        },
        {
          id: "team-away",
          draftBudgetRemaining: 1000,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [],
        },
      ],
      matchups: [
        {
          id: "matchup-1",
          week: 1,
          status: "SCHEDULED" as const,
          startDate: new Date(now - 60_000),
          endDate: new Date(now + 60_000),
          homeTeamId: "team-home",
          awayTeamId: "team-away",
          scoreBreakdown: null,
          participants: [
            {
              matchupId: "matchup-1",
              leagueId: "league-1",
              teamId: "team-home",
              week: 1,
              slot: "HOME" as const,
              startDate: new Date(now - 60_000),
              endDate: new Date(now + 60_000),
            },
            {
              matchupId: "matchup-1",
              leagueId: "league-1",
              teamId: "team-away",
              week: 1,
              slot: "AWAY" as const,
              startDate: new Date(now - 60_000),
              endDate: new Date(now + 60_000),
            },
          ],
        },
      ],
      draftPicks: [
        {
          id: "pick-1",
          teamId: "team-home",
          assetId: "asset-aapl",
        },
      ],
      transactions: [],
      ledgerEntries: [
        {
          teamId: "team-home",
          assetId: "asset-aapl",
          quantity: 1,
          sourceType: "DRAFT_PICK" as const,
          sourceId: "pick-1",
          cashDelta: null,
          metadata: {
            backfilled: true,
            priceUnavailable: true,
          },
        },
      ],
    });
    getStoredQuotes.mockResolvedValue({});
    fetchQuotes.mockResolvedValue({});

    const summary = await runScoringCycle({ leagueId: "league-1" });

    expect(summary.integrityIssuesDetected).toBe(0);
    expect(summary.integrityGuardBlockedLeagues).toBe(0);
    expect(summary.ledgerDiagnosticsDetected).toBe(1);
    expect(summary.leagues[0]?.integrityGuardBlocked).toBe(false);
    expect(summary.leagues[0]?.ledgerDiagnosticCount).toBe(1);
    expect(summary.leagues[0]?.ledgerDiagnosticsSample).toEqual([
      expect.objectContaining({
        code: "LEDGER_INCOMPLETE_HISTORY",
        teamId: "team-home",
        assetId: "asset-aapl",
      }),
    ]);
    expect(runSerializableTransaction).toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "ledger_reconciliation_issue_count",
        details: expect.objectContaining({
          count: 1,
          sample: expect.arrayContaining([
            expect.objectContaining({
              code: "LEDGER_INCOMPLETE_HISTORY",
              teamId: "team-home",
            }),
          ]),
        }),
      })
    );
  });

  it("reports budget ledger mismatch without blocking scoring when holdings integrity is otherwise clean", async () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    const now = Date.now();
    leagueFindUnique.mockResolvedValue({
      id: "league-1",
      draftBudget: 1000,
      teams: [
        {
          id: "team-home",
          draftBudgetRemaining: 850,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [
            {
              assetId: "asset-aapl",
              quantity: 1,
              averageCost: 100,
              lastPrice: 110,
              asset: { symbol: "AAPL" },
            },
          ],
        },
        {
          id: "team-away",
          draftBudgetRemaining: 1000,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [],
        },
      ],
      matchups: [
        {
          id: "matchup-1",
          week: 1,
          status: "SCHEDULED" as const,
          startDate: new Date(now - 60_000),
          endDate: new Date(now + 60_000),
          homeTeamId: "team-home",
          awayTeamId: "team-away",
          scoreBreakdown: null,
          participants: [
            {
              matchupId: "matchup-1",
              leagueId: "league-1",
              teamId: "team-home",
              week: 1,
              slot: "HOME" as const,
              startDate: new Date(now - 60_000),
              endDate: new Date(now + 60_000),
            },
            {
              matchupId: "matchup-1",
              leagueId: "league-1",
              teamId: "team-away",
              week: 1,
              slot: "AWAY" as const,
              startDate: new Date(now - 60_000),
              endDate: new Date(now + 60_000),
            },
          ],
        },
      ],
      draftPicks: [
        {
          id: "pick-1",
          teamId: "team-home",
          assetId: "asset-aapl",
        },
      ],
      transactions: [],
      ledgerEntries: [
        {
          teamId: "team-home",
          assetId: "asset-aapl",
          quantity: 1,
          sourceType: "DRAFT_PICK" as const,
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
      ],
    });
    getStoredQuotes.mockResolvedValue({});
    fetchQuotes.mockResolvedValue({});

    const summary = await runScoringCycle({ leagueId: "league-1" });

    expect(summary.integrityIssuesDetected).toBe(0);
    expect(summary.integrityGuardBlockedLeagues).toBe(0);
    expect(summary.ledgerDiagnosticsDetected).toBe(1);
    expect(summary.leagues[0]?.integrityGuardBlocked).toBe(false);
    expect(summary.leagues[0]?.ledgerDiagnosticsSample).toEqual([
      expect.objectContaining({
        code: "LEDGER_BUDGET_RECON_MISMATCH",
        teamId: "team-home",
        actualBudget: 850,
        expectedBudget: 900,
      }),
    ]);
    expect(runSerializableTransaction).toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "ledger_reconciliation_issue_count",
        details: expect.objectContaining({
          count: 1,
          sample: expect.arrayContaining([
            expect.objectContaining({
              code: "LEDGER_BUDGET_RECON_MISMATCH",
              teamId: "team-home",
            }),
          ]),
        }),
      })
    );
  });

  it("reports matchup participant diagnostics without blocking scoring when primary integrity is otherwise clean", async () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    const now = Date.now();
    leagueFindUnique.mockResolvedValue({
      id: "league-1",
      draftBudget: 1000,
      teams: [
        {
          id: "team-home",
          draftBudgetRemaining: 900,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [
            {
              assetId: "asset-aapl",
              quantity: 1,
              averageCost: 100,
              lastPrice: 110,
              asset: { symbol: "AAPL" },
            },
          ],
        },
        {
          id: "team-away",
          draftBudgetRemaining: 1000,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          streak: 0,
          holdings: [],
        },
      ],
      matchups: [
        {
          id: "matchup-1",
          week: 1,
          status: "SCHEDULED" as const,
          startDate: new Date(now - 60_000),
          endDate: new Date(now + 60_000),
          homeTeamId: "team-home",
          awayTeamId: "team-away",
          scoreBreakdown: null,
          participants: [],
        },
      ],
      draftPicks: [
        {
          id: "pick-1",
          teamId: "team-home",
          assetId: "asset-aapl",
        },
      ],
      transactions: [],
      ledgerEntries: [
        {
          teamId: "team-home",
          assetId: "asset-aapl",
          quantity: 1,
          sourceType: "DRAFT_PICK" as const,
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
      ],
    });
    getStoredQuotes.mockResolvedValue({});
    fetchQuotes.mockResolvedValue({});

    const summary = await runScoringCycle({ leagueId: "league-1" });

    expect(summary.integrityIssuesDetected).toBe(0);
    expect(summary.integrityGuardBlockedLeagues).toBe(0);
    expect(summary.matchupDiagnosticsDetected).toBe(2);
    expect(summary.leagues[0]?.matchupDiagnosticCount).toBe(2);
    expect(summary.leagues[0]?.matchupDiagnosticsSample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "MATCHUP_PARTICIPANT_MISSING",
          matchupId: "matchup-1",
          teamId: "team-home",
        }),
        expect.objectContaining({
          code: "MATCHUP_PARTICIPANT_MISSING",
          matchupId: "matchup-1",
          teamId: "team-away",
        }),
      ])
    );
    expect(runSerializableTransaction).toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "scoring",
        event: "matchup_constraint_issue_count",
        details: expect.objectContaining({
          count: 2,
          sample: expect.arrayContaining([
            expect.objectContaining({
              code: "MATCHUP_PARTICIPANT_MISSING",
              matchupId: "matchup-1",
            }),
          ]),
        }),
      })
    );
  });
});
