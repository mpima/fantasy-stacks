import { describe, expect, it } from "vitest";
import { planBudgetRepairs } from "@/lib/budget-repair-planner";

describe("budget repair planner", () => {
  it("classifies complete budget history as fully reconstructable", () => {
    const [plan] = planBudgetRepairs({
      startingBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 900,
        },
      ],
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
    });

    expect(plan).toEqual(
      expect.objectContaining({
        teamId: "team-1",
        reconstructionState: "FULLY_RECONSTRUCTABLE",
        classification: "SAFE_TO_REPAIR",
        currentBudget: 900,
        expectedBudget: 900,
        delta: 0,
        repairNeeded: false,
        expectedBudgetAuthoritative: true,
        missingLedgerEventCount: 0,
        unknownCashEventCount: 0,
      })
    );
  });

  it("classifies mixed known and unknown history as partially reconstructable", () => {
    const [plan] = planBudgetRepairs({
      startingBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 780,
        },
      ],
      draftPicks: [
        {
          id: "pick-1",
          teamId: "team-1",
          assetId: "asset-1",
        },
      ],
      transactions: [
        {
          id: "trade-1",
          type: "TRADE",
          status: "COMPLETED",
          teamId: "team-2",
          counterpartyTeamId: "team-1",
          assetId: "asset-1",
          details: {
            quantity: 1,
            price: 80,
          },
        },
      ],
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
        {
          teamId: "team-1",
          sourceType: "TRANSACTION",
          sourceId: "trade-1",
          cashDelta: -80,
          metadata: null,
        },
      ],
    });

    expect(plan).toEqual(
      expect.objectContaining({
        teamId: "team-1",
        reconstructionState: "PARTIALLY_RECONSTRUCTABLE",
        classification: "REQUIRES_MANUAL_INTERVENTION",
        expectedBudget: 920,
        currentBudget: 780,
        delta: -140,
        repairNeeded: true,
        expectedBudgetAuthoritative: false,
        knownCashEventCount: 1,
        unknownCashEventCount: 1,
        missingLedgerEventCount: 0,
      })
    );
    expect(plan.missingData).toEqual(
      expect.arrayContaining([
        "Legacy draft acquisitions are missing price/cash data in the ledger.",
      ])
    );
  });

  it("classifies complete mismatch as safe to repair in the future", () => {
    const [plan] = planBudgetRepairs({
      startingBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 850,
        },
      ],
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
    });

    expect(plan).toEqual(
      expect.objectContaining({
        reconstructionState: "FULLY_RECONSTRUCTABLE",
        classification: "SAFE_TO_REPAIR",
        currentBudget: 850,
        expectedBudget: 900,
        delta: -50,
        repairNeeded: true,
        expectedBudgetAuthoritative: true,
      })
    );
    expect(plan.guidance).toEqual(
      expect.arrayContaining([
        "Budget history is complete. A future automated repair could safely use the reconstructed budget after operator review.",
      ])
    );
  });
});
