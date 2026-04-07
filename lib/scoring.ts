import { prisma } from "@/lib/db/client";
import { fetchQuotes } from "@/lib/finnhub";
import { logMetricCounter } from "@/lib/api/logger";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";
import {
  evaluateLeagueIntegrity,
  type LeagueIntegrityIssue,
  type LeagueLedgerDiagnostic,
  type LeagueMatchupDiagnostic,
} from "@/lib/league-integrity";
import type { Quote } from "@/lib/market-types";
import { getStoredQuotes } from "@/lib/quote-store";
import { isScoringIntegrityGuardEnforced } from "@/lib/scoring-integrity-policy";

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
  standingsChanged: number;
  integrityIssueCount: number;
  integrityGuardBlocked: boolean;
  integrityIssuesSample: LeagueIntegrityIssue[];
  ledgerDiagnosticCount: number;
  ledgerDiagnosticsSample: LeagueLedgerDiagnostic[];
  matchupDiagnosticCount: number;
  matchupDiagnosticsSample: LeagueMatchupDiagnostic[];
};

export type PortfolioHoldingInput = {
  symbol: string;
  quantity: number;
  fallbackPrice: number;
};

type SnapshotHolding = PortfolioHoldingInput;

type ScoredHolding = {
  symbol: string;
  quantity: number;
  price: number;
  value: number;
  source: "api" | "fallback" | "holding";
  quoteUpdatedAt: string | null;
};

type StoredValuationSide = {
  teamId: string;
  holdings: ScoredHolding[];
};

type StoredValuation = {
  asOf: string;
  isFinal: boolean;
  home: StoredValuationSide;
  away: StoredValuationSide;
};

type StoredRosterSnapshot = {
  capturedAt: string;
  home: SnapshotHolding[];
  away: SnapshotHolding[];
};

type StoredScoreBreakdown = {
  generatedAt: string;
  rosterSnapshot?: StoredRosterSnapshot;
  valuation?: StoredValuation;
  home?: StoredValuationSide;
  away?: StoredValuationSide;
};

type ScoreContext = {
  matchup: {
    id: string;
    status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED";
    startDate: Date;
    endDate: Date;
    homeTeamId: string;
    awayTeamId: string;
  };
  existingBreakdown: StoredScoreBreakdown | null;
  rosterSnapshot: StoredRosterSnapshot;
  frozenValuation: StoredValuation | null;
};

export type ScoringSummary = {
  processedAt: string;
  leaguesProcessed: number;
  matchupsUpdated: number;
  teamsUpdated: number;
  standingsChanged: number;
  integrityGuardEnforced: boolean;
  integrityIssuesDetected: number;
  ledgerDiagnosticsDetected: number;
  matchupDiagnosticsDetected: number;
  integrityGuardBlockedLeagues: number;
  integrityGuardBlockedLeagueIds: string[];
  leagues: LeagueScoreSummary[];
};

function roundScore(value: number) {
  return Number(value.toFixed(4));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseScoredHoldings(value: unknown): ScoredHolding[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.symbol !== "string") {
      return [];
    }

    const quantity = toFiniteNumber(entry.quantity);
    const price = toFiniteNumber(entry.price);
    const parsedValue = toFiniteNumber(entry.value);
    if (quantity === null || price === null || parsedValue === null) {
      return [];
    }

    return [
      {
        symbol: entry.symbol.toUpperCase(),
        quantity,
        price,
        value: parsedValue,
        source:
          entry.source === "api" || entry.source === "fallback" || entry.source === "holding"
            ? entry.source
            : "holding",
        quoteUpdatedAt: typeof entry.quoteUpdatedAt === "string" ? entry.quoteUpdatedAt : null,
      },
    ];
  });
}

function parseSnapshotHoldings(value: unknown): SnapshotHolding[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.symbol !== "string") {
      return [];
    }

    const quantity = toFiniteNumber(entry.quantity);
    const fallbackPrice = toFiniteNumber(entry.fallbackPrice);
    if (quantity === null || fallbackPrice === null) {
      return [];
    }

    return [
      {
        symbol: entry.symbol.toUpperCase(),
        quantity,
        fallbackPrice,
      },
    ];
  });
}

function parseValuationSide(value: unknown): StoredValuationSide | null {
  if (!isRecord(value) || typeof value.teamId !== "string") {
    return null;
  }

  return {
    teamId: value.teamId,
    holdings: parseScoredHoldings(value.holdings),
  };
}

function readScoreBreakdown(value: unknown): StoredScoreBreakdown | null {
  if (!isRecord(value) || typeof value.generatedAt !== "string") {
    return null;
  }

  let rosterSnapshot: StoredRosterSnapshot | undefined;
  if (isRecord(value.rosterSnapshot) && typeof value.rosterSnapshot.capturedAt === "string") {
    rosterSnapshot = {
      capturedAt: value.rosterSnapshot.capturedAt,
      home: parseSnapshotHoldings(value.rosterSnapshot.home),
      away: parseSnapshotHoldings(value.rosterSnapshot.away),
    };
  }

  let valuation: StoredValuation | undefined;
  if (isRecord(value.valuation) && typeof value.valuation.asOf === "string") {
    const home = parseValuationSide(value.valuation.home);
    const away = parseValuationSide(value.valuation.away);
    if (home && away) {
      valuation = {
        asOf: value.valuation.asOf,
        isFinal: value.valuation.isFinal === true,
        home,
        away,
      };
    }
  }

  return {
    generatedAt: value.generatedAt,
    rosterSnapshot,
    valuation,
    home: parseValuationSide(value.home) ?? undefined,
    away: parseValuationSide(value.away) ?? undefined,
  };
}

function snapshotFromValuationSide(side: StoredValuationSide): SnapshotHolding[] {
  return side.holdings.map((holding) => ({
    symbol: holding.symbol.toUpperCase(),
    quantity: holding.quantity,
    fallbackPrice: holding.price,
  }));
}

function buildTeamSnapshot(team: {
  holdings: Array<{
    quantity: number;
    averageCost: number;
    lastPrice: number | null;
    asset: { symbol: string };
  }>;
}): SnapshotHolding[] {
  return team.holdings.map((holding) => ({
    symbol: holding.asset.symbol.toUpperCase(),
    quantity: holding.quantity,
    fallbackPrice: holding.lastPrice ?? holding.averageCost,
  }));
}

function buildRosterSnapshot(
  breakdown: StoredScoreBreakdown | null,
  homeTeam: {
    holdings: Array<{
      quantity: number;
      averageCost: number;
      lastPrice: number | null;
      asset: { symbol: string };
    }>;
  },
  awayTeam: {
    holdings: Array<{
      quantity: number;
      averageCost: number;
      lastPrice: number | null;
      asset: { symbol: string };
    }>;
  },
  capturedAt: string
): StoredRosterSnapshot {
  if (breakdown?.rosterSnapshot && (breakdown.rosterSnapshot.home.length > 0 || breakdown.rosterSnapshot.away.length > 0)) {
    return breakdown.rosterSnapshot;
  }

  if (breakdown?.valuation) {
    return {
      capturedAt: breakdown.valuation.asOf,
      home: snapshotFromValuationSide(breakdown.valuation.home),
      away: snapshotFromValuationSide(breakdown.valuation.away),
    };
  }

  if (breakdown?.home && breakdown?.away) {
    return {
      capturedAt: breakdown.generatedAt,
      home: snapshotFromValuationSide(breakdown.home),
      away: snapshotFromValuationSide(breakdown.away),
    };
  }

  return {
    capturedAt,
    home: buildTeamSnapshot(homeTeam),
    away: buildTeamSnapshot(awayTeam),
  };
}

function buildLegacyFinalValuation(
  breakdown: StoredScoreBreakdown | null,
  matchupStatus: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED"
): StoredValuation | null {
  if (!breakdown || breakdown.valuation || matchupStatus !== "COMPLETED" || !breakdown.home || !breakdown.away) {
    return null;
  }

  return {
    asOf: breakdown.generatedAt,
    isFinal: true,
    home: breakdown.home,
    away: breakdown.away,
  };
}

function buildValuationHoldings(
  snapshot: SnapshotHolding[],
  quoteBySymbol: Record<string, Quote | null>
): ScoredHolding[] {
  return snapshot.map((holding) => {
    const quote = quoteBySymbol[holding.symbol.toUpperCase()] ?? null;
    const price = quote?.price ?? holding.fallbackPrice;
    return {
      symbol: holding.symbol.toUpperCase(),
      quantity: holding.quantity,
      price: roundScore(price),
      value: roundScore(holding.quantity * price),
      source: quote?.source ?? "holding",
      quoteUpdatedAt: quote ? new Date(quote.updatedAt).toISOString() : null,
    };
  });
}

function computeValuationTotal(holdings: ScoredHolding[]) {
  return holdings.reduce((sum, holding) => sum + holding.value, 0);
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
  const startedAt = Date.now();
  const now = new Date();
  const nowIso = now.toISOString();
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
        include: {
          participants: {
            select: {
              matchupId: true,
              leagueId: true,
              teamId: true,
              week: true,
              slot: true,
              startDate: true,
              endDate: true,
            },
          },
        },
      },
      draftPicks: {
        select: {
          id: true,
          teamId: true,
          assetId: true,
        },
      },
      transactions: {
        select: {
          id: true,
          type: true,
          status: true,
          teamId: true,
          counterpartyTeamId: true,
          assetId: true,
          details: true,
        },
      },
      ledgerEntries: {
        select: {
          teamId: true,
          assetId: true,
          quantity: true,
          sourceType: true,
          sourceId: true,
          cashDelta: true,
          metadata: true,
        },
      },
    },
  });

  if (!league) {
    return null;
  }

  const integrityReport = evaluateLeagueIntegrity({
    leagueDraftBudget: league.draftBudget,
    teams: league.teams,
    draftPicks: league.draftPicks ?? [],
    transactions: league.transactions ?? [],
    matchups: league.matchups ?? [],
    matchupParticipants: league.matchups.flatMap((matchup) => matchup.participants ?? []),
    ledgerEntries: league.ledgerEntries ?? [],
  });
  const integrityIssues = integrityReport.primaryIssues;
  const integrityIssueCount = integrityReport.primaryIssueCount;
  const integrityGuardBlocked = integrityIssueCount > 0 && isScoringIntegrityGuardEnforced();
  const integrityIssuesSample = integrityReport.primaryIssuesSample;
  const ledgerDiagnosticCount = integrityReport.ledgerDiagnosticCount;
  const ledgerDiagnosticsSample = integrityReport.ledgerDiagnosticsSample;
  const matchupDiagnosticCount = integrityReport.matchupDiagnosticCount;
  const matchupDiagnosticsSample = integrityReport.matchupDiagnosticsSample;

  if (integrityIssueCount > 0) {
    logMetricCounter({
      component: "scoring",
      event: "integrity_issue_count",
      requestId: `scoring-${leagueId}`,
      method: "CRON",
      path: "/api/cron/score",
      details: {
        leagueId,
        count: integrityIssueCount,
        blocked: integrityGuardBlocked,
        sample: integrityIssuesSample,
      },
    });
  }

  if (ledgerDiagnosticCount > 0) {
    logMetricCounter({
      component: "scoring",
      event: "ledger_reconciliation_issue_count",
      requestId: `scoring-${leagueId}`,
      method: "CRON",
      path: "/api/cron/score",
      details: {
        leagueId,
        count: ledgerDiagnosticCount,
        sample: ledgerDiagnosticsSample,
      },
    });
  }

  if (matchupDiagnosticCount > 0) {
    logMetricCounter({
      component: "scoring",
      event: "matchup_constraint_issue_count",
      requestId: `scoring-${leagueId}`,
      method: "CRON",
      path: "/api/cron/score",
      details: {
        leagueId,
        count: matchupDiagnosticCount,
        sample: matchupDiagnosticsSample,
      },
    });
  }

  if (integrityGuardBlocked) {
    logMetricCounter({
      component: "scoring",
      event: "integrity_guard_blocked_count",
      requestId: `scoring-${leagueId}`,
      method: "CRON",
      path: "/api/cron/score",
      details: {
        leagueId,
        count: integrityIssueCount,
        sample: integrityIssuesSample,
      },
    });

    return {
      leagueId,
      matchupsUpdated: 0,
      teamsUpdated: 0,
      standingsChanged: 0,
      integrityIssueCount,
      integrityGuardBlocked: true,
      integrityIssuesSample,
      ledgerDiagnosticCount,
      ledgerDiagnosticsSample,
      matchupDiagnosticCount,
      matchupDiagnosticsSample,
    };
  }

  const teamById = new Map(league.teams.map((team) => [team.id, team]));
  const scoringContexts: ScoreContext[] = league.matchups.flatMap((matchup) => {
    const homeTeam = teamById.get(matchup.homeTeamId);
    const awayTeam = teamById.get(matchup.awayTeamId);
    if (!homeTeam || !awayTeam) {
      return [];
    }

    const existingBreakdown = readScoreBreakdown(matchup.scoreBreakdown);
    const rosterSnapshot = buildRosterSnapshot(existingBreakdown, homeTeam, awayTeam, nowIso);
    const frozenValuation =
      existingBreakdown?.valuation?.isFinal === true
        ? existingBreakdown.valuation
        : buildLegacyFinalValuation(existingBreakdown, matchup.status);

    return [
      {
        matchup: {
          id: matchup.id,
          status: matchup.status,
          startDate: matchup.startDate,
          endDate: matchup.endDate,
          homeTeamId: matchup.homeTeamId,
          awayTeamId: matchup.awayTeamId,
        },
        existingBreakdown,
        rosterSnapshot,
        frozenValuation,
      },
    ];
  });

  const symbols = Array.from(
    new Set(
      scoringContexts.flatMap((context) => {
        if (context.frozenValuation || now < context.matchup.startDate) {
          return [];
        }

        return [...context.rosterSnapshot.home, ...context.rosterSnapshot.away].map((holding) => holding.symbol.toUpperCase());
      })
    )
  );

  const storedQuotes = await getStoredQuotes(symbols);
  const missingSymbols = symbols.filter((symbol) => !storedQuotes[symbol]);
  const fetchedQuotes =
    missingSymbols.length > 0 && process.env.FINNHUB_API_KEY
      ? await fetchQuotes(missingSymbols)
      : {};
  const quotes = { ...storedQuotes, ...fetchedQuotes };
  const fallbackQuoteCount = Object.values(quotes).filter((quote) => quote?.source === "fallback").length;
  if (fallbackQuoteCount > 0) {
    logMetricCounter({
      component: "scoring",
      event: "fallback_quote_count",
      requestId: `scoring-${leagueId}`,
      method: "CRON",
      path: "/api/cron/score",
      details: {
        leagueId,
        count: fallbackQuoteCount,
      },
    });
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

  const matchupPayloads = scoringContexts.flatMap((context) => {
    if (!context.frozenValuation && now < context.matchup.startDate) {
      return [];
    }

    const valuation =
      context.frozenValuation ??
      {
        asOf: nowIso,
        isFinal: now >= context.matchup.endDate,
        home: {
          teamId: context.matchup.homeTeamId,
          holdings: buildValuationHoldings(context.rosterSnapshot.home, quotes),
        },
        away: {
          teamId: context.matchup.awayTeamId,
          holdings: buildValuationHoldings(context.rosterSnapshot.away, quotes),
        },
      };

    const homeScore = roundScore(computeValuationTotal(valuation.home.holdings));
    const awayScore = roundScore(computeValuationTotal(valuation.away.holdings));
    const status: "COMPLETED" | "IN_PROGRESS" = valuation.isFinal ? "COMPLETED" : "IN_PROGRESS";

    const homeAggregate = aggregates.get(context.matchup.homeTeamId);
    const awayAggregate = aggregates.get(context.matchup.awayTeamId);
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

    return [
      {
        id: context.matchup.id,
        homeScore,
        awayScore,
        status,
        scoreBreakdown: {
          generatedAt: nowIso,
          rosterSnapshot: context.rosterSnapshot,
          valuation,
        },
      },
    ];
  });

  await runSerializableTransaction(
    async (tx) => {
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
    },
    {
      retryMeta: {
        component: "scoring",
        requestId: `scoring-${leagueId}`,
        method: "CRON",
        path: "/api/cron/score",
      },
    }
  );

  const standingsChanged = league.teams.reduce((count, team) => {
    const aggregate = aggregates.get(team.id);
    if (!aggregate) {
      return count;
    }

    const nextPointsFor = roundScore(aggregate.pointsFor);
    const nextPointsAgainst = roundScore(aggregate.pointsAgainst);
    const nextStreak = computeStreak(aggregate.results);
    const changed =
      team.wins !== aggregate.wins ||
      team.losses !== aggregate.losses ||
      team.ties !== aggregate.ties ||
      roundScore(team.pointsFor) !== nextPointsFor ||
      roundScore(team.pointsAgainst) !== nextPointsAgainst ||
      team.streak !== nextStreak;

    return changed ? count + 1 : count;
  }, 0);

  const summary: LeagueScoreSummary = {
    leagueId,
    matchupsUpdated: matchupPayloads.length,
    teamsUpdated: league.teams.length,
    standingsChanged,
    integrityIssueCount,
    integrityGuardBlocked: false,
    integrityIssuesSample,
    ledgerDiagnosticCount,
    ledgerDiagnosticsSample,
    matchupDiagnosticCount,
    matchupDiagnosticsSample,
  };

  logMetricCounter({
    component: "scoring",
    event: "scoring_run_latency_ms",
    requestId: `scoring-${leagueId}`,
    method: "CRON",
    path: "/api/cron/score",
    details: {
      leagueId,
      latencyMs: Date.now() - startedAt,
    },
  });

  return summary;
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

  const integrityGuardBlockedLeagueIds = summaries
    .filter((item) => item.integrityGuardBlocked)
    .map((item) => item.leagueId);

  return {
    processedAt: new Date().toISOString(),
    leaguesProcessed: summaries.length,
    matchupsUpdated: summaries.reduce((sum, item) => sum + item.matchupsUpdated, 0),
    teamsUpdated: summaries.reduce((sum, item) => sum + item.teamsUpdated, 0),
    standingsChanged: summaries.reduce((sum, item) => sum + item.standingsChanged, 0),
    integrityGuardEnforced: isScoringIntegrityGuardEnforced(),
    integrityIssuesDetected: summaries.reduce((sum, item) => sum + item.integrityIssueCount, 0),
    ledgerDiagnosticsDetected: summaries.reduce((sum, item) => sum + item.ledgerDiagnosticCount, 0),
    matchupDiagnosticsDetected: summaries.reduce((sum, item) => sum + item.matchupDiagnosticCount, 0),
    integrityGuardBlockedLeagues: integrityGuardBlockedLeagueIds.length,
    integrityGuardBlockedLeagueIds,
    leagues: summaries,
  };
}
