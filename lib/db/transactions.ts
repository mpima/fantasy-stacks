import { prisma } from './client';
import type { Prisma } from '@prisma/client';

export async function getTransactionsByTeam(teamId: string) {
  return prisma.transaction.findMany({
    where: {
      OR: [
        { teamId },
        { counterpartyTeamId: teamId }
      ]
    },
    include: {
      team: true,
      counterpartyTeam: true,
      asset: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
}

export async function getTransactionsByLeague(leagueId: string) {
  return prisma.transaction.findMany({
    where: { leagueId },
    include: {
      team: true,
      counterpartyTeam: true,
      asset: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
}

export async function createTrade(data: {
  leagueId: string;
  teamId: string;
  counterpartyTeamId: string;
  assetId: string;
  quantity: number;
  price: number;
}) {
  return prisma.$transaction(async (prisma) => {
    // Create the transaction
    const transaction = await prisma.transaction.create({
      data: {
        type: 'TRADE' as const,
        status: 'PENDING' as const,
        details: {
          type: 'trade',
          assetId: data.assetId,
          quantity: data.quantity,
          price: data.price
        },
        leagueId: data.leagueId,
        teamId: data.teamId,
        counterpartyTeamId: data.counterpartyTeamId,
        assetId: data.assetId
      }
    });

    return transaction;
  });
}

export async function updateTransaction(id: string, data: Partial<{
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  details: Prisma.JsonValue;
  processedAt: Date;
}>) {
  return prisma.transaction.update({
    where: { id },
    data: data as any,
    include: {
      team: true,
      counterpartyTeam: true,
      asset: true,
      league: true
    }
  });
}

export async function deleteTransaction(id: string) {
  return prisma.transaction.delete({
    where: { id }
  });
}
