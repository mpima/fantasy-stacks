const QUANTITY_TOLERANCE = 0.000001;

export type LedgerReconciliationIssueCode =
  | "ledger_orphan_holding"
  | "ledger_missing_holding"
  | "ledger_quantity_mismatch"
  | "ledger_negative_expected_holding";

export type LedgerReconciliationIssue = {
  code: LedgerReconciliationIssueCode;
  teamId: string;
  assetId: string;
  actualQuantity: number;
  expectedQuantity: number;
};

type LedgerReconciliationInput = {
  teams: Array<{
    id: string;
    holdings: Array<{
      assetId: string;
      quantity: number;
    }>;
  }>;
  ledgerEntries: Array<{
    teamId: string;
    assetId: string | null;
    quantity: number;
  }>;
};

export type BudgetReconstructionSummary = {
  reconstructedBudget: number;
  unknownCashEventCount: number;
  isComplete: boolean;
};

export type ReconstructedHolding = {
  assetId: string;
  quantity: number;
  averageCost: number;
  lastPrice: number | null;
  lastOccurredAt: Date | null;
  isComplete: boolean;
};

export type HoldingsReconstructionSummary = {
  holdings: ReconstructedHolding[];
  incompleteAssetIds: string[];
  negativeAssetIds: string[];
};

type BudgetReconstructionInput = {
  startingBudget: number;
  ledgerEntries: Array<{
    cashDelta: number | null;
  }>;
};

type HoldingsReconstructionInput = {
  ledgerEntries: Array<{
    assetId: string | null;
    quantity: number;
    price?: number | null;
    occurredAt?: Date | null;
  }>;
};

function toTeamAssetKey(teamId: string, assetId: string) {
  return `${teamId}:${assetId}`;
}

function quantitiesMatch(left: number, right: number) {
  return Math.abs(left - right) <= QUANTITY_TOLERANCE;
}

export function reconcileHoldingsAgainstLedger(
  input: LedgerReconciliationInput
): LedgerReconciliationIssue[] {
  const issues: LedgerReconciliationIssue[] = [];
  const expectedQuantities = new Map<string, number>();
  const actualQuantities = new Map<string, number>();

  for (const ledgerEntry of input.ledgerEntries) {
    if (!ledgerEntry.assetId) {
      continue;
    }

    const key = toTeamAssetKey(ledgerEntry.teamId, ledgerEntry.assetId);
    expectedQuantities.set(key, (expectedQuantities.get(key) ?? 0) + ledgerEntry.quantity);
  }

  for (const team of input.teams) {
    for (const holding of team.holdings) {
      actualQuantities.set(toTeamAssetKey(team.id, holding.assetId), holding.quantity);
    }
  }

  const keys = new Set([...expectedQuantities.keys(), ...actualQuantities.keys()]);
  for (const key of keys) {
    const [teamId, assetId] = key.split(":");
    const expectedQuantity = expectedQuantities.get(key) ?? 0;
    const actualQuantity = actualQuantities.get(key);

    if (expectedQuantity < -QUANTITY_TOLERANCE) {
      issues.push({
        code: "ledger_negative_expected_holding",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity: actualQuantity ?? 0,
      });
    }

    if (actualQuantity === undefined) {
      if (expectedQuantity > QUANTITY_TOLERANCE) {
        issues.push({
          code: "ledger_missing_holding",
          teamId,
          assetId,
          expectedQuantity,
          actualQuantity: 0,
        });
      }
      continue;
    }

    if (expectedQuantity <= QUANTITY_TOLERANCE && actualQuantity > QUANTITY_TOLERANCE) {
      issues.push({
        code: "ledger_orphan_holding",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity,
      });
      continue;
    }

    if (expectedQuantity > QUANTITY_TOLERANCE && !quantitiesMatch(actualQuantity, expectedQuantity)) {
      issues.push({
        code: "ledger_quantity_mismatch",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity,
      });
    }
  }

  return issues;
}

export function reconstructBudgetFromLedger(
  input: BudgetReconstructionInput
): BudgetReconstructionSummary {
  let reconstructedBudget = input.startingBudget;
  let unknownCashEventCount = 0;

  for (const ledgerEntry of input.ledgerEntries) {
    if (ledgerEntry.cashDelta === null) {
      unknownCashEventCount += 1;
      continue;
    }

    reconstructedBudget += ledgerEntry.cashDelta;
  }

  return {
    reconstructedBudget,
    unknownCashEventCount,
    isComplete: unknownCashEventCount === 0,
  };
}

export function reconstructHoldingsFromLedger(
  input: HoldingsReconstructionInput
): HoldingsReconstructionSummary {
  const states = new Map<
    string,
    {
      quantity: number;
      averageCost: number;
      lastPrice: number | null;
      lastOccurredAt: Date | null;
      isComplete: boolean;
    }
  >();
  const negativeAssetIds = new Set<string>();

  const orderedEntries = [...input.ledgerEntries].sort((left, right) => {
    const leftTime = left.occurredAt?.getTime() ?? 0;
    const rightTime = right.occurredAt?.getTime() ?? 0;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }

    return (left.assetId ?? "").localeCompare(right.assetId ?? "");
  });

  for (const entry of orderedEntries) {
    if (!entry.assetId || !Number.isFinite(entry.quantity) || entry.quantity === 0) {
      continue;
    }

    const state =
      states.get(entry.assetId) ?? {
        quantity: 0,
        averageCost: 0,
        lastPrice: null,
        lastOccurredAt: null,
        isComplete: true,
      };
    const price = typeof entry.price === "number" && Number.isFinite(entry.price) ? entry.price : null;
    if (price === null) {
      state.isComplete = false;
    } else {
      state.lastPrice = price;
      if (!state.lastOccurredAt || (entry.occurredAt?.getTime() ?? 0) >= state.lastOccurredAt.getTime()) {
        state.lastOccurredAt = entry.occurredAt ?? state.lastOccurredAt;
      }
    }

    if (entry.quantity > 0) {
      const nextQuantity = state.quantity + entry.quantity;
      if (price !== null) {
        state.averageCost =
          nextQuantity <= 0
            ? 0
            : (state.averageCost * state.quantity + price * entry.quantity) / nextQuantity;
      }
      state.quantity = nextQuantity;
      states.set(entry.assetId, state);
      continue;
    }

    const nextQuantity = state.quantity + entry.quantity;
    if (nextQuantity < -QUANTITY_TOLERANCE) {
      negativeAssetIds.add(entry.assetId);
      state.quantity = nextQuantity;
      states.set(entry.assetId, state);
      continue;
    }

    if (nextQuantity <= QUANTITY_TOLERANCE) {
      state.quantity = 0;
      state.averageCost = 0;
      states.set(entry.assetId, state);
      continue;
    }

    state.quantity = nextQuantity;
    states.set(entry.assetId, state);
  }

  const holdings = [...states.entries()]
    .filter(([, state]) => state.quantity > QUANTITY_TOLERANCE)
    .map(([assetId, state]) => ({
      assetId,
      quantity: state.quantity,
      averageCost: state.averageCost,
      lastPrice: state.lastPrice,
      lastOccurredAt: state.lastOccurredAt,
      isComplete: state.isComplete,
    }))
    .sort((left, right) => left.assetId.localeCompare(right.assetId));

  return {
    holdings,
    incompleteAssetIds: holdings
      .filter((holding) => !holding.isComplete)
      .map((holding) => holding.assetId),
    negativeAssetIds: [...negativeAssetIds].sort(),
  };
}
