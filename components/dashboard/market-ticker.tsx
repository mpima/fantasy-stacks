"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { Quote } from "@/lib/market-types";
import { formatPercent, formatPrice } from "@/lib/format";
import { parseApiResponse } from "@/lib/api/client";

interface MarketTickerProps {
  symbols: string[];
  className?: string;
}

export function MarketTicker({ symbols, className }: MarketTickerProps) {
  const [quotes, setQuotes] = useState<Record<string, Quote | null>>({});
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [lastQuoteAt, setLastQuoteAt] = useState<number | null>(null);
  const symbolKey = symbols.join(",");

  useEffect(() => {
    let isMounted = true;
    if (!symbolKey) {
      return;
    }

    async function loadQuotes() {
      if (!isMounted) return;
      setStatus((prev) => (prev === "ready" ? "ready" : "loading"));
      try {
        const response = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbolKey)}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("Unable to load quotes");
        }
        const { data } = await parseApiResponse<Record<string, Quote | null>>(response);
        if (isMounted) {
          setQuotes(data);
          const newestTimestamp = Object.values(data).reduce<number | null>((latest, quote) => {
            if (!quote) return latest;
            if (latest === null || quote.updatedAt > latest) return quote.updatedAt;
            return latest;
          }, null);
          setLastQuoteAt(newestTimestamp);
          setStatus("ready");
        }
      } catch {
        if (isMounted) {
          setStatus((prev) => (prev === "ready" ? "ready" : "error"));
        }
      }
    }

    void loadQuotes();
    const interval = setInterval(loadQuotes, 10_000);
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
  const isStale = lastQuoteAt ? Date.now() - lastQuoteAt > 120_000 : false;
  const isRefreshing = status === "loading" && Object.keys(quotes).length > 0;

  return (
    <div className={cn("rounded-lg border border-soft bg-surface px-5 py-4 shadow-card", className)}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-accent" />
          {isFallback ? "Demo prices" : "Live quotes"}
        </span>
        {isFallback ? <span className="rounded-full border border-warning/50 px-2 py-0.5 text-warning">Fallback quote</span> : null}
        {isRefreshing ? <span className="text-muted-foreground/80">Refreshing…</span> : null}
        {lastQuoteAt ? (
          <span className="text-muted-foreground/80">
            Updated {new Date(lastQuoteAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
        ) : null}
        {isStale ? <span className="text-warning">Quotes are stale ({">"}120s old).</span> : null}
        {status === "error" ? <span className="text-warning">Retrying after a connection error.</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm text-muted">
        {symbols.map((symbol) => {
          const quote = quotes[symbol];
          const isPositive = quote ? quote.change >= 0 : true;
          const direction = quote ? (quote.change > 0 ? "UP" : quote.change < 0 ? "DOWN" : "FLAT") : "N/A";
          const directionIcon = quote ? (quote.change > 0 ? "▲" : quote.change < 0 ? "▼" : "•") : "•";
          const changeText = quote ? `${formatPrice(quote.change)} (${formatPercent(quote.percentChange)})` : isInitialLoading ? "Loading…" : "--";
          const priceText = quote ? formatPrice(quote.price) : isInitialLoading ? "—" : "--";

          return (
            <div
              key={symbol}
              className={
                "flex items-center gap-3 rounded-md border px-3 py-2 transition-colors " +
                (quote
                  ? isPositive
                    ? "border-positive-soft bg-positive-soft text-positive"
                    : "border-negative-soft bg-negative-soft text-negative"
                  : "border-soft bg-surface-soft text-muted-foreground")
              }
            >
              <span className="font-semibold text-foreground">{symbol}</span>
              <span className="text-foreground">{priceText}</span>
              <span className={isPositive ? "text-emerald-600" : "text-red-500"}>
                {directionIcon} {direction} {changeText}
              </span>
              <span className={"h-2 w-2 rounded-full " + (quote ? (isPositive ? "bg-emerald-500" : "bg-red-500") : "bg-muted-foreground")} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
