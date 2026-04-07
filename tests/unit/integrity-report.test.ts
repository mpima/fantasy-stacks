import { afterEach, describe, expect, it } from "vitest";
import { buildLeagueIntegrityOperatorReport } from "@/lib/integrity-report";

const originalEnv = { ...process.env };

function buildBaseSnapshot() {
  return {
    id: "league-1",
    draftBudget: 1000,
    teams: [
      {
        id: "team-1",
        draftBudgetRemaining: 900,
        holdings: [
          {
            assetId: "asset-1",
            quantity: 1,
          },
        ],
      },
      {
        id: "team-2",
        draftBudgetRemaining: 1000,
        holdings: [],
      },
    ],
    matchups: [
      {
        id: "matchup-1",
        week: 1,
        homeTeamId: "team-1",
        awayTeamId: "team-2",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2026-04-08T00:00:00.000Z"),
        participants: [
          {
            matchupId: "matchup-1",
            leagueId: "league-1",
            teamId: "team-1",
            week: 1,
            slot: "HOME" as const,
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2026-04-08T00:00:00.000Z"),
          },
          {
            matchupId: "matchup-1",
            leagueId: "league-1",
            teamId: "team-2",
            week: 1,
            slot: "AWAY" as const,
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2026-04-08T00:00:00.000Z"),
          },
        ],
      },
    ],
    draftPicks: [
      {
        id: "pick-1",
        teamId: "team-1",
        assetId: "asset-1",
      },
    ],
    transactions: [],
    ledgerEntries: [
      {
        teamId: "team-1",
        assetId: "asset-1",
        quantity: 1,
        sourceType: "DRAFT_PICK" as const,
        sourceId: "pick-1",
        cashDelta: -100 as number | null,
        metadata: null as Record<string, unknown> | null,
      },
    ],
  };
}

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("league integrity operator report", () => {
  it("surfaces blocked scoring visibility from blocking primary issues", () => {
    process.env.SCORING_INTEGRITY_GUARD = "true";
    const snapshot = buildBaseSnapshot();
    snapshot.teams[0].holdings = [];

    const report = buildLeagueIntegrityOperatorReport(snapshot);

    expect(report.scoringBlocked).toBe(true);
    expect(report.integrityGuardEnforced).toBe(true);
    expect(report.summary.primaryIssueCount).toBe(1);
    expect(report.summary.highestSeverity).toBe("CRITICAL");
    expect(report.primaryIssues.sample).toEqual([
      expect.objectContaining({
        code: "missing_holding",
        teamId: "team-1",
        assetId: "asset-1",
        repair: expect.objectContaining({
          executable: true,
          repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
          dryRunPayload: expect.objectContaining({
            code: "RESYNC_HOLDINGS_FROM_LEDGER",
            teamId: "team-1",
            dryRun: true,
            diagnosticCode: "missing_holding",
          }),
        }),
      }),
    ]);
  });

  it("reports ledger drift without treating complete history as incomplete", () => {
    const snapshot = buildBaseSnapshot();
    snapshot.teams[0].holdings[0].quantity = 2;

    const report = buildLeagueIntegrityOperatorReport(snapshot, { teamId: "team-1" });

    expect(report.summary.ledgerDiagnosticCount).toBe(1);
    expect(report.ledgerDiagnostics.sample).toEqual([
      expect.objectContaining({
        code: "LEDGER_RECON_MISMATCH",
        teamId: "team-1",
        assetId: "asset-1",
        actualQuantity: 2,
        expectedQuantity: 1,
        repair: expect.objectContaining({
          executable: true,
          repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
          dryRunPayload: expect.objectContaining({
            code: "RESYNC_HOLDINGS_FROM_LEDGER",
            teamId: "team-1",
            dryRun: true,
            diagnosticCode: "LEDGER_RECON_MISMATCH",
          }),
          applyPayload: expect.objectContaining({
            code: "RESYNC_HOLDINGS_FROM_LEDGER",
            teamId: "team-1",
            dryRun: false,
            diagnosticCode: "LEDGER_RECON_MISMATCH",
            previewHash: "<from_dry_run>",
          }),
          requiredFields: {
            dryRun: ["correlationId", "diagnosticCode"],
            apply: ["correlationId", "diagnosticCode", "previewHash"],
          },
        }),
      }),
    ]);
    expect(report.teamDrilldown).toEqual(
      expect.objectContaining({
        teamId: "team-1",
        ledgerDiagnostics: expect.objectContaining({
          count: 1,
        }),
      })
    );
    expect(report.repairPrimitives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          executable: true,
          execution: expect.objectContaining({
            method: "POST",
            path: "/api/internal/leagues/league-1/integrity/repair",
            workflow: expect.objectContaining({
              repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
              dryRunPayload: expect.objectContaining({
                code: "RESYNC_HOLDINGS_FROM_LEDGER",
                teamId: "team-1",
                dryRun: true,
              }),
            }),
          }),
        }),
      ])
    );
    expect(report.summary.budgetPlanningCount).toBe(0);
  });

  it("marks holdings resync as non-executable when ledger history is incomplete", () => {
    const snapshot = buildBaseSnapshot();
    snapshot.teams[0].holdings[0].quantity = 2;
    snapshot.ledgerEntries[0].cashDelta = null;
    snapshot.ledgerEntries[0].metadata = {
      backfilled: true,
      priceUnavailable: true,
    };

    const report = buildLeagueIntegrityOperatorReport(snapshot, { teamId: "team-1" });

    expect(report.ledgerDiagnostics.sample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "LEDGER_INCOMPLETE_HISTORY",
          teamId: "team-1",
          assetId: "asset-1",
          repair: expect.objectContaining({
            executable: false,
            repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
          }),
        }),
      ])
    );
    expect(report.budgetPlanning.sample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          teamId: "team-1",
          reconstructionState: "NOT_RECONSTRUCTABLE",
          classification: "BLOCKED_DUE_TO_INCOMPLETE_HISTORY",
          expectedBudgetAuthoritative: false,
        }),
      ])
    );
    expect(report.repairPrimitives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          executable: false,
          execution: expect.objectContaining({
            workflow: expect.objectContaining({
              executable: false,
              repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
            }),
          }),
        }),
      ])
    );
  });

  it("surfaces budget planning for fully reconstructable mismatches and exposes executable repair metadata", () => {
    const snapshot = buildBaseSnapshot();
    snapshot.teams[0].draftBudgetRemaining = 850;

    const report = buildLeagueIntegrityOperatorReport(snapshot, { teamId: "team-1" });

    expect(report.summary.budgetPlanningCount).toBe(1);
    expect(report.budgetPlanning.sample).toEqual([
      expect.objectContaining({
        teamId: "team-1",
        reconstructionState: "FULLY_RECONSTRUCTABLE",
        classification: "SAFE_TO_REPAIR",
        repairNeeded: true,
        currentBudget: 850,
        expectedBudget: 900,
        delta: -50,
        repair: expect.objectContaining({
          executable: true,
          repairCode: "RESYNC_BUDGET_FROM_LEDGER",
          dryRunPayload: expect.objectContaining({
            code: "RESYNC_BUDGET_FROM_LEDGER",
            teamId: "team-1",
            dryRun: true,
          }),
        }),
      }),
    ]);
    expect(report.teamDrilldown?.budgetPlanning.sample).toEqual([
      expect.objectContaining({
        teamId: "team-1",
        expectedBudgetAuthoritative: true,
      }),
    ]);
    expect(report.repairPrimitives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "RESYNC_BUDGET_FROM_LEDGER",
          teamId: "team-1",
          executable: true,
          execution: expect.objectContaining({
            method: "POST",
            path: "/api/internal/leagues/league-1/integrity/repair",
            workflow: expect.objectContaining({
              repairCode: "RESYNC_BUDGET_FROM_LEDGER",
              dryRunPayload: expect.objectContaining({
                code: "RESYNC_BUDGET_FROM_LEDGER",
                teamId: "team-1",
                dryRun: true,
              }),
            }),
          }),
        }),
      ])
    );
  });

  it("reports matchup participant and preflight diagnostics with repair primitives", () => {
    const snapshot = buildBaseSnapshot();
    snapshot.matchups[0].participants = [];
    snapshot.matchups.push({
      id: "matchup-2",
      week: 2,
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      startDate: new Date("2026-04-05T00:00:00.000Z"),
      endDate: new Date("2026-04-10T00:00:00.000Z"),
      participants: [
        {
          matchupId: "matchup-2",
          leagueId: "league-1",
          teamId: "team-1",
          week: 2,
          slot: "HOME" as const,
          startDate: new Date("2026-04-05T00:00:00.000Z"),
          endDate: new Date("2026-04-10T00:00:00.000Z"),
        },
        {
          matchupId: "matchup-2",
          leagueId: "league-1",
          teamId: "team-2",
          week: 2,
          slot: "AWAY" as const,
          startDate: new Date("2026-04-05T00:00:00.000Z"),
          endDate: new Date("2026-04-10T00:00:00.000Z"),
        },
      ],
    });

    const report = buildLeagueIntegrityOperatorReport(snapshot, { teamId: "team-1" });

    expect(report.summary.matchupDiagnosticCount).toBe(3);
    expect(report.matchupDiagnostics.sample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "MATCHUP_PARTICIPANT_MISSING",
          matchupId: "matchup-1",
          teamId: "team-1",
          repair: expect.objectContaining({
            executable: true,
            repairCode: "REBUILD_MATCHUP_PARTICIPANTS",
            dryRunPayload: expect.objectContaining({
              code: "REBUILD_MATCHUP_PARTICIPANTS",
              matchupId: "matchup-1",
              dryRun: true,
            }),
          }),
        }),
        expect.objectContaining({
          code: "MATCHUP_OVERLAPPING_WINDOW",
          matchupId: "matchup-2",
          conflictingMatchupId: "matchup-1",
          teamId: "team-1",
          repair: null,
        }),
      ])
    );
    expect(report.repairPrimitives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "REBUILD_MATCHUP_PARTICIPANTS",
          matchupId: "matchup-1",
          executable: true,
          execution: expect.objectContaining({
            method: "POST",
            path: "/api/internal/leagues/league-1/integrity/repair",
            workflow: expect.objectContaining({
              repairCode: "REBUILD_MATCHUP_PARTICIPANTS",
              dryRunPayload: expect.objectContaining({
                code: "REBUILD_MATCHUP_PARTICIPANTS",
                matchupId: "matchup-1",
                dryRun: true,
              }),
            }),
          }),
        }),
      ])
    );
    expect(report.teamDrilldown?.matchupDiagnostics.count).toBe(3);
  });
});
