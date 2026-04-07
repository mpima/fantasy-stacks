import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const {
  assertLeagueAccess,
  getRequiredUser,
  executeIntegrityRepair,
  logMetricCounter,
} = vi.hoisted(() => ({
  assertLeagueAccess: vi.fn(),
  getRequiredUser: vi.fn(),
  executeIntegrityRepair: vi.fn(),
  logMetricCounter: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess,
  getRequiredUser,
}));

vi.mock("@/lib/internal-repairs", () => ({
  executeIntegrityRepair,
}));

vi.mock("@/lib/api/logger", () => ({
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
  logMetricCounter,
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe("internal league integrity repair route", () => {
  it("requires the internal operations secret in production", async () => {
    setNodeEnv("production");
    process.env.INTERNAL_OPERATIONS_SECRET = "repair-secret";
    getRequiredUser.mockResolvedValue({ id: "commish-1" });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "REBUILD_MATCHUP_PARTICIPANTS",
          matchupId: "matchup-1",
          dryRun: true,
          correlationId: "corr-1",
          diagnosticCode: "MATCHUP_PARTICIPANT_MISSING",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(401);
    expect(executeIntegrityRepair).not.toHaveBeenCalled();
  });

  it("executes the scoped repair and writes audit metrics", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    executeIntegrityRepair.mockResolvedValue({
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      leagueId: "league-1",
      matchupId: "matchup-1",
      dryRun: true,
      changed: true,
      eligible: true,
      previewHash: "preview-1",
      correlationId: "corr-1",
      diagnosticCode: "MATCHUP_PARTICIPANT_MISSING",
      beforeParticipantCount: 1,
      afterParticipantCount: 2,
      deletedCount: 1,
      createdCount: 2,
      diffSummary: {
        createCount: 2,
        updateCount: 0,
        deleteCount: 1,
        noopCount: 0,
      },
      beforeParticipants: [],
      afterParticipants: [],
      repairedAt: new Date("2026-03-25T12:00:00.000Z").toISOString(),
    });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "REBUILD_MATCHUP_PARTICIPANTS",
          matchupId: "matchup-1",
          dryRun: true,
          correlationId: "corr-1",
          diagnosticCode: "MATCHUP_PARTICIPANT_MISSING",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(200);
    expect(executeIntegrityRepair).toHaveBeenCalledWith({
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      leagueId: "league-1",
      matchupId: "matchup-1",
      dryRun: true,
      previewHash: undefined,
      correlationId: "corr-1",
      diagnosticCode: "MATCHUP_PARTICIPANT_MISSING",
    });
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "internal-league-integrity-repair-route",
        event: "integrity_repair_executed_count",
        userId: "commish-1",
        leagueId: "league-1",
        details: expect.objectContaining({
          repairCode: "REBUILD_MATCHUP_PARTICIPANTS",
          diagnosticCode: "MATCHUP_PARTICIPANT_MISSING",
          correlationId: "corr-1",
          dryRun: true,
          matchupId: "matchup-1",
          changed: true,
          diffSummary: {
            createCount: 2,
            updateCount: 0,
            deleteCount: 1,
            noopCount: 0,
          },
          beforeParticipantCount: 1,
          afterParticipantCount: 2,
          repairedAt: "2026-03-25T12:00:00.000Z",
        }),
      })
    );
  });

  it("requires a preview hash before applying holdings resync", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          dryRun: false,
          correlationId: "corr-2",
          diagnosticCode: "LEDGER_RECON_MISMATCH",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(400);
    expect(executeIntegrityRepair).not.toHaveBeenCalled();
  });

  it("executes holdings resync dry-runs and logs the diff summary", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    executeIntegrityRepair.mockResolvedValue({
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: true,
      changed: true,
      eligible: true,
      previewHash: "preview-1",
      correlationId: "corr-2",
      diagnosticCode: "LEDGER_RECON_MISMATCH",
      beforeHoldings: [],
      afterHoldings: [],
      diff: [
        {
          assetId: "asset-1",
          action: "UPDATE",
          before: null,
          after: null,
          fieldsChanged: ["quantity"],
        },
      ],
      diffSummary: {
        createCount: 0,
        updateCount: 1,
        deleteCount: 0,
        noopCount: 0,
      },
      repairedAt: "2026-03-25T12:05:00.000Z",
    });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          dryRun: true,
          correlationId: "corr-2",
          diagnosticCode: "LEDGER_RECON_MISMATCH",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(200);
    expect(executeIntegrityRepair).toHaveBeenCalledWith({
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: true,
      previewHash: undefined,
      correlationId: "corr-2",
      diagnosticCode: "LEDGER_RECON_MISMATCH",
    });
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "internal-league-integrity-repair-route",
        event: "integrity_repair_executed_count",
        userId: "commish-1",
        leagueId: "league-1",
        teamId: "team-1",
        details: expect.objectContaining({
          repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
          diagnosticCode: "LEDGER_RECON_MISMATCH",
          correlationId: "corr-2",
          changed: true,
          eligible: true,
          dryRun: true,
          diffSummary: {
            createCount: 0,
            updateCount: 1,
            deleteCount: 0,
            noopCount: 0,
          },
          repairedAt: "2026-03-25T12:05:00.000Z",
        }),
      })
    );
  });

  it("requires a preview hash before applying budget resync", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "RESYNC_BUDGET_FROM_LEDGER",
          teamId: "team-1",
          dryRun: false,
          correlationId: "corr-3",
          diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(400);
    expect(executeIntegrityRepair).not.toHaveBeenCalled();
  });

  it("executes budget resync dry-runs and logs budget audit details", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });
    executeIntegrityRepair.mockResolvedValue({
      code: "RESYNC_BUDGET_FROM_LEDGER",
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: true,
      changed: true,
      eligible: true,
      previewHash: "budget-preview-1",
      correlationId: "corr-3",
      diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
      reconstructionState: "FULLY_RECONSTRUCTABLE",
      classification: "SAFE_TO_REPAIR",
      expectedBudgetAuthoritative: true,
      currentBudget: 850,
      expectedBudget: 900,
      delta: -50,
      knownCashEventCount: 1,
      missingLedgerEventCount: 0,
      unknownCashEventCount: 0,
      diffSummary: {
        createCount: 0,
        updateCount: 1,
        deleteCount: 0,
        noopCount: 0,
      },
      guidance: ["Budget history is complete."],
      missingData: [],
      repairedAt: "2026-03-25T12:10:00.000Z",
    });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "RESYNC_BUDGET_FROM_LEDGER",
          teamId: "team-1",
          dryRun: true,
          correlationId: "corr-3",
          diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(200);
    expect(executeIntegrityRepair).toHaveBeenCalledWith({
      code: "RESYNC_BUDGET_FROM_LEDGER",
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: true,
      previewHash: undefined,
      correlationId: "corr-3",
      diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
    });
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "internal-league-integrity-repair-route",
        event: "integrity_repair_executed_count",
        userId: "commish-1",
        leagueId: "league-1",
        teamId: "team-1",
        details: expect.objectContaining({
          repairCode: "RESYNC_BUDGET_FROM_LEDGER",
          diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
          correlationId: "corr-3",
          changed: true,
          eligible: true,
          dryRun: true,
          diffSummary: {
            createCount: 0,
            updateCount: 1,
            deleteCount: 0,
            noopCount: 0,
          },
          currentBudget: 850,
          expectedBudget: 900,
          delta: -50,
          repairedAt: "2026-03-25T12:10:00.000Z",
        }),
      })
    );
  });

  it("requires correlation metadata for dry-run requests", async () => {
    setNodeEnv("development");
    getRequiredUser.mockResolvedValue({ id: "commish-1" });
    assertLeagueAccess.mockResolvedValue({ id: "league-1", ownerId: "commish-1" });

    const { POST } = await import("@/app/api/internal/leagues/[leagueId]/integrity/repair/route");
    const response = await POST(
      new Request("http://localhost/api/internal/leagues/league-1/integrity/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          dryRun: true,
        }),
      }),
      { params: Promise.resolve({ leagueId: "league-1" }) }
    );

    expect(response.status).toBe(400);
    expect(executeIntegrityRepair).not.toHaveBeenCalled();
  });
});
