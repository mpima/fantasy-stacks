import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🧹 clearing existing data');
  await prisma.$transaction([
    prisma.transaction.deleteMany(),
    prisma.matchup.deleteMany(),
    prisma.holding.deleteMany(),
    prisma.asset.deleteMany(),
    prisma.team.deleteMany(),
    prisma.leagueMembership.deleteMany(),
    prisma.league.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  console.log('👤 creating demo users');
  const owner = await prisma.user.create({
    data: {
      name: 'User One',
      email: 'user1@example.com',
      emailVerified: new Date(),
    },
  });
  const challenger = await prisma.user.create({
    data: {
      name: 'User Two',
      email: 'user2@example.com',
      emailVerified: new Date(),
    },
  });

  console.log('🏆 creating league + teams');
  const league = await prisma.league.create({
    data: {
      name: 'Premier Fantasy League',
      description: 'The ultimate fantasy league for champions',
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-12-31'),
      isPublic: true,
      maxTeams: 10,
      status: 'ACTIVE',
      scoringNotes: 'Standard scoring rules apply',
      ownerId: owner.id,
    },
  });

  await prisma.leagueMembership.createMany({
    data: [
      {
        leagueId: league.id,
        userId: owner.id,
        role: 'COMMISSIONER',
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
      {
        leagueId: league.id,
        userId: challenger.id,
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    ],
  });

  const [teamAlpha, teamBeta] = await Promise.all([
    prisma.team.create({
      data: {
        name: 'Team Alpha',
        leagueId: league.id,
        ownerId: owner.id,
        wins: 3,
        losses: 2,
        pointsFor: 450.25,
        pointsAgainst: 420.75,
        streak: 2,
      },
    }),
    prisma.team.create({
      data: {
        name: 'Team Beta',
        leagueId: league.id,
        ownerId: challenger.id,
        wins: 2,
        losses: 3,
        pointsFor: 420.75,
        pointsAgainst: 450.25,
        streak: -2,
      },
    }),
  ]);

  console.log('💼 creating tradable assets');
  const [aapl, googl, nvda] = await Promise.all([
    prisma.asset.create({
      data: { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
    prisma.asset.create({
      data: { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
    prisma.asset.create({
      data: { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
    }),
  ]);

  console.log('📈 attaching holdings');
  await prisma.holding.createMany({
    data: [
      {
        teamId: teamAlpha.id,
        assetId: aapl.id,
        quantity: 10,
        averageCost: 150.5,
        lastPrice: 170.25,
        lastUpdated: new Date(),
      },
      {
        teamId: teamAlpha.id,
        assetId: nvda.id,
        quantity: 6,
        averageCost: 280,
        lastPrice: 320.5,
        lastUpdated: new Date(),
      },
      {
        teamId: teamBeta.id,
        assetId: googl.id,
        quantity: 5,
        averageCost: 2800,
        lastPrice: 2950.75,
        lastUpdated: new Date(),
      },
    ],
    skipDuplicates: true,
  });

  console.log('📅 scheduling a matchup');
  await prisma.matchup.create({
    data: {
      leagueId: league.id,
      week: 1,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-01-07'),
      status: 'COMPLETED',
      homeTeamId: teamAlpha.id,
      awayTeamId: teamBeta.id,
      homeScore: 220.5,
      awayScore: 210.25,
      homeProjected: 215,
      awayProjected: 205.5,
      scoreBreakdown: {
        alpha: { AAPL: 80.4, NVDA: 140.1 },
        beta: { GOOGL: 210.25 },
      },
    },
  });

  console.log('🔁 logging a trade');
  await prisma.transaction.create({
    data: {
      type: 'TRADE',
      status: 'COMPLETED',
      processedAt: new Date(),
      leagueId: league.id,
      teamId: teamAlpha.id,
      counterpartyTeamId: teamBeta.id,
      assetId: aapl.id,
      details: {
        type: 'trade',
        assets: [
          { symbol: 'AAPL', quantity: 2, price: 170.25 },
          { symbol: 'GOOGL', quantity: 1, price: 2950.75 },
        ],
      } satisfies Prisma.JsonObject,
    },
  });

  console.log('✅ database seeded');
}

main()
  .catch((e) => {
    console.error('❌ failed to seed database');
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
