import { assertLeagueAccess, getRequiredUser } from "@/lib/authz";
import { logMetricCounter } from "@/lib/api/logger";
import { readJsonBody, runApiRoute, type ApiLogContext } from "@/lib/api/response";
import { HttpError } from "@/lib/http-error";
import { executeIntegrityRepair, type IntegrityRepairRequest } from "@/lib/internal-repairs";
import { assertInternalOperationAuthorized } from "@/lib/internal-operations-auth";
import { assertRepairRequestSequence } from "@/lib/integrity-repair-workflow";

type InternalLeagueRepairRouteParams = { params: Promise<{ leagueId: string }> };

type RepairRequestBody = {
  code?: string;
  matchupId?: string;
  teamId?: string;
  dryRun?: boolean;
  previewHash?: string;
  correlationId?: string;
  diagnosticCode?: string;
};

function parseRepairRequest(leagueId: string, body: RepairRequestBody): IntegrityRepairRequest {
  const dryRun = body.dryRun !== false;

  if (body.code === "REBUILD_MATCHUP_PARTICIPANTS") {
    if (!body.matchupId) {
      throw new HttpError(400, "matchupId is required for matchup participant rebuilds.", {
        code: "matchup_id_required",
      });
    }

    assertRepairRequestSequence({
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
      dryRun,
      previewHash: body.previewHash,
      repairLabel: "matchup participant rebuilds",
    });

    return {
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      leagueId,
      matchupId: body.matchupId,
      dryRun,
      previewHash: body.previewHash,
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
    };
  }

  if (body.code === "RESYNC_HOLDINGS_FROM_LEDGER") {
    if (!body.teamId) {
      throw new HttpError(400, "teamId is required for holdings resync.", {
        code: "team_id_required",
      });
    }

    assertRepairRequestSequence({
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
      dryRun,
      previewHash: body.previewHash,
      repairLabel: "holdings resync",
    });

    return {
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      leagueId,
      teamId: body.teamId,
      dryRun,
      previewHash: body.previewHash,
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
    };
  }

  if (body.code === "RESYNC_BUDGET_FROM_LEDGER") {
    if (!body.teamId) {
      throw new HttpError(400, "teamId is required for budget resync.", {
        code: "team_id_required",
      });
    }

    assertRepairRequestSequence({
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
      dryRun,
      previewHash: body.previewHash,
      repairLabel: "budget resync",
    });

    return {
      code: "RESYNC_BUDGET_FROM_LEDGER",
      leagueId,
      teamId: body.teamId,
      dryRun,
      previewHash: body.previewHash,
      correlationId: body.correlationId,
      diagnosticCode: body.diagnosticCode,
    };
  }

  throw new HttpError(400, "Unsupported repair code.", {
    code: "unsupported_repair_code",
    details: {
      code: body.code ?? null,
    },
  });
}

function buildRepairAuditDetails(result: Awaited<ReturnType<typeof executeIntegrityRepair>>) {
  if (result.code === "REBUILD_MATCHUP_PARTICIPANTS") {
    return {
      repairCode: result.code,
      diagnosticCode: result.diagnosticCode,
      correlationId: result.correlationId,
      matchupId: result.matchupId,
      dryRun: result.dryRun,
      changed: result.changed,
      eligible: result.eligible,
      previewHash: result.previewHash,
      beforeParticipantCount: result.beforeParticipantCount,
      afterParticipantCount: result.afterParticipantCount,
      deletedCount: result.deletedCount,
      createdCount: result.createdCount,
      diffSummary: result.diffSummary,
      beforeParticipantsSample: result.beforeParticipants.slice(0, 5),
      afterParticipantsSample: result.afterParticipants.slice(0, 5),
      repairedAt: result.repairedAt,
    };
  }

  if (result.code === "RESYNC_BUDGET_FROM_LEDGER") {
    return {
      repairCode: result.code,
      diagnosticCode: result.diagnosticCode,
      correlationId: result.correlationId,
      teamId: result.teamId,
      dryRun: result.dryRun,
      changed: result.changed,
      eligible: result.eligible,
      previewHash: result.previewHash,
      diffSummary: result.diffSummary,
      currentBudget: result.currentBudget,
      expectedBudget: result.expectedBudget,
      delta: result.delta,
      reconstructionState: result.reconstructionState,
      classification: result.classification,
      expectedBudgetAuthoritative: result.expectedBudgetAuthoritative,
      knownCashEventCount: result.knownCashEventCount,
      missingLedgerEventCount: result.missingLedgerEventCount,
      unknownCashEventCount: result.unknownCashEventCount,
      missingData: result.missingData,
      guidance: result.guidance,
      repairedAt: result.repairedAt,
    };
  }

  return {
    repairCode: result.code,
    diagnosticCode: result.diagnosticCode,
    correlationId: result.correlationId,
    teamId: result.teamId,
    dryRun: result.dryRun,
    changed: result.changed,
    eligible: result.eligible,
    previewHash: result.previewHash,
    diffSummary: result.diffSummary,
    diffSample: result.diff.slice(0, 5),
    beforeHoldingsSample: result.beforeHoldings.slice(0, 5),
    afterHoldingsSample: result.afterHoldings.slice(0, 5),
    repairedAt: result.repairedAt,
  };
}

export async function POST(request: Request, { params }: InternalLeagueRepairRouteParams) {
  let errorLogContext: ApiLogContext | undefined;

  return runApiRoute({
    request,
    component: "internal-league-integrity-repair-route",
    event: "execute_integrity_repair",
    getErrorLogContext: () => errorLogContext,
    handler: async (context) => {
      assertInternalOperationAuthorized(request);

      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      const league = await assertLeagueAccess(user.id, leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, "Only the commissioner can execute league repairs.", {
          code: "forbidden",
        });
      }

      const body = await readJsonBody<RepairRequestBody>(request);
      const repairRequest = parseRepairRequest(leagueId, body);
      errorLogContext = {
        userId: user.id,
        leagueId,
        teamId:
          repairRequest.code === "RESYNC_HOLDINGS_FROM_LEDGER" ||
          repairRequest.code === "RESYNC_BUDGET_FROM_LEDGER"
            ? repairRequest.teamId
            : undefined,
        details:
          repairRequest.code === "REBUILD_MATCHUP_PARTICIPANTS"
            ? {
                repairCode: repairRequest.code,
                matchupId: repairRequest.matchupId,
                dryRun: repairRequest.dryRun !== false,
                correlationId: repairRequest.correlationId,
                diagnosticCode: repairRequest.diagnosticCode,
              }
            : {
                repairCode: repairRequest.code,
                teamId: repairRequest.teamId,
                dryRun: repairRequest.dryRun !== false,
                correlationId: repairRequest.correlationId,
                diagnosticCode: repairRequest.diagnosticCode,
              },
      };

      const result = await executeIntegrityRepair(repairRequest);
      const auditDetails = buildRepairAuditDetails(result);

      logMetricCounter({
        component: "internal-league-integrity-repair-route",
        event: "integrity_repair_executed_count",
        requestId: context.requestId,
        method: context.method,
        path: context.path,
        userId: user.id,
        leagueId,
        teamId:
          result.code === "RESYNC_HOLDINGS_FROM_LEDGER" || result.code === "RESYNC_BUDGET_FROM_LEDGER"
            ? result.teamId
            : undefined,
        details: auditDetails,
      });

      return {
        data: result,
        log: {
          userId: user.id,
          leagueId,
          teamId:
            result.code === "RESYNC_HOLDINGS_FROM_LEDGER" || result.code === "RESYNC_BUDGET_FROM_LEDGER"
              ? result.teamId
              : undefined,
          details: auditDetails,
        },
      };
    },
  });
}
