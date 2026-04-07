import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const { logApiInfo, logApiError } = vi.hoisted(() => ({
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function mockScoringCycle(summaryOverrides?: Record<string, unknown>) {
  const runScoringCycle = vi.fn().mockResolvedValue({
    processedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
    leaguesProcessed: 1,
    matchupsUpdated: 1,
    teamsUpdated: 2,
    standingsChanged: 1,
    integrityGuardEnforced: true,
    integrityIssuesDetected: 0,
    ledgerDiagnosticsDetected: 0,
    matchupDiagnosticsDetected: 0,
    integrityGuardBlockedLeagues: 0,
    integrityGuardBlockedLeagueIds: [],
    leagues: [
      {
        leagueId: "league-1",
        matchupsUpdated: 1,
        teamsUpdated: 2,
        standingsChanged: 1,
        integrityIssueCount: 0,
        integrityGuardBlocked: false,
        integrityIssuesSample: [],
        ledgerDiagnosticCount: 0,
        ledgerDiagnosticsSample: [],
        matchupDiagnosticCount: 0,
        matchupDiagnosticsSample: [],
      },
    ],
    ...summaryOverrides,
  });

  vi.doMock("@/lib/scoring", () => ({ runScoringCycle }));
  vi.doMock("@/lib/api/logger", () => ({
    logApiInfo,
    logApiError,
  }));
  return { runScoringCycle };
}

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe("cron score route auth", () => {
  it("returns 401 in production when request is missing secret", async () => {
    const { runScoringCycle } = mockScoringCycle();
    setNodeEnv("production");
    process.env.CRON_SECRET = "prod-secret";

    const { GET } = await import("@/app/api/cron/score/route");
    const response = await GET(new Request("http://localhost/api/cron/score"));

    expect(response.status).toBe(401);
    expect(runScoringCycle).not.toHaveBeenCalled();
  });

  it("returns 200 in production when request includes valid bearer secret", async () => {
    const { runScoringCycle } = mockScoringCycle();
    setNodeEnv("production");
    process.env.CRON_SECRET = "prod-secret";

    const { GET } = await import("@/app/api/cron/score/route");
    const response = await GET(
      new Request("http://localhost/api/cron/score", {
        headers: {
          authorization: "Bearer prod-secret",
        },
      })
    );

    expect(response.status).toBe(200);
    expect(runScoringCycle).toHaveBeenCalledTimes(1);
  });

  it("returns 500 in production when CRON_SECRET is unset", async () => {
    const { runScoringCycle } = mockScoringCycle();
    setNodeEnv("production");
    delete process.env.CRON_SECRET;

    const { GET } = await import("@/app/api/cron/score/route");
    const response = await GET(new Request("http://localhost/api/cron/score"));

    expect(response.status).toBe(500);
    expect(runScoringCycle).not.toHaveBeenCalled();
  });

  it("logs bounded integrity summary samples from scoring output", async () => {
    const { runScoringCycle } = mockScoringCycle({
      integrityIssuesDetected: 1,
      ledgerDiagnosticsDetected: 1,
      matchupDiagnosticsDetected: 1,
      integrityGuardBlockedLeagues: 1,
      integrityGuardBlockedLeagueIds: ["league-1"],
      leagues: [
        {
          leagueId: "league-1",
          matchupsUpdated: 0,
          teamsUpdated: 0,
          standingsChanged: 0,
          integrityIssueCount: 1,
          integrityGuardBlocked: true,
          integrityIssuesSample: [{ code: "orphan_holding", teamId: "team-1" }],
          ledgerDiagnosticCount: 1,
          ledgerDiagnosticsSample: [{ code: "LEDGER_RECON_MISMATCH", teamId: "team-1" }],
          matchupDiagnosticCount: 1,
          matchupDiagnosticsSample: [{ code: "MATCHUP_PARTICIPANT_MISSING", matchupId: "matchup-1" }],
        },
      ],
    });

    const { GET } = await import("@/app/api/cron/score/route");
    const response = await GET(new Request("http://localhost/api/cron/score"));

    expect(response.status).toBe(200);
    expect(runScoringCycle).toHaveBeenCalledTimes(1);
    expect(logApiInfo).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "cron-score-route",
        event: "run_score_cron_success",
        details: expect.objectContaining({
          integrityIssuesDetected: 1,
          ledgerDiagnosticsDetected: 1,
          matchupDiagnosticsDetected: 1,
          integritySummarySample: [
            expect.objectContaining({
              leagueId: "league-1",
              integrityGuardBlocked: true,
              integrityIssueCount: 1,
              ledgerDiagnosticCount: 1,
              matchupDiagnosticCount: 1,
            }),
          ],
        }),
      })
    );
  });
});
