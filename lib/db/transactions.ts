import { prisma } from './client';
import { Prisma } from '@prisma/client';
import { HttpError } from '@/lib/http-error';
import { computeTradeSettlement } from '@/lib/trade-settlement';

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
  if (data.teamId === data.counterpartyTeamId) {
    throw new HttpError(400, 'Counterparty team must be different');
  }

  const quantity = Number(data.quantity);
  const price = Number(data.price);

  return prisma.$transaction(async (tx) => {
    const [sellerTeam, buyerTeam, asset] = await Promise.all([
      tx.team.findFirst({
        where: {
          id: data.teamId,
          leagueId: data.leagueId,
        },
      }),
      tx.team.findFirst({
        where: {
          id: data.counterpartyTeamId,
          leagueId: data.leagueId,
        },
      }),
      tx.asset.findUnique({
        where: { id: data.assetId },
      }),
    ]);

    if (!sellerTeam || !buyerTeam || !asset) {
      throw new HttpError(404, 'Trade references missing league teams or asset');
    }

    const sellerHolding = await tx.holding.findUnique({
      where: {
        teamId_assetId: {
          teamId: sellerTeam.id,
          assetId: asset.id,
        },
      },
    });

    if (!sellerHolding) {
      throw new HttpError(400, 'Seller has insufficient holdings for this trade');
    }

    const buyerHolding = await tx.holding.findUnique({
      where: {
        teamId_assetId: {
          teamId: buyerTeam.id,
          assetId: asset.id,
        },
      },
    });

    const settlement = computeTradeSettlement({
      quantity,
      price,
      sellerQuantity: sellerHolding.quantity,
      buyerQuantity: buyerHolding?.quantity ?? 0,
      buyerAverageCost: buyerHolding?.averageCost ?? price,
      sellerBudget: sellerTeam.draftBudgetRemaining ?? 0,
      buyerBudget: buyerTeam.draftBudgetRemaining ?? 0,
    });

    if (settlement.sellerQuantityAfter <= 0) {
      await tx.holding.delete({
        where: { id: sellerHolding.id },
      });
    } else {
      await tx.holding.update({
        where: { id: sellerHolding.id },
        data: {
          quantity: settlement.sellerQuantityAfter,
          lastPrice: price,
          lastUpdated: new Date(),
        },
      });
    }

    if (!buyerHolding) {
      await tx.holding.create({
        data: {
          teamId: buyerTeam.id,
          assetId: asset.id,
          quantity: settlement.buyerQuantityAfter,
          averageCost: price,
          lastPrice: price,
          lastUpdated: new Date(),
        },
      });
    } else {
      await tx.holding.update({
        where: { id: buyerHolding.id },
        data: {
          quantity: settlement.buyerQuantityAfter,
          averageCost: settlement.buyerAverageCostAfter,
          lastPrice: price,
          lastUpdated: new Date(),
        },
      });
    }

    await Promise.all([
      tx.team.update({
        where: { id: sellerTeam.id },
        data: {
          draftBudgetRemaining: settlement.sellerBudgetAfter,
        },
      }),
      tx.team.update({
        where: { id: buyerTeam.id },
        data: {
          draftBudgetRemaining: settlement.buyerBudgetAfter,
        },
      }),
    ]);

    const transaction = await tx.transaction.create({
      data: {
        type: 'TRADE' as const,
        status: 'COMPLETED' as const,
        processedAt: new Date(),
        details: {
          type: 'trade',
          assetId: data.assetId,
          quantity,
          price,
          cashValue: settlement.cashValue,
          settled: true,
        },
        leagueId: data.leagueId,
        teamId: data.teamId,
        counterpartyTeamId: data.counterpartyTeamId,
        assetId: data.assetId,
      },
      include: {
        team: true,
        counterpartyTeam: true,
        asset: true,
        league: true,
      },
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
    data: {
      status: data.status,
      details: data.details === null ? Prisma.JsonNull : data.details ?? undefined,
      processedAt: data.processedAt,
    },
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
