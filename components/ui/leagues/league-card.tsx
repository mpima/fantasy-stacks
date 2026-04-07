import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { LeaguePreview } from "@/lib/db/leagues";

interface LeagueCardProps {
  league: LeaguePreview;
  currentUserId: string;
  highlight?: boolean;
}

function formatStatus(status?: string | null) {
  if (!status) return "Schedule pending";
  const readable = status.replace(/_/g, " ").toLowerCase();
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

export function LeagueCard({ league, currentUserId, highlight }: LeagueCardProps) {
  const leaguePath = `/leagues/${league.id}`;
  const myTeam = league.teams.find((team) => team.ownerId === currentUserId);
  const record = myTeam ? `${myTeam.wins}-${myTeam.losses}${myTeam.ties ? `-${myTeam.ties}` : ""}` : "—";
  const latestMatch = league.matchups[0];
  const seasonLabel = new Date(league.startDate).getFullYear();

  return (
    <Card
      className="flex h-full flex-col gap-6 p-6"
      style={highlight ? { borderColor: "var(--color-accent-border-soft)" } : undefined}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Badge tone={highlight ? "accent" : "default"} soft>
            {seasonLabel} season
          </Badge>
          <span className="text-xs text-muted">{formatStatus(league.status)}</span>
        </div>
        <div className="space-y-1.5">
          <h3 className="text-xl font-semibold text-foreground">{league.name}</h3>
          <p className="text-sm text-muted-foreground">Commissioner · {league.owner?.name ?? "Unknown"}</p>
          {league.description ? (
            <p className="text-sm text-muted-foreground">
              {league.description}
            </p>
          ) : null}
        </div>
      </div>

      <dl className="space-y-3 rounded-lg border border-soft bg-surface-soft p-4 text-sm text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.74)]">
        <div className="flex items-center justify-between">
          <dt>Teams</dt>
          <dd className="text-foreground">{league.teams.length}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt>My record</dt>
          <dd className="text-foreground">{record}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt>Latest</dt>
          <dd className="text-foreground">
            {latestMatch ? `${formatStatus(latestMatch.status)} · Week ${latestMatch.week}` : "Schedule coming soon"}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button href={leaguePath} size="sm">
          Enter league
        </Button>
        <Link href={`${leaguePath}/draft`} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
          Draft room
        </Link>
      </div>
    </Card>
  );
}
