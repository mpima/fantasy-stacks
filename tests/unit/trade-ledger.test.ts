import { afterEach, describe, expect, it, vi } from "vitest";

const { runSerializableTransaction } = vi.hoisted(() => ({
  runSerializableTransaction: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: {
    transaction: {
      findMany: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db/transaction-retry", () => ({
  runSerializableTransaction,
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

type ProposalHarnessOptions = {
  proposalTeamOwnerId?: string;
  currentSellerOwnerId?: string;
  currentBuyerOwnerId?: string;
  firstClaimDelayMs?: number;
};

function buildProposalHarness(options: ProposalHarnessOptions = {}) {
  let proposalStatus: "PENDING" | "COMPLETED" | "REJECTED" | "CANCELLED" = "PENDING";
  let proposalDetails = {
    type: "trade_proposal",
    assetId: "asset-1",
    quantity: 2,
    price: 50,
    cashValue: 100,
    proposedByUserId: options.proposalTeamOwnerId ?? "user-seller",
    proposedAt: "2026-03-25T16:00:00.000Z",
    settled: false,
  };
  let claimCount = 0;

  const tx = {
    team: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === "team-seller") {
          return {
            id: "team-seller",
            leagueId: "league-1",
            ownerId: options.currentSellerOwnerId ?? "user-seller",
            draftBudgetRemaining: 1000,
          };
        }

        if (where.id === "team-buyer") {
          return {
            id: "team-buyer",
            leagueId: "league-1",
            ownerId: options.currentBuyerOwnerId ?? "user-buyer",
            draftBudgetRemaining: 800,
          };
        }

        return null;
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    asset: {
      findUnique: vi.fn().mockResolvedValue({
        id: "asset-1",
        symbol: "AAPL",
      }),
    },
    holding: {
      findUnique: vi.fn(async ({ where }: { where: { teamId_assetId: { teamId: string } } }) => {
        if (where.teamId_assetId.teamId === "team-seller") {
          return {
            id: "holding-seller",
            quantity: 5,
            averageCost: 100,
          };
        }

        if (where.teamId_assetId.teamId === "team-buyer") {
          return {
            id: "holding-buyer",
            quantity: 1,
            averageCost: 90,
          };
        }

        return null;
      }),
      update: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    },
    transaction: {
      findUnique: vi.fn(async () => ({
        id: "txn-1",
        type: "TRADE",
        status: proposalStatus,
        details: proposalDetails,
        processedAt: proposalStatus === "PENDING" ? null : new Date("2026-03-25T16:05:00.000Z"),
        teamId: "team-seller",
        counterpartyTeamId: "team-buyer",
        assetId: "asset-1",
        leagueId: "league-1",
        team: {
          id: "team-seller",
          ownerId: options.proposalTeamOwnerId ?? "user-seller",
        },
        counterpartyTeam: {
          id: "team-buyer",
          ownerId: options.currentBuyerOwnerId ?? "user-buyer",
        },
        asset: {
          id: "asset-1",
          symbol: "AAPL",
        },
        league: {
          id: "league-1",
        },
      })),
      updateMany: vi.fn(async ({ data }: { data: { status: typeof proposalStatus; details: typeof proposalDetails } }) => {
        if (proposalStatus !== "PENDING") {
          return { count: 0 };
        }

        claimCount += 1;
        proposalStatus = data.status;
        proposalDetails = data.details;

        if (claimCount === 1 && options.firstClaimDelayMs) {
          await new Promise((resolve) => setTimeout(resolve, options.firstClaimDelayMs));
        }

        return { count: 1 };
      }),
      update: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
    },
    ledgerEntry: {
      createMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  };

  runSerializableTransaction.mockImplementation(async (callback: (value: typeof tx) => Promise<unknown>) => callback(tx));

  return {
    tx,
    getProposalStatus: () => proposalStatus,
  };
}

describe("trade proposal workflow", () => {
  it("settles accepted proposals atomically and records ledger entries", async () => {
    const { tx, getProposalStatus } = buildProposalHarness();

    const { acceptTradeProposal } = await import("@/lib/db/transactions");
    const transaction = await acceptTradeProposal({
      transactionId: "txn-1",
      actorUserId: "user-buyer",
    });

    expect(transaction.id).toBe("txn-1");
    expect(getProposalStatus()).toBe("COMPLETED");
    expect(tx.team.update).toHaveBeenCalledTimes(2);
    expect(tx.ledgerEntry.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          entryType: "TRADE_SELL",
          sourceType: "TRANSACTION",
          sourceId: "txn-1",
          leagueId: "league-1",
          teamId: "team-seller",
          counterpartyTeamId: "team-buyer",
          assetId: "asset-1",
          quantity: -2,
          price: 50,
          cashDelta: 100,
        }),
        expect.objectContaining({
          entryType: "TRADE_BUY",
          sourceType: "TRANSACTION",
          sourceId: "txn-1",
          leagueId: "league-1",
          teamId: "team-buyer",
          counterpartyTeamId: "team-seller",
          assetId: "asset-1",
          quantity: 2,
          price: 50,
          cashDelta: -100,
        }),
      ],
      skipDuplicates: true,
    });
  });

  it("rejects proposals without mutating holdings, budgets, or ledger rows", async () => {
    const { tx, getProposalStatus } = buildProposalHarness();

    const { rejectTradeProposal } = await import("@/lib/db/transactions");
    const transaction = await rejectTradeProposal({
      transactionId: "txn-1",
      actorUserId: "user-buyer",
    });

    expect(transaction.status).toBe("REJECTED");
    expect(getProposalStatus()).toBe("REJECTED");
    expect(tx.holding.update).not.toHaveBeenCalled();
    expect(tx.team.update).not.toHaveBeenCalled();
    expect(tx.ledgerEntry.createMany).not.toHaveBeenCalled();
  });

  it("cancels proposals without mutating holdings, budgets, or ledger rows", async () => {
    const { tx, getProposalStatus } = buildProposalHarness();

    const { cancelTradeProposal } = await import("@/lib/db/transactions");
    const transaction = await cancelTradeProposal({
      transactionId: "txn-1",
      actorUserId: "user-seller",
    });

    expect(transaction.status).toBe("CANCELLED");
    expect(getProposalStatus()).toBe("CANCELLED");
    expect(tx.holding.update).not.toHaveBeenCalled();
    expect(tx.team.update).not.toHaveBeenCalled();
    expect(tx.ledgerEntry.createMany).not.toHaveBeenCalled();
  });

  it("fails acceptance when seller ownership changed after proposal creation", async () => {
    const { tx } = buildProposalHarness({
      proposalTeamOwnerId: "user-seller",
      currentSellerOwnerId: "user-new-seller",
    });

    const { acceptTradeProposal } = await import("@/lib/db/transactions");

    await expect(
      acceptTradeProposal({
        transactionId: "txn-1",
        actorUserId: "user-buyer",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "trade_proposal_stale",
      details: expect.objectContaining({
        reason: "seller_owner_changed",
      }),
    });

    expect(tx.team.update).not.toHaveBeenCalled();
    expect(tx.ledgerEntry.createMany).not.toHaveBeenCalled();
  });

  it("prevents concurrent acceptance from settling the same proposal twice", async () => {
    const { tx } = buildProposalHarness({
      firstClaimDelayMs: 10,
    });

    const { acceptTradeProposal } = await import("@/lib/db/transactions");
    const results = await Promise.allSettled([
      acceptTradeProposal({
        transactionId: "txn-1",
        actorUserId: "user-buyer",
      }),
      acceptTradeProposal({
        transactionId: "txn-1",
        actorUserId: "user-buyer",
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected") as Array<PromiseRejectedResult>;

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({
      status: 409,
      code: "trade_not_pending",
    });
    expect(tx.ledgerEntry.createMany).toHaveBeenCalledTimes(1);
    expect(tx.team.update).toHaveBeenCalledTimes(2);
  });
});
