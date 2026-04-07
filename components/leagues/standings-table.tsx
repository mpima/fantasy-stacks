"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import type { LeagueDashboard } from "@/lib/db/leagues";

type TeamEntry = LeagueDashboard["teams"][number];
type MatchupEntry = LeagueDashboard["matchups"][number];

type SortKey = "record" | "pf" | "budget";

type StandingsTableProps = {
  teams: TeamEntry[];
  matchups: MatchupEntry[];
};

function defaultSort(teams: TeamEntry[]) {
  return [...teams].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    return a.id.localeCompare(b.id);
  });
}

function scoreForTeam(matchup: MatchupEntry, teamId: string) {
  if (matchup.homeTeamId === teamId) return matchup.homeScore ?? null;
  if (matchup.awayTeamId === teamId) return matchup.awayScore ?? null;
  return null;
}

function trendPoints(teamId: string, matchups: MatchupEntry[]) {
  const recent = [...matchups]
    .sort((a, b) => b.week - a.week)
    .map((matchup) => scoreForTeam(matchup, teamId))
    .filter((value): value is number => typeof value === "number")
    .slice(0, 4)
    .reverse();

  return recent;
}

function Sparkline({ points }: { points: number[] }) {
  if (!points.length) {
    return <span className="text-xs text-muted-foreground">No trend</span>;
  }

  const width = 78;
  const height = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const spread = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const path = points
    .map((point, index) => {
      const x = Math.round(index * step);
      const y = Math.round(height - ((point - min) / spread) * height);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height + 2} viewBox={`0 0 ${width} ${height + 2}`} role="img" aria-label="4-week trend">
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" className="text-accent" />
    </svg>
  );
}

function pressureLabel(remaining: number, total: number) {
  const ratio = total > 0 ? remaining / total : 0;
  if (ratio > 0.45) return "Safe";
  if (ratio > 0.2) return "Tight";
  return "Critical";
}

function sortTeams(teams: TeamEntry[], sortKey: SortKey) {
  const next = defaultSort(teams);

  if (sortKey === "pf") {
    return next.sort((a, b) => b.pointsFor - a.pointsFor || a.id.localeCompare(b.id));
  }

  if (sortKey === "budget") {
    return next.sort((a, b) => b.draftBudgetRemaining - a.draftBudgetRemaining || a.id.localeCompare(b.id));
  }

  return next;
}

export function StandingsTable({ teams, matchups }: StandingsTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("record");
  const sortedTeams = useMemo(() => sortTeams(teams, sortKey), [sortKey, teams]);
  const totalBudget = useMemo(() => Math.max(...teams.map((team) => team.draftBudgetRemaining), 100000), [teams]);
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Sort</span>
        <button type="button" className={sortButtonClass(sortKey === "record")} onClick={() => setSortKey("record")}>
          Record
        </button>
        <button type="button" className={sortButtonClass(sortKey === "pf")} onClick={() => setSortKey("pf")}>
          PF
        </button>
        <button type="button" className={sortButtonClass(sortKey === "budget")} onClick={() => setSortKey("budget")}>
          Budget
        </button>
        <span className="text-xs text-muted-foreground">
          <abbr title="Points For">PF</abbr> / <abbr title="Points Against">PA</abbr> · sorted server + client
        </span>
      </div>

      <Card className="hidden overflow-hidden md:block" level={2}>
        <div className="overflow-x-auto">
          <div className="min-w-[980px]">
            <div className="sticky top-0 z-10 grid grid-cols-[52px_minmax(0,2fr)_130px_170px_160px_120px_120px] border-b border-soft bg-panel-soft px-5 py-3 text-xs font-medium tracking-[0.08em] text-muted-foreground">
              <span>#</span>
              <span>Team</span>
              <span>Record</span>
              <span>PF / PA</span>
              <span>Budget</span>
              <span>Pressure</span>
              <span>Trend</span>
            </div>
            <ul className="divide-y divide-soft">
              {sortedTeams.map((team, index) => {
                const trend = trendPoints(team.id, matchups);
                return (
                  <li
                    key={team.id}
                    className={`stagger-item grid grid-cols-[52px_minmax(0,2fr)_130px_170px_160px_120px_120px] items-center gap-2 px-5 py-4 text-sm transition-[background-color] hover:bg-surface-soft/90 ${staggerDelayClass(index)}`}
                  >
                    <span className="num text-xs text-muted-foreground">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{team.name}</p>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>Owner {team.owner?.name ?? "Unknown"}</span>
                        <span>{team.streak >= 0 ? `W${team.streak}` : `L${Math.abs(team.streak)}`}</span>
                        <Link href={`/leagues/${team.leagueId}/draft`} className="text-accent">
                          Draft room ↗
                        </Link>
                      </div>
                    </div>
                    <span className="num text-xs text-foreground">
                      {team.wins}-{team.losses}
                      {team.ties ? `-${team.ties}` : ""}
                    </span>
                    <span className="num text-xs text-foreground">
                      {team.pointsFor.toFixed(1)} / {team.pointsAgainst.toFixed(1)}
                    </span>
                    <span className="num text-xs text-foreground">{currency.format(team.draftBudgetRemaining)}</span>
                    <span className="text-xs text-foreground">{pressureLabel(team.draftBudgetRemaining, totalBudget)}</span>
                    <div className="text-foreground">
                      <Sparkline points={trend} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Card>

      <div className="space-y-3 md:hidden">
        {sortedTeams.map((team, index) => {
          const trend = trendPoints(team.id, matchups);
          return (
            <Card key={team.id} className={`stagger-item space-y-3 p-4 ${staggerDelayClass(index)}`} level={2}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    <span className="num mr-1 text-xs text-muted-foreground">#{index + 1}</span>
                    {team.name}
                  </p>
                  <p className="text-xs text-muted-foreground">Owner {team.owner?.name ?? "Unknown"}</p>
                </div>
                <span className="num text-xs text-foreground">
                  {team.wins}-{team.losses}
                  {team.ties ? `-${team.ties}` : ""}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <p className="text-muted-foreground">
                  PF/PA <span className="num text-foreground">{team.pointsFor.toFixed(1)} / {team.pointsAgainst.toFixed(1)}</span>
                </p>
                <p className="text-muted-foreground">
                  Budget <span className="num text-foreground">{currency.format(team.draftBudgetRemaining)}</span>
                </p>
                <p className="text-muted-foreground">
                  Pressure <span className="text-foreground">{pressureLabel(team.draftBudgetRemaining, totalBudget)}</span>
                </p>
                <p className="text-muted-foreground">
                  Streak <span className="text-foreground">{team.streak >= 0 ? `W${team.streak}` : `L${Math.abs(team.streak)}`}</span>
                </p>
              </div>
              <div className="text-foreground">
                <Sparkline points={trend} />
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function sortButtonClass(active: boolean) {
  return (
    "rounded-md border px-2.5 py-1 text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.72)] transition-[background-color,color,border-color,transform] " +
    (active
      ? "border-accent-soft bg-accent-soft text-foreground"
      : "border-soft bg-surface text-muted-foreground hover:-translate-y-px hover:border-strong hover:text-foreground")
  );
}

function staggerDelayClass(index: number) {
  return `stagger-delay-${Math.min(index, 7)}`;
}
