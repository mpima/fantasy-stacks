import fs from 'fs';
import path from 'path';
import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

type AssetSeed = {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  type: string;
};

const BASE_ASSETS: AssetSeed[] = [
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'MSFT', name: 'Microsoft Corp.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'META', name: 'Meta Platforms Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
  { symbol: 'TSLA', name: 'Tesla Inc.', exchange: 'NASDAQ', currency: 'USD', type: 'STOCK' },
];

function dedupeBySymbol(list: AssetSeed[]): AssetSeed[] {
  const seen = new Set<string>();
  const result: AssetSeed[] = [];
  for (const item of list) {
    const symbol = item.symbol.toUpperCase();
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    result.push({ ...item, symbol });
  }
  return result;
}

async function loadFinnhubAssets(targetCount = 150): Promise<AssetSeed[]> {
  const token = process.env.FINNHUB_API_KEY;
  if (!token) {
    console.warn('⚠️  Skipping Finnhub fetch: FINNHUB_API_KEY not set');
    return [];
  }
  try {
    const response = await fetch(`https://finnhub.io/api/v1/stock/symbol?exchange=US&token=${token}`);
    if (!response.ok) {
      console.warn(`⚠️  Finnhub fetch failed: ${response.status} ${response.statusText}`);
      return [];
    }
    const data = (await response.json()) as Array<{
      symbol: string;
      description?: string;
      currency?: string;
      mic?: string;
      type?: string;
    }>;

    const filtered = data
      .filter(
        (row) =>
          row.type === 'Common Stock' &&
          row.currency === 'USD' &&
          row.symbol &&
          row.description &&
          !row.symbol.includes('.')
      )
      .slice(0, targetCount + 30); // small buffer

    return filtered.map((row) => ({
      symbol: row.symbol.toUpperCase(),
      name: row.description ?? row.symbol,
      exchange: row.mic ?? 'US',
      currency: row.currency ?? 'USD',
      type: 'STOCK',
    }));
  } catch (error) {
    console.warn('⚠️  Finnhub fetch error:', error);
    return [];
  }
}

function loadEnvFiles() {
  const candidates = ['.env.local', '.env'];
  for (const filename of candidates) {
    const fullPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(fullPath)) continue;
    const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
    for (const line of lines) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*\"?(.*?)\"?\s*$/);
      if (match) {
        const [, key, value] = match;
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    }
  }
}

async function main() {
  loadEnvFiles();

  console.log('🧹 clearing existing data');
  await prisma.$transaction([
    prisma.transaction.deleteMany(),
    prisma.matchup.deleteMany(),
    prisma.draftPick.deleteMany(),
    prisma.holding.deleteMany(),
    prisma.quote.deleteMany(),
    prisma.leagueMembership.deleteMany(),
    prisma.team.deleteMany(),
    prisma.league.deleteMany(),
    prisma.asset.deleteMany(),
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
      draftBudget: 100000,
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
        draftBudgetRemaining: league.draftBudget,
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
        draftBudgetRemaining: league.draftBudget,
      },
    }),
  ]);

  console.log('💼 creating tradable assets');
  const finnhubAssets = await loadFinnhubAssets(150);
  const mergedAssets = dedupeBySymbol([...BASE_ASSETS, ...finnhubAssets]);
  const assetsToCreate = mergedAssets.slice(0, Math.max(100, Math.min(mergedAssets.length, 180)));

  await prisma.asset.createMany({
    data: assetsToCreate,
    skipDuplicates: true,
  });

  const requiredSymbols = ['AAPL', 'GOOGL', 'NVDA', 'MSFT', 'AMZN', 'META', 'TSLA'];
  const keyAssets = await prisma.asset.findMany({
    where: { symbol: { in: requiredSymbols } },
  });
  const assetMap = Object.fromEntries(keyAssets.map((asset) => [asset.symbol, asset.id] as const));

  for (const symbol of requiredSymbols) {
    if (!assetMap[symbol]) {
      throw new Error(`Required asset ${symbol} was not created`);
    }
  }

  console.log('📈 attaching holdings');
  await prisma.holding.createMany({
    data: [
      {
        teamId: teamAlpha.id,
        assetId: assetMap['AAPL'],
        quantity: 10,
        averageCost: 150.5,
        lastPrice: 170.25,
        lastUpdated: new Date(),
      },
      {
        teamId: teamAlpha.id,
        assetId: assetMap['MSFT'],
        quantity: 8,
        averageCost: 290.75,
        lastPrice: 325.4,
        lastUpdated: new Date(),
      },
      {
        teamId: teamAlpha.id,
        assetId: assetMap['NVDA'],
        quantity: 6,
        averageCost: 280,
        lastPrice: 320.5,
        lastUpdated: new Date(),
      },
      {
        teamId: teamBeta.id,
        assetId: assetMap['AMZN'],
        quantity: 7,
        averageCost: 140.1,
        lastPrice: 155.6,
        lastUpdated: new Date(),
      },
      {
        teamId: teamBeta.id,
        assetId: assetMap['GOOGL'],
        quantity: 5,
        averageCost: 2800,
        lastPrice: 2950.75,
        lastUpdated: new Date(),
      },
      {
        teamId: teamBeta.id,
        assetId: assetMap['META'],
        quantity: 4,
        averageCost: 310,
        lastPrice: 330.2,
        lastUpdated: new Date(),
      },
      {
        teamId: teamBeta.id,
        assetId: assetMap['TSLA'],
        quantity: 3,
        averageCost: 240.5,
        lastPrice: 255.75,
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
      assetId: assetMap['AAPL'],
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
