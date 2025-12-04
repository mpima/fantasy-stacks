export type Quote = {
  symbol: string;
  price: number;
  change: number;
  percentChange: number;
  high: number;
  low: number;
  previousClose: number;
  open: number;
  updatedAt: number;
  source: "api" | "fallback";
};

export type QuotePayload = Omit<Quote, "updatedAt" | "source">;
