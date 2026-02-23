import { prisma } from "@/lib/db/client";
import { fetchQuotes } from "@/lib/finnhub";
import { getStoredQuotes } from "@/lib/quote-store";

type ResultCode = "W" | "L" | "T";

type TeamAggregate = {
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  results: ResultCode[];
};

type LeagueScoreSummary = {
  leagueId: string;
  matchupsUpdated: number;
  teamsUpdated: number;
};

export type PortfolioHoldingInput = {
  symbol: string;
  quantity: number;
  fallbackPrice: number;
};

export type ScoringSummary = {
  processedAt: string;
  leaguesProcessed: number;
  matchupsUpdated: number;
  teamsUpdated: number;
  leagues: LeagueScoreSummary[];
};

function roundScore(value: number) {
  return Number(value.toFixed(4));
}

export function computePortfolioValue(
  holdings: PortfolioHoldingInput[],
  quoteBySymbol: Record<string, { price: number } | null>
) {
  return holdings.reduce((sum, holding) => {
    const symbol = holding.symbol.toUpperCase();
    const quotePrice = quoteBySymbol[symbol]?.price;
    const price = quotePrice ?? holding.fallbackPrice;
    return sum + holding.quantity * price;
  }, 0);
}

export function computeStreak(results: ResultCode[]) {
  if (!results.length) {
    return 0;
  }

  const last = results[results.length - 1];
  if (!last || last === "T") {
    return 0;
  }

  let count = 0;
  for (let index = results.length - 1; index >= 0; index -= 1) {
    if (results[index] !== last) {
      break;
    }
    count += 1;
  }

  return last === "W" ? count : -count;
}

async function scoreLeague(leagueId: string): Promise<LeagueScoreSummary | null> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: {
      teams: {
        include: {
          holdings: {
            include: {
              asset: true,
            },
          },
        },
      },
      matchups: {
        orderBy: [{ week: "asc" }, { id: "asc" }],
      },
    },
  });

  if (!league) {
    return null;
  }

  const symbols = Array.from(
    new Set(
      league.teams.flatMap((team) => team.holdings.map((holding) => holding.asset.symbol.toUpperCase()))
    )
  );

  const storedQuotes = await getStoredQuotes(symbols);
  const missingSymbols = symbols.filter((symbol) => !storedQuotes[symbol]);
  const fetchedQuotes =
    missingSymbols.length > 0 && process.env.FINNHUB_API_KEY
      ? await fetchQuotes(missingSymbols)
      : {};
  const quotes = { ...storedQuotes, ...fetchedQuotes };

  const teamValues = new Map<string, number>();
  const scoreBreakdown = new Map<string, { symbol: string; quantity: number; price: number; value: number }[]>();

  for (const team of league.teams) {
    const holdingsBreakdown: { symbol: string; quantity: number; price: number; value: number }[] = [];
    const holdingsForValue: PortfolioHoldingInput[] = [];

    for (const holding of team.holdings) {
      const symbol = holding.asset.symbol.toUpperCase();
      const cachedQuote = quotes[symbol];
      const price = cachedQuote?.price ?? holding.lastPrice ?? holding.averageCost;
      const value = holding.quantity * price;

      holdingsBreakdown.push({
        symbol,
        quantity: holding.quantity,
        price: roundScore(price),
        value: roundScore(value),
      });
      holdingsForValue.push({
        symbol,
        quantity: holding.quantity,
        fallbackPrice: holding.lastPrice ?? holding.averageCost,
      });
    }

    const total = computePortfolioValue(holdingsForValue, quotes);
    teamValues.set(team.id, roundScore(total));
    scoreBreakdown.set(team.id, holdingsBreakdown);
  }

  const aggregates = new Map<string, TeamAggregate>(
    league.teams.map((team) => [
      team.id,
      {
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        results: [],
      },
    ])
  );

  const matchupPayloads = league.matchups.map((matchup) => {
    const homeScore = teamValues.get(matchup.homeTeamId) ?? 0;
    const awayScore = teamValues.get(matchup.awayTeamId) ?? 0;
    const nextStatus = matchup.status === "SCHEDULED" ? "IN_PROGRESS" : matchup.status;

    const homeAggregate = aggregates.get(matchup.homeTeamId);
    const awayAggregate = aggregates.get(matchup.awayTeamId);
    if (homeAggregate && awayAggregate) {
      homeAggregate.pointsFor += homeScore;
      homeAggregate.pointsAgainst += awayScore;
      awayAggregate.pointsFor += awayScore;
      awayAggregate.pointsAgainst += homeScore;

      if (homeScore > awayScore) {
        homeAggregate.wins += 1;
        awayAggregate.losses += 1;
        homeAggregate.results.push("W");
        awayAggregate.results.push("L");
      } else if (awayScore > homeScore) {
        awayAggregate.wins += 1;
        homeAggregate.losses += 1;
        awayAggregate.results.push("W");
        homeAggregate.results.push("L");
      } else {
        homeAggregate.ties += 1;
        awayAggregate.ties += 1;
        homeAggregate.results.push("T");
        awayAggregate.results.push("T");
      }
    }

    return {
      id: matchup.id,
      homeScore: roundScore(homeScore),
      awayScore: roundScore(awayScore),
      status: nextStatus,
      scoreBreakdown: {
        generatedAt: new Date().toISOString(),
        home: {
          teamId: matchup.homeTeamId,
          holdings: scoreBreakdown.get(matchup.homeTeamId) ?? [],
        },
        away: {
          teamId: matchup.awayTeamId,
          holdings: scoreBreakdown.get(matchup.awayTeamId) ?? [],
        },
      },
    };
  });

  await prisma.$transaction(async (tx) => {
    await Promise.all(
      matchupPayloads.map((matchup) =>
        tx.matchup.update({
          where: { id: matchup.id },
          data: {
            status: matchup.status,
            homeScore: matchup.homeScore,
            awayScore: matchup.awayScore,
            homeProjected: matchup.homeScore,
            awayProjected: matchup.awayScore,
            scoreBreakdown: matchup.scoreBreakdown,
          },
        })
      )
    );

    await Promise.all(
      league.teams.map((team) => {
        const aggregate = aggregates.get(team.id);
        if (!aggregate) {
          return Promise.resolve();
        }

        return tx.team.update({
          where: { id: team.id },
          data: {
            wins: aggregate.wins,
            losses: aggregate.losses,
            ties: aggregate.ties,
            pointsFor: roundScore(aggregate.pointsFor),
            pointsAgainst: roundScore(aggregate.pointsAgainst),
            streak: computeStreak(aggregate.results),
          },
        });
      })
    );
  });

  return {
    leagueId,
    matchupsUpdated: matchupPayloads.length,
    teamsUpdated: league.teams.length,
  };
}

export async function runScoringCycle(options?: { leagueId?: string }): Promise<ScoringSummary> {
  const targetLeagueIds =
    options?.leagueId !== undefined
      ? [options.leagueId]
      : (
          await prisma.league.findMany({
            select: { id: true },
            where: {
              status: {
                in: ["DRAFT", "ACTIVE", "COMPLETED"],
              },
            },
          })
        ).map((league) => league.id);

  const summaries: LeagueScoreSummary[] = [];
  for (const leagueId of targetLeagueIds) {
    const summary = await scoreLeague(leagueId);
    if (summary) {
      summaries.push(summary);
    }
  }

  return {
    processedAt: new Date().toISOString(),
    leaguesProcessed: summaries.length,
    matchupsUpdated: summaries.reduce((sum, item) => sum + item.matchupsUpdated, 0),
    teamsUpdated: summaries.reduce((sum, item) => sum + item.teamsUpdated, 0),
    leagues: summaries,
  };
}
