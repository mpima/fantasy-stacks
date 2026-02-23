import { forbidden, notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { DraftRoom } from "@/components/draft/draft-room";
import { getLeagueDashboardSafe } from "@/lib/db/leagues";
import { prisma } from "@/lib/db/client";
import { requireRequestUser, isAuthError } from "@/lib/current-user";
import { fetchQuotes } from "@/lib/finnhub";
import { assertLeagueAccess } from "@/lib/authz";
import { isHttpError } from "@/lib/http-error";

type DraftPageProps = {
  params: Promise<{
    leagueId: string;
  }>;
};

type RankedAsset = {
  symbol: string;
  name: string;
  price: number;
  percentChange: number;
  rank: number;
};

async function loadRankedAssets(limit = 120): Promise<RankedAsset[]> {
  const assets = await prisma.asset.findMany({
    where: { isActive: true },
    orderBy: { symbol: "asc" },
    take: limit,
    select: { symbol: true, name: true },
  });

  const symbols = assets.map((asset) => asset.symbol);
  const quotes = await fetchQuotes(symbols);

  const ranked = assets
    .map((asset) => {
      const quote = quotes[asset.symbol];
      const price = quote?.price ?? 0;
      const percentChange = quote?.percentChange ?? 0;
      return { ...asset, price, percentChange };
    })
    .sort((a, b) => {
      if (b.percentChange !== a.percentChange) return b.percentChange - a.percentChange;
      return b.price - a.price;
    })
    .map((asset, index) => ({ ...asset, rank: index + 1 }));

  return ranked;
}

export default async function DraftPage({ params }: DraftPageProps) {
  const { leagueId } = await params;
  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch (error) {
    if (isAuthError(error)) {
      redirect(`/login?callbackUrl=${encodeURIComponent(`/leagues/${leagueId}/draft`)}`);
    }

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
  const { league, error } = await getLeagueDashboardSafe(leagueId);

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

  try {
    await assertLeagueAccess(user.id, leagueId);
  } catch (error) {
    if (isHttpError(error)) {
      if (error.status === 403) {
        forbidden();
      }
      if (error.status === 404) {
        notFound();
      }
    }
    throw error;
  }

  if (!league) {
    notFound();
  }

  const assets = await loadRankedAssets(120);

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
