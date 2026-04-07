import { describe, expect, it } from "vitest";
import { HttpError } from "@/lib/http-error";
import { computeTradeSettlement } from "@/lib/trade-settlement";

describe("trade settlement", () => {
  it("moves holdings and budgets in opposite directions", () => {
    const settlement = computeTradeSettlement({
      quantity: 2,
      price: 50,
      sellerQuantity: 5,
      buyerQuantity: 3,
      buyerAverageCost: 40,
      sellerBudget: 1000,
      buyerBudget: 800,
    });

    expect(settlement.cashValue).toBe(100);
    expect(settlement.sellerQuantityAfter).toBe(3);
    expect(settlement.buyerQuantityAfter).toBe(5);
    expect(settlement.buyerAverageCostAfter).toBe((40 * 3 + 50 * 2) / 5);
    expect(settlement.sellerBudgetAfter).toBe(1100);
    expect(settlement.buyerBudgetAfter).toBe(700);
  });

  it("rejects settlements when seller holdings are insufficient", () => {
    expect(() =>
      computeTradeSettlement({
        quantity: 10,
        price: 5,
        sellerQuantity: 4,
        buyerQuantity: 0,
        buyerAverageCost: 5,
        sellerBudget: 100,
        buyerBudget: 100,
      })
    ).toThrowError(HttpError);
  });

  it("rejects settlements when buyer cash is insufficient", () => {
    expect(() =>
      computeTradeSettlement({
        quantity: 4,
        price: 100,
        sellerQuantity: 10,
        buyerQuantity: 2,
        buyerAverageCost: 80,
        sellerBudget: 1000,
        buyerBudget: 200,
      })
    ).toThrowError(HttpError);
  });
});
