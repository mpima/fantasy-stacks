import { forbidden, notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { CreateTeamForm } from "@/components/leagues/create-team-form";
import { LeagueActionRail } from "@/components/leagues/league-action-rail";
import { LeaguePersonalization } from "@/components/leagues/league-personalization";
import { LeaguePresenceTracker } from "@/components/leagues/league-presence-tracker";
import { StandingsTable } from "@/components/leagues/standings-table";
import { TransactionsTable } from "@/components/leagues/transactions-table";
import { TrustFooter } from "@/components/ui/trust-footer";
import { getLeagueDashboardSafe } from "@/lib/db/leagues";
import { requireRequestUser, isAuthError } from "@/lib/current-user";
import { assertLeagueAccess } from "@/lib/authz";
import { isHttpError } from "@/lib/http-error";
import { isDemoMode } from "@/lib/demo";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@prisma/client";

type LeaguePageProps = {
  params: Promise<{ leagueId: string }>;
};

type LeagueDashboardData = NonNullable<Awaited<ReturnType<typeof getLeagueDashboardSafe>>["league"]>;

type ActivityEntry = {
  id: string;
  timestamp: Date;
  description: string;
  kind: "draft" | "trade" | "scoring";
};

export default async function LeagueDetailsPage({ params }: LeaguePageProps) {
  const { leagueId } = await params;

  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch (error) {
    if (isAuthError(error)) {
      redirect(`/login?callbackUrl=${encodeURIComponent(`/leagues/${leagueId}`)}`);
    }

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

  const { league, error } = await getLeagueDashboardSafe(leagueId);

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

  try {
    await assertLeagueAccess(user.id, leagueId);
  } catch (authError) {
    if (isHttpError(authError)) {
      if (authError.status === 403) forbidden();
      if (authError.status === 404) notFound();
    }
    throw authError;
  }

  if (!league) {
    notFound();
  }

  const activeMatchups = league.matchups.filter((matchup) => matchup.status !== "SCHEDULED");
  const upcomingMatchups = league.matchups.filter((matchup) => matchup.status === "SCHEDULED");
  const memberCount = league.memberships.length;
  const commissioner = league.owner?.name ?? "Commissioner";
  const myTeam = league.teams.find((team) => team.ownerId === user.id);
  const canManageTeams = league.ownerId === user.id;

  const [recentTransactions, activity, trust] = await Promise.all([
    getRecentTransactions(league.id),
    getLeagueActivity(league.id, league.matchups),
    getLeagueTrustMetadata(league.id, league.matchups),
  ]);

  const operationalFlows = [
    league.teams.length >= 2,
    league.draftPicks.some((pick) => Boolean(pick.assetId)),
    league.matchups.some((matchup) => typeof matchup.homeScore === "number" && typeof matchup.awayScore === "number"),
    recentTransactions.length > 0,
  ];
  const operationalComplete = operationalFlows.filter(Boolean).length;

  return (
    <div className="page-container page-stack">
      <LeaguePresenceTracker leagueId={league.id} leagueName={league.name} />

      <PageHeader
        title={league.name}
        subtitle={`${new Date(league.startDate).getFullYear()} season · Commissioner ${commissioner}`}
        actions={
          <div className="flex flex-wrap gap-3">
            <Button intent="secondary" href="/leagues">
              Back to leagues
            </Button>
            <Button href={`/leagues/${league.id}/draft`}>Draft room</Button>
            {canManageTeams ? (
              <Button intent="outline" href={`/internal/leagues/${league.id}/integrity`}>
                Integrity console
              </Button>
            ) : null}
            <Button intent="ghost" href="/help">
              Help
            </Button>
          </div>
        }
      />

      <LeaguePersonalization leagueId={league.id} defaultName={league.name} />

      <PageSection
        eyebrow="Overview"
        title="League snapshot"
        description={league.description ?? "Live standings, matchups, and transactions in one view."}
        actions={<Badge tone="outline">{formatStatus(league.status)}</Badge>}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Members" value={memberCount} hint="Active participants" />
          <StatCard label="Teams" value={league.teams.length} hint="Rostered franchises" />
          <StatCard
            label="Season"
            value={`${formatDate(league.startDate)} → ${formatDate(league.endDate)}`}
            hint="Competition window"
          />
          <StatCard
            label="Your record"
            value={myTeam ? `${myTeam.wins}-${myTeam.losses}${myTeam.ties ? `-${myTeam.ties}` : ""}` : "—"}
            hint={myTeam ? `${myTeam.pointsFor.toFixed(1)} PF · ${myTeam.pointsAgainst.toFixed(1)} PA` : "No team assigned"}
          />
        </div>
        {isDemoMode ? (
          <Card className="mt-4 bg-surface-soft p-4 text-sm text-muted-foreground">
            Demo mode is active. Data here is local sandbox data.
          </Card>
        ) : null}
      </PageSection>

      <div id="quick-actions">
        <LeagueActionRail
          leagueId={league.id}
          canManageTeams={canManageTeams}
          checklistComplete={operationalComplete}
          checklistTotal={operationalFlows.length}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <div className="space-y-6">
          <div id="teams">
            <PageSection
              eyebrow="Standings"
              title="Teams"
              description="Performance and budget position by team."
            >
              {canManageTeams ? <CreateTeamForm leagueId={league.id} /> : null}
              {league.teams.length ? (
                <StandingsTable teams={league.teams} matchups={league.matchups} />
              ) : (
                <Card className="p-6 text-sm text-muted-foreground">
                  No teams yet.
                </Card>
              )}
            </PageSection>
          </div>

          <PageSection eyebrow="Matchups" title="Live scores" description="Current scored matchups and leader margin.">
            {activeMatchups.length ? (
              <div className="grid gap-6 lg:grid-cols-2">
                {activeMatchups.map((matchup, index) => (
                  <div key={matchup.id} className={`stagger-item ${staggerDelayClass(index)}`}>
                    <MatchupCard matchup={matchup} />
                  </div>
                ))}
              </div>
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">No live matchups yet.</Card>
            )}
          </PageSection>

          <div id="transactions">
            <PageSection eyebrow="Transactions" title="Recent activity" description="Trades and settlements across the league.">
              {recentTransactions.length ? (
                <TransactionsTable transactions={recentTransactions} />
              ) : (
                <Card className="p-6 text-sm text-muted-foreground">No transactions recorded yet.</Card>
              )}
            </PageSection>
          </div>
        </div>

        <div className="space-y-6">
          <PageSection eyebrow="Upcoming" title="Scheduled matchups" description="Next rounds waiting for scoring.">
            {upcomingMatchups.length ? (
              <div className="space-y-3">
                {upcomingMatchups.map((matchup, index) => (
                  <Card key={matchup.id} className={`stagger-item p-4 text-sm text-muted-foreground ${staggerDelayClass(index)}`}>
                    <p className="text-xs font-medium tracking-[0.08em] text-muted-foreground">Week {matchup.week}</p>
                    <div className="mt-2 space-y-1 text-foreground">
                      <p>{matchup.homeTeam?.name}</p>
                      <p className="text-xs text-muted-foreground">vs</p>
                      <p>{matchup.awayTeam?.name}</p>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">No upcoming matchups scheduled.</Card>
            )}
          </PageSection>

          <PageSection eyebrow="Timeline" title="Recent events" description="Latest scoring, draft, and trade events.">
            {activity.length ? (
              <Card className="space-y-3 p-5">
                {activity.map((entry, index) => (
                  <div
                    key={entry.id}
                    className={`stagger-item flex items-start justify-between gap-4 border-b border-soft pb-3 last:border-b-0 last:pb-0 ${staggerDelayClass(index)}`}
                  >
                    <div>
                      <p className="text-sm text-foreground">{entry.description}</p>
                      <p className="text-xs text-muted-foreground">{formatStatus(entry.kind)}</p>
                    </div>
                    <p className="num text-xs text-muted-foreground">{formatDateTime(entry.timestamp)}</p>
                  </div>
                ))}
              </Card>
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">No league activity has been recorded yet.</Card>
            )}
          </PageSection>
        </div>
      </div>

      <TrustFooter scoreUpdatedAt={trust.scoreUpdatedAt} quoteUpdatedAt={trust.quoteUpdatedAt} quoteSource={trust.quoteSource} />
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <Card className="space-y-2 p-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="num text-2xl font-semibold text-foreground">{value}</p>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </Card>
  );
}

function MatchupCard({ matchup }: { matchup: LeagueDashboardData["matchups"][number] }) {
  const homeScore = matchup.homeScore ?? 0;
  const awayScore = matchup.awayScore ?? 0;
  const margin = homeScore - awayScore;
  const leader = margin > 0 ? matchup.homeTeam?.name : margin < 0 ? matchup.awayTeam?.name : "Tie";

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Week {matchup.week}</span>
        <Badge tone={matchup.status === "IN_PROGRESS" ? "accent" : "outline"}>{formatStatus(matchup.status)}</Badge>
      </div>
      <div className="flex items-center justify-between text-foreground">
        <TeamScore name={matchup.homeTeam?.name} score={matchup.homeScore} align="left" />
        <div className="text-center text-xs text-muted-foreground">vs</div>
        <TeamScore name={matchup.awayTeam?.name} score={matchup.awayScore} align="right" />
      </div>
      <div className="flex items-center justify-between text-xs">
        <p className="num text-muted-foreground">
          Projected {matchup.homeProjected ?? "—"} - {matchup.awayProjected ?? "—"}
        </p>
        <p className="text-foreground">
          {leader} {margin === 0 ? "even" : `lead ${margin > 0 ? "+" : ""}${margin.toFixed(1)}`}
        </p>
      </div>
    </Card>
  );
}

function TeamScore({ name, score, align }: { name?: string; score?: number | null; align: "left" | "right" }) {
  return (
    <div className={align === "right" ? "text-right" : "text-left"}>
      <p className="text-sm text-muted-foreground">{name ?? "TBD"}</p>
      <p className="num text-2xl font-semibold">{typeof score === "number" ? score.toFixed(1) : "—"}</p>
    </div>
  );
}

function formatDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(date));
}

function formatDateTime(date: Date | string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatStatus(status?: string | null) {
  if (!status) return "Unknown";
  const readable = status.replace(/_/g, " ").toLowerCase();
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

function extractGeneratedAt(scoreBreakdown: Prisma.JsonValue | null): Date | null {
  if (!scoreBreakdown || typeof scoreBreakdown !== "object" || Array.isArray(scoreBreakdown)) {
    return null;
  }

  const generatedAt = (scoreBreakdown as Record<string, unknown>).generatedAt;
  if (typeof generatedAt !== "string") {
    return null;
  }

  const date = new Date(generatedAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

function staggerDelayClass(index: number) {
  return `stagger-delay-${Math.min(index, 7)}`;
}

async function getRecentTransactions(leagueId: string) {
  return prisma.transaction.findMany({
    where: { leagueId },
    orderBy: { createdAt: "desc" },
    take: 8,
    include: {
      team: { select: { name: true } },
      counterpartyTeam: { select: { name: true } },
      asset: { select: { symbol: true } },
    },
  });
}

async function getLeagueActivity(leagueId: string, matchups: LeagueDashboardData["matchups"]): Promise<ActivityEntry[]> {
  const [draftPicks, transactions] = await Promise.all([
    prisma.draftPick.findMany({
      where: { leagueId, assetId: { not: null } },
      include: {
        team: { select: { name: true } },
        asset: { select: { symbol: true } },
      },
      orderBy: [{ madeAt: "desc" }, { createdAt: "desc" }],
      take: 6,
    }),
    prisma.transaction.findMany({
      where: { leagueId },
      include: {
        team: { select: { name: true } },
        counterpartyTeam: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const scoreEvents: ActivityEntry[] = matchups.flatMap((matchup) => {
    const generatedAt = extractGeneratedAt(matchup.scoreBreakdown);
    if (!generatedAt) return [];
    return [
      {
        id: `score-${matchup.id}`,
        timestamp: generatedAt,
        kind: "scoring",
        description: `Scoring updated for Week ${matchup.week}`,
      },
    ];
  });

  const draftEvents: ActivityEntry[] = draftPicks.map((pick) => ({
    id: `pick-${pick.id}`,
    timestamp: pick.madeAt ?? pick.createdAt,
    kind: "draft",
    description: `${pick.team.name} drafted ${pick.asset?.symbol ?? "asset"} (Round ${pick.round}, Pick ${pick.pick})`,
  }));

  const tradeEvents: ActivityEntry[] = transactions.map((transaction) => ({
    id: `trade-${transaction.id}`,
    timestamp: transaction.processedAt ?? transaction.createdAt,
    kind: "trade",
    description: `${transaction.team.name}${transaction.counterpartyTeam ? ` → ${transaction.counterpartyTeam.name}` : ""} · ${formatStatus(transaction.type)}`,
  }));

  return [...scoreEvents, ...draftEvents, ...tradeEvents]
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, 8);
}

async function getLeagueTrustMetadata(leagueId: string, matchups: LeagueDashboardData["matchups"]) {
  const scoreUpdatedAt = [...matchups]
    .map((matchup) => extractGeneratedAt(matchup.scoreBreakdown))
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  const latestQuote = await prisma.quote.findFirst({
    where: {
      asset: {
        holdings: {
          some: {
            team: { leagueId },
          },
        },
      },
    },
    orderBy: { timestamp: "desc" },
    select: {
      timestamp: true,
      source: true,
    },
  });

  return {
    scoreUpdatedAt,
    quoteUpdatedAt: latestQuote?.timestamp ?? null,
    quoteSource: latestQuote?.source ?? null,
  };
}
