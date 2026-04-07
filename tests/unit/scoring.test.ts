import { describe, expect, it } from "vitest";
import { computePortfolioValue, computeStreak } from "@/lib/scoring";

describe("scoring computation", () => {
  it("computes portfolio value from quotes with fallback prices", () => {
    const value = computePortfolioValue(
      [
        { symbol: "AAPL", quantity: 2, fallbackPrice: 100 },
        { symbol: "MSFT", quantity: 3, fallbackPrice: 200 },
      ],
      {
        AAPL: { price: 150 },
        MSFT: null,
      }
    );

    expect(value).toBe(2 * 150 + 3 * 200);
  });

  it("computes positive and negative streaks", () => {
    expect(computeStreak(["W", "W", "L", "L"])).toBe(-2);
    expect(computeStreak(["L", "T"])).toBe(0);
    expect(computeStreak(["T", "W", "W", "W"])).toBe(3);
  });

  it("falls back to holding prices when quote map is empty", () => {
    const value = computePortfolioValue(
      [
        { symbol: "NVDA", quantity: 1.5, fallbackPrice: 300 },
        { symbol: "TSLA", quantity: 2, fallbackPrice: 200 },
      ],
      {}
    );

    expect(value).toBe(1.5 * 300 + 2 * 200);
  });
});
