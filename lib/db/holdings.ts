import { prisma } from './client';

export async function getHoldingsByTeam(teamId: string) {
  return prisma.holding.findMany({
    where: { teamId },
    include: {
      asset: true,
      team: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
}

export async function getHoldingByTeamAndAsset(teamId: string, assetId: string) {
  return prisma.holding.findUnique({
    where: {
      teamId_assetId: {
        teamId,
        assetId
      }
    },
    include: {
      asset: true,
      team: true
    }
  });
}

export async function createHolding(data: {
  teamId: string;
  assetId: string;
  quantity: number;
  averageCost: number;
  lastPrice?: number;
}) {
  return prisma.holding.create({
    data: {
      ...data,
      lastPrice: data.lastPrice || data.averageCost,
      lastUpdated: new Date()
    },
    include: {
      asset: true,
      team: true
    }
  });
}

export async function updateHolding(teamId: string, assetId: string, data: Partial<{
  quantity: number;
  averageCost: number;
  lastPrice: number;
  lastUpdated: Date;
}>) {
  return prisma.holding.update({
    where: {
      teamId_assetId: {
        teamId,
        assetId
      }
    },
    data,
    include: {
      asset: true,
      team: true
    }
  });
}

export async function updateHoldingPrice(assetId: string, lastPrice: number) {
  return prisma.holding.updateMany({
    where: { assetId },
    data: {
      lastPrice,
      lastUpdated: new Date()
    }
  });
}

export async function deleteHolding(teamId: string, assetId: string) {
  return prisma.holding.delete({
    where: {
      teamId_assetId: {
        teamId,
        assetId
      }
    }
  });
}
