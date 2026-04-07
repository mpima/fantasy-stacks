import { forbidden, notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { DraftRoom } from "@/components/draft/draft-room";
import { LeaguePresenceTracker } from "@/components/leagues/league-presence-tracker";
import { TrustFooter } from "@/components/ui/trust-footer";
import { getLeagueDashboardSafe } from "@/lib/db/leagues";
import { prisma } from "@/lib/db/client";
import { requireRequestUser, isAuthError } from "@/lib/current-user";
import { fetchQuotes } from "@/lib/finnhub";
import { assertLeagueAccess } from "@/lib/authz";
import { isHttpError } from "@/lib/http-error";
import type { Prisma } from "@prisma/client";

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
  change: number;
  high: number;
  low: number;
  open: number;
  previousClose: number;
  source: "api" | "fallback";
  updatedAt: number;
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
      const change = quote?.change ?? 0;
      const previousClose = quote?.previousClose ?? price;
      const open = quote?.open ?? previousClose;
      const high = quote?.high ?? price;
      const low = quote?.low ?? price;
      const source = quote?.source ?? "fallback";
      const updatedAt = quote?.updatedAt ?? Date.now();

      return { ...asset, price, percentChange, change, high, low, open, previousClose, source, updatedAt };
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
  const trust = await getDraftTrustMetadata(league.id, assets.map((asset) => asset.symbol), league.matchups);
  const hasMinimumTeams = league.teams.length >= 2;
  const picksMade = league.draftPicks.filter((pick) => Boolean(pick.assetId)).length;

  return (
    <div className="page-container page-stack">
      <LeaguePresenceTracker leagueId={league.id} leagueName={league.name} />
      <PageHeader
        title={`${league.name} draft room`}
        subtitle="Live draft board with server-enforced pick order."
        actions={
          <div className="flex gap-3">
            <Button intent="secondary" href={`/leagues/${league.id}`}>
              Back to league
            </Button>
            <Button intent="ghost" href="/help">
              Help
            </Button>
          </div>
        }
      />

      <PageSection
        eyebrow="Draft board"
        title="Live picks"
        description={`${league.teams.length} teams · ${picksMade} picks made · ${hasMinimumTeams ? "ready" : "waiting for more teams"}`}
        actions={<Badge tone="accent">{league.teams.length} teams · snake order</Badge>}
      >
        <DraftRoom initialLeague={league} assets={assets} leagueId={league.id} />
      </PageSection>

      <TrustFooter scoreUpdatedAt={trust.scoreUpdatedAt} quoteUpdatedAt={trust.quoteUpdatedAt} quoteSource={trust.quoteSource} />
    </div>
  );
}

function extractGeneratedAt(scoreBreakdown: Prisma.JsonValue | null): Date | null {
  if (!scoreBreakdown || typeof scoreBreakdown !== "object" || Array.isArray(scoreBreakdown)) {
    return null;
  }

  const generatedAt = (scoreBreakdown as Record<string, unknown>).generatedAt;
  if (typeof generatedAt !== "string") return null;
  const date = new Date(generatedAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function getDraftTrustMetadata(leagueId: string, symbols: string[], matchups: NonNullable<Awaited<ReturnType<typeof getLeagueDashboardSafe>>["league"]>["matchups"]) {
  const scoreUpdatedAt = [...matchups]
    .map((matchup) => extractGeneratedAt(matchup.scoreBreakdown))
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  const latestQuote = await prisma.quote.findFirst({
    where: {
      asset: {
        symbol: {
          in: symbols,
        },
      },
    },
    orderBy: { timestamp: "desc" },
    select: { timestamp: true, source: true },
  });

  return {
    leagueId,
    scoreUpdatedAt,
    quoteUpdatedAt: latestQuote?.timestamp ?? null,
    quoteSource: latestQuote?.source ?? null,
  };
}
