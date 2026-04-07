import { createHash } from "node:crypto";
import { MatchupParticipantSlot, type Prisma } from "@prisma/client";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";
import {
  buildMatchupParticipants,
  listPotentialMatchupConflicts,
} from "@/lib/db/matchups";
import { HttpError } from "@/lib/http-error";
import {
  assertCoherentMatchupWindow,
  assertDistinctMatchupTeams,
  assertMatchupAdmissionAllowed,
} from "@/lib/matchup-policy";
import {
  buildMatchupDiffSummary,
  type RepairDiffSummary,
} from "@/lib/integrity-repair-workflow";

export type RebuildMatchupParticipantsRepairRequest = {
  leagueId: string;
  matchupId: string;
  dryRun?: boolean;
  previewHash?: string;
  correlationId?: string;
  diagnosticCode?: string;
};

export type RebuildMatchupParticipantsRepairResult = {
  code: "REBUILD_MATCHUP_PARTICIPANTS";
  leagueId: string;
  matchupId: string;
  dryRun: boolean;
  changed: boolean;
  eligible: boolean;
  previewHash: string;
  correlationId: string;
  diagnosticCode: string;
  beforeParticipantCount: number;
  afterParticipantCount: number;
  deletedCount: number;
  createdCount: number;
  diffSummary: RepairDiffSummary;
  beforeParticipants: Array<{
    teamId: string;
    slot: "HOME" | "AWAY";
    week: number;
    startDate: string;
    endDate: string;
  }>;
  afterParticipants: Array<{
    teamId: string;
    slot: "HOME" | "AWAY";
    week: number;
    startDate: string;
    endDate: string;
  }>;
  repairedAt: string;
};

type MatchupParticipantRow = {
  teamId: string;
  slot: "HOME" | "AWAY";
  week: number;
  startDate: Date | string;
  endDate: Date | string;
};

function normalizeParticipants(participants: MatchupParticipantRow[]) {
  return [...participants]
    .map((participant) => ({
      teamId: participant.teamId,
      slot: participant.slot,
      week: participant.week,
      startDate: new Date(participant.startDate).toISOString(),
      endDate: new Date(participant.endDate).toISOString(),
    }))
    .sort((left, right) => left.slot.localeCompare(right.slot));
}

function participantsMatch(
  actual: Array<{
    teamId: string;
    slot: "HOME" | "AWAY";
    week: number;
    startDate: string;
    endDate: string;
  }>,
  expected: Array<{
    teamId: string;
    slot: "HOME" | "AWAY";
    week: number;
    startDate: string;
    endDate: string;
  }>
) {
  if (actual.length !== expected.length) {
    return false;
  }

  return actual.every((participant, index) => {
    const expectedParticipant = expected[index];
    return (
      participant.teamId === expectedParticipant.teamId &&
      participant.slot === expectedParticipant.slot &&
      participant.week === expectedParticipant.week &&
      participant.startDate === expectedParticipant.startDate &&
      participant.endDate === expectedParticipant.endDate
    );
  });
}

function toRepairPath(leagueId: string) {
  return `/api/internal/leagues/${leagueId}/integrity/repair`;
}

function buildPreviewHash(input: {
  leagueId: string;
  matchupId: string;
  beforeParticipants: RebuildMatchupParticipantsRepairResult["beforeParticipants"];
  afterParticipants: RebuildMatchupParticipantsRepairResult["afterParticipants"];
  diffSummary: RepairDiffSummary;
}) {
  return createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
}

export async function rebuildMatchupParticipants(
  request: RebuildMatchupParticipantsRepairRequest
): Promise<RebuildMatchupParticipantsRepairResult> {
  return runSerializableTransaction(
    async (tx) => {
      const matchup = await tx.matchup.findUnique({
        where: { id: request.matchupId },
        include: {
          participants: {
            orderBy: { slot: "asc" },
            select: {
              teamId: true,
              slot: true,
              week: true,
              startDate: true,
              endDate: true,
            },
          },
        },
      });

      if (!matchup || matchup.leagueId !== request.leagueId) {
        throw new HttpError(404, "Matchup not found", { code: "not_found" });
      }

      assertDistinctMatchupTeams(matchup.homeTeamId, matchup.awayTeamId);
      assertCoherentMatchupWindow(matchup.startDate, matchup.endDate);

      const [homeTeam, awayTeam] = await Promise.all([
        tx.team.findFirst({
          where: {
            id: matchup.homeTeamId,
            leagueId: matchup.leagueId,
          },
          select: { id: true },
        }),
        tx.team.findFirst({
          where: {
            id: matchup.awayTeamId,
            leagueId: matchup.leagueId,
          },
          select: { id: true },
        }),
      ]);

      if (!homeTeam || !awayTeam) {
        throw new HttpError(409, "Matchup repair requires both teams to remain in the league.", {
          code: "matchup_repair_missing_team",
        });
      }

      const currentMatchup = {
        id: matchup.id,
        leagueId: matchup.leagueId,
        week: matchup.week,
        homeTeamId: matchup.homeTeamId,
        awayTeamId: matchup.awayTeamId,
        startDate: matchup.startDate,
        endDate: matchup.endDate,
      };

      const existingMatchups = await listPotentialMatchupConflicts(
        tx as Prisma.TransactionClient,
        currentMatchup
      );
      assertMatchupAdmissionAllowed(existingMatchups, currentMatchup);

      const beforeParticipants = normalizeParticipants(
        matchup.participants.map((participant) => ({
          teamId: participant.teamId,
          slot: participant.slot,
          week: participant.week,
          startDate: participant.startDate,
          endDate: participant.endDate,
        }))
      );
      const expectedParticipantRows = buildMatchupParticipants({
        id: matchup.id,
        leagueId: matchup.leagueId,
        week: matchup.week,
        homeTeamId: matchup.homeTeamId,
        awayTeamId: matchup.awayTeamId,
        startDate: matchup.startDate,
        endDate: matchup.endDate,
      });
      const afterParticipants = normalizeParticipants(
        expectedParticipantRows.map((participant) => ({
          teamId: participant.teamId,
          slot:
            participant.slot === MatchupParticipantSlot.HOME ? "HOME" : "AWAY",
          week: participant.week,
          startDate: participant.startDate,
          endDate: participant.endDate,
        }))
      );
      const changed = !participantsMatch(beforeParticipants, afterParticipants);
      const diffSummary = buildMatchupDiffSummary({
        changed,
        createdCount: changed ? afterParticipants.length : 0,
        deletedCount: changed ? beforeParticipants.length : 0,
      });
      const previewHash = buildPreviewHash({
        leagueId: matchup.leagueId,
        matchupId: matchup.id,
        beforeParticipants,
        afterParticipants,
        diffSummary,
      });
      const repairedAt = new Date().toISOString();
      const dryRun = request.dryRun !== false;
      const correlationId = request.correlationId ?? `manual-matchup-${request.matchupId}`;
      const diagnosticCode = request.diagnosticCode ?? "manual_matchup_repair";

      if (dryRun) {
        return {
          code: "REBUILD_MATCHUP_PARTICIPANTS",
          leagueId: matchup.leagueId,
          matchupId: matchup.id,
          dryRun: true,
          changed,
          eligible: true,
          previewHash,
          correlationId,
          diagnosticCode,
          beforeParticipantCount: beforeParticipants.length,
          afterParticipantCount: afterParticipants.length,
          deletedCount: changed ? beforeParticipants.length : 0,
          createdCount: changed ? afterParticipants.length : 0,
          diffSummary,
          beforeParticipants,
          afterParticipants,
          repairedAt,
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

      if (changed) {
        await tx.matchupParticipant.deleteMany({
          where: {
            matchupId: matchup.id,
          },
        });

        await tx.matchupParticipant.createMany({
          data: expectedParticipantRows,
        });
      }

      return {
        code: "REBUILD_MATCHUP_PARTICIPANTS",
        leagueId: matchup.leagueId,
        matchupId: matchup.id,
        dryRun: false,
        changed,
        eligible: true,
        previewHash,
        correlationId,
        diagnosticCode,
        beforeParticipantCount: beforeParticipants.length,
        afterParticipantCount: afterParticipants.length,
        deletedCount: changed ? beforeParticipants.length : 0,
        createdCount: changed ? afterParticipants.length : 0,
        diffSummary,
        beforeParticipants,
        afterParticipants,
        repairedAt,
      };
    },
    {
      retryMeta: {
        component: "internal-repair-matchup-participants",
        method: "POST",
        path: toRepairPath(request.leagueId),
      },
    }
  );
}
