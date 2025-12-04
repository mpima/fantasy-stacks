import fs from "node:fs";
import path from "node:path";
import type { Quote } from "@/lib/market-types";

const DATA_DIR = path.join(process.cwd(), ".data");
const QUOTES_PATH = path.join(DATA_DIR, "quotes.json");

type QuoteMap = Record<string, Quote>;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStore(): QuoteMap {
  try {
    const payload = fs.readFileSync(QUOTES_PATH, "utf8");
    const parsed = JSON.parse(payload) as QuoteMap;
    return parsed ?? {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

function writeStore(map: QuoteMap) {
  ensureDataDir();
  fs.writeFileSync(QUOTES_PATH, JSON.stringify(map, null, 2), "utf8");
}

export function getStoredQuote(symbol: string): Quote | null {
  const map = readStore();
  return map[symbol] ?? null;
}

export function saveQuote(quote: Quote) {
  const map = readStore();
  map[quote.symbol] = quote;
  writeStore(map);
}

export function saveQuotes(quotes: Quote[]) {
  if (!quotes.length) {
    return;
  }
  const map = readStore();
  for (const quote of quotes) {
    map[quote.symbol] = quote;
  }
  writeStore(map);
}

export function getStoredQuotes(symbols: string[]): Record<string, Quote | null> {
  const map = readStore();
  return symbols.reduce<Record<string, Quote | null>>((acc, symbol) => {
    acc[symbol] = map[symbol] ?? null;
    return acc;
  }, {});
}
