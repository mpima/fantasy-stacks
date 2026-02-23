"use client";

import { useState } from "react";
import type { LeagueDashboard } from "@/lib/db/leagues";
import { computeDraftState } from "@/lib/draft";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

type DraftRoomProps = {
  initialLeague: LeagueDashboard;
  assets: { symbol: string; name: string; price: number; percentChange: number; rank: number }[];
  leagueId: string;
};

export function DraftRoom({ initialLeague, assets, leagueId }: DraftRoomProps) {
  const [league, setLeague] = useState<LeagueDashboard>(initialLeague);
  const [pendingSymbol, setPendingSymbol] = useState<string | null>(null);
  const { push } = useToast();

  const draftState = computeDraftState(league);
  const onTheClockTeam = league.teams.find((team) => team.id === draftState.currentTeamId);
  const remainingBudget = onTheClockTeam?.draftBudgetRemaining ?? 0;

  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  const changeFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, signDisplay: "always" });

  async function handlePick(symbol: string) {
    if (!draftState.currentTeamId) return;
    setPendingSymbol(symbol);
    try {
      const response = await fetch(`/api/leagues/${leagueId}/draft/pick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId: draftState.currentTeamId, symbol }),
      });
      const payload = (await response.json()) as { ok: boolean; league?: LeagueDashboard; message?: string };
      if (!response.ok || !payload.ok || !payload.league) {
        throw new Error(payload.message ?? "Draft pick failed.");
      }
      setLeague(payload.league);
      push({ title: "Pick logged", description: `${symbol} drafted.`, tone: "success" });
    } catch (error) {
      push({ title: "Draft error", description: error instanceof Error ? error.message : "Unable to make pick.", tone: "error" });
    } finally {
      setPendingSymbol(null);
    }
  }

  return (
    <div className="grid gap-7 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Card className="space-y-5 p-8">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">On the clock</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">{onTheClockTeam?.name ?? "TBD"}</p>
          <p className="text-sm text-muted-foreground">{onTheClockTeam?.owner?.name ?? "Commissioner"}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Round {draftState.round} · Pick {draftState.roundPick} · Overall {draftState.overallPick}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Budget remaining: {currency.format(remainingBudget)}
          </p>
        </div>
        <div className="rounded-2xl border border-soft bg-surface-soft p-5 text-sm text-muted-foreground">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Draftable assets</p>
            <p className="text-xs text-muted-foreground">Sorted by rank · tap to draft</p>
          </div>
          <div className="mt-3 overflow-auto rounded-xl border border-soft">
            <div className="grid min-w-[720px] grid-cols-[70px_minmax(0,1fr)_140px_120px_110px] items-center gap-3 bg-background-soft px-3 py-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <span>Rank</span>
              <span>Ticker</span>
              <span className="text-right">Price</span>
              <span className="text-right">% change</span>
              <span className="text-right">Action</span>
            </div>
            <div className="divide-y divide-soft">
              {assets.map((asset) => {
                const overBudget = asset.price > remainingBudget;
                const isPicking = pendingSymbol === asset.symbol;
                return (
                  <button
                    key={asset.symbol}
                    className="grid w-full min-w-[720px] grid-cols-[70px_minmax(0,1fr)_140px_120px_110px] items-center gap-3 bg-background px-3 py-2 text-left text-foreground transition hover:bg-surface-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
                    onClick={() => handlePick(asset.symbol)}
                    disabled={!!pendingSymbol || overBudget}
                  >
                    <span className="text-xs font-semibold text-muted-foreground">#{asset.rank}</span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold">{asset.symbol}</span>
                      <span className="text-xs text-muted-foreground truncate">{asset.name}</span>
                    </span>
                    <span className="whitespace-nowrap text-right text-sm">{currency.format(asset.price)}</span>
                    <span
                      className={
                        "text-right text-sm " +
                        (asset.percentChange > 0 ? "text-emerald-500" : asset.percentChange < 0 ? "text-red-500" : "text-muted-foreground")
                      }
                    >
                      {changeFormatter.format(asset.percentChange)}%
                    </span>
                    <span className="whitespace-nowrap text-right text-xs text-muted-foreground">
                      {isPicking ? "Picking…" : overBudget ? "Over budget" : "Draft"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      <Card className="space-y-4 p-8">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Upcoming order</p>
          <p className="mt-2 text-sm text-muted-foreground">Snake order based on standings. Picks advance automatically.</p>
        </div>
        <ol className="space-y-3 text-sm text-muted-foreground">
          {draftState.order.map((team, index) => (
            <li key={team.id} className="flex items-center justify-between">
              <span className={team.id === draftState.currentTeamId ? "text-foreground font-semibold" : undefined}>
                {index + 1}. {team.name}
              </span>
              <span className="text-muted-foreground/80">
                {team.wins}-{team.losses}
              </span>
            </li>
          ))}
          {!draftState.order.length ? <li className="text-muted-foreground">Add teams to start drafting.</li> : null}
        </ol>
      </Card>
    </div>
  );
}
