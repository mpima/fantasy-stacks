import { prisma } from './client';

export async function getTeamById(id: string) {
  return prisma.team.findUnique({
    where: { id },
    include: {
      owner: true,
      league: true,
      holdings: {
        include: {
          asset: true
        }
      }
    }
  });
}

export async function getTeamsByLeague(leagueId: string) {
  return prisma.team.findMany({
    where: { leagueId },
    include: {
      owner: true,
      _count: {
        select: { holdings: true }
      }
    },
    orderBy: [
      { wins: 'desc' },
      { pointsFor: 'desc' },
      { id: 'asc' }
    ]
  });
}

export async function createTeam(data: {
  name: string;
  leagueId: string;
  ownerId: string;
  logo?: string;
  draftBudgetRemaining?: number;
}) {
  return prisma.team.create({
    data: {
      name: data.name,
      leagueId: data.leagueId,
      ownerId: data.ownerId,
      logo: data.logo,
      wins: 0,
      losses: 0,
      ties: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      streak: 0,
      draftBudgetRemaining: data.draftBudgetRemaining ?? 100000,
    }
  });
}

export async function updateTeam(id: string, data: Partial<{
  name: string;
  logo: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  streak: number;
}>) {
  return prisma.team.update({
    where: { id },
    data,
    include: {
      owner: true,
      league: true
    }
  });
}

export async function deleteTeam(id: string) {
  return prisma.team.delete({
    where: { id }
  });
}
