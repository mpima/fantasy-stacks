import {
  rebuildMatchupParticipants,
  type RebuildMatchupParticipantsRepairResult,
} from "@/lib/internal-repairs/matchups";
import {
  resyncHoldingsFromLedger,
  type ResyncHoldingsFromLedgerRepairResult,
} from "@/lib/internal-repairs/holdings";
import {
  resyncBudgetFromLedger,
  type ResyncBudgetFromLedgerRepairResult,
} from "@/lib/internal-repairs/budgets";

export type IntegrityRepairRequest =
  | {
      code: "REBUILD_MATCHUP_PARTICIPANTS";
      leagueId: string;
      matchupId: string;
      dryRun?: boolean;
      previewHash?: string;
      correlationId?: string;
      diagnosticCode?: string;
    }
  | {
      code: "RESYNC_HOLDINGS_FROM_LEDGER";
      leagueId: string;
      teamId: string;
      dryRun?: boolean;
      previewHash?: string;
      correlationId?: string;
      diagnosticCode?: string;
    }
  | {
      code: "RESYNC_BUDGET_FROM_LEDGER";
      leagueId: string;
      teamId: string;
      dryRun?: boolean;
      previewHash?: string;
      correlationId?: string;
      diagnosticCode?: string;
    };

export type IntegrityRepairResult =
  | RebuildMatchupParticipantsRepairResult
  | ResyncHoldingsFromLedgerRepairResult
  | ResyncBudgetFromLedgerRepairResult;

export async function executeIntegrityRepair(
  request: IntegrityRepairRequest
): Promise<IntegrityRepairResult> {
  if (request.code === "REBUILD_MATCHUP_PARTICIPANTS") {
    return rebuildMatchupParticipants({
      leagueId: request.leagueId,
      matchupId: request.matchupId,
      dryRun: request.dryRun,
      previewHash: request.previewHash,
      correlationId: request.correlationId,
      diagnosticCode: request.diagnosticCode,
    });
  }

  if (request.code === "RESYNC_BUDGET_FROM_LEDGER") {
    return resyncBudgetFromLedger({
      leagueId: request.leagueId,
      teamId: request.teamId,
      dryRun: request.dryRun,
      previewHash: request.previewHash,
      correlationId: request.correlationId,
      diagnosticCode: request.diagnosticCode,
    });
  }

  return resyncHoldingsFromLedger({
    leagueId: request.leagueId,
    teamId: request.teamId,
    dryRun: request.dryRun,
    previewHash: request.previewHash,
    correlationId: request.correlationId,
    diagnosticCode: request.diagnosticCode,
  });
}
