import { afterEach, describe, expect, it, vi } from "vitest";

const { assetFindUnique, quoteUpsert } = vi.hoisted(() => {
  const hoistedAssetFindUnique = vi.fn();
  const hoistedQuoteUpsert = vi.fn();

  return {
    assetFindUnique: hoistedAssetFindUnique,
    quoteUpsert: hoistedQuoteUpsert,
  };
});

vi.mock("@/lib/db/client", () => ({
  prisma: {
    asset: {
      findUnique: assetFindUnique,
    },
    quote: {
      upsert: quoteUpsert,
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { saveQuote } from "@/lib/quote-store";

afterEach(() => {
  assetFindUnique.mockReset();
  quoteUpsert.mockReset();
});

describe("quote store", () => {
  it("skips persistence for symbols that do not exist in the asset table", async () => {
    assetFindUnique.mockResolvedValue(null);

    await saveQuote({
      symbol: "MISSING",
      price: 10,
      change: 1,
      percentChange: 10,
      high: 11,
      low: 9,
      open: 9,
      previousClose: 9,
      updatedAt: Date.now(),
      source: "fallback",
    });

    expect(quoteUpsert).not.toHaveBeenCalled();
  });

  it("persists quotes only for known assets", async () => {
    assetFindUnique.mockResolvedValue({ id: "asset-1" });

    await saveQuote({
      symbol: "AAPL",
      price: 150,
      change: 2,
      percentChange: 1.5,
      high: 151,
      low: 148,
      open: 149,
      previousClose: 148,
      updatedAt: new Date("2026-01-02T12:34:56.000Z").getTime(),
      source: "api",
    });

    expect(quoteUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          assetId_asOf: {
            assetId: "asset-1",
            asOf: new Date("2026-01-02T00:00:00.000Z"),
          },
        },
      })
    );
  });
});
