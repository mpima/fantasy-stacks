import { createHash } from "node:crypto";
import { planBudgetRepairs, isBudgetRepairPlanExecutable } from "@/lib/budget-repair-planner";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";
import { HttpError } from "@/lib/http-error";
import { buildBudgetDiffSummary, type RepairDiffSummary } from "@/lib/integrity-repair-workflow";

export type ResyncBudgetFromLedgerRepairRequest = {
  leagueId: string;
  teamId: string;
  dryRun?: boolean;
  previewHash?: string;
  correlationId?: string;
  diagnosticCode?: string;
};

export type ResyncBudgetFromLedgerRepairResult = {
  code: "RESYNC_BUDGET_FROM_LEDGER";
  leagueId: string;
  teamId: string;
  dryRun: boolean;
  changed: boolean;
  eligible: boolean;
  previewHash: string;
  correlationId: string;
  diagnosticCode: string;
  reconstructionState: "FULLY_RECONSTRUCTABLE" | "PARTIALLY_RECONSTRUCTABLE" | "NOT_RECONSTRUCTABLE";
  classification: "SAFE_TO_REPAIR" | "REQUIRES_MANUAL_INTERVENTION" | "BLOCKED_DUE_TO_INCOMPLETE_HISTORY";
  expectedBudgetAuthoritative: boolean;
  currentBudget: number;
  expectedBudget: number;
  delta: number;
  diffSummary: RepairDiffSummary;
  knownCashEventCount: number;
  missingLedgerEventCount: number;
  unknownCashEventCount: number;
  repairedAt: string;
  guidance: string[];
  missingData: string[];
};

function toRepairPath(leagueId: string) {
  return `/api/internal/leagues/${leagueId}/integrity/repair`;
}

function buildPreviewHash(input: {
  leagueId: string;
  teamId: string;
  currentBudget: number;
  expectedBudget: number;
  delta: number;
  reconstructionState: ResyncBudgetFromLedgerRepairResult["reconstructionState"];
  classification: ResyncBudgetFromLedgerRepairResult["classification"];
  knownCashEventCount: number;
  missingLedgerEventCount: number;
  unknownCashEventCount: number;
}) {
  return createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
}

export async function resyncBudgetFromLedger(
  request: ResyncBudgetFromLedgerRepairRequest
): Promise<ResyncBudgetFromLedgerRepairResult> {
  return runSerializableTransaction(
    async (tx) => {
      const [league, team, draftPicks, transactions, ledgerEntries] = await Promise.all([
        tx.league.findUnique({
          where: { id: request.leagueId },
          select: {
            id: true,
            draftBudget: true,
          },
        }),
        tx.team.findFirst({
          where: {
            id: request.teamId,
            leagueId: request.leagueId,
          },
          select: {
            id: true,
            draftBudgetRemaining: true,
          },
        }),
        tx.draftPick.findMany({
          where: {
            leagueId: request.leagueId,
            teamId: request.teamId,
            assetId: { not: null },
          },
          select: {
            id: true,
            teamId: true,
            assetId: true,
          },
        }),
        tx.transaction.findMany({
          where: {
            leagueId: request.leagueId,
            type: "TRADE",
            status: "COMPLETED",
            OR: [{ teamId: request.teamId }, { counterpartyTeamId: request.teamId }],
          },
          select: {
            id: true,
            type: true,
            status: true,
            teamId: true,
            counterpartyTeamId: true,
            assetId: true,
            details: true,
          },
        }),
        tx.ledgerEntry.findMany({
          where: {
            leagueId: request.leagueId,
            teamId: request.teamId,
          },
          select: {
            teamId: true,
            sourceType: true,
            sourceId: true,
            cashDelta: true,
            metadata: true,
          },
        }),
      ]);

      if (!league || !team) {
        throw new HttpError(404, "Team not found", { code: "not_found" });
      }

      const budgetPlan = planBudgetRepairs({
        startingBudget: league.draftBudget,
        teams: [
          {
            id: team.id,
            draftBudgetRemaining: team.draftBudgetRemaining,
          },
        ],
        draftPicks,
        transactions,
        ledgerEntries,
      })[0];

      if (!budgetPlan || !isBudgetRepairPlanExecutable(budgetPlan)) {
        throw new HttpError(409, "Budget repair is not eligible for this team.", {
          code: "budget_repair_ineligible",
          details: budgetPlan
            ? {
                reconstructionState: budgetPlan.reconstructionState,
                classification: budgetPlan.classification,
                expectedBudgetAuthoritative: budgetPlan.expectedBudgetAuthoritative,
                unknownCashEventCount: budgetPlan.unknownCashEventCount,
                missingLedgerEventCount: budgetPlan.missingLedgerEventCount,
              }
            : {
                reason: "planner_unavailable",
              },
        });
      }

      const previewHash = buildPreviewHash({
        leagueId: request.leagueId,
        teamId: request.teamId,
        currentBudget: budgetPlan.currentBudget,
        expectedBudget: budgetPlan.expectedBudget,
        delta: budgetPlan.delta,
        reconstructionState: budgetPlan.reconstructionState,
        classification: budgetPlan.classification,
        knownCashEventCount: budgetPlan.knownCashEventCount,
        missingLedgerEventCount: budgetPlan.missingLedgerEventCount,
        unknownCashEventCount: budgetPlan.unknownCashEventCount,
      });
      const repairedAt = new Date().toISOString();
      const dryRun = request.dryRun !== false;
      const correlationId = request.correlationId ?? `manual-budget-${request.teamId}`;
      const diagnosticCode = request.diagnosticCode ?? "manual_budget_repair";
      const diffSummary = buildBudgetDiffSummary({
        changed: budgetPlan.repairNeeded,
      });

      if (dryRun) {
        return {
          code: "RESYNC_BUDGET_FROM_LEDGER",
          leagueId: request.leagueId,
          teamId: request.teamId,
          dryRun: true,
          changed: budgetPlan.repairNeeded,
          eligible: true,
          previewHash,
          correlationId,
          diagnosticCode,
          reconstructionState: budgetPlan.reconstructionState,
          classification: budgetPlan.classification,
          expectedBudgetAuthoritative: budgetPlan.expectedBudgetAuthoritative,
          currentBudget: budgetPlan.currentBudget,
          expectedBudget: budgetPlan.expectedBudget,
          delta: budgetPlan.delta,
          diffSummary,
          knownCashEventCount: budgetPlan.knownCashEventCount,
          missingLedgerEventCount: budgetPlan.missingLedgerEventCount,
          unknownCashEventCount: budgetPlan.unknownCashEventCount,
          repairedAt,
          guidance: budgetPlan.guidance,
          missingData: budgetPlan.missingData,
        };
      }

      if (!request.previewHash || request.previewHash !== previewHash) {
        throw new HttpError(409, "Repair preview is stale. Re-run dryRun before applying.", {
          code: "stale_repair_preview",
          details: {
            previewHash,
          },
        });
      }

      if (budgetPlan.repairNeeded) {
        await tx.team.update({
          where: { id: request.teamId },
          data: {
            draftBudgetRemaining: budgetPlan.expectedBudget,
          },
        });
      }

      return {
        code: "RESYNC_BUDGET_FROM_LEDGER",
        leagueId: request.leagueId,
        teamId: request.teamId,
        dryRun: false,
        changed: budgetPlan.repairNeeded,
        eligible: true,
        previewHash,
        correlationId,
        diagnosticCode,
        reconstructionState: budgetPlan.reconstructionState,
        classification: budgetPlan.classification,
        expectedBudgetAuthoritative: budgetPlan.expectedBudgetAuthoritative,
        currentBudget: budgetPlan.currentBudget,
        expectedBudget: budgetPlan.expectedBudget,
        delta: budgetPlan.delta,
        diffSummary,
        knownCashEventCount: budgetPlan.knownCashEventCount,
        missingLedgerEventCount: budgetPlan.missingLedgerEventCount,
        unknownCashEventCount: budgetPlan.unknownCashEventCount,
        repairedAt,
        guidance: budgetPlan.guidance,
        missingData: budgetPlan.missingData,
      };
    },
    {
      retryMeta: {
        component: "internal-repair-budget",
        method: "POST",
        path: toRepairPath(request.leagueId),
      },
    }
  );
}
