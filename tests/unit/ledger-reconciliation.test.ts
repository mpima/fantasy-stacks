import { describe, expect, it } from "vitest";
import {
  reconcileHoldingsAgainstLedger,
  reconstructBudgetFromLedger,
} from "@/lib/ledger-reconciliation";

describe("ledger reconciliation", () => {
  it("matches holdings against signed ledger quantities", () => {
    const issues = reconcileHoldingsAgainstLedger({
      teams: [
        {
          id: "team-1",
          holdings: [
            {
              assetId: "asset-1",
              quantity: 2,
            },
          ],
        },
      ],
      ledgerEntries: [
        {
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
        },
        {
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
        },
      ],
    });

    expect(issues).toEqual([]);
  });

  it("reports mismatches and incomplete budget reconstruction when historical cash data is missing", () => {
    const issues = reconcileHoldingsAgainstLedger({
      teams: [
        {
          id: "team-1",
          holdings: [
            {
              assetId: "asset-1",
              quantity: 2,
            },
          ],
        },
      ],
      ledgerEntries: [
        {
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
        },
      ],
    });

    expect(issues).toEqual([
      expect.objectContaining({
        code: "ledger_quantity_mismatch",
        teamId: "team-1",
        assetId: "asset-1",
        expectedQuantity: 1,
        actualQuantity: 2,
      }),
    ]);

    expect(
      reconstructBudgetFromLedger({
        startingBudget: 1000,
        ledgerEntries: [
          { cashDelta: -100 },
          { cashDelta: null },
        ],
      })
    ).toEqual({
      reconstructedBudget: 900,
      unknownCashEventCount: 1,
      isComplete: false,
    });
  });
});
