import { prisma } from './client';

export async function getMatchupsByLeague(leagueId: string) {
  return prisma.matchup.findMany({
    where: { leagueId },
    include: {
      homeTeam: true,
      awayTeam: true
    },
    orderBy: [
      { week: 'asc' }
    ]
  });
}

export async function getMatchupById(id: string) {
  return prisma.matchup.findUnique({
    where: { id },
    include: {
      homeTeam: true,
      awayTeam: true,
      league: true
    }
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
  return prisma.matchup.create({
    data: {
      leagueId: data.leagueId,
      week: data.week,
      homeTeamId: data.homeTeamId,
      awayTeamId: data.awayTeamId,
      startDate: data.startDate,
      endDate: data.endDate,
      status: 'SCHEDULED' as const,
      homeScore: 0,
      awayScore: 0
    }
  });
}

export async function updateMatchup(id: string, data: Partial<{
  week: number;
  startDate: Date;
  endDate: Date;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';
  homeScore: number;
  awayScore: number;
  homeProjected: number;
  awayProjected: number;
}>) {
  return prisma.matchup.update({
    where: { id },
    data,
    include: {
      homeTeam: true,
      awayTeam: true,
      league: true
    }
  });
}

export async function deleteMatchup(id: string) {
  return prisma.matchup.delete({
    where: { id }
  });
}
