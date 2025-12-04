import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { DraftRoom } from "@/components/draft/draft-room";
import { getLeagueDashboardSafe, ensureDemoLeague } from "@/lib/db/leagues";
import { prisma } from "@/lib/db/client";
import { requireRequestUser, isDemoMode } from "@/lib/current-user";

type DraftPageProps = {
  params: {
    leagueId: string;
  };
};

export default async function DraftPage({ params }: DraftPageProps) {
  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch {
    return (
      <div className="page-container page-stack">
        <PageHeader
          title="Database unavailable"
          subtitle="We couldn’t reach the database. Confirm DATABASE_URL, migrations, and seeds."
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
      redirect(`/leagues/${demo.id}/draft`);
    }
  }

  if (error === "db_unavailable") {
    return (
      <div className="page-container page-stack">
        <PageHeader
          title="Database unavailable"
          subtitle="We couldn’t reach the database. Confirm DATABASE_URL, migrations, and seeds."
          actions={
            <div className="flex gap-3">
              <Button intent="secondary" href="/support">
                Get help
              </Button>
              <Button href="/leagues">Back to leagues</Button>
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
          title="Draft room unavailable"
          subtitle={`We couldn’t find a league with ID “${leagueId}”. Jump into a demo league or create a new one.`}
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

  const assets = await prisma.asset.findMany({
    where: { isActive: true },
    orderBy: { symbol: "asc" },
    take: 8,
    select: { symbol: true, name: true },
  });

  return (
    <div className="page-container page-stack">
      <PageHeader
        title={`${league.name} draft room`}
        subtitle="Snake order updates as picks are logged."
        actions={
          <Button intent="secondary" href={`/leagues/${league.id}`}>
            Back to league
          </Button>
        }
      />

      <PageSection
        eyebrow="Draft command center"
        title="Live picks"
        description="Make a pick for the team on the clock. Demo mode auto-refreshes as you draft."
        actions={<Badge tone="accent">{league.teams.length} teams · snake order</Badge>}
      >
        <DraftRoom initialLeague={league} assets={assets} leagueId={league.id} />
      </PageSection>
    </div>
  );
}
