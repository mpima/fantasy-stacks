import { afterEach, describe, expect, it, vi } from "vitest";

type HoldingRow = {
  id: string;
  assetId: string;
  quantity: number;
  averageCost: number;
  lastPrice: number | null;
  lastUpdated: Date | null;
  version: number;
};

type RepairState = {
  team: {
    id: string;
    leagueId: string;
    holdings: HoldingRow[];
  } | null;
  ledgerEntries: Array<{
    entryType: "DRAFT_ACQUISITION" | "TRADE_BUY" | "TRADE_SELL";
    assetId: string | null;
    quantity: number;
    price: number | null;
    cashDelta: number | null;
    occurredAt: Date;
    sourceType: "DRAFT_PICK" | "TRANSACTION";
    sourceId: string;
    counterpartyTeamId: string | null;
  }>;
  draftPicks: Array<{
    id: string;
    leagueId: string;
    teamId: string;
    assetId: string | null;
  }>;
  transactions: Array<{
    id: string;
    leagueId: string;
    type: "TRADE";
    status: "COMPLETED";
    teamId: string;
    counterpartyTeamId: string | null;
    assetId: string | null;
    details: unknown;
  }>;
  assetIds: string[];
};

const {
  txTeamFindFirst,
  txLedgerEntryFindMany,
  txDraftPickFindMany,
  txTransactionFindMany,
  txAssetFindMany,
  txHoldingCreate,
  txHoldingUpdate,
  txHoldingDelete,
  runSerializableTransaction,
  setRepairState,
  readRepairState,
} = vi.hoisted(() => {
  let state: RepairState;

  function clone<T>(value: T): T {
    return structuredClone(value);
  }

  const hoistedTxTeamFindFirst = vi.fn(async ({ where }: { where: { id: string; leagueId: string } }) => {
    if (!state.team || state.team.id !== where.id || state.team.leagueId !== where.leagueId) {
      return null;
    }

    return clone(state.team);
  });

  const hoistedTxLedgerEntryFindMany = vi.fn(async () => clone(state.ledgerEntries));
  const hoistedTxDraftPickFindMany = vi.fn(async () => clone(state.draftPicks));
  const hoistedTxTransactionFindMany = vi.fn(async () => clone(state.transactions));
  const hoistedTxAssetFindMany = vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
    state.assetIds
      .filter((assetId) => where.id.in.includes(assetId))
      .map((assetId) => ({ id: assetId }))
  );

  const hoistedTxHoldingCreate = vi.fn(async ({ data }: { data: Omit<HoldingRow, "id" | "version"> & { teamId: string } }) => {
    if (!state.team) {
      throw new Error("team missing");
    }

    state.team.holdings.push({
      id: `holding-${state.team.holdings.length + 1}`,
      assetId: data.assetId,
      quantity: data.quantity,
      averageCost: data.averageCost,
      lastPrice: data.lastPrice ?? null,
      lastUpdated: data.lastUpdated ?? null,
      version: 1,
    });
  });

  const hoistedTxHoldingUpdate = vi.fn(
    async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<HoldingRow> & { version?: { increment: number } };
    }) => {
      if (!state.team) {
        throw new Error("team missing");
      }

      const holding = state.team.holdings.find((entry) => entry.id === where.id);
      if (!holding) {
        throw new Error("holding missing");
      }

      if (typeof data.quantity === "number") {
        holding.quantity = data.quantity;
      }
      if (typeof data.averageCost === "number") {
        holding.averageCost = data.averageCost;
      }
      if ("lastPrice" in data) {
        holding.lastPrice = data.lastPrice ?? null;
      }
      if ("lastUpdated" in data) {
        holding.lastUpdated = data.lastUpdated ?? null;
      }
      if (data.version && typeof data.version.increment === "number") {
        holding.version += data.version.increment;
      }
    }
  );

  const hoistedTxHoldingDelete = vi.fn(async ({ where }: { where: { id: string } }) => {
    if (!state.team) {
      throw new Error("team missing");
    }

    state.team.holdings = state.team.holdings.filter((entry) => entry.id !== where.id);
  });

  const hoistedRunSerializableTransaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        team: {
          findFirst: hoistedTxTeamFindFirst,
        },
        ledgerEntry: {
          findMany: hoistedTxLedgerEntryFindMany,
        },
        draftPick: {
          findMany: hoistedTxDraftPickFindMany,
        },
        transaction: {
          findMany: hoistedTxTransactionFindMany,
        },
        asset: {
          findMany: hoistedTxAssetFindMany,
        },
        holding: {
          create: hoistedTxHoldingCreate,
          update: hoistedTxHoldingUpdate,
          delete: hoistedTxHoldingDelete,
        },
      })
  );

  return {
    txTeamFindFirst: hoistedTxTeamFindFirst,
    txLedgerEntryFindMany: hoistedTxLedgerEntryFindMany,
    txDraftPickFindMany: hoistedTxDraftPickFindMany,
    txTransactionFindMany: hoistedTxTransactionFindMany,
    txAssetFindMany: hoistedTxAssetFindMany,
    txHoldingCreate: hoistedTxHoldingCreate,
    txHoldingUpdate: hoistedTxHoldingUpdate,
    txHoldingDelete: hoistedTxHoldingDelete,
    runSerializableTransaction: hoistedRunSerializableTransaction,
    setRepairState: (next: RepairState) => {
      state = clone(next);
    },
    readRepairState: () => clone(state),
  };
});

vi.mock("@/lib/db/transaction-retry", () => ({
  runSerializableTransaction,
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

function buildState(overrides?: Partial<RepairState>): RepairState {
  return {
    team: {
      id: "team-1",
      leagueId: "league-1",
      holdings: [
        {
          id: "holding-1",
          assetId: "asset-1",
          quantity: 2,
          averageCost: 150,
          lastPrice: 150,
          lastUpdated: new Date("2026-03-25T10:00:00.000Z"),
          version: 4,
        },
      ],
    },
    ledgerEntries: [
      {
        entryType: "DRAFT_ACQUISITION",
        assetId: "asset-1",
        quantity: 1,
        price: 100,
        cashDelta: -100,
        occurredAt: new Date("2026-03-25T09:00:00.000Z"),
        sourceType: "DRAFT_PICK",
        sourceId: "pick-1",
        counterpartyTeamId: null,
      },
    ],
    draftPicks: [
      {
        id: "pick-1",
        leagueId: "league-1",
        teamId: "team-1",
        assetId: "asset-1",
      },
    ],
    transactions: [],
    assetIds: ["asset-1"],
    ...overrides,
  };
}

describe("resyncHoldingsFromLedger", () => {
  it("successfully dry-runs and applies a complete ledger resync", async () => {
    setRepairState(buildState());

    const { resyncHoldingsFromLedger } = await import("@/lib/internal-repairs/holdings");
    const preview = await resyncHoldingsFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });

    expect(preview.dryRun).toBe(true);
    expect(preview.eligible).toBe(true);
    expect(preview.changed).toBe(true);
    expect(preview.correlationId).toBe("manual-holdings-team-1");
    expect(preview.diagnosticCode).toBe("manual_holdings_repair");
    expect(preview.diffSummary).toEqual({
      createCount: 0,
      updateCount: 1,
      deleteCount: 0,
      noopCount: 0,
    });
    expect(preview.diff).toEqual([
      expect.objectContaining({
        assetId: "asset-1",
        action: "UPDATE",
        fieldsChanged: expect.arrayContaining(["quantity", "averageCost", "lastPrice", "lastUpdated"]),
      }),
    ]);
    expect(readRepairState().team?.holdings[0]).toEqual(
      expect.objectContaining({
        quantity: 2,
        averageCost: 150,
        version: 4,
      })
    );

    const applied = await resyncHoldingsFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: false,
      previewHash: preview.previewHash,
    });

    expect(applied.dryRun).toBe(false);
    expect(applied.changed).toBe(true);
    expect(applied.correlationId).toBe("manual-holdings-team-1");
    expect(txHoldingUpdate).toHaveBeenCalledTimes(1);
    expect(txHoldingCreate).not.toHaveBeenCalled();
    expect(txHoldingDelete).not.toHaveBeenCalled();
    expect(readRepairState().team?.holdings[0]).toEqual(
      expect.objectContaining({
        assetId: "asset-1",
        quantity: 1,
        averageCost: 100,
        lastPrice: 100,
        version: 5,
      })
    );
  });

  it("fails closed when ledger history is incomplete", async () => {
    setRepairState(
      buildState({
        ledgerEntries: [
          {
            entryType: "DRAFT_ACQUISITION",
            assetId: "asset-1",
            quantity: 1,
            price: null,
            cashDelta: null,
            occurredAt: new Date("2026-03-25T09:00:00.000Z"),
            sourceType: "DRAFT_PICK",
            sourceId: "pick-1",
            counterpartyTeamId: null,
          },
        ],
      })
    );

    const { resyncHoldingsFromLedger } = await import("@/lib/internal-repairs/holdings");

    await expect(
      resyncHoldingsFromLedger({
        leagueId: "league-1",
        teamId: "team-1",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "holdings_repair_ineligible",
    });

    expect(txHoldingCreate).not.toHaveBeenCalled();
    expect(txHoldingUpdate).not.toHaveBeenCalled();
    expect(txHoldingDelete).not.toHaveBeenCalled();
  });

  it("is idempotent once holdings already match the ledger", async () => {
    setRepairState(
      buildState({
        team: {
          id: "team-1",
          leagueId: "league-1",
          holdings: [
            {
              id: "holding-1",
              assetId: "asset-1",
              quantity: 1,
              averageCost: 100,
              lastPrice: 100,
              lastUpdated: new Date("2026-03-25T09:00:00.000Z"),
              version: 4,
            },
          ],
        },
      })
    );

    const { resyncHoldingsFromLedger } = await import("@/lib/internal-repairs/holdings");
    const preview = await resyncHoldingsFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });

    expect(preview.changed).toBe(false);
    expect(preview.diffSummary).toEqual({
      createCount: 0,
      updateCount: 0,
      deleteCount: 0,
      noopCount: 1,
    });
    expect(preview.diffSummary).toEqual({
      createCount: 0,
      updateCount: 0,
      deleteCount: 0,
      noopCount: 1,
    });

    vi.clearAllMocks();

    const applied = await resyncHoldingsFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: false,
      previewHash: preview.previewHash,
    });

    expect(applied.changed).toBe(false);
    expect(txHoldingCreate).not.toHaveBeenCalled();
    expect(txHoldingUpdate).not.toHaveBeenCalled();
    expect(txHoldingDelete).not.toHaveBeenCalled();
  });

  it("returns a correct dry-run diff without mutating state", async () => {
    setRepairState(
      buildState({
        team: {
          id: "team-1",
          leagueId: "league-1",
          holdings: [
            {
              id: "holding-1",
              assetId: "asset-1",
              quantity: 2,
              averageCost: 150,
              lastPrice: 150,
              lastUpdated: new Date("2026-03-25T10:00:00.000Z"),
              version: 2,
            },
            {
              id: "holding-2",
              assetId: "asset-2",
              quantity: 3,
              averageCost: 50,
              lastPrice: 55,
              lastUpdated: new Date("2026-03-25T10:00:00.000Z"),
              version: 1,
            },
          ],
        },
        ledgerEntries: [
          {
            entryType: "DRAFT_ACQUISITION",
            assetId: "asset-1",
            quantity: 1,
            price: 100,
            cashDelta: -100,
            occurredAt: new Date("2026-03-25T09:00:00.000Z"),
            sourceType: "DRAFT_PICK",
            sourceId: "pick-1",
            counterpartyTeamId: null,
          },
          {
            entryType: "DRAFT_ACQUISITION",
            assetId: "asset-3",
            quantity: 1,
            price: 80,
            cashDelta: -80,
            occurredAt: new Date("2026-03-25T11:00:00.000Z"),
            sourceType: "DRAFT_PICK",
            sourceId: "pick-2",
            counterpartyTeamId: null,
          },
        ],
        draftPicks: [
          {
            id: "pick-1",
            leagueId: "league-1",
            teamId: "team-1",
            assetId: "asset-1",
          },
          {
            id: "pick-2",
            leagueId: "league-1",
            teamId: "team-1",
            assetId: "asset-3",
          },
        ],
        assetIds: ["asset-1", "asset-3"],
      })
    );

    const { resyncHoldingsFromLedger } = await import("@/lib/internal-repairs/holdings");
    const preview = await resyncHoldingsFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });

    expect(preview.changed).toBe(true);
    expect(preview.diffSummary).toEqual({
      createCount: 1,
      updateCount: 1,
      deleteCount: 1,
      noopCount: 0,
    });
    expect(preview.diff).toEqual([
      expect.objectContaining({ assetId: "asset-1", action: "UPDATE" }),
      expect.objectContaining({ assetId: "asset-2", action: "DELETE" }),
      expect.objectContaining({ assetId: "asset-3", action: "CREATE" }),
    ]);
    expect(readRepairState().team?.holdings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ assetId: "asset-1", quantity: 2 }),
        expect.objectContaining({ assetId: "asset-2", quantity: 3 }),
      ])
    );
    expect(txHoldingCreate).not.toHaveBeenCalled();
    expect(txHoldingUpdate).not.toHaveBeenCalled();
    expect(txHoldingDelete).not.toHaveBeenCalled();
  });
});
