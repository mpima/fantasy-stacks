"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { Quote } from "@/lib/market-types";
import { formatPercent, formatPrice } from "@/lib/format";

interface MarketTickerProps {
  symbols: string[];
  className?: string;
}

export function MarketTicker({ symbols, className }: MarketTickerProps) {
  const [quotes, setQuotes] = useState<Record<string, Quote | null>>({});
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const symbolKey = symbols.join(",");

  useEffect(() => {
    let isMounted = true;
    if (!symbolKey) {
      return;
    }

    async function loadQuotes() {
      setStatus((prev) => (prev === "ready" ? "ready" : "loading"));
      try {
        const response = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbolKey)}`);
        if (!response.ok) {
          throw new Error("Unable to load quotes");
        }
        const data = (await response.json()) as Record<string, Quote | null>;
        if (isMounted) {
          setQuotes(data);
          setStatus("ready");
        }
      } catch {
        if (isMounted) {
          setStatus((prev) => (prev === "ready" ? "ready" : "error"));
        }
      }
    }

    void loadQuotes();
    const interval = setInterval(loadQuotes, 30_000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [symbolKey]);

  if (!symbols.length) {
    return null;
  }

  const isInitialLoading = status === "loading" && Object.keys(quotes).length === 0;
  const isFallback = Object.values(quotes).some((quote) => quote?.source === "fallback");
  const isCached = Object.keys(quotes).length > 0 && status !== "loading";

  return (
    <div className={cn("rounded-2xl border border-soft bg-panel-soft px-6 py-4 shadow-card", className)}>
      {status === "error" ? (
        <p className="mb-3 text-xs text-warning">
          Unable to load quotes. Demo mode remains playable; retrying in the background.
        </p>
      ) : null}
      {isFallback ? (
        <p className="mb-2 text-xs text-muted-foreground">Demo prices (no live API key). Values gently refresh in-app.</p>
      ) : null}
      {isCached && status !== "idle" ? (
        <p className="mb-2 text-xs text-muted-foreground">Live market data (cached locally, refreshes every 30s).</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-6 text-sm text-muted">
        {symbols.map((symbol) => {
          const quote = quotes[symbol];
          const isPositive = quote ? quote.change >= 0 : true;
          const changeText = quote ? `${formatPrice(quote.change)} (${formatPercent(quote.percentChange)})` : isInitialLoading ? "Loading…" : "--";
          const priceText = quote ? formatPrice(quote.price) : isInitialLoading ? "—" : "--";

          return (
            <div key={symbol} className="flex items-center gap-3">
              <span className="font-semibold text-foreground">{symbol}</span>
              <span className="text-foreground">{priceText}</span>
              <span className={isPositive ? "text-positive" : "text-negative"}>{changeText}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
