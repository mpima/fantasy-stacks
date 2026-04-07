import { describe, expect, it } from "vitest";
import {
  buildRepairWorkflowDescriptor,
  type RepairWorkflowMetadata,
} from "@/lib/integrity-repair-workflow";
import {
  buildIntegrityConsoleScope,
  filterIntegrityConsoleView,
  resolveDiagnosticContextForPrimitive,
  type IntegrityConsoleFilters,
} from "@/lib/integrity-operator-console-view";
import type { LeagueIntegrityOperatorReport } from "@/lib/integrity-report";

function buildWorkflow(
  repairCode: RepairWorkflowMetadata["repairCode"],
  diagnosticCode: string,
  executable: boolean,
  body: Record<string, unknown>
) {
  return buildRepairWorkflowDescriptor({
    leagueId: "league-1",
    repairCode,
    diagnosticCode,
    executable,
    generatedAt: "2026-03-26T18:00:00.000Z",
    body,
  });
}

function buildReport(): LeagueIntegrityOperatorReport {
  const primaryWorkflow = buildWorkflow(
    "RESYNC_HOLDINGS_FROM_LEDGER",
    "missing_holding",
    true,
    {
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      teamId: "team-1",
    }
  );
  const ledgerWorkflow = buildWorkflow(
    "RESYNC_HOLDINGS_FROM_LEDGER",
    "LEDGER_INCOMPLETE_HISTORY",
    false,
    {
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      teamId: "team-1",
    }
  );
  const budgetWorkflow = buildWorkflow(
    "RESYNC_BUDGET_FROM_LEDGER",
    "FULLY_RECONSTRUCTABLE",
    true,
    {
      code: "RESYNC_BUDGET_FROM_LEDGER",
      teamId: "team-1",
    }
  );
  const matchupWorkflow = buildWorkflow(
    "REBUILD_MATCHUP_PARTICIPANTS",
    "MATCHUP_PARTICIPANT_DRIFT",
    true,
    {
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      matchupId: "matchup-1",
    }
  );

  return {
    generatedAt: "2026-03-26T18:00:00.000Z",
    leagueId: "league-1",
    scoringBlocked: true,
    integrityGuardEnforced: true,
    summary: {
      highestSeverity: "CRITICAL",
      primaryIssueCount: 1,
      ledgerDiagnosticCount: 1,
      budgetPlanningCount: 1,
      matchupDiagnosticCount: 1,
      repairPrimitiveCount: 4,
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
      sample: [
        {
          code: "missing_holding",
          teamId: "team-1",
          assetId: "asset-1",
          severity: "CRITICAL",
          repair: primaryWorkflow,
        } as any,
      ],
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
      sample: [
        {
          code: "LEDGER_INCOMPLETE_HISTORY",
          teamId: "team-1",
          assetId: "asset-1",
          severity: "MEDIUM",
          repair: ledgerWorkflow,
        } as any,
      ],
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
          repairNeeded: true,
          expectedBudgetAuthoritative: true,
          expectedBudget: 900,
          currentBudget: 850,
          delta: -50,
          severity: "HIGH",
          repair: budgetWorkflow,
        } as any,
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
      sample: [
        {
          code: "MATCHUP_PARTICIPANT_DRIFT",
          teamId: "team-1",
          matchupId: "matchup-1",
          severity: "HIGH",
          repair: matchupWorkflow,
        } as any,
      ],
    },
    repairPrimitives: [
      {
        code: "RESYNC_HOLDINGS_FROM_LEDGER",
        severity: "HIGH",
        scope: "TEAM",
        teamId: "team-1",
        description: "Holdings mismatch",
        reason: "missing_holding",
        executable: true,
        execution: {
          method: "POST",
          path: "/api/internal/leagues/league-1/integrity/repair",
          workflow: primaryWorkflow,
        },
      },
      {
        code: "RESYNC_HOLDINGS_FROM_LEDGER",
        severity: "HIGH",
        scope: "TEAM",
        teamId: "team-1",
        description: "Ledger incomplete",
        reason: "LEDGER_INCOMPLETE_HISTORY",
        executable: false,
        execution: {
          method: "POST",
          path: "/api/internal/leagues/league-1/integrity/repair",
          workflow: ledgerWorkflow,
        },
      },
      {
        code: "RESYNC_BUDGET_FROM_LEDGER",
        severity: "HIGH",
        scope: "TEAM",
        teamId: "team-1",
        description: "Budget mismatch",
        reason: "budget_reconstruction_mismatch",
        executable: true,
        execution: {
          method: "POST",
          path: "/api/internal/leagues/league-1/integrity/repair",
          workflow: budgetWorkflow,
        },
      },
      {
        code: "REBUILD_MATCHUP_PARTICIPANTS",
        severity: "HIGH",
        scope: "MATCHUP",
        teamId: "team-1",
        matchupId: "matchup-1",
        description: "Matchup drift",
        reason: "MATCHUP_PARTICIPANT_DRIFT",
        executable: true,
        execution: {
          method: "POST",
          path: "/api/internal/leagues/league-1/integrity/repair",
          workflow: matchupWorkflow,
        },
      },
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
        sample: [
          {
            code: "missing_holding",
            teamId: "team-1",
            assetId: "asset-1",
            severity: "CRITICAL",
            repair: primaryWorkflow,
          } as any,
        ],
      },
      ledgerDiagnostics: {
        count: 1,
        highestSeverity: "MEDIUM",
        severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 1 },
        affectedEntities: {
          teamIds: ["team-1"],
          assetIds: ["asset-1"],
          matchupIds: [],
          transactionIds: [],
        },
        sample: [
          {
            code: "LEDGER_INCOMPLETE_HISTORY",
            teamId: "team-1",
            assetId: "asset-1",
            severity: "MEDIUM",
            repair: ledgerWorkflow,
          } as any,
        ],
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
            repairNeeded: true,
            expectedBudgetAuthoritative: true,
            expectedBudget: 900,
            currentBudget: 850,
            delta: -50,
            severity: "HIGH",
            repair: budgetWorkflow,
          } as any,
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
        sample: [
          {
            code: "MATCHUP_PARTICIPANT_DRIFT",
            teamId: "team-1",
            matchupId: "matchup-1",
            severity: "HIGH",
            repair: matchupWorkflow,
          } as any,
        ],
      },
      repairPrimitives: [
        {
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          severity: "HIGH",
          scope: "TEAM",
          teamId: "team-1",
          description: "Holdings mismatch",
          reason: "missing_holding",
          executable: true,
          execution: {
            method: "POST",
            path: "/api/internal/leagues/league-1/integrity/repair",
            workflow: primaryWorkflow,
          },
        },
      ],
    },
  };
}

describe("integrity operator console view helpers", () => {
  it("uses the team drilldown scope when a matching team is selected", () => {
    const report = buildReport();

    const scope = buildIntegrityConsoleScope(report, "team-1");

    expect(scope.scope).toBe("team");
    expect(scope.teamId).toBe("team-1");
    expect(scope.summary.primaryIssueCount).toBe(1);
    expect(scope.summary.repairPrimitiveCount).toBe(1);
    expect(scope.repairPrimitives).toHaveLength(1);
  });

  it("filters sampled diagnostics and repair queue items without inventing new data", () => {
    const report = buildReport();
    const scope = buildIntegrityConsoleScope(report);
    const filters: IntegrityConsoleFilters = {
      category: "ledger",
      severity: "all",
      repairability: "blocked",
      actionableOnly: false,
    };

    const filtered = filterIntegrityConsoleView(scope, filters);

    expect(filtered.sections).toHaveLength(1);
    expect(filtered.sections[0]?.key).toBe("ledger");
    expect(filtered.sections[0]?.filteredSample).toEqual([
      expect.objectContaining({
        code: "LEDGER_INCOMPLETE_HISTORY",
      }),
    ]);
    expect(filtered.repairPrimitives).toEqual([
      expect.objectContaining({
        reason: "LEDGER_INCOMPLETE_HISTORY",
        executable: false,
      }),
    ]);
  });

  it("maps repair queue items back to sampled diagnostic context by correlation id", () => {
    const report = buildReport();
    const scope = buildIntegrityConsoleScope(report);

    const context = resolveDiagnosticContextForPrimitive(scope, report.repairPrimitives[0]!);

    expect(context).toEqual(
      expect.objectContaining({
        sampled: true,
        category: "primary",
        diagnosticCode: "missing_holding",
      })
    );
  });

  it("falls back to inferred diagnostic category when the sampled context is absent", () => {
    const report = buildReport();
    const scope = buildIntegrityConsoleScope(report);
    const unsampledBudgetWorkflow = buildWorkflow(
      "RESYNC_BUDGET_FROM_LEDGER",
      "FULLY_RECONSTRUCTABLE",
      true,
      {
        code: "RESYNC_BUDGET_FROM_LEDGER",
        teamId: "team-2",
      }
    );

    const context = resolveDiagnosticContextForPrimitive(scope, {
      code: "RESYNC_BUDGET_FROM_LEDGER",
      severity: "HIGH",
      scope: "TEAM",
      teamId: "team-2",
      description: "Budget mismatch",
      reason: "budget_reconstruction_mismatch",
      executable: true,
      execution: {
        method: "POST",
        path: "/api/internal/leagues/league-1/integrity/repair",
        workflow: unsampledBudgetWorkflow,
      },
    });

    expect(context).toEqual(
      expect.objectContaining({
        sampled: false,
        category: "budget",
        diagnosticCode: "FULLY_RECONSTRUCTABLE",
      })
    );
  });
});
