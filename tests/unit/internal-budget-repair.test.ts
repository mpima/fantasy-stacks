import { afterEach, describe, expect, it, vi } from "vitest";

type RepairState = {
  league: {
    id: string;
    draftBudget: number;
  } | null;
  team: {
    id: string;
    leagueId: string;
    draftBudgetRemaining: number;
  } | null;
  draftPicks: Array<{
    id: string;
    teamId: string;
    assetId: string | null;
  }>;
  transactions: Array<{
    id: string;
    type: "TRADE";
    status: "COMPLETED";
    teamId: string;
    counterpartyTeamId: string | null;
    assetId: string | null;
    details: unknown;
  }>;
  ledgerEntries: Array<{
    teamId: string;
    sourceType: "DRAFT_PICK" | "TRANSACTION";
    sourceId: string;
    cashDelta: number | null;
    metadata: Record<string, unknown> | null;
  }>;
};

const {
  txLeagueFindUnique,
  txTeamFindFirst,
  txTeamUpdate,
  txDraftPickFindMany,
  txTransactionFindMany,
  txLedgerEntryFindMany,
  runSerializableTransaction,
  setRepairState,
  readRepairState,
} = vi.hoisted(() => {
  let state: RepairState;

  function clone<T>(value: T): T {
    return structuredClone(value);
  }

  const hoistedTxLeagueFindUnique = vi.fn(async () => clone(state.league));
  const hoistedTxTeamFindFirst = vi.fn(async () => clone(state.team));
  const hoistedTxTeamUpdate = vi.fn(
    async ({ data }: { where: { id: string }; data: { draftBudgetRemaining: number } }) => {
      if (!state.team) {
        throw new Error("team missing");
      }

      state.team.draftBudgetRemaining = data.draftBudgetRemaining;
      return clone(state.team);
    }
  );
  const hoistedTxDraftPickFindMany = vi.fn(async () => clone(state.draftPicks));
  const hoistedTxTransactionFindMany = vi.fn(async () => clone(state.transactions));
  const hoistedTxLedgerEntryFindMany = vi.fn(async () => clone(state.ledgerEntries));

  const hoistedRunSerializableTransaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        league: {
          findUnique: hoistedTxLeagueFindUnique,
        },
        team: {
          findFirst: hoistedTxTeamFindFirst,
          update: hoistedTxTeamUpdate,
        },
        draftPick: {
          findMany: hoistedTxDraftPickFindMany,
        },
        transaction: {
          findMany: hoistedTxTransactionFindMany,
        },
        ledgerEntry: {
          findMany: hoistedTxLedgerEntryFindMany,
        },
      })
  );

  return {
    txLeagueFindUnique: hoistedTxLeagueFindUnique,
    txTeamFindFirst: hoistedTxTeamFindFirst,
    txTeamUpdate: hoistedTxTeamUpdate,
    txDraftPickFindMany: hoistedTxDraftPickFindMany,
    txTransactionFindMany: hoistedTxTransactionFindMany,
    txLedgerEntryFindMany: hoistedTxLedgerEntryFindMany,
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
    league: {
      id: "league-1",
      draftBudget: 1000,
    },
    team: {
      id: "team-1",
      leagueId: "league-1",
      draftBudgetRemaining: 850,
    },
    draftPicks: [
      {
        id: "pick-1",
        teamId: "team-1",
        assetId: "asset-1",
      },
    ],
    transactions: [],
    ledgerEntries: [
      {
        teamId: "team-1",
        sourceType: "DRAFT_PICK",
        sourceId: "pick-1",
        cashDelta: -100,
        metadata: null,
      },
    ],
    ...overrides,
  };
}

describe("resyncBudgetFromLedger", () => {
  it("successfully repairs a fully reconstructable budget", async () => {
    setRepairState(buildState());

    const { resyncBudgetFromLedger } = await import("@/lib/internal-repairs/budgets");
    const preview = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });

    expect(preview.dryRun).toBe(true);
    expect(preview.eligible).toBe(true);
    expect(preview.changed).toBe(true);
    expect(preview.reconstructionState).toBe("FULLY_RECONSTRUCTABLE");
    expect(preview.expectedBudgetAuthoritative).toBe(true);
    expect(preview.correlationId).toBe("manual-budget-team-1");
    expect(preview.diagnosticCode).toBe("manual_budget_repair");
    expect(preview.diffSummary).toEqual({
      createCount: 0,
      updateCount: 1,
      deleteCount: 0,
      noopCount: 0,
    });
    expect(preview.currentBudget).toBe(850);
    expect(preview.expectedBudget).toBe(900);
    expect(preview.delta).toBe(-50);
    expect(readRepairState().team?.draftBudgetRemaining).toBe(850);

    const applied = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: false,
      previewHash: preview.previewHash,
    });

    expect(applied.dryRun).toBe(false);
    expect(applied.changed).toBe(true);
    expect(applied.correlationId).toBe("manual-budget-team-1");
    expect(txTeamUpdate).toHaveBeenCalledTimes(1);
    expect(readRepairState().team?.draftBudgetRemaining).toBe(900);
  });

  it("hard-refuses partially reconstructable budget history", async () => {
    setRepairState(
      buildState({
        ledgerEntries: [
          {
            teamId: "team-1",
            sourceType: "DRAFT_PICK",
            sourceId: "pick-1",
            cashDelta: null,
            metadata: {
              backfilled: true,
              priceUnavailable: true,
            },
          },
        ],
      })
    );

    const { resyncBudgetFromLedger } = await import("@/lib/internal-repairs/budgets");

    await expect(
      resyncBudgetFromLedger({
        leagueId: "league-1",
        teamId: "team-1",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "budget_repair_ineligible",
    });

    expect(txTeamUpdate).not.toHaveBeenCalled();
  });

  it("refuses stale preview hashes", async () => {
    setRepairState(buildState());

    const { resyncBudgetFromLedger } = await import("@/lib/internal-repairs/budgets");
    const preview = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });

    setRepairState(
      buildState({
        team: {
          id: "team-1",
          leagueId: "league-1",
          draftBudgetRemaining: 840,
        },
      })
    );

    await expect(
      resyncBudgetFromLedger({
        leagueId: "league-1",
        teamId: "team-1",
        dryRun: false,
        previewHash: preview.previewHash,
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "stale_repair_preview",
    });

    expect(txTeamUpdate).not.toHaveBeenCalled();
  });

  it("is idempotent when repeated after the budget already matches", async () => {
    setRepairState(buildState());

    const { resyncBudgetFromLedger } = await import("@/lib/internal-repairs/budgets");
    const firstPreview = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });
    await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: false,
      previewHash: firstPreview.previewHash,
    });

    vi.clearAllMocks();

    const secondPreview = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
    });
    const secondApply = await resyncBudgetFromLedger({
      leagueId: "league-1",
      teamId: "team-1",
      dryRun: false,
      previewHash: secondPreview.previewHash,
    });

    expect(secondPreview.changed).toBe(false);
    expect(secondApply.changed).toBe(false);
    expect(secondPreview.diffSummary).toEqual({
      createCount: 0,
      updateCount: 0,
      deleteCount: 0,
      noopCount: 1,
    });
    expect(txTeamUpdate).not.toHaveBeenCalled();
    expect(readRepairState().team?.draftBudgetRemaining).toBe(900);
  });
});
