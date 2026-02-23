import type { User } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { isAuthError, requireRequestUser } from "@/lib/current-user";
import { HttpError } from "@/lib/http-error";

export async function getRequiredUser(request?: Request): Promise<User> {
  try {
    return await requireRequestUser(request);
  } catch (error) {
    if (isAuthError(error)) {
      throw new HttpError(401, "Not authenticated");
    }
    throw error;
  }
}

export async function assertLeagueAccess(userId: string, leagueId: string) {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      ownerId: true,
      draftBudget: true,
      memberships: {
        where: {
          userId,
          status: "ACTIVE",
        },
        select: { id: true },
      },
    },
  });

  if (!league) {
    throw new HttpError(404, "League not found");
  }

  const hasAccess = league.ownerId === userId || league.memberships.length > 0;
  if (!hasAccess) {
    throw new HttpError(403, "Forbidden");
  }

  return league;
}

export async function assertTeamInLeague(teamId: string, leagueId: string) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      ownerId: true,
      leagueId: true,
    },
  });

  if (!team || team.leagueId !== leagueId) {
    throw new HttpError(404, "Team not found");
  }

  return team;
}

export async function assertTeamAccess(userId: string, teamId: string) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      ownerId: true,
      leagueId: true,
      league: {
        select: {
          ownerId: true,
          memberships: {
            where: {
              userId,
              status: "ACTIVE",
            },
            select: { id: true },
          },
        },
      },
    },
  });

  if (!team) {
    throw new HttpError(404, "Team not found");
  }

  const leagueAccess = team.league.ownerId === userId || team.league.memberships.length > 0;
  const teamOwner = team.ownerId === userId;
  if (!leagueAccess && !teamOwner) {
    throw new HttpError(403, "Forbidden");
  }

  return team;
}
