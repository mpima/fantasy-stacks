import { MatchupParticipantSlot, type Prisma } from "@prisma/client";
import { prisma } from "./client";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";
import { HttpError } from "@/lib/http-error";
import {
  assertCoherentMatchupWindow,
  assertDistinctMatchupTeams,
  assertMatchupAdmissionAllowed,
} from "@/lib/matchup-policy";

export type MatchupWriteInput = {
  id?: string;
  leagueId: string;
  week: number;
  homeTeamId: string;
  awayTeamId: string;
  startDate: Date;
  endDate: Date;
};

export function buildMatchupParticipants(matchup: {
  id: string;
  leagueId: string;
  week: number;
  homeTeamId: string;
  awayTeamId: string;
  startDate: Date;
  endDate: Date;
}): Prisma.MatchupParticipantCreateManyInput[] {
  return [
    {
      matchupId: matchup.id,
      leagueId: matchup.leagueId,
      teamId: matchup.homeTeamId,
      week: matchup.week,
      slot: MatchupParticipantSlot.HOME,
      startDate: matchup.startDate,
      endDate: matchup.endDate,
    },
    {
      matchupId: matchup.id,
      leagueId: matchup.leagueId,
      teamId: matchup.awayTeamId,
      week: matchup.week,
      slot: MatchupParticipantSlot.AWAY,
      startDate: matchup.startDate,
      endDate: matchup.endDate,
    },
  ];
}

export async function listPotentialMatchupConflicts(
  tx: Prisma.TransactionClient,
  input: MatchupWriteInput
) {
  return tx.matchup.findMany({
    where: {
      leagueId: input.leagueId,
      id: input.id ? { not: input.id } : undefined,
      OR: [
        {
          week: input.week,
          OR: [
            {
              homeTeamId: {
                in: [input.homeTeamId, input.awayTeamId],
              },
            },
            {
              awayTeamId: {
                in: [input.homeTeamId, input.awayTeamId],
              },
            },
          ],
        },
        {
          startDate: { lt: input.endDate },
          endDate: { gt: input.startDate },
          OR: [
            {
              homeTeamId: {
                in: [input.homeTeamId, input.awayTeamId],
              },
            },
            {
              awayTeamId: {
                in: [input.homeTeamId, input.awayTeamId],
              },
            },
          ],
        },
      ],
    },
    select: {
      id: true,
      week: true,
      homeTeamId: true,
      awayTeamId: true,
      startDate: true,
      endDate: true,
    },
    orderBy: { id: "asc" },
  });
}

export async function syncMatchupParticipants(
  tx: Prisma.TransactionClient,
  matchup: {
    id: string;
    leagueId: string;
    week: number;
    homeTeamId: string;
    awayTeamId: string;
    startDate: Date;
    endDate: Date;
  }
) {
  await tx.matchupParticipant.deleteMany({
    where: {
      matchupId: matchup.id,
    },
  });

  await tx.matchupParticipant.createMany({
    data: buildMatchupParticipants(matchup),
  });
}

export async function getMatchupsByLeague(leagueId: string) {
  return prisma.matchup.findMany({
    where: { leagueId },
    include: {
      homeTeam: true,
      awayTeam: true,
    },
    orderBy: [{ week: "asc" }],
  });
}

export async function getMatchupById(id: string) {
  return prisma.matchup.findUnique({
    where: { id },
    include: {
      homeTeam: true,
      awayTeam: true,
      league: true,
    },
  });
}

export async function createMatchup(data: {
  leagueId: string;
  week: number;
  homeTeamId: string;
  awayTeamId: string;
  startDate: Date;
  endDate: Date;
}) {
  return runSerializableTransaction(
    async (tx) => {
      assertDistinctMatchupTeams(data.homeTeamId, data.awayTeamId);
      assertCoherentMatchupWindow(data.startDate, data.endDate);

      const [homeTeam, awayTeam] = await Promise.all([
        tx.team.findFirst({
          where: {
            id: data.homeTeamId,
            leagueId: data.leagueId,
          },
          select: { id: true },
        }),
        tx.team.findFirst({
          where: {
            id: data.awayTeamId,
            leagueId: data.leagueId,
          },
          select: { id: true },
        }),
      ]);

      if (!homeTeam || !awayTeam) {
        throw new HttpError(404, "Matchup references missing league teams");
      }

      const existingMatchups = await listPotentialMatchupConflicts(tx, data);
      assertMatchupAdmissionAllowed(existingMatchups, data);

      const matchup = await tx.matchup.create({
        data: {
          leagueId: data.leagueId,
          week: data.week,
          homeTeamId: data.homeTeamId,
          awayTeamId: data.awayTeamId,
          startDate: data.startDate,
          endDate: data.endDate,
          status: "SCHEDULED" as const,
          homeScore: 0,
          awayScore: 0,
        },
      });

      await tx.matchupParticipant.createMany({
        data: buildMatchupParticipants(matchup),
      });

      return matchup;
    },
    {
      retryMeta: {
        component: "matchups",
        method: "POST",
        path: "/api/matchups",
      },
    }
  );
}

export async function updateMatchup(
  id: string,
  data: Partial<{
    week: number;
    startDate: Date;
    endDate: Date;
    status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED";
    homeScore: number;
    awayScore: number;
    homeProjected: number;
    awayProjected: number;
  }>
) {
  const needsParticipantSync =
    data.week !== undefined || data.startDate !== undefined || data.endDate !== undefined;

  if (!needsParticipantSync) {
    return prisma.matchup.update({
      where: { id },
      data,
      include: {
        homeTeam: true,
        awayTeam: true,
        league: true,
      },
    });
  }

  return runSerializableTransaction(
    async (tx) => {
      const existing = await tx.matchup.findUnique({
        where: { id },
        include: {
          homeTeam: true,
          awayTeam: true,
          league: true,
        },
      });

      if (!existing) {
        throw new HttpError(404, "Matchup not found", { code: "not_found" });
      }

      const nextMatchup = {
        id: existing.id,
        leagueId: existing.leagueId,
        week: data.week ?? existing.week,
        homeTeamId: existing.homeTeamId,
        awayTeamId: existing.awayTeamId,
        startDate: data.startDate ?? existing.startDate,
        endDate: data.endDate ?? existing.endDate,
      };

      assertDistinctMatchupTeams(nextMatchup.homeTeamId, nextMatchup.awayTeamId);
      assertCoherentMatchupWindow(nextMatchup.startDate, nextMatchup.endDate);

      const existingMatchups = await listPotentialMatchupConflicts(tx, nextMatchup);
      assertMatchupAdmissionAllowed(existingMatchups, nextMatchup);

      const updated = await tx.matchup.update({
        where: { id },
        data,
        include: {
          homeTeam: true,
          awayTeam: true,
          league: true,
        },
      });

      await syncMatchupParticipants(tx, {
        id: updated.id,
        leagueId: updated.leagueId,
        week: updated.week,
        homeTeamId: updated.homeTeamId,
        awayTeamId: updated.awayTeamId,
        startDate: updated.startDate,
        endDate: updated.endDate,
      });

      return updated;
    },
    {
      retryMeta: {
        component: "matchups",
        method: "PUT",
        path: "/api/matchups/[matchupId]",
      },
    }
  );
}

export async function deleteMatchup(id: string) {
  return prisma.matchup.delete({
    where: { id },
  });
}
