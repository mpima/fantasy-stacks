import type { Quote, QuotePayload } from "@/lib/market-types";
import { getStoredQuote, saveQuote } from "@/lib/quote-store";

export type { Quote } from "@/lib/market-types";

const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";
const CACHE_TTL_MS = 30_000;
const MIN_REQUEST_INTERVAL_MS = 250;
const MAX_RETRIES = 3;
const BACKOFF_MS = 400;

const FALLBACK_STOCKS: Record<string, { price: number; change: number }> = {
  AAPL: { price: 189.67, change: 0.9 },
  MSFT: { price: 341.21, change: 1.6 },
  NVDA: { price: 456.12, change: 3.8 },
  TSLA: { price: 232.44, change: -1.2 },
  AMZN: { price: 136.9, change: 2.4 },
  GOOGL: { price: 128.15, change: 1.1 },
};

let lastFinnhubRequestAt = 0;

type FinnhubQuoteResponse = {
  c: number;
  d: number;
  dp: number;
  h: number;
  l: number;
  o: number;
  pc: number;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function throttleFinnhubRequests() {
  const now = Date.now();
  const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - (now - lastFinnhubRequestAt));
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  lastFinnhubRequestAt = Date.now();
}

function seededBasePrice(symbol: string) {
  let hash = 0;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return 25 + (hash % 52500) / 100;
}

function seededChange(price: number, seed: number) {
  const wiggle = ((seed % 2000) - 1000) / 100;
  return Math.max(Math.min(wiggle, price * 0.2), price * -0.2);
}

function isFresh(quote: Quote | null): quote is Quote {
  if (!quote) return false;
  return Date.now() - quote.updatedAt <= CACHE_TTL_MS;
}

function buildFallbackQuote(symbol: string): QuotePayload {
  const stock = FALLBACK_STOCKS[symbol];
  const seed = seededBasePrice(symbol);
  const price = stock?.price ?? seed;
  const change = stock?.change ?? seededChange(price, seed * 1000);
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

async function fallbackWithCache(symbol: string): Promise<Quote | null> {
  const fallbackPayload = buildFallbackQuote(symbol);
  const stamped = stampQuote(fallbackPayload, "fallback");
  await saveQuote(stamped);
  return stamped;
}

async function fetchFinnhubWithRetry(symbol: string, apiKey: string): Promise<FinnhubQuoteResponse | null> {
  const url = new URL("quote", FINNHUB_BASE_URL);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("token", apiKey);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    await throttleFinnhubRequests();

    try {
      const response = await fetch(url.toString(), { next: { revalidate: 60 } });
      if (response.ok) {
        const payload = (await response.json()) as FinnhubQuoteResponse;
        if (payload && typeof payload.c === "number") {
          return payload;
        }
        return null;
      }

      const shouldRetry = response.status === 429 || response.status >= 500;
      if (!shouldRetry || attempt === MAX_RETRIES - 1) {
        return null;
      }
    } catch {
      if (attempt === MAX_RETRIES - 1) {
        return null;
      }
    }

    await sleep(BACKOFF_MS * (attempt + 1));
  }

  return null;
}

export async function fetchQuote(inputSymbol: string): Promise<Quote | null> {
  const symbol = inputSymbol.trim().toUpperCase();
  if (!symbol) return null;

  const cached = await getStoredQuote(symbol);
  if (isFresh(cached)) {
    return cached;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return fallbackWithCache(symbol);
  }

  const data = await fetchFinnhubWithRetry(symbol, apiKey);
  if (!data) {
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
  await saveQuote(stamped);
  return stamped;
}

export async function fetchQuotes(symbols: string[]): Promise<Record<string, Quote | null>> {
  const normalizedSymbols = symbols.map((symbol) => symbol.trim().toUpperCase());
  const results = await Promise.all(normalizedSymbols.map((symbol) => fetchQuote(symbol)));

  return normalizedSymbols.reduce<Record<string, Quote | null>>((acc, symbol, index) => {
    acc[symbol] = results[index];
    return acc;
  }, {});
}
