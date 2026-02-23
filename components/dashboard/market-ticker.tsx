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
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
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
        const data = (await response.json()) as Record<string, Quote | null>;
        if (isMounted) {
          setQuotes(data);
          setStatus("ready");
          setLastUpdated(Date.now());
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
  const isRefreshing = status === "loading" && Object.keys(quotes).length > 0;

  return (
    <div className={cn("rounded-2xl border border-soft bg-panel-soft px-6 py-4 shadow-card", className)}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
          {isFallback ? "Demo prices" : "Live quotes"}
        </span>
        {isRefreshing ? <span className="text-muted-foreground/80">Refreshing…</span> : null}
        {lastUpdated ? (
          <span className="text-muted-foreground/80">
            Updated {new Date(lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
        ) : null}
        {status === "error" ? <span className="text-warning">Retrying after a connection error.</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-6 text-sm text-muted">
        {symbols.map((symbol) => {
          const quote = quotes[symbol];
          const isPositive = quote ? quote.change >= 0 : true;
          const changeText = quote ? `${formatPrice(quote.change)} (${formatPercent(quote.percentChange)})` : isInitialLoading ? "Loading…" : "--";
          const priceText = quote ? formatPrice(quote.price) : isInitialLoading ? "—" : "--";

          return (
            <div
              key={symbol}
              className={
                "flex items-center gap-3 rounded-xl px-3 py-2 transition " +
                (quote ? (isPositive ? "bg-emerald-500/5 text-emerald-600" : "bg-red-500/5 text-red-500") : "bg-background-soft text-muted-foreground")
              }
            >
              <span className="font-semibold text-foreground">{symbol}</span>
              <span className="text-foreground">{priceText}</span>
              <span className={isPositive ? "text-emerald-600" : "text-red-500"}>{changeText}</span>
              <span
                className={
                  "h-2 w-2 rounded-full " +
                  (quote ? (isPositive ? "bg-emerald-500 animate-pulse" : "bg-red-500 animate-pulse") : "bg-muted-foreground")
                }
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
