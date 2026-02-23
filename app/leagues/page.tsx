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

  return (
    <div className="page-container page-stack">
      <PageHeader
        title="My Leagues"
        subtitle="Track every head-to-head stock showdown across your fantasy portfolio."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Button size="md" className="px-6" trailingIcon={<span>＋</span>} href="/leagues/new">
              Create league
            </Button>
            {leagues.length ? (
              <Button size="md" intent="secondary" href={`/leagues/${leagues[0]!.id}`} className="px-6">
                Jump back in
              </Button>
            ) : null}
          </div>
        }
      />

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

function LeagueGrid({ leagues, currentUserId }: { leagues: LeaguePreview[]; currentUserId: string }) {
  const primaryLeague = leagues[0];
  const secondaryLeagues = leagues.slice(1);

  return (
    <div className="space-y-20">
      {primaryLeague ? (
        <PageSection
          eyebrow="Pinned"
          title="Featured league"
          description="Your most active league is front and center. Dive in to check live matchups, standings, and draft updates."
          actions={<Link href={`/leagues/${primaryLeague.id}`} className="text-foreground">Go to league</Link>}
        >
          <LeagueCard league={primaryLeague} currentUserId={currentUserId} highlight />
        </PageSection>
      ) : null}

      {secondaryLeagues.length ? (
        <PageSection
          eyebrow="All leagues"
          title="Keep tabs on every circuit"
          description="Switch between your market leagues without missing a live matchup."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            {secondaryLeagues.map((league) => (
              <LeagueCard key={league.id} league={league} currentUserId={currentUserId} />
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
      description="Make sure your database is running and seeded. You can keep working locally—the UI will fall back to demo data where possible."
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
  return (
    <PageSection
      eyebrow="No leagues yet"
      title="Launch your first market league"
      description="Create a private league for your crew or join a public circuit to draft alongside the community."
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <Button size="md" className="px-6" trailingIcon={<span>＋</span>} href="/leagues/new">
            Create league
          </Button>
          <Button size="md" intent="secondary" className="px-6" href="/leagues/demo">
            Explore demo league
          </Button>
        </div>
      }
    >
      <div className="surface-card px-8 py-12 text-center text-muted">
        <p className="text-sm text-muted" style={{ color: "var(--color-muted-soft)" }}>
          No leagues on the board yet. Tap create to spin up a new season and invite collaborators.
        </p>
      </div>
    </PageSection>
  );
}
