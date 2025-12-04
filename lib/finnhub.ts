import type { Quote, QuotePayload } from "@/lib/market-types";
import { getStoredQuote, saveQuote } from "@/lib/quote-store";
export type { Quote } from "@/lib/market-types";

const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";
const CACHE_TTL_MS = 30_000;

const FALLBACK_STOCKS: Record<string, { price: number; change: number }> = {
  AAPL: { price: 189.67, change: 0.9 },
  MSFT: { price: 341.21, change: 1.6 },
  NVDA: { price: 456.12, change: 3.8 },
  TSLA: { price: 232.44, change: -1.2 },
  AMZN: { price: 136.9, change: 2.4 },
  GOOGL: { price: 128.15, change: 1.1 },
};

type FinnhubQuoteResponse = {
  c: number; // Current price
  d: number; // Change
  dp: number; // Percent change
  h: number; // High price of the day
  l: number; // Low price of the day
  o: number; // Open price of the day
  pc: number; // Previous close price
};

function isFresh(quote: Quote | null): quote is Quote {
  if (!quote) return false;
  return Date.now() - quote.updatedAt <= CACHE_TTL_MS;
}

function buildFallbackQuote(symbol: string): QuotePayload | null {
  const stock = FALLBACK_STOCKS[symbol];
  if (!stock) {
    return null;
  }

  // Add a gentle wiggle so demo prices feel alive: ±0.3%
  const wigglePercent = (Math.random() * 0.6 - 0.3) / 100;
  const wigglePrice = stock.price * wigglePercent;
  const price = stock.price + wigglePrice;
  const change = stock.change + wigglePrice;
  const previousClose = price - change;
  const safePreviousClose = previousClose === 0 ? price : previousClose;
  const percentChange = safePreviousClose === 0 ? 0 : (change / safePreviousClose) * 100;

  return {
    symbol,
    price,
    change,
    percentChange,
    high: price * 1.01,
    low: price * 0.99,
    open: safePreviousClose,
    previousClose: safePreviousClose,
  };
}

function stampQuote(payload: QuotePayload, source: Quote["source"]): Quote {
  return {
    ...payload,
    updatedAt: Date.now(),
    source,
  };
}

function getApiKey() {
  return process.env.FINNHUB_API_KEY;
}

function fallbackWithCache(symbol: string): Quote | null {
  const fallbackPayload = buildFallbackQuote(symbol);
  if (fallbackPayload) {
    const stamped = stampQuote(fallbackPayload, "fallback");
    saveQuote(stamped);
    return stamped;
  }
  const stale = getStoredQuote(symbol);
  return stale ?? null;
}

export async function fetchQuote(symbol: string): Promise<Quote | null> {
  const cached = getStoredQuote(symbol);
  if (isFresh(cached)) {
    return cached;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return fallbackWithCache(symbol);
  }

  try {
    const url = new URL("quote", FINNHUB_BASE_URL);
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("token", apiKey);

    const response = await fetch(url.toString(), {
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      return fallbackWithCache(symbol);
    }

    const data = (await response.json()) as FinnhubQuoteResponse;
    if (!data || typeof data.c !== "number") {
      return fallbackWithCache(symbol);
    }

    const stamped = stampQuote(
      {
        symbol,
        price: data.c,
        change: data.d,
        percentChange: data.dp,
        high: data.h,
        low: data.l,
        open: data.o,
        previousClose: data.pc,
      },
      "api"
    );
    saveQuote(stamped);
    return stamped;
  } catch {
    return fallbackWithCache(symbol);
  }
}

export async function fetchQuotes(symbols: string[]): Promise<Record<string, Quote | null>> {
  const results = await Promise.all(symbols.map((symbol) => fetchQuote(symbol)));
  return symbols.reduce<Record<string, Quote | null>>((acc, symbol, index) => {
    acc[symbol] = results[index];
    return acc;
  }, {});
}
