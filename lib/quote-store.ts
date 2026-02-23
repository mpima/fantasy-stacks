import type { Quote } from "@/lib/market-types";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";

let warnedLegacyQuoteSchema = false;

function isQuoteSchemaMismatch(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2022";
}

function warnLegacyQuoteSchema() {
  if (warnedLegacyQuoteSchema) {
    return;
  }

  warnedLegacyQuoteSchema = true;
  console.error(
    "[QUOTE] Quote table schema is behind application code. Falling back to uncached quote reads until migrations are applied."
  );
}

function normalizeSymbol(symbol: string) {
  return symbol.trim().toUpperCase();
}

function toAsOfDate(updatedAtMs: number) {
  const date = new Date(updatedAtMs);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toQuoteRecord(quote: Quote) {
  return {
    price: quote.price,
    change: quote.change,
    changePercent: quote.percentChange,
    high: quote.high,
    low: quote.low,
    open: quote.open,
    previousClose: quote.previousClose,
    source: quote.source,
    timestamp: new Date(quote.updatedAt),
    asOf: toAsOfDate(quote.updatedAt),
  };
}

function fromQuoteRow(row: {
  price: number;
  change: number;
  changePercent: number;
  high: number | null;
  low: number | null;
  open: number | null;
  previousClose: number | null;
  source: string;
  timestamp: Date;
  asset: { symbol: string };
}): Quote {
  return {
    symbol: row.asset.symbol.toUpperCase(),
    price: row.price,
    change: row.change,
    percentChange: row.changePercent,
    high: row.high ?? row.price,
    low: row.low ?? row.price,
    open: row.open ?? row.price,
    previousClose: row.previousClose ?? row.price,
    updatedAt: row.timestamp.getTime(),
    source: row.source === "fallback" ? "fallback" : "api",
  };
}

async function upsertQuote(quote: Quote) {
  const symbol = normalizeSymbol(quote.symbol);
  const asset = await prisma.asset.upsert({
    where: { symbol },
    update: { isActive: true },
    create: {
      symbol,
      name: symbol,
      exchange: "UNKNOWN",
      currency: "USD",
      type: "STOCK",
      isActive: true,
    },
  });

  try {
    await prisma.quote.upsert({
      where: {
        assetId_asOf: {
          assetId: asset.id,
          asOf: toAsOfDate(quote.updatedAt),
        },
      },
      update: toQuoteRecord(quote),
      create: {
        assetId: asset.id,
        ...toQuoteRecord(quote),
      },
    });
  } catch (error) {
    if (isQuoteSchemaMismatch(error)) {
      warnLegacyQuoteSchema();
      return;
    }

    throw error;
  }
}

export async function getStoredQuote(symbol: string): Promise<Quote | null> {
  const normalized = normalizeSymbol(symbol);
  let quote;
  try {
    quote = await prisma.quote.findFirst({
      where: {
        asset: { symbol: normalized },
      },
      include: {
        asset: {
          select: { symbol: true },
        },
      },
      orderBy: [{ timestamp: "desc" }],
    });
  } catch (error) {
    if (isQuoteSchemaMismatch(error)) {
      warnLegacyQuoteSchema();
      return null;
    }

    throw error;
  }

  return quote ? fromQuoteRow(quote) : null;
}

export async function saveQuote(quote: Quote): Promise<void> {
  await upsertQuote(quote);
}

export async function saveQuotes(quotes: Quote[]): Promise<void> {
  for (const quote of quotes) {
    await upsertQuote(quote);
  }
}

export async function getStoredQuotes(symbols: string[]): Promise<Record<string, Quote | null>> {
  const normalized = Array.from(new Set(symbols.map(normalizeSymbol)));
  if (!normalized.length) {
    return {};
  }

  let rows;
  try {
    rows = await prisma.quote.findMany({
      where: {
        asset: {
          symbol: {
            in: normalized,
          },
        },
      },
      include: {
        asset: {
          select: { symbol: true },
        },
      },
      orderBy: [{ timestamp: "desc" }],
    });
  } catch (error) {
    if (isQuoteSchemaMismatch(error)) {
      warnLegacyQuoteSchema();
      return normalized.reduce<Record<string, Quote | null>>((acc, s) => {
        acc[s] = null;
        return acc;
      }, {});
    }

    throw error;
  }

  const latestBySymbol = new Map<string, Quote>();
  for (const row of rows) {
    const symbol = row.asset.symbol.toUpperCase();
    if (!latestBySymbol.has(symbol)) {
      latestBySymbol.set(symbol, fromQuoteRow(row));
    }
  }

  return normalized.reduce<Record<string, Quote | null>>((acc, symbol) => {
    acc[symbol] = latestBySymbol.get(symbol) ?? null;
    return acc;
  }, {});
}
