"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LeagueDashboard } from "@/lib/db/leagues";
import { computeDraftState } from "@/lib/draft";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, createIdempotencyKey, parseApiResponse, resolveApiConflictMessage } from "@/lib/api/client";

type DraftAsset = {
  symbol: string;
  name: string;
  price: number;
  percentChange: number;
  change: number;
  high: number;
  low: number;
  open: number;
  previousClose: number;
  source: "api" | "fallback";
  updatedAt: number;
  rank: number;
};

type DraftRoomProps = {
  initialLeague: LeagueDashboard;
  assets: DraftAsset[];
  leagueId: string;
};

type FilterMode = "all" | "underBudget" | "gainers" | "value";
type SortMode = "rank" | "priceDesc" | "changeDesc" | "ownedDesc";
const QUOTE_STALE_MS = 120000;

function pressureLabel(remainingBudget: number, totalBudget: number) {
  const ratio = totalBudget > 0 ? remainingBudget / totalBudget : 0;
  if (ratio > 0.45) return "Safe";
  if (ratio > 0.2) return "Tight";
  return "Critical";
}

function pressureCopy(label: string) {
  if (label === "Safe") return "Plenty of budget flexibility.";
  if (label === "Tight") return "Prioritize value picks.";
  return "Critical budget pressure.";
}

function changeDirection(percent: number) {
  if (percent > 0) return { icon: "▲", className: "text-positive" };
  if (percent < 0) return { icon: "▼", className: "text-negative" };
  return { icon: "•", className: "text-muted-foreground" };
}

function formatQuantity(value: number) {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) >= 1000) return value.toFixed(0);
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function isQuoteStale(updatedAt: number) {
  return Date.now() - updatedAt > QUOTE_STALE_MS;
}

export function DraftRoom({ initialLeague, assets, leagueId }: DraftRoomProps) {
  const [league, setLeague] = useState<LeagueDashboard>(initialLeague);
  const [pendingSymbol, setPendingSymbol] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [sortMode, setSortMode] = useState<SortMode>("rank");
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const { push } = useToast();

  const draftState = computeDraftState(league);
  const onTheClockTeam = league.teams.find((team) => team.id === draftState.currentTeamId);
  const totalBudget = league.draftBudget > 0 ? league.draftBudget : 100000;
  const remainingBudget = onTheClockTeam?.draftBudgetRemaining ?? 0;
  const spentBudget = Math.max(totalBudget - remainingBudget, 0);
  const budgetUsedPercent = totalBudget > 0 ? Math.round((spentBudget / totalBudget) * 100) : 0;
  const budgetRemainingPercent = totalBudget > 0 ? Math.max(Math.min((remainingBudget / totalBudget) * 100, 100), 0) : 0;
  const pressure = pressureLabel(remainingBudget, totalBudget);

  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  const changeFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, signDisplay: "always" });

  const holdingsBySymbol = useMemo(() => {
    const stats = new Map<string, { teams: number; quantity: number }>();

    for (const team of league.teams) {
      const seenSymbols = new Set<string>();
      for (const holding of team.holdings) {
        const symbol = holding.asset.symbol.toUpperCase();
        const current = stats.get(symbol) ?? { teams: 0, quantity: 0 };
        current.quantity += holding.quantity;
        if (!seenSymbols.has(symbol)) {
          current.teams += 1;
          seenSymbols.add(symbol);
        }
        stats.set(symbol, current);
      }
    }

    return stats;
  }, [league.teams]);

  const filteredAssets = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = assets.filter((asset) => {
      if (filterMode === "underBudget" && asset.price > remainingBudget) return false;
      if (filterMode === "gainers" && asset.percentChange <= 0) return false;
      if (filterMode === "value" && asset.price > 100) return false;
      if (!normalizedQuery) return true;
      return asset.symbol.toLowerCase().includes(normalizedQuery) || asset.name.toLowerCase().includes(normalizedQuery);
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === "priceDesc") {
        if (b.price !== a.price) return b.price - a.price;
        return a.rank - b.rank;
      }

      if (sortMode === "changeDesc") {
        if (b.percentChange !== a.percentChange) return b.percentChange - a.percentChange;
        return a.rank - b.rank;
      }

      if (sortMode === "ownedDesc") {
        const bOwned = holdingsBySymbol.get(b.symbol)?.teams ?? 0;
        const aOwned = holdingsBySymbol.get(a.symbol)?.teams ?? 0;
        if (bOwned !== aOwned) return bOwned - aOwned;
        return a.rank - b.rank;
      }

      return a.rank - b.rank;
    });

    return sorted;
  }, [assets, filterMode, holdingsBySymbol, query, remainingBudget, sortMode]);

  const selectedAsset = filteredAssets[selectedIndex] ?? null;
  const selectedAssetOverBudget = selectedAsset ? selectedAsset.price > remainingBudget : false;
  const projectedBudgetAfterPick = selectedAsset ? Math.max(remainingBudget - selectedAsset.price, 0) : remainingBudget;
  const selectedDirection = selectedAsset ? changeDirection(selectedAsset.percentChange) : null;
  const selectedHoldingStats = selectedAsset ? holdingsBySymbol.get(selectedAsset.symbol) : undefined;
  const selectedAssetStale = selectedAsset ? isQuoteStale(selectedAsset.updatedAt) : false;

  const upcomingPicks = useMemo(() => {
    if (!draftState.order.length) return [];
    const picksMade = league.draftPicks.length;
    const count = Math.min(4, draftState.order.length);
    return Array.from({ length: count }, (_, offset) => {
      const pickIndex = picksMade + offset;
      const roundIndex = Math.floor(pickIndex / draftState.order.length);
      const roundPick = (pickIndex % draftState.order.length) + 1;
      const teamIndex = roundIndex % 2 === 0 ? roundPick - 1 : draftState.order.length - roundPick;
      return {
        team: draftState.order[teamIndex],
        round: roundIndex + 1,
        roundPick,
        overallPick: pickIndex + 1,
        isCurrent: offset === 0,
      };
    });
  }, [draftState.order, league.draftPicks.length]);

  useEffect(() => {
    setSelectedIndex((prev) => Math.min(prev, Math.max(filteredAssets.length - 1, 0)));
  }, [filteredAssets.length]);

  const handlePick = useCallback(
    async (symbol: string) => {
      if (!draftState.currentTeamId) return;
      setPendingSymbol(symbol);
      try {
        const response = await fetch(`/api/leagues/${leagueId}/draft/pick`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": createIdempotencyKey("draft-pick"),
          },
          body: JSON.stringify({ teamId: draftState.currentTeamId, symbol }),
        });

        const { data: payload } = await parseApiResponse<{ league?: LeagueDashboard }>(response);
        if (!payload.league) {
          throw new Error("Draft pick failed.");
        }
        setLeague(payload.league);
        push({ title: "Pick logged", description: `${symbol} drafted.`, tone: "success" });
      } catch (error) {
        const description =
          error instanceof ApiClientError
            ? resolveApiConflictMessage(error)
            : error instanceof Error
              ? error.message
              : "Unable to make pick.";
        push({ title: "Draft error", description, tone: "error" });
      } finally {
        setPendingSymbol(null);
      }
    },
    [draftState.currentTeamId, leagueId, push]
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTyping = tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable;
      if (isTyping) return;

      if (event.key.toLowerCase() === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, Math.max(filteredAssets.length - 1, 0)));
      } else if (event.key.toLowerCase() === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (event.key === "Enter") {
        const asset = filteredAssets[selectedIndex];
        if (!asset) return;
        event.preventDefault();
        if (asset.price <= remainingBudget && !pendingSymbol) {
          void handlePick(asset.symbol);
        }
      } else if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredAssets, handlePick, pendingSymbol, remainingBudget, selectedIndex]);

  return (
    <>
      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <Card className="stagger-item stagger-delay-0 space-y-5 p-6 sm:p-7">
          <div className="space-y-3">
            <p className="text-xs tracking-[0.08em] text-muted-foreground">On the clock</p>
            <p className="text-2xl font-semibold text-foreground">{onTheClockTeam?.name ?? "TBD"}</p>
            <p className="text-sm text-muted-foreground">{onTheClockTeam?.owner?.name ?? "Commissioner"}</p>
            <p className="num text-xs text-muted-foreground">
              Round {draftState.round} · Pick {draftState.roundPick} · Overall {draftState.overallPick}
            </p>
            <div className="rounded-md border border-soft bg-surface-soft p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Budget remaining</span>
                <span className="num text-foreground">{currency.format(remainingBudget)}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-surface">
                <div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${budgetRemainingPercent}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="num text-muted-foreground">Spent {currency.format(spentBudget)} · {budgetUsedPercent}% used</span>
                <span className="text-foreground">{pressure}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{pressureCopy(pressure)}</p>
            </div>
          </div>

          <div id="draft-assets" className="rounded-lg border border-soft bg-surface-soft p-5 text-sm text-muted-foreground">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs tracking-[0.08em] text-muted-foreground">Asset board</p>
              <div className="flex flex-wrap items-center gap-2">
                <FilterButton active={filterMode === "all"} onClick={() => setFilterMode("all")} label="All" />
                <FilterButton active={filterMode === "underBudget"} onClick={() => setFilterMode("underBudget")} label="Under budget" />
                <FilterButton active={filterMode === "gainers"} onClick={() => setFilterMode("gainers")} label="Top movers" />
                <FilterButton active={filterMode === "value"} onClick={() => setFilterMode("value")} label="Value" />
                <select
                  className="input-field h-8 w-[170px] py-0 text-xs"
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as SortMode)}
                  aria-label="Sort assets"
                >
                  <option value="rank">Sort: Rank</option>
                  <option value="priceDesc">Sort: Price (high to low)</option>
                  <option value="changeDesc">Sort: Day change</option>
                  <option value="ownedDesc">Sort: Most held</option>
                </select>
              </div>
            </div>
            <div className="mt-3">
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="input-field"
                placeholder="Search ticker or company (/ to focus)"
                aria-label="Filter assets"
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {filteredAssets.length} shown · {assets.length} tracked
            </p>

            <div className="mt-3 overflow-hidden rounded-lg border border-soft bg-surface">
              <div className="sticky top-0 z-10 grid min-w-[780px] grid-cols-[64px_minmax(0,1fr)_100px_100px_90px_120px] items-center gap-3 border-b border-soft bg-surface-soft px-3 py-2 text-[11px] tracking-[0.06em] text-muted-foreground">
                <span>Rank</span>
                <span>Ticker</span>
                <span className="text-right">Price</span>
                <span className="text-right">Change</span>
                <span className="text-right">Held</span>
                <span className="text-right">Status</span>
              </div>
              <div className="max-h-[56vh] divide-y divide-soft overflow-auto">
                {filteredAssets.map((asset, index) => {
                  const overBudget = asset.price > remainingBudget;
                  const isPicking = pendingSymbol === asset.symbol;
                  const isSelected = index === selectedIndex;
                  const direction = changeDirection(asset.percentChange);
                  const leagueOwnership = holdingsBySymbol.get(asset.symbol);
                  const teamsHolding = leagueOwnership?.teams ?? 0;
                  const stale = isQuoteStale(asset.updatedAt);
                  const status = isPicking ? "Picking…" : overBudget ? "Over budget" : stale ? "Stale quote" : isSelected ? "Selected" : "Select";
                  return (
                    <button
                      key={asset.symbol}
                      className={
                        "grid w-full min-w-[780px] grid-cols-[64px_minmax(0,1fr)_100px_100px_90px_120px] items-center gap-3 px-3 py-2 text-left text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 " +
                        (isSelected ? "bg-surface-soft" : "bg-surface hover:bg-surface-soft/80")
                      }
                      onMouseEnter={() => setSelectedIndex(index)}
                      onFocus={() => setSelectedIndex(index)}
                      onClick={() => setSelectedIndex(index)}
                      disabled={!!pendingSymbol}
                      aria-label={`Select ${asset.symbol}`}
                    >
                      <span className="num text-xs text-muted-foreground">#{asset.rank}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold">{asset.symbol}</span>
                        <span className="truncate text-xs text-muted-foreground">{asset.name}</span>
                      </span>
                      <span className="num whitespace-nowrap text-right text-sm">{currency.format(asset.price)}</span>
                      <span className={`num whitespace-nowrap text-right text-xs ${direction.className}`}>
                        {direction.icon} {changeFormatter.format(asset.percentChange)}%
                      </span>
                      <span className="num whitespace-nowrap text-right text-xs text-muted-foreground">{teamsHolding}</span>
                      <span className={`whitespace-nowrap text-right text-xs ${stale ? "text-negative" : "text-muted-foreground"}`}>{status}</span>
                    </button>
                  );
                })}
                {!filteredAssets.length ? (
                  <div className="px-3 py-4 text-sm text-muted-foreground">No assets match the current filters.</div>
                ) : null}
              </div>
            </div>

            <p className="mt-2 text-xs text-muted-foreground">Keyboard: J/K navigate · Enter draft selected asset · / search.</p>
          </div>
        </Card>

        <div className="stagger-item stagger-delay-1 space-y-6 xl:sticky xl:top-24 xl:self-start">
          <Card className="space-y-3 p-6 sm:p-7">
            <div className="space-y-1">
              <p className="text-xs tracking-[0.08em] text-muted-foreground">Pick queue</p>
              <p className="text-sm text-muted-foreground">Current and upcoming teams in snake order.</p>
            </div>
            <ol className="space-y-2">
              {upcomingPicks.map((entry) => (
                <li
                  key={`${entry.overallPick}-${entry.team?.id ?? "na"}`}
                  className={`rounded-md border p-2.5 text-xs ${entry.isCurrent ? "border-accent-soft bg-accent-soft/55 text-foreground" : "border-soft bg-surface-soft text-muted-foreground"}`}
                >
                  <p className="font-semibold">{entry.team?.name ?? "Unknown team"}</p>
                  <p className="num mt-1">
                    Round {entry.round} · Pick {entry.roundPick} · Overall {entry.overallPick}
                  </p>
                </li>
              ))}
              {!upcomingPicks.length ? <li className="text-xs text-muted-foreground">Add teams to begin the draft queue.</li> : null}
            </ol>
          </Card>

          <Card className="space-y-4 p-6 sm:p-7">
            <div className="space-y-1">
              <p className="text-xs tracking-[0.08em] text-muted-foreground">Selected asset</p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xl font-semibold text-foreground">{selectedAsset?.symbol ?? "No selection"}</p>
                {selectedAsset?.source === "fallback" ? (
                  <span className="rounded-full border border-soft bg-surface-soft px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                    Fallback quote
                  </span>
                ) : null}
                {selectedAssetStale ? (
                  <span className="rounded-full border border-negative/45 bg-negative/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-negative">
                    Stale &gt; 120s
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-muted-foreground">{selectedAsset?.name ?? "Select an asset in the board to inspect it."}</p>
            </div>

            {selectedAsset ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <MetricItem label="Price" value={currency.format(selectedAsset.price)} />
                  <MetricItem
                    label="Day change"
                    value={`${selectedDirection?.icon ?? "•"} ${changeFormatter.format(selectedAsset.change)} (${changeFormatter.format(selectedAsset.percentChange)}%)`}
                    tone={selectedDirection?.className}
                  />
                  <MetricItem label="Open" value={currency.format(selectedAsset.open)} />
                  <MetricItem label="Prev close" value={currency.format(selectedAsset.previousClose)} />
                  <MetricItem label="Day high" value={currency.format(selectedAsset.high)} />
                  <MetricItem label="Day low" value={currency.format(selectedAsset.low)} />
                </div>

                <div className="rounded-md border border-soft bg-surface-soft p-3 text-xs text-muted-foreground">
                  <p>
                    Held by {selectedHoldingStats?.teams ?? 0} team{(selectedHoldingStats?.teams ?? 0) === 1 ? "" : "s"} · total qty{" "}
                    {formatQuantity(selectedHoldingStats?.quantity ?? 0)}
                  </p>
                  <p className="mt-1">
                    Source: {selectedAsset.source === "fallback" ? "Fallback quote" : "Live API"} · Updated{" "}
                    {new Date(selectedAsset.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </p>
                </div>

                <div className="rounded-md border border-soft bg-surface-soft p-3">
                  <p className="num text-xs text-muted-foreground">Budget after pick: {currency.format(projectedBudgetAfterPick)}</p>
                  {selectedAssetOverBudget ? (
                    <p className="mt-1 text-xs text-negative">This asset is over budget for the current team.</p>
                  ) : null}
                </div>

                <Button
                  type="button"
                  onClick={() => selectedAsset && handlePick(selectedAsset.symbol)}
                  disabled={!selectedAsset || !!pendingSymbol || selectedAssetOverBudget || !onTheClockTeam}
                >
                  {pendingSymbol ? "Submitting pick..." : `Draft ${selectedAsset.symbol}`}
                </Button>
              </>
            ) : null}
          </Card>

          <Card className="space-y-4 p-6 sm:p-7">
            <div>
              <p className="text-xs tracking-[0.08em] text-muted-foreground">Draft order</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Round 1 goes top to bottom. Round 2 reverses. The highlighted team is currently drafting.
              </p>
            </div>
            <ol className="max-h-[32vh] space-y-3 overflow-auto pr-1 text-sm text-muted-foreground">
              {draftState.order.map((team, index) => (
                <li key={team.id} className={`stagger-item space-y-1.5 ${staggerDelayClass(index)}`}>
                  <div className="flex items-center justify-between">
                    <span className={team.id === draftState.currentTeamId ? "font-semibold text-foreground" : undefined}>
                      {index + 1}. {team.name}
                    </span>
                    <span className="num text-xs text-muted-foreground">{currency.format(team.draftBudgetRemaining ?? totalBudget)}</span>
                  </div>
                  <div className="h-1 rounded-full bg-surface-soft">
                    <div
                      className="h-full rounded-full bg-foreground/75"
                      style={{ width: `${Math.max(Math.min(((team.draftBudgetRemaining ?? totalBudget) / totalBudget) * 100, 100), 0)}%` }}
                    />
                  </div>
                </li>
              ))}
              {!draftState.order.length ? <li className="text-muted-foreground">Add teams to start drafting.</li> : null}
            </ol>
          </Card>
        </div>
      </div>

      <div className="fixed bottom-4 left-0 right-0 z-30 px-4 xl:hidden">
        <Card className="p-2.5">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-muted-foreground">
                {selectedAsset ? `${selectedAsset.symbol} · ${currency.format(selectedAsset.price)}` : "No asset selected"}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              intent="secondary"
              onClick={() => document.getElementById("draft-assets")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              Assets
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => selectedAsset && handlePick(selectedAsset.symbol)}
              disabled={!selectedAsset || !!pendingSymbol || selectedAsset.price > remainingBudget}
            >
              Draft
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

function MetricItem({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-md border border-soft bg-surface-soft p-3">
      <p className="text-[11px] tracking-[0.04em] text-muted-foreground">{label}</p>
      <p className={`num mt-1 text-sm text-foreground ${tone ?? ""}`}>{value}</p>
    </div>
  );
}

function FilterButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={
        "rounded-md border px-2.5 py-1 text-xs transition-colors " +
        (active ? "border-accent-soft bg-accent-soft text-foreground" : "border-soft bg-surface text-muted-foreground hover:text-foreground")
      }
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function staggerDelayClass(index: number) {
  return `stagger-delay-${Math.min(index, 7)}`;
}
