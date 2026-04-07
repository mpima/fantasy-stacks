import { reconstructBudgetFromLedger } from "@/lib/ledger-reconciliation";

const BUDGET_TOLERANCE = 0.0001;

export type BudgetReconstructionState =
  | "FULLY_RECONSTRUCTABLE"
  | "PARTIALLY_RECONSTRUCTABLE"
  | "NOT_RECONSTRUCTABLE";

export type BudgetRepairClassification =
  | "SAFE_TO_REPAIR"
  | "REQUIRES_MANUAL_INTERVENTION"
  | "BLOCKED_DUE_TO_INCOMPLETE_HISTORY";

export type BudgetRepairPlan = {
  teamId: string;
  reconstructionState: BudgetReconstructionState;
  classification: BudgetRepairClassification;
  currentBudget: number;
  expectedBudget: number;
  delta: number;
  repairNeeded: boolean;
  expectedBudgetAuthoritative: boolean;
  knownCashEventCount: number;
  missingLedgerEventCount: number;
  unknownCashEventCount: number;
  sourceBreakdown: {
    draft: {
      knownCashEventCount: number;
      unknownCashEventCount: number;
      missingLedgerEventCount: number;
      netCashDelta: number;
    };
    trade: {
      knownCashEventCount: number;
      unknownCashEventCount: number;
      missingLedgerEventCount: number;
      netCashDelta: number;
    };
  };
  missingData: string[];
  guidance: string[];
};

export function isBudgetRepairPlanExecutable(plan: BudgetRepairPlan) {
  return (
    plan.reconstructionState === "FULLY_RECONSTRUCTABLE" &&
    plan.classification === "SAFE_TO_REPAIR" &&
    plan.expectedBudgetAuthoritative === true &&
    plan.unknownCashEventCount === 0 &&
    plan.missingLedgerEventCount === 0
  );
}

type BudgetRepairPlannerInput = {
  startingBudget: number;
  teams: Array<{
    id: string;
    draftBudgetRemaining: number;
  }>;
  draftPicks?: Array<{
    id?: string;
    teamId: string;
    assetId: string | null;
  }>;
  transactions?: Array<{
    id: string;
    type: string;
    status: string;
    teamId: string;
    counterpartyTeamId: string | null;
    assetId: string | null;
    details: unknown;
  }>;
  ledgerEntries?: Array<{
    teamId: string;
    sourceType?: "DRAFT_PICK" | "TRANSACTION";
    sourceId?: string;
    cashDelta?: number | null;
    metadata?: unknown;
  }>;
};

function budgetsMatch(left: number, right: number) {
  return Math.abs(left - right) <= BUDGET_TOLERANCE;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLedgerCashHistoryIncomplete(entry: NonNullable<BudgetRepairPlannerInput["ledgerEntries"]>[number]) {
  if (entry.cashDelta === null || entry.cashDelta === undefined) {
    return true;
  }

  if (!isRecord(entry.metadata)) {
    return false;
  }

  return entry.metadata.backfilled === true && entry.metadata.priceUnavailable === true;
}

function toLedgerSourceKey(
  sourceType: "DRAFT_PICK" | "TRANSACTION",
  sourceId: string,
  teamId: string
) {
  return `${sourceType}:${sourceId}:${teamId}`;
}

function parseTradeQuantity(details: unknown) {
  if (!isRecord(details)) {
    return null;
  }

  const quantity = details.quantity;
  return typeof quantity === "number" && Number.isFinite(quantity) ? quantity : null;
}

function createSourceSummary() {
  return {
    knownCashEventCount: 0,
    unknownCashEventCount: 0,
    missingLedgerEventCount: 0,
    netCashDelta: 0,
  };
}

function createAccumulator(currentBudget: number) {
  return {
    currentBudget,
    draft: createSourceSummary(),
    trade: createSourceSummary(),
  };
}

function pushGuidance(target: string[], value: string) {
  if (!target.includes(value)) {
    target.push(value);
  }
}

export function planBudgetRepairs(input: BudgetRepairPlannerInput): BudgetRepairPlan[] {
  const accumulators = new Map(
    input.teams.map((team) => [team.id, createAccumulator(team.draftBudgetRemaining)])
  );
  const ledgerSourceKeys = new Set<string>();

  for (const ledgerEntry of input.ledgerEntries ?? []) {
    const accumulator = accumulators.get(ledgerEntry.teamId);
    if (!accumulator || !ledgerEntry.sourceType || !ledgerEntry.sourceId) {
      continue;
    }

    ledgerSourceKeys.add(toLedgerSourceKey(ledgerEntry.sourceType, ledgerEntry.sourceId, ledgerEntry.teamId));
    const sourceSummary = ledgerEntry.sourceType === "DRAFT_PICK" ? accumulator.draft : accumulator.trade;
    const cashDelta = typeof ledgerEntry.cashDelta === "number" && Number.isFinite(ledgerEntry.cashDelta)
      ? ledgerEntry.cashDelta
      : null;

    if (cashDelta === null || isLedgerCashHistoryIncomplete(ledgerEntry)) {
      sourceSummary.unknownCashEventCount += 1;
      continue;
    }

    sourceSummary.knownCashEventCount += 1;
    sourceSummary.netCashDelta += cashDelta;
  }

  for (const draftPick of input.draftPicks ?? []) {
    if (!draftPick.id || !draftPick.assetId) {
      continue;
    }

    const accumulator = accumulators.get(draftPick.teamId);
    if (!accumulator) {
      continue;
    }

    if (!ledgerSourceKeys.has(toLedgerSourceKey("DRAFT_PICK", draftPick.id, draftPick.teamId))) {
      accumulator.draft.missingLedgerEventCount += 1;
    }
  }

  for (const transaction of input.transactions ?? []) {
    if (transaction.type !== "TRADE" || transaction.status !== "COMPLETED") {
      continue;
    }

    const quantity = parseTradeQuantity(transaction.details);
    if (!transaction.assetId || !transaction.counterpartyTeamId || quantity === null || quantity <= 0) {
      continue;
    }

    const sellerAccumulator = accumulators.get(transaction.teamId);
    if (
      sellerAccumulator &&
      !ledgerSourceKeys.has(toLedgerSourceKey("TRANSACTION", transaction.id, transaction.teamId))
    ) {
      sellerAccumulator.trade.missingLedgerEventCount += 1;
    }

    const buyerAccumulator = accumulators.get(transaction.counterpartyTeamId);
    if (
      buyerAccumulator &&
      !ledgerSourceKeys.has(
        toLedgerSourceKey("TRANSACTION", transaction.id, transaction.counterpartyTeamId)
      )
    ) {
      buyerAccumulator.trade.missingLedgerEventCount += 1;
    }
  }

  return input.teams.map((team) => {
    const accumulator = accumulators.get(team.id) ?? createAccumulator(team.draftBudgetRemaining);
    const reconstructedBudget = reconstructBudgetFromLedger({
      startingBudget: input.startingBudget,
      ledgerEntries: (input.ledgerEntries ?? [])
        .filter(
          (entry) =>
            entry.teamId === team.id &&
            typeof entry.cashDelta === "number" &&
            Number.isFinite(entry.cashDelta) &&
            !isLedgerCashHistoryIncomplete(entry)
        )
        .map((entry) => ({ cashDelta: entry.cashDelta ?? null })),
    }).reconstructedBudget;

    const knownCashEventCount =
      accumulator.draft.knownCashEventCount + accumulator.trade.knownCashEventCount;
    const unknownCashEventCount =
      accumulator.draft.unknownCashEventCount + accumulator.trade.unknownCashEventCount;
    const missingLedgerEventCount =
      accumulator.draft.missingLedgerEventCount + accumulator.trade.missingLedgerEventCount;
    const incompleteEventCount = unknownCashEventCount + missingLedgerEventCount;

    let reconstructionState: BudgetReconstructionState;
    if (incompleteEventCount === 0) {
      reconstructionState = "FULLY_RECONSTRUCTABLE";
    } else if (knownCashEventCount > 0) {
      reconstructionState = "PARTIALLY_RECONSTRUCTABLE";
    } else {
      reconstructionState = "NOT_RECONSTRUCTABLE";
    }

    const classification: BudgetRepairClassification =
      reconstructionState === "FULLY_RECONSTRUCTABLE"
        ? "SAFE_TO_REPAIR"
        : reconstructionState === "PARTIALLY_RECONSTRUCTABLE"
          ? "REQUIRES_MANUAL_INTERVENTION"
          : "BLOCKED_DUE_TO_INCOMPLETE_HISTORY";

    const delta = team.draftBudgetRemaining - reconstructedBudget;
    const repairNeeded = !budgetsMatch(team.draftBudgetRemaining, reconstructedBudget);
    const missingData: string[] = [];
    const guidance: string[] = [];

    if (accumulator.draft.unknownCashEventCount > 0) {
      pushGuidance(
        missingData,
        "Legacy draft acquisitions are missing price/cash data in the ledger."
      );
    }
    if (accumulator.draft.missingLedgerEventCount > 0) {
      pushGuidance(
        missingData,
        "One or more draft acquisitions are missing ledger rows."
      );
    }
    if (accumulator.trade.unknownCashEventCount > 0) {
      pushGuidance(
        missingData,
        "One or more trade ledger rows are missing cash data."
      );
    }
    if (accumulator.trade.missingLedgerEventCount > 0) {
      pushGuidance(
        missingData,
        "One or more completed trades are missing ledger rows for this team."
      );
    }

    if (classification === "SAFE_TO_REPAIR") {
      if (repairNeeded) {
        pushGuidance(
          guidance,
          "Budget history is complete. A future automated repair could safely use the reconstructed budget after operator review."
        );
      } else {
        pushGuidance(guidance, "Budget matches complete ledger history.");
      }
    } else if (classification === "REQUIRES_MANUAL_INTERVENTION") {
      pushGuidance(
        guidance,
        "Budget history is only partially reconstructable. Review missing draft/trade ledger data before considering any balance correction."
      );
    } else {
      pushGuidance(
        guidance,
        "Budget history is not reconstructable from current ledger data. Do not mutate the stored budget automatically."
      );
    }

    if (accumulator.draft.missingLedgerEventCount > 0 || accumulator.trade.missingLedgerEventCount > 0) {
      pushGuidance(
        guidance,
        "Backfill or regenerate missing ledger rows before treating the reconstructed budget as authoritative."
      );
    }
    if (accumulator.draft.unknownCashEventCount > 0) {
      pushGuidance(
        guidance,
        "Legacy draft picks need historical price/cash data before budget repair can be automated."
      );
    }

    return {
      teamId: team.id,
      reconstructionState,
      classification,
      currentBudget: team.draftBudgetRemaining,
      expectedBudget: reconstructedBudget,
      delta,
      repairNeeded,
      expectedBudgetAuthoritative: reconstructionState === "FULLY_RECONSTRUCTABLE",
      knownCashEventCount,
      missingLedgerEventCount,
      unknownCashEventCount,
      sourceBreakdown: {
        draft: accumulator.draft,
        trade: accumulator.trade,
      },
      missingData,
      guidance,
    };
  });
}
