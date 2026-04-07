import { afterEach, describe, expect, it, vi } from "vitest";

const {
  assertLeagueAccess,
  assertTeamInLeague,
  getRequiredUser,
  getLeagueIntegrityOperatorReport,
} = vi.hoisted(() => ({
  assertLeagueAccess: vi.fn(),
  assertTeamInLeague: vi.fn(),
  getRequiredUser: vi.fn(),
  getLeagueIntegrityOperatorReport: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess,
  assertTeamInLeague,
  getRequiredUser,
}));

vi.mock("@/lib/integrity-report", () => ({
  getLeagueIntegrityOperatorReport,
}));

vi.mock("@/lib/api/logger", () => ({
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("league integrity route", () => {
  it("requires commissioner access for operator diagnostics", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });

    const { GET } = await import("@/app/api/leagues/[leagueId]/integrity/route");
    const response = await GET(
      new Request("http://localhost/api/leagues/league-1/integrity"),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(403);
    expect(getLeagueIntegrityOperatorReport).not.toHaveBeenCalled();
  });

  it("returns the bounded integrity report and optional team drilldown", async () => {
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    assertTeamInLeague.mockResolvedValue({ id: "team-1", leagueId: "league-1" });
    getLeagueIntegrityOperatorReport.mockResolvedValue({
      generatedAt: new Date("2026-03-25T12:00:00.000Z").toISOString(),
      leagueId: "league-1",
      scoringBlocked: true,
      integrityGuardEnforced: true,
      summary: {
        highestSeverity: "CRITICAL",
        primaryIssueCount: 1,
        ledgerDiagnosticCount: 1,
        budgetPlanningCount: 1,
        matchupDiagnosticCount: 1,
        repairPrimitiveCount: 2,
      },
      primaryIssues: {
        count: 1,
        highestSeverity: "CRITICAL",
        severityCounts: { CRITICAL: 1, HIGH: 0, MEDIUM: 0 },
        affectedEntities: {
          teamIds: ["team-1"],
          assetIds: ["asset-1"],
          matchupIds: [],
          transactionIds: [],
        },
        sample: [{ code: "missing_holding", teamId: "team-1" }],
      },
      ledgerDiagnostics: {
        count: 1,
        highestSeverity: "HIGH",
        severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
        affectedEntities: {
          teamIds: ["team-1"],
          assetIds: ["asset-1"],
          matchupIds: [],
          transactionIds: [],
        },
        sample: [{ code: "LEDGER_RECON_MISMATCH", teamId: "team-1" }],
      },
      budgetPlanning: {
        count: 1,
        highestSeverity: "HIGH",
        severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
        affectedEntities: {
          teamIds: ["team-1"],
          assetIds: [],
          matchupIds: [],
          transactionIds: [],
        },
        sample: [
          {
            teamId: "team-1",
            reconstructionState: "FULLY_RECONSTRUCTABLE",
            classification: "SAFE_TO_REPAIR",
            currentBudget: 850,
            expectedBudget: 900,
            delta: -50,
            repairNeeded: true,
            expectedBudgetAuthoritative: true,
            knownCashEventCount: 1,
            missingLedgerEventCount: 0,
            unknownCashEventCount: 0,
            sourceBreakdown: {
              draft: {
                knownCashEventCount: 1,
                unknownCashEventCount: 0,
                missingLedgerEventCount: 0,
                netCashDelta: -100,
              },
              trade: {
                knownCashEventCount: 0,
                unknownCashEventCount: 0,
                missingLedgerEventCount: 0,
                netCashDelta: 0,
              },
            },
            missingData: [],
            guidance: ["Budget history is complete."],
          },
        ],
      },
      matchupDiagnostics: {
        count: 1,
        highestSeverity: "HIGH",
        severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
        affectedEntities: {
          teamIds: ["team-1"],
          assetIds: [],
          matchupIds: ["matchup-1"],
          transactionIds: [],
        },
        sample: [{ code: "MATCHUP_PARTICIPANT_MISSING", matchupId: "matchup-1" }],
      },
      repairPrimitives: [
        { code: "RESYNC_HOLDINGS_FROM_LEDGER", severity: "HIGH", scope: "TEAM", teamId: "team-1" },
      ],
      teamDrilldown: {
        teamId: "team-1",
        primaryIssues: {
          count: 1,
          highestSeverity: "CRITICAL",
          severityCounts: { CRITICAL: 1, HIGH: 0, MEDIUM: 0 },
          affectedEntities: {
            teamIds: ["team-1"],
            assetIds: ["asset-1"],
            matchupIds: [],
            transactionIds: [],
          },
          sample: [{ code: "missing_holding", teamId: "team-1" }],
        },
        ledgerDiagnostics: {
          count: 1,
          highestSeverity: "HIGH",
          severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
          affectedEntities: {
            teamIds: ["team-1"],
            assetIds: ["asset-1"],
            matchupIds: [],
            transactionIds: [],
          },
          sample: [{ code: "LEDGER_RECON_MISMATCH", teamId: "team-1" }],
        },
        budgetPlanning: {
          count: 1,
          highestSeverity: "HIGH",
          severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
          affectedEntities: {
            teamIds: ["team-1"],
            assetIds: [],
            matchupIds: [],
            transactionIds: [],
          },
          sample: [
            {
              teamId: "team-1",
              reconstructionState: "FULLY_RECONSTRUCTABLE",
              classification: "SAFE_TO_REPAIR",
              currentBudget: 850,
              expectedBudget: 900,
              delta: -50,
              repairNeeded: true,
              expectedBudgetAuthoritative: true,
              knownCashEventCount: 1,
              missingLedgerEventCount: 0,
              unknownCashEventCount: 0,
              sourceBreakdown: {
                draft: {
                  knownCashEventCount: 1,
                  unknownCashEventCount: 0,
                  missingLedgerEventCount: 0,
                  netCashDelta: -100,
                },
                trade: {
                  knownCashEventCount: 0,
                  unknownCashEventCount: 0,
                  missingLedgerEventCount: 0,
                  netCashDelta: 0,
                },
              },
              missingData: [],
              guidance: ["Budget history is complete."],
            },
          ],
        },
        matchupDiagnostics: {
          count: 1,
          highestSeverity: "HIGH",
          severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0 },
          affectedEntities: {
            teamIds: ["team-1"],
            assetIds: [],
            matchupIds: ["matchup-1"],
            transactionIds: [],
          },
          sample: [{ code: "MATCHUP_PARTICIPANT_MISSING", matchupId: "matchup-1" }],
        },
        repairPrimitives: [
          { code: "RESYNC_HOLDINGS_FROM_LEDGER", severity: "HIGH", scope: "TEAM", teamId: "team-1" },
        ],
      },
    });

    const { GET } = await import("@/app/api/leagues/[leagueId]/integrity/route");
    const response = await GET(
      new Request("http://localhost/api/leagues/league-1/integrity?teamId=team-1"),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(200);
    expect(assertTeamInLeague).toHaveBeenCalledWith("team-1", "league-1");
    expect(getLeagueIntegrityOperatorReport).toHaveBeenCalledWith("league-1", { teamId: "team-1" });
    const payload = (await response.json()) as { ok: boolean; data: { scoringBlocked: boolean; teamDrilldown?: { teamId: string } } };
    expect(payload.ok).toBe(true);
    expect(payload.data.scoringBlocked).toBe(true);
    expect(payload.data.teamDrilldown?.teamId).toBe("team-1");
  });
});
