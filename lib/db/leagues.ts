import { prisma } from './client';
import type { Prisma } from '@prisma/client';
import { isDemoMode } from '@/lib/demo';

export async function getLeagues() {
  return prisma.league.findMany({
    include: {
      owner: true,
      _count: {
        select: { teams: true, matchups: true }
      }
    }
  });
}

export async function getLeagueById(id: string) {
  return prisma.league.findUnique({
    where: { id },
    include: {
      owner: true,
      teams: {
        include: {
          owner: true
        }
      },
      matchups: {
        include: {
          homeTeam: true,
          awayTeam: true
        }
      }
    }
  });
}

export async function createLeague(data: {
  name: string;
  description?: string;
  startDate: Date;
  endDate: Date;
  ownerId: string;
  maxTeams?: number;
  isPublic?: boolean;
  draftBudget?: number;
}) {
  return prisma.league.create({
    data: {
      name: data.name,
      description: data.description,
      startDate: data.startDate,
      endDate: data.endDate,
      ownerId: data.ownerId,
      maxTeams: data.maxTeams || 10,
      isPublic: data.isPublic ?? true,
      draftBudget: data.draftBudget ?? 100000,
      status: 'DRAFT' as const
    }
  });
}

export async function updateLeague(id: string, data: Partial<{
  name: string;
  description: string;
  startDate: Date;
  endDate: Date;
  maxTeams: number;
  isPublic: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  scoringNotes: string;
  draftBudget: number;
}>) {
  return prisma.league.update({
    where: { id },
    data,
    include: {
      owner: true,
      teams: true
    }
  });
}

export async function deleteLeague(id: string) {
  return prisma.league.delete({
    where: { id }
  });
}

const leaguePreviewInclude = {
  owner: true,
  teams: {
    select: {
      id: true,
      name: true,
      ownerId: true,
      wins: true,
      losses: true,
      ties: true,
    },
  },
  matchups: {
    select: {
      id: true,
      week: true,
      status: true,
    },
    orderBy: { week: 'desc' },
    take: 1,
  },
} satisfies Prisma.LeagueInclude;

export type LeaguePreview = Prisma.LeagueGetPayload<{ include: typeof leaguePreviewInclude }>;

export async function getLeaguesForUser(userId: string) {
  return prisma.league.findMany({
    where: {
      OR: [
        { ownerId: userId },
        { memberships: { some: { userId, status: 'ACTIVE' } } },
      ],
    },
    include: leaguePreviewInclude,
    orderBy: [
      { status: 'desc' },
      { updatedAt: 'desc' },
    ],
  });
}

export type LeagueDashboard = Prisma.LeagueGetPayload<{
  include: {
    owner: true;
    teams: {
      include: {
        owner: true;
        holdings: {
          include: { asset: true };
          orderBy: { lastUpdated: 'desc' };
        };
      };
      orderBy: [
        { wins: 'desc' },
        { pointsFor: 'desc' },
        { id: 'asc' },
      ];
    };
    matchups: {
      include: { homeTeam: true; awayTeam: true };
      orderBy: { week: 'asc' };
    };
    memberships: true;
    draftPicks: true;
  };
}>;

export async function getLeagueDashboard(id: string) {
  return prisma.league.findUnique({
    where: { id },
    include: {
      owner: true,
      teams: {
        include: {
          owner: true,
          holdings: {
            include: { asset: true },
            orderBy: { lastUpdated: 'desc' },
          },
        },
        orderBy: [
          { wins: 'desc' },
          { pointsFor: 'desc' },
          { id: 'asc' },
        ],
      },
      matchups: {
        include: {
          homeTeam: true,
          awayTeam: true,
        },
        orderBy: { week: 'asc' },
      },
      memberships: true,
      draftPicks: true,
    },
  });
}

export async function getLeagueDashboardSafe(id: string) {
  try {
    const league = await getLeagueDashboard(id);
    if (!league) {
      return { league: null, error: 'not_found' as const };
    }
    return { league, error: null };
  } catch {
    return { league: null, error: 'db_unavailable' as const };
  }
}

export async function ensureDemoLeague(userId?: string) {
  if (!isDemoMode) return null;

  const existing = await prisma.league.findFirst({
    orderBy: { updatedAt: 'desc' },
    include: { teams: true, memberships: true },
  });

  if (existing) {
    if (userId && !existing.memberships.some((m) => m.userId === userId)) {
      await prisma.leagueMembership.create({
        data: { leagueId: existing.id, userId, role: 'MEMBER', status: 'ACTIVE' },
      });
    }
    return existing;
  }

  const owner = await prisma.user.findFirst() ?? await prisma.user.create({
    data: {
      name: 'Demo Commissioner',
      email: 'demo@fantasystacks.local',
      emailVerified: new Date(),
    },
  });

  const league = await prisma.league.create({
    data: {
      name: 'Demo Market League',
      description: 'Auto-generated demo league for FantasyStacks.',
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-12-31'),
      isPublic: true,
      maxTeams: 10,
      draftBudget: 100000,
      status: 'ACTIVE',
      scoringNotes: 'Demo mode scoring',
      ownerId: owner.id,
    },
  });

  await prisma.leagueMembership.createMany({
    data: [
      { leagueId: league.id, userId: owner.id, role: 'COMMISSIONER', status: 'ACTIVE', joinedAt: new Date() },
      ...(userId && userId !== owner.id
        ? [{ leagueId: league.id, userId, role: 'MEMBER' as const, status: 'ACTIVE' as const, joinedAt: new Date() }]
        : []),
    ],
    skipDuplicates: true,
  });

  const [teamAlpha, teamBeta] = await Promise.all([
    prisma.team.create({
      data: {
        name: 'Alpha Bulls',
        leagueId: league.id,
        ownerId: owner.id,
        wins: 2,
        losses: 1,
        pointsFor: 310.2,
        pointsAgainst: 295.8,
        streak: 1,
      },
    }),
    prisma.team.create({
      data: {
        name: 'Beta Bears',
        leagueId: league.id,
        ownerId: owner.id,
        wins: 1,
        losses: 2,
        pointsFor: 280.4,
        pointsAgainst: 305.5,
        streak: -1,
      },
    }),
  ]);

  const [aapl, msft, nvda] = await Promise.all([
    prisma.asset.upsert({
      where: { symbol: 'AAPL' },
      update: { name: 'Apple Inc.', exchange: 'NASDAQ', type: 'STOCK', currency: 'USD' },
      create: { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
    prisma.asset.upsert({
      where: { symbol: 'MSFT' },
      update: { name: 'Microsoft Corp.', exchange: 'NASDAQ', type: 'STOCK', currency: 'USD' },
      create: { symbol: 'MSFT', name: 'Microsoft Corp.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
    prisma.asset.upsert({
      where: { symbol: 'NVDA' },
      update: { name: 'NVIDIA Corp.', exchange: 'NASDAQ', type: 'STOCK', currency: 'USD' },
      create: { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
  ]);

  await prisma.holding.createMany({
    data: [
      { teamId: teamAlpha.id, assetId: aapl.id, quantity: 5, averageCost: 150, lastPrice: 175, lastUpdated: new Date() },
      { teamId: teamAlpha.id, assetId: nvda.id, quantity: 3, averageCost: 300, lastPrice: 320, lastUpdated: new Date() },
      { teamId: teamBeta.id, assetId: msft.id, quantity: 4, averageCost: 280, lastPrice: 310, lastUpdated: new Date() },
    ],
    skipDuplicates: true,
  });

  await prisma.matchup.create({
    data: {
      leagueId: league.id,
      week: 1,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-01-07'),
      status: 'IN_PROGRESS',
      homeTeamId: teamAlpha.id,
      awayTeamId: teamBeta.id,
      homeScore: 155.6,
      awayScore: 148.3,
      homeProjected: 160,
      awayProjected: 150,
    },
  });

  return league;
}
