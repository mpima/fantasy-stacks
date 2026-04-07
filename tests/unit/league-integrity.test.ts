import { describe, expect, it } from "vitest";
import { evaluateLeagueIntegrity } from "@/lib/league-integrity";

describe("ledger-backed integrity diagnostics", () => {
  it("emits no ledger diagnostics when holdings match complete ledger history", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 900,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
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
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
      ],
      matchups: [],
    });

    expect(report.primaryIssues).toEqual([]);
    expect(report.ledgerDiagnosticCount).toBe(0);
    expect(report.ledgerDiagnosticsSample).toEqual([]);
  });

  it("emits LEDGER_RECON_MISMATCH when complete ledger history disagrees with holdings", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 800,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
        },
      ],
      draftPicks: [
        {
          id: "pick-1",
          teamId: "team-1",
          assetId: "asset-1",
        },
        {
          id: "pick-2",
          teamId: "team-1",
          assetId: "asset-1",
        },
      ],
      transactions: [],
      ledgerEntries: [
        {
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
        {
          teamId: "team-1",
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-2",
          cashDelta: -100,
          metadata: null,
        },
      ],
      matchups: [],
    });

    expect(report.primaryIssues).toEqual([
      expect.objectContaining({
        code: "holding_quantity_mismatch",
        teamId: "team-1",
        assetId: "asset-1",
        expectedQuantity: 2,
        actualQuantity: 1,
      }),
    ]);
    expect(report.ledgerDiagnosticCount).toBe(1);
    expect(report.ledgerDiagnosticsSample).toEqual([
      expect.objectContaining({
        code: "LEDGER_RECON_MISMATCH",
        teamId: "team-1",
        assetId: "asset-1",
        expectedQuantity: 2,
        actualQuantity: 1,
      }),
    ]);
  });

  it("emits LEDGER_INCOMPLETE_HISTORY and suppresses ledger mismatch escalation for legacy entries", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 1000,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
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
          assetId: "asset-1",
          quantity: 2,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: null,
          metadata: {
            backfilled: true,
            priceUnavailable: true,
          },
        },
      ],
      matchups: [],
    });

    expect(report.primaryIssues).toEqual([]);
    expect(report.ledgerDiagnosticCount).toBe(2);
    expect(report.ledgerDiagnosticsSample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "LEDGER_INCOMPLETE_HISTORY",
          teamId: "team-1",
          assetId: "asset-1",
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
        }),
        expect.objectContaining({
          code: "LEDGER_BUDGET_INCOMPLETE_HISTORY",
          teamId: "team-1",
          unknownCashEventCount: 1,
        }),
      ])
    );
  });

  it("emits no budget diagnostics when complete budget history matches current budget", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 900,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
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
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
      ],
      matchups: [],
    });

    expect(report.ledgerDiagnosticsSample).toEqual([]);
    expect(report.ledgerDiagnosticCount).toBe(0);
  });

  it("emits LEDGER_BUDGET_RECON_MISMATCH when complete budget history disagrees with current budget", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 850,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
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
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: -100,
          metadata: null,
        },
      ],
      matchups: [],
    });

    expect(report.primaryIssues).toEqual([]);
    expect(report.ledgerDiagnosticCount).toBe(1);
    expect(report.ledgerDiagnosticsSample).toEqual([
      expect.objectContaining({
        code: "LEDGER_BUDGET_RECON_MISMATCH",
        teamId: "team-1",
        actualBudget: 850,
        expectedBudget: 900,
        unknownCashEventCount: 0,
      }),
    ]);
  });

  it("emits LEDGER_BUDGET_INCOMPLETE_HISTORY for legacy budget history", () => {
    const report = evaluateLeagueIntegrity({
      leagueDraftBudget: 1000,
      teams: [
        {
          id: "team-1",
          draftBudgetRemaining: 900,
          holdings: [
            {
              assetId: "asset-1",
              quantity: 1,
            },
          ],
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
          assetId: "asset-1",
          quantity: 1,
          sourceType: "DRAFT_PICK",
          sourceId: "pick-1",
          cashDelta: null,
          metadata: {
            backfilled: true,
            priceUnavailable: true,
          },
        },
      ],
      matchups: [],
    });

    expect(report.primaryIssues).toEqual([]);
    expect(report.ledgerDiagnosticsSample).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "LEDGER_BUDGET_INCOMPLETE_HISTORY",
          teamId: "team-1",
          actualBudget: 900,
          expectedBudget: 1000,
          unknownCashEventCount: 1,
        }),
      ])
    );
  });
});
