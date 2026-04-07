import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { LeagueCard } from "@/components/ui/leagues/league-card";
import { isAuthError, requireRequestUser } from "@/lib/current-user";
import { getLeaguesForUser, type LeaguePreview, ensureDemoLeague } from "@/lib/db/leagues";
import { Card } from "@/components/ui/card";
import { isDemoMode } from "@/lib/demo";
import { ResumeLeagueStrip } from "@/components/leagues/resume-league-strip";

export const dynamic = "force-dynamic";

export default async function LeaguesPage() {
  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch (error) {
    if (isAuthError(error)) {
      redirect(`/login?callbackUrl=${encodeURIComponent("/leagues")}`);
    }
    throw error;
  }

  let loadError: string | null = null;
  let leagues: LeaguePreview[] = [];

  try {
    leagues = await getLeaguesForUser(user.id);
    if (!leagues.length && isDemoMode) {
      await ensureDemoLeague(user.id);
      leagues = await getLeaguesForUser(user.id);
    }
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Unable to load leagues.";
  }

  const activeLeagues = leagues.filter((league) => league.status === "ACTIVE").length;
  const totalTeams = leagues.reduce((count, league) => count + league.teams.length, 0);
  const leaguesWithLiveMatch = leagues.filter((league) => league.matchups[0]?.status === "IN_PROGRESS").length;

  return (
    <div className="page-container page-stack">
      <PageHeader
        title="My Leagues"
        subtitle="Track live matchups, standings, and draft progress across every league."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Button size="md" trailingIcon={<span>＋</span>} href="/leagues/new">
              Create league
            </Button>
            {leagues.length ? (
              <Button size="md" intent="secondary" href={`/leagues/${leagues[0]!.id}`}>
                Jump back in
              </Button>
            ) : null}
          </div>
        }
      />

      <LeaguesOverview
        leagueCount={leagues.length}
        activeLeagues={activeLeagues}
        totalTeams={totalTeams}
        liveLeagues={leaguesWithLiveMatch}
      />

      <ResumeLeagueStrip leagues={leagues.map((league) => ({ id: league.id, name: league.name }))} />

      {loadError ? (
        <ErrorState message={loadError} />
      ) : leagues.length === 0 ? (
        <EmptyState />
      ) : (
        <LeagueGrid leagues={leagues} currentUserId={user.id} />
      )}
    </div>
  );
}

function LeaguesOverview({
  leagueCount,
  activeLeagues,
  totalTeams,
  liveLeagues,
}: {
  leagueCount: number;
  activeLeagues: number;
  totalTeams: number;
  liveLeagues: number;
}) {
  const metrics = [
    { label: "Leagues", value: leagueCount },
    { label: "Active", value: activeLeagues },
    { label: "Teams", value: totalTeams },
    { label: "Live now", value: liveLeagues },
  ];

  return (
    <Card className="p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric, index) => (
          <div key={metric.label} className={`stagger-item rounded-lg border border-soft bg-surface-soft p-4 ${staggerDelayClass(index)}`}>
            <p className="text-xs text-muted-foreground">{metric.label}</p>
            <p className="mt-1 font-mono text-2xl tabular-nums text-foreground">{metric.value}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function LeagueGrid({ leagues, currentUserId }: { leagues: LeaguePreview[]; currentUserId: string }) {
  const primaryLeague = leagues[0];
  const secondaryLeagues = leagues.slice(1);

  return (
    <div className="space-y-14">
      {primaryLeague ? (
        <PageSection
          eyebrow="Pinned"
          title="Featured league"
          description="Your most active league is front and center for quick return access."
          actions={<Link href={`/leagues/${primaryLeague.id}`} className="text-sm text-foreground">Go to league</Link>}
        >
          <div className={`stagger-item ${staggerDelayClass(0)}`}>
            <LeagueCard league={primaryLeague} currentUserId={currentUserId} highlight />
          </div>
        </PageSection>
      ) : null}

      {secondaryLeagues.length ? (
        <PageSection
          eyebrow="All leagues"
          title="All leagues"
          description="Switch between leagues without losing context."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            {secondaryLeagues.map((league, index) => (
              <div key={league.id} className={`stagger-item ${staggerDelayClass(index + 1)}`}>
                <LeagueCard league={league} currentUserId={currentUserId} />
              </div>
            ))}
          </div>
        </PageSection>
      ) : null}
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <PageSection
      eyebrow="Can’t reach leagues"
      title="We hit a snag loading your data"
      description="Make sure your database is running and seeded. You can still continue with local demo content."
      actions={
        <Button size="md" intent="secondary" href="/how-it-works">
          View setup guide
        </Button>
      }
    >
      <Card className="p-6 text-sm text-warning">
        <p>{message}</p>
      </Card>
    </PageSection>
  );
}

function EmptyState() {
  const templates = [
    { id: "rookie", label: "Rookie 6-team", description: "Lightweight league with smaller budget.", href: "/leagues/new?template=rookie" },
    { id: "standard", label: "Standard 10-team", description: "Balanced format for weekly play.", href: "/leagues/new?template=standard" },
    { id: "pro", label: "Pro 12-team", description: "Deep draft pool and tighter budget.", href: "/leagues/new?template=pro" },
  ];

  return (
    <PageSection
      eyebrow="No leagues yet"
      title="Launch your first league"
      description="Start from a template or create a custom format."
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <Button size="md" trailingIcon={<span>＋</span>} href="/leagues/new">
            Create league
          </Button>
          <Button size="md" intent="secondary" href="/leagues/demo">
            Explore demo league
          </Button>
        </div>
      }
    >
      <Card className="px-8 py-10 text-center text-muted-foreground">
        <p className="text-sm">
          No leagues yet. Create one to generate teams, standings, and your first draft board.
        </p>
      </Card>
      <div className="grid gap-3 sm:grid-cols-3">
        {templates.map((template, index) => (
          <Card key={template.id} className={`stagger-item space-y-2 p-4 ${staggerDelayClass(index)}`}>
            <p className="text-sm font-semibold text-foreground">{template.label}</p>
            <p className="text-xs text-muted-foreground">{template.description}</p>
            <Button href={template.href} intent="secondary" size="sm">
              Use template
            </Button>
          </Card>
        ))}
      </div>
    </PageSection>
  );
}

function staggerDelayClass(index: number) {
  return `stagger-delay-${Math.min(index, 7)}`;
}
