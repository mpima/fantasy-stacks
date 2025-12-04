import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageSection } from "@/components/ui/page-section";
import { MarketTicker } from "@/components/dashboard/market-ticker";
import { QuickStartForm } from "@/components/quick-start-form";
import { prisma } from "@/lib/db/client";

export default async function Home() {
  const { tickerSymbols, matchup } = await getHomeData();

  return (
    <div className="page-container page-stack">
      <HeroSection tickerSymbols={tickerSymbols} />
      {matchup ? <LiveShowcase matchup={matchup} /> : null}
      <QuickStart />
    </div>
  );
}

async function getHomeData() {
  try {
    const [assets, matchup] = await Promise.all([
      prisma.asset.findMany({
        where: { isActive: true },
        orderBy: { symbol: "asc" },
        take: 6,
        select: { symbol: true },
      }),
      prisma.matchup.findFirst({
        where: { status: { in: ["IN_PROGRESS", "COMPLETED"] } },
        include: {
          league: true,
          homeTeam: true,
          awayTeam: true,
        },
        orderBy: [{ startDate: "desc" }],
      }),
    ]);

    return {
      tickerSymbols: assets.length
        ? assets.map((asset) => asset.symbol)
        : ["AAPL", "MSFT", "GOOGL", "NVDA", "TSLA", "AMZN"],
      matchup,
    };
  } catch {
    // Fallback to static symbols if the database is unreachable; omit the matchup.
    return {
      tickerSymbols: ["AAPL", "MSFT", "GOOGL", "NVDA", "TSLA", "AMZN"],
      matchup: null,
    };
  }
}

function HeroSection({ tickerSymbols }: { tickerSymbols: string[] }) {
  return (
    <PageSection className="pt-0">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-8">
          <Badge tone="accent" soft className="text-[11px] tracking-[0.32em]">
            FantasyStacks · ALPHA
          </Badge>
          <div className="space-y-5">
            <h1>Fantasy sports energy, powered by the markets.</h1>
            <p className="text-lg text-muted-foreground">
              Build leagues around stocks, draft live, and compete in weekly matchups that mirror Sunday football—reimagined for the trading floor.
            </p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Button size="lg" className="px-8" trailingIcon={<ArrowRight className="h-4 w-4" />} href="/leagues/new">
              Create a league
            </Button>
            <Button intent="secondary" size="lg" className="px-8" href="/leagues">
              View my leagues
            </Button>
          </div>
        </div>

        <Card className="space-y-4 p-6">
          <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Live market pulse</p>
          <p className="text-sm text-muted-foreground">
            Quotes refresh continuously inside the app. Add your Finnhub API key to mirror real data or stay on curated demo quotes.
          </p>
          <MarketTicker symbols={tickerSymbols} />
        </Card>
      </div>
    </PageSection>
  );
}

type LiveMatchup = NonNullable<Awaited<ReturnType<typeof getHomeData>>["matchup"]>;

function LiveShowcase({ matchup }: { matchup: LiveMatchup }) {
  return (
    <PageSection
      eyebrow="Live matchup"
      title={`${matchup.homeTeam?.name ?? "Team"} vs ${matchup.awayTeam?.name ?? "Team"}`}
      description={`Pulled straight from ${matchup.league?.name}. Scores update as holdings move.`}
      actions={
        <Button size="md" intent="secondary" href={`/leagues/${matchup.leagueId}`}>
          Open league
        </Button>
      }
    >
      <Card className="space-y-8 p-8">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Week {matchup.week}</p>
            <h3 className="text-2xl font-semibold text-foreground">{matchup.league?.name}</h3>
          </div>
          <Badge tone={matchup.status === "IN_PROGRESS" ? "accent" : "outline"}>
            {matchup.status.replace(/_/g, " ")}
          </Badge>
        </header>

        <div className="grid gap-6 sm:grid-cols-2">
          <ScoreTile name={matchup.homeTeam?.name ?? "Home"} score={matchup.homeScore} projected={matchup.homeProjected} />
          <ScoreTile name={matchup.awayTeam?.name ?? "Away"} score={matchup.awayScore} projected={matchup.awayProjected} />
        </div>

        <p className="text-sm text-muted-foreground">
          Scores derived from holdings across both teams. Keep drafting, and we’ll keep tallying.
        </p>
      </Card>
    </PageSection>
  );
}

function ScoreTile({ name, score, projected }: { name: string; score?: number | null; projected?: number | null }) {
  return (
    <div className="rounded-2xl border border-soft bg-surface-soft p-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Projected {typeof projected === "number" ? projected.toFixed(1) : "—"}</p>
      </div>
      <div className="mt-4 space-y-2">
        <h3 className="text-xl font-semibold text-foreground">{name}</h3>
        <p className="text-4xl font-semibold text-foreground">{typeof score === "number" ? score.toFixed(1) : "—"}</p>
      </div>
    </div>
  );
}

function QuickStart() {
  return (
    <PageSection
      eyebrow="Quick start"
      title="Claim a guest username and explore"
      description="FantasyStacks keeps things effortless. Save a username to sync leagues on this device—upgrade to a full account whenever you're ready."
      actions={<Button size="md" className="px-6" intent="secondary" href="/leagues">Go to my leagues</Button>}
    >
      <Card className="grid gap-8 p-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="space-y-5">
          <h3 className="text-xl font-semibold text-foreground">Guest access</h3>
          <p className="text-sm text-muted-foreground">
            Choose a username to join leagues instantly. We&rsquo;ll save it locally so your standings and rosters stay in sync.
          </p>
          <QuickStartForm />
        </div>
        <div className="space-y-4 rounded-3xl border border-soft bg-surface-soft p-6 text-sm text-muted-foreground">
          <h4 className="text-base font-semibold text-foreground">What happens next?</h4>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-accent" />
              Join live demo leagues instantly—no commitments.
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-accent" />
              Upgrade to a full profile whenever you&rsquo;re ready to invite friends.
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-accent" />
              We store guest access in your browser only—no spam, no surprises.
            </li>
          </ul>
        </div>
      </Card>
    </PageSection>
  );
}
