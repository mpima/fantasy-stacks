import { redirect } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { getLeagueDashboardSafe, ensureDemoLeague } from "@/lib/db/leagues";
import { requireRequestUser, isDemoMode } from "@/lib/current-user";

type LeaguePageProps = {
  params: { leagueId: string };
};

type LeagueDashboardData = NonNullable<Awaited<ReturnType<typeof getLeagueDashboardSafe>>["league"]>;

export default async function LeagueDetailsPage({ params }: LeaguePageProps) {
  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch {
    return (
      <div className="page-container page-stack">
        <PageHeader
          title="Database unavailable"
          subtitle="We couldn’t reach the database. Confirm DATABASE_URL and that migrations/seeds have run."
          actions={
            <div className="flex gap-3">
              <Button intent="secondary" href="/support">
                Get help
              </Button>
              <Button href="/">Back home</Button>
            </div>
          }
        />
      </div>
    );
  }
  const { leagueId } = params;
  const { league, error } = await getLeagueDashboardSafe(leagueId);

  if (!league && isDemoMode) {
    const demo = await ensureDemoLeague(user.id);
    if (demo) {
      redirect(`/leagues/${demo.id}`);
    }
  }

  if (error === "db_unavailable") {
    return (
      <div className="page-container page-stack">
        <PageHeader
          title="Database unavailable"
          subtitle="We couldn’t reach the database. Confirm DATABASE_URL and that migrations/seeds have run."
          actions={
            <div className="flex gap-3">
              <Button intent="secondary" href="/support">
                Get help
              </Button>
              <Button href="/">Back home</Button>
            </div>
          }
        />
      </div>
    );
  }

  if (!league) {
    return (
      <div className="page-container page-stack">
        <PageHeader
          title="League not found"
          subtitle={`No league exists with ID “${leagueId}”. Jump into a demo league or create a new one.`}
          actions={
            <div className="flex gap-3">
              <Button intent="secondary" href="/leagues/new">
                Create new league
              </Button>
              <Button href="/leagues/demo">Open demo league</Button>
            </div>
          }
        />
      </div>
    );
  }

  const activeMatchups = league.matchups.filter((matchup) => matchup.status !== "SCHEDULED");
  const upcomingMatchups = league.matchups.filter((matchup) => matchup.status === "SCHEDULED");
  const memberCount = league.memberships.length;
  const commissioner = league.owner?.name ?? "Commissioner";
  const myTeam = league.teams.find((team) => team.ownerId === user.id);

  return (
    <div className="page-container page-stack">
      <PageHeader
        title={league.name}
        subtitle={`${new Date(league.startDate).getFullYear()} season · Commissioner ${commissioner}`}
        actions={
          <div className="flex gap-3">
            <Button intent="secondary" href="/leagues">
              Back to leagues
            </Button>
            <Button href={`/leagues/${league.id}/draft`}>Go to draft room</Button>
          </div>
        }
      />

      <PageSection
        eyebrow="League snapshot"
        title="Key details"
        description={league.description ?? "Live standings, matchups, and transactions in one calm dashboard."}
        actions={<Badge tone="outline">{formatStatus(league.status)}</Badge>}
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <StatCard label="Members" value={memberCount} hint="Active executives keeping tabs on the market." />
          <StatCard
            label="Season window"
            value={`${formatDate(league.startDate)} → ${formatDate(league.endDate)}`}
            hint="All matchups run inside this trading block."
          />
          <StatCard
            label="Your record"
            value={myTeam ? `${myTeam.wins}-${myTeam.losses}${myTeam.ties ? `-${myTeam.ties}` : ""}` : "—"}
            hint={myTeam ? `${myTeam.pointsFor.toFixed(1)} PF · ${myTeam.pointsAgainst.toFixed(1)} PA` : "Join a team"}
          />
        </div>
        <Card className="mt-6 bg-surface-soft/70 p-5 text-sm text-muted-foreground">
          You are browsing in demo mode. Actions are bound to the current demo identity; switch devices or clear storage to reset.
        </Card>
      </PageSection>

      {activeMatchups.length ? (
        <PageSection eyebrow="Live matchups" title="On the slate" description="Head-to-head battles updating in real time.">
          <div className="grid gap-6 lg:grid-cols-2">
            {activeMatchups.map((matchup) => (
              <MatchupCard key={matchup.id} matchup={matchup} />
            ))}
          </div>
        </PageSection>
      ) : null}

      <PageSection eyebrow="Teams" title="Standings snapshot" description="Records, points, and key holdings.">
        {league.teams.length ? (
          <div className="grid gap-5 lg:grid-cols-2">
            {league.teams.map((team, index) => (
              <TeamCard key={team.id} team={team} rank={index + 1} />
            ))}
          </div>
        ) : (
          <Card className="p-6 text-sm text-muted-foreground">
            No teams have been created yet. Add teams from the draft room to populate standings.
          </Card>
        )}
      </PageSection>

      {upcomingMatchups.length ? (
        <PageSection eyebrow="Next up" title="Upcoming matchups" description="Prep scouting reports before the next bell.">
          <div className="grid gap-5 lg:grid-cols-2">
            {upcomingMatchups.map((matchup) => (
              <Card key={matchup.id} className="p-5 text-sm text-muted-foreground">
                <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Week {matchup.week}</p>
                <div className="mt-3 space-y-2 text-base text-foreground">
                  <p>{matchup.homeTeam?.name}</p>
                  <p>vs</p>
                  <p>{matchup.awayTeam?.name}</p>
                </div>
                <p className="mt-4 text-muted-foreground">
                  Projected {matchup.homeProjected ?? "—"} - {matchup.awayProjected ?? "—"}
                </p>
              </Card>
            ))}
          </div>
        </PageSection>
      ) : null}
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <Card className="p-6 space-y-3">
      <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">{label}</p>
      <p className="text-3xl font-semibold text-foreground">{value}</p>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </Card>
  );
}

function MatchupCard({ matchup }: { matchup: LeagueDashboardData["matchups"][number] }) {
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-muted-foreground">
        <span>Week {matchup.week}</span>
        <Badge tone={matchup.status === "IN_PROGRESS" ? "accent" : "outline"}>{formatStatus(matchup.status)}</Badge>
      </div>
      <div className="flex items-center justify-between text-foreground">
        <TeamScore name={matchup.homeTeam?.name} score={matchup.homeScore} align="left" />
        <div className="text-center text-xs uppercase tracking-[0.3em] text-muted-foreground">vs</div>
        <TeamScore name={matchup.awayTeam?.name} score={matchup.awayScore} align="right" />
      </div>
      <p className="text-xs text-muted-foreground">
        Projected {matchup.homeProjected ?? "—"} - {matchup.awayProjected ?? "—"}
      </p>
    </Card>
  );
}

function TeamScore({ name, score, align }: { name?: string; score?: number | null; align: "left" | "right" }) {
  return (
    <div className={align === "right" ? "text-right" : "text-left"}>
      <p className="text-sm text-muted-foreground">{name ?? "TBD"}</p>
      <p className="text-3xl font-semibold">{typeof score === "number" ? score.toFixed(1) : "—"}</p>
    </div>
  );
}

function TeamCard({ team, rank }: { team: LeagueDashboardData["teams"][number]; rank: number }) {
  const holdings = team.holdings.slice(0, 3);
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-base font-semibold text-foreground">
            #{rank} · {team.name}
          </p>
          <p className="text-sm text-muted-foreground">
            Record {team.wins}-{team.losses}
            {team.ties ? `-${team.ties}` : ""} · Owner {team.owner?.name ?? "Unknown"}
          </p>
        </div>
        <Badge tone="outline">{team.streak >= 0 ? `W${team.streak}` : `L${Math.abs(team.streak)}`}</Badge>
      </div>
      <div className="grid gap-2 text-sm text-muted-foreground">
        <p>PF {team.pointsFor.toFixed(1)} · PA {team.pointsAgainst.toFixed(1)}</p>
      </div>
      <div className="rounded-2xl border border-soft bg-surface-soft p-4 text-sm text-muted-foreground">
        <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Core holdings</p>
        {holdings.length ? (
          <ul className="mt-2 space-y-1">
            {holdings.map((holding) => (
              <li key={holding.assetId} className="flex justify-between">
                <span className="text-foreground">{holding.asset.symbol}</span>
                <span>{holding.quantity.toFixed(1)} shares</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2">No holdings recorded.</p>
        )}
      </div>
      <Link href={`/leagues/${team.leagueId}/draft`} className="text-sm text-accent">
        Go to draft room ↗
      </Link>
    </Card>
  );
}

function formatDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(date));
}

function formatStatus(status?: string | null) {
  if (!status) return "Unknown";
  const readable = status.replace(/_/g, " ").toLowerCase();
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}
