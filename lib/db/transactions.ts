import { Prisma } from "@prisma/client";
import { prisma } from "./client";
import { HttpError } from "@/lib/http-error";
import { appendLedgerEntries, buildTradeLedgerEntries } from "@/lib/db/ledger";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";

const transactionInclude = {
  team: true,
  counterpartyTeam: true,
  asset: true,
  league: true,
} satisfies Prisma.TransactionInclude;

type IncludedTransaction = Prisma.TransactionGetPayload<{
  include: typeof transactionInclude;
}>;

type TradeProposalTransaction = IncludedTransaction & {
  counterpartyTeamId: string;
  assetId: string;
};

type TradeProposalDetails = {
  type: "trade_proposal";
  assetId: string;
  quantity: number;
  price: number;
  cashValue: number;
  proposedByUserId: string;
  proposedAt: string;
  settled: boolean;
  resolutionAction?: "ACCEPTED" | "REJECTED" | "CANCELLED";
  resolvedByUserId?: string;
  resolvedAt?: string;
};

type CreateTradeProposalInput = {
  leagueId: string;
  teamId: string;
  counterpartyTeamId: string;
  assetId: string;
  quantity: number;
  price: number;
  proposedByUserId: string;
};

type ResolveTradeProposalInput = {
  transactionId: string;
  actorUserId: string;
};

type ResolveTradeProposalMode = {
  status: "REJECTED" | "CANCELLED";
  resolutionAction: "REJECTED" | "CANCELLED";
  authorize: (proposal: IncludedTransaction, actorUserId: string) => boolean;
  forbiddenMessage: string;
};

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function isTradeProposalRecord(value: Prisma.JsonValue | null): value is TradeProposalDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    record.type === "trade_proposal" &&
    typeof record.assetId === "string" &&
    typeof record.quantity === "number" &&
    Number.isFinite(record.quantity) &&
    record.quantity > 0 &&
    typeof record.price === "number" &&
    Number.isFinite(record.price) &&
    record.price > 0 &&
    typeof record.cashValue === "number" &&
    Number.isFinite(record.cashValue) &&
    record.cashValue > 0 &&
    typeof record.proposedByUserId === "string" &&
    typeof record.proposedAt === "string" &&
    typeof record.settled === "boolean"
  );
}

function buildTradeProposalDetails(input: {
  assetId: string;
  quantity: number;
  price: number;
  cashValue: number;
  proposedByUserId: string;
  proposedAt: Date;
}): Prisma.InputJsonValue {
  return toJsonValue({
    type: "trade_proposal",
    assetId: input.assetId,
    quantity: input.quantity,
    price: input.price,
    cashValue: input.cashValue,
    proposedByUserId: input.proposedByUserId,
    proposedAt: input.proposedAt.toISOString(),
    settled: false,
  } satisfies TradeProposalDetails);
}

function buildResolvedTradeProposalDetails(
  details: TradeProposalDetails,
  input: {
    resolutionAction: "ACCEPTED" | "REJECTED" | "CANCELLED";
    resolvedByUserId: string;
    resolvedAt: Date;
    settled: boolean;
  }
): Prisma.InputJsonValue {
  return toJsonValue({
    ...details,
    settled: input.settled,
    resolutionAction: input.resolutionAction,
    resolvedByUserId: input.resolvedByUserId,
    resolvedAt: input.resolvedAt.toISOString(),
  } satisfies TradeProposalDetails);
}

function readTradeProposalDetails(proposal: IncludedTransaction): TradeProposalDetails {
  if (!isTradeProposalRecord(proposal.details) || proposal.details.assetId !== proposal.assetId) {
    throw new HttpError(409, "Trade proposal record is malformed.", {
      code: "trade_proposal_invalid",
      details: {
        transactionId: proposal.id,
      },
    });
  }

  return proposal.details;
}

function throwTradeNotPending(transactionId: string, status: string) {
  throw new HttpError(409, "Trade proposal is no longer pending.", {
    code: "trade_not_pending",
    details: {
      transactionId,
      status,
    },
  });
}

function throwTradeProposalStale(transactionId: string, reason: string, details?: Record<string, unknown>): never {
  throw new HttpError(409, "Trade proposal is stale and can no longer be accepted.", {
    code: "trade_proposal_stale",
    details: {
      transactionId,
      reason,
      ...(details ?? {}),
    },
  });
}

async function getIncludedTransaction(tx: Prisma.TransactionClient, id: string) {
  return tx.transaction.findUnique({
    where: { id },
    include: transactionInclude,
  });
}

async function getTradeProposalForMutation(
  tx: Prisma.TransactionClient,
  transactionId: string
): Promise<TradeProposalTransaction> {
  const proposal = await getIncludedTransaction(tx, transactionId);

  if (!proposal || proposal.type !== "TRADE") {
    throw new HttpError(404, "Trade proposal not found.", {
      code: "not_found",
      details: {
        transactionId,
      },
    });
  }

  if (!proposal.counterpartyTeamId || !proposal.assetId) {
    throw new HttpError(409, "Trade proposal record is malformed.", {
      code: "trade_proposal_invalid",
      details: {
        transactionId,
      },
    });
  }

  return proposal as TradeProposalTransaction;
}

export async function getTransactionsByTeam(teamId: string) {
  return prisma.transaction.findMany({
    where: {
      OR: [{ teamId }, { counterpartyTeamId: teamId }],
    },
    include: {
      team: true,
      counterpartyTeam: true,
      asset: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function getTransactionsByLeague(leagueId: string) {
  return prisma.transaction.findMany({
    where: { leagueId },
    include: {
      team: true,
      counterpartyTeam: true,
      asset: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function createTradeProposal(data: CreateTradeProposalInput) {
  if (data.teamId === data.counterpartyTeamId) {
    throw new HttpError(400, "Counterparty team must be different", {
      code: "invalid_request",
    });
  }

  const quantity = Number(data.quantity);
  const price = Number(data.price);

  return runSerializableTransaction(
    async (tx) => {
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
        throw new HttpError(404, "Trade references missing league teams or asset", {
          code: "not_found",
        });
      }

      if (sellerTeam.ownerId !== data.proposedByUserId) {
        throw new HttpError(403, "Only the proposing team owner can create this trade proposal.", {
          code: "forbidden",
        });
      }

      const sellerHolding = await tx.holding.findUnique({
        where: {
          teamId_assetId: {
            teamId: sellerTeam.id,
            assetId: asset.id,
          },
        },
      });

      if (!sellerHolding || sellerHolding.quantity < quantity) {
        throw new HttpError(400, "Seller has insufficient holdings for this trade", {
          code: "trade_insufficient_holdings",
        });
      }

      const cashValue = quantity * price;
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new HttpError(400, "Trade quantity must be greater than 0", {
          code: "invalid_request",
        });
      }
      if (!Number.isFinite(price) || price <= 0) {
        throw new HttpError(400, "Trade price must be greater than 0", {
          code: "invalid_request",
        });
      }
      if (buyerTeam.draftBudgetRemaining < cashValue) {
        throw new HttpError(400, "Buyer has insufficient budget for this trade", {
          code: "trade_insufficient_budget",
        });
      }

      const proposedAt = new Date();

      return tx.transaction.create({
        data: {
          type: "TRADE",
          status: "PENDING",
          details: buildTradeProposalDetails({
            assetId: asset.id,
            quantity,
            price,
            cashValue,
            proposedByUserId: data.proposedByUserId,
            proposedAt,
          }),
          leagueId: data.leagueId,
          teamId: data.teamId,
          counterpartyTeamId: data.counterpartyTeamId,
          assetId: data.assetId,
        },
        include: transactionInclude,
      });
    },
    {
      retryMeta: {
        component: "transactions",
        method: "POST",
        path: "/api/transactions",
        userId: data.proposedByUserId,
      },
    }
  );
}

export async function acceptTradeProposal(data: ResolveTradeProposalInput) {
  return runSerializableTransaction(
    async (tx) => {
      const proposal = await getTradeProposalForMutation(tx, data.transactionId);
      const tradeDetails = readTradeProposalDetails(proposal);

      if (proposal.status !== "PENDING") {
        throwTradeNotPending(proposal.id, proposal.status);
      }

      if (!proposal.counterpartyTeam || proposal.counterpartyTeam.ownerId !== data.actorUserId) {
        throw new HttpError(403, "Only the counterparty team owner can accept this trade proposal.", {
          code: "forbidden",
          details: {
            transactionId: proposal.id,
          },
        });
      }

      const settledAt = new Date();
      const claimed = await tx.transaction.updateMany({
        where: {
          id: proposal.id,
          status: "PENDING",
        },
        data: {
          status: "COMPLETED",
          processedAt: settledAt,
          details: buildResolvedTradeProposalDetails(tradeDetails, {
            resolutionAction: "ACCEPTED",
            resolvedByUserId: data.actorUserId,
            resolvedAt: settledAt,
            settled: true,
          }),
        },
      });

      if (claimed.count === 0) {
        throwTradeNotPending(proposal.id, proposal.status);
      }

      const [sellerTeam, buyerTeam, asset] = await Promise.all([
        tx.team.findFirst({
          where: {
            id: proposal.teamId,
            leagueId: proposal.leagueId,
          },
        }),
        tx.team.findFirst({
          where: {
            id: proposal.counterpartyTeamId,
            leagueId: proposal.leagueId,
          },
        }),
        tx.asset.findUnique({
          where: { id: proposal.assetId },
        }),
      ]);

      if (!sellerTeam || !buyerTeam || !asset) {
        throwTradeProposalStale(proposal.id, "missing_reference");
      }

      if (sellerTeam.ownerId !== tradeDetails.proposedByUserId) {
        throwTradeProposalStale(proposal.id, "seller_owner_changed", {
          expectedOwnerId: tradeDetails.proposedByUserId,
          currentOwnerId: sellerTeam.ownerId,
        });
      }

      const sellerHolding = await tx.holding.findUnique({
        where: {
          teamId_assetId: {
            teamId: sellerTeam.id,
            assetId: asset.id,
          },
        },
      });

      if (!sellerHolding || sellerHolding.quantity < tradeDetails.quantity) {
        throwTradeProposalStale(proposal.id, "seller_holdings_changed", {
          assetId: asset.id,
          requiredQuantity: tradeDetails.quantity,
          currentQuantity: sellerHolding?.quantity ?? 0,
        });
      }

      const cashValue = tradeDetails.quantity * tradeDetails.price;
      if (buyerTeam.draftBudgetRemaining < cashValue) {
        throwTradeProposalStale(proposal.id, "buyer_budget_changed", {
          requiredBudget: cashValue,
          currentBudget: buyerTeam.draftBudgetRemaining,
        });
      }

      const buyerHolding = await tx.holding.findUnique({
        where: {
          teamId_assetId: {
            teamId: buyerTeam.id,
            assetId: asset.id,
          },
        },
      });

      const sellerQuantityAfter = sellerHolding.quantity - tradeDetails.quantity;
      const buyerQuantityAfter = (buyerHolding?.quantity ?? 0) + tradeDetails.quantity;
      const buyerAverageCostAfter =
        buyerQuantityAfter <= 0
          ? tradeDetails.price
          : (((buyerHolding?.averageCost ?? tradeDetails.price) * (buyerHolding?.quantity ?? 0)) +
              tradeDetails.price * tradeDetails.quantity) /
            buyerQuantityAfter;

      if (sellerQuantityAfter <= 0) {
        await tx.holding.delete({
          where: { id: sellerHolding.id },
        });
      } else {
        await tx.holding.update({
          where: { id: sellerHolding.id },
          data: {
            quantity: sellerQuantityAfter,
            lastPrice: tradeDetails.price,
            lastUpdated: settledAt,
          },
        });
      }

      if (!buyerHolding) {
        await tx.holding.create({
          data: {
            teamId: buyerTeam.id,
            assetId: asset.id,
            quantity: buyerQuantityAfter,
            averageCost: tradeDetails.price,
            lastPrice: tradeDetails.price,
            lastUpdated: settledAt,
          },
        });
      } else {
        await tx.holding.update({
          where: { id: buyerHolding.id },
          data: {
            quantity: buyerQuantityAfter,
            averageCost: buyerAverageCostAfter,
            lastPrice: tradeDetails.price,
            lastUpdated: settledAt,
          },
        });
      }

      await Promise.all([
        tx.team.update({
          where: { id: sellerTeam.id },
          data: {
            draftBudgetRemaining: sellerTeam.draftBudgetRemaining + cashValue,
          },
        }),
        tx.team.update({
          where: { id: buyerTeam.id },
          data: {
            draftBudgetRemaining: buyerTeam.draftBudgetRemaining - cashValue,
          },
        }),
      ]);

      await appendLedgerEntries(
        tx,
        buildTradeLedgerEntries({
          transactionId: proposal.id,
          leagueId: proposal.leagueId,
          sellerTeamId: proposal.teamId,
          buyerTeamId: proposal.counterpartyTeamId,
          assetId: proposal.assetId,
          quantity: tradeDetails.quantity,
          price: tradeDetails.price,
          cashValue,
          occurredAt: settledAt,
        })
      );

      const completed = await getIncludedTransaction(tx, proposal.id);
      if (!completed) {
        throw new HttpError(404, "Trade proposal not found.", {
          code: "not_found",
          details: {
            transactionId: proposal.id,
          },
        });
      }

      return completed;
    },
    {
      retryMeta: {
        component: "transactions",
        method: "PATCH",
        path: "/api/transactions/[transactionId]",
        userId: data.actorUserId,
      },
    }
  );
}

async function resolveTradeProposalWithoutSettlement(
  data: ResolveTradeProposalInput,
  mode: ResolveTradeProposalMode
) {
  return runSerializableTransaction(
    async (tx) => {
      const proposal = await getTradeProposalForMutation(tx, data.transactionId);
      const tradeDetails = readTradeProposalDetails(proposal);

      if (proposal.status !== "PENDING") {
        throwTradeNotPending(proposal.id, proposal.status);
      }

      if (!mode.authorize(proposal, data.actorUserId)) {
        throw new HttpError(403, mode.forbiddenMessage, {
          code: "forbidden",
          details: {
            transactionId: proposal.id,
          },
        });
      }

      const resolvedAt = new Date();
      const updated = await tx.transaction.updateMany({
        where: {
          id: proposal.id,
          status: "PENDING",
        },
        data: {
          status: mode.status,
          processedAt: resolvedAt,
          details: buildResolvedTradeProposalDetails(tradeDetails, {
            resolutionAction: mode.resolutionAction,
            resolvedByUserId: data.actorUserId,
            resolvedAt,
            settled: false,
          }),
        },
      });

      if (updated.count === 0) {
        throwTradeNotPending(proposal.id, proposal.status);
      }

      const resolved = await getIncludedTransaction(tx, proposal.id);
      if (!resolved) {
        throw new HttpError(404, "Trade proposal not found.", {
          code: "not_found",
          details: {
            transactionId: proposal.id,
          },
        });
      }

      return resolved;
    },
    {
      retryMeta: {
        component: "transactions",
        method: "PATCH",
        path: "/api/transactions/[transactionId]",
        userId: data.actorUserId,
      },
    }
  );
}

export async function rejectTradeProposal(data: ResolveTradeProposalInput) {
  return resolveTradeProposalWithoutSettlement(data, {
    status: "REJECTED",
    resolutionAction: "REJECTED",
    authorize: (proposal, actorUserId) => proposal.counterpartyTeam?.ownerId === actorUserId,
    forbiddenMessage: "Only the counterparty team owner can reject this trade proposal.",
  });
}

export async function cancelTradeProposal(data: ResolveTradeProposalInput) {
  return resolveTradeProposalWithoutSettlement(data, {
    status: "CANCELLED",
    resolutionAction: "CANCELLED",
    authorize: (proposal, actorUserId) => proposal.team.ownerId === actorUserId,
    forbiddenMessage: "Only the proposing team owner can cancel this trade proposal.",
  });
}

export async function updateTransaction(
  id: string,
  data: Partial<{
    status: "PENDING" | "COMPLETED" | "REJECTED" | "CANCELLED";
    details: Prisma.JsonValue;
    processedAt: Date;
  }>
) {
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
      league: true,
    },
  });
}

export async function deleteTransaction(id: string) {
  return prisma.transaction.delete({
    where: { id },
  });
}
