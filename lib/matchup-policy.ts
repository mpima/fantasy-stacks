import { HttpError } from "@/lib/http-error";

export type MatchupIntegrityIssueCode =
  | "self_matchup"
  | "invalid_matchup_window"
  | "duplicate_weekly_team"
  | "duplicate_logical_matchup";

export type MatchupIntegrityIssue = {
  code: MatchupIntegrityIssueCode;
  matchupId?: string;
  conflictingMatchupId?: string;
  teamId?: string;
  week: number;
};

type MatchupAdmissionConflictCode = MatchupIntegrityIssueCode | "overlapping_matchup_window";

type MatchupAdmissionConflict = Omit<MatchupIntegrityIssue, "code"> & {
  code: MatchupAdmissionConflictCode;
};

export type MatchupValidationInput = {
  id?: string;
  week: number;
  homeTeamId: string;
  awayTeamId: string;
  startDate: Date;
  endDate: Date;
};

export function normalizeMatchupPairKey(homeTeamId: string, awayTeamId: string) {
  return homeTeamId < awayTeamId ? `${homeTeamId}:${awayTeamId}` : `${awayTeamId}:${homeTeamId}`;
}

export function assertDistinctMatchupTeams(homeTeamId: string, awayTeamId: string) {
  if (homeTeamId !== awayTeamId) {
    return;
  }

  throw new HttpError(400, "A matchup must include two different teams.", {
    code: "self_matchup",
  });
}

export function assertCoherentMatchupWindow(startDate: Date, endDate: Date) {
  const startTime = startDate.getTime();
  const endTime = endDate.getTime();

  if (Number.isFinite(startTime) && Number.isFinite(endTime) && startTime < endTime) {
    return;
  }

  throw new HttpError(400, "Matchup endDate must be after startDate.", {
    code: "invalid_matchup_window",
  });
}

function getOverlappingTeamId(left: MatchupValidationInput, right: MatchupValidationInput) {
  if (left.homeTeamId === right.homeTeamId || left.homeTeamId === right.awayTeamId) {
    return left.homeTeamId;
  }

  if (left.awayTeamId === right.homeTeamId || left.awayTeamId === right.awayTeamId) {
    return left.awayTeamId;
  }

  return null;
}

function matchupWindowsOverlap(left: MatchupValidationInput, right: MatchupValidationInput) {
  return left.startDate < right.endDate && right.startDate < left.endDate;
}

export function findMatchupAdmissionConflict(
  existingMatchups: MatchupValidationInput[],
  requestedMatchup: MatchupValidationInput
): MatchupAdmissionConflict | null {
  const requestedPairKey = normalizeMatchupPairKey(requestedMatchup.homeTeamId, requestedMatchup.awayTeamId);

  for (const existingMatchup of existingMatchups) {
    const existingPairKey = normalizeMatchupPairKey(existingMatchup.homeTeamId, existingMatchup.awayTeamId);
    if (existingMatchup.week === requestedMatchup.week && existingPairKey === requestedPairKey) {
      return {
        code: "duplicate_logical_matchup",
        week: requestedMatchup.week,
        matchupId: requestedMatchup.id,
        conflictingMatchupId: existingMatchup.id,
      };
    }

    const teamId = getOverlappingTeamId(existingMatchup, requestedMatchup);
    if (teamId) {
      if (existingMatchup.week === requestedMatchup.week) {
        return {
          code: "duplicate_weekly_team",
          week: requestedMatchup.week,
          matchupId: requestedMatchup.id,
          conflictingMatchupId: existingMatchup.id,
          teamId,
        };
      }

      if (matchupWindowsOverlap(existingMatchup, requestedMatchup)) {
        return {
          code: "overlapping_matchup_window",
          week: requestedMatchup.week,
          matchupId: requestedMatchup.id,
          conflictingMatchupId: existingMatchup.id,
          teamId,
        };
      }
    }
  }

  return null;
}

export function assertMatchupAdmissionAllowed(
  existingMatchups: MatchupValidationInput[],
  requestedMatchup: MatchupValidationInput
) {
  assertDistinctMatchupTeams(requestedMatchup.homeTeamId, requestedMatchup.awayTeamId);
  assertCoherentMatchupWindow(requestedMatchup.startDate, requestedMatchup.endDate);

  const conflict = findMatchupAdmissionConflict(existingMatchups, requestedMatchup);
  if (!conflict) {
    return;
  }

  if (conflict.code === "duplicate_logical_matchup") {
    throw new HttpError(409, "A matchup between these teams already exists for this week.", {
      code: "duplicate_matchup_week",
      details: {
        week: requestedMatchup.week,
        conflictingMatchupId: conflict.conflictingMatchupId,
      },
    });
  }

  if (conflict.code === "overlapping_matchup_window") {
    throw new HttpError(409, "A team cannot appear in overlapping matchup windows.", {
      code: "team_window_conflict",
      details: {
        teamId: conflict.teamId,
        conflictingMatchupId: conflict.conflictingMatchupId,
      },
    });
  }

  throw new HttpError(409, "A team cannot appear in multiple matchups during the same week.", {
    code: "team_week_conflict",
    details: {
      week: requestedMatchup.week,
      teamId: conflict.teamId,
      conflictingMatchupId: conflict.conflictingMatchupId,
    },
  });
}

export function validateLeagueMatchupIntegrity(matchups: MatchupValidationInput[]): MatchupIntegrityIssue[] {
  const issues: MatchupIntegrityIssue[] = [];
  const pairByWeek = new Map<string, string>();
  const teamByWeek = new Map<string, string>();
  const orderedMatchups = [...matchups].sort(
    (left, right) => left.week - right.week || (left.id ?? "").localeCompare(right.id ?? "")
  );

  for (const matchup of orderedMatchups) {
    if (matchup.homeTeamId === matchup.awayTeamId) {
      issues.push({
        code: "self_matchup",
        week: matchup.week,
        matchupId: matchup.id,
        teamId: matchup.homeTeamId,
      });
    }

    const startTime = matchup.startDate.getTime();
    const endTime = matchup.endDate.getTime();
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime >= endTime) {
      issues.push({
        code: "invalid_matchup_window",
        week: matchup.week,
        matchupId: matchup.id,
      });
    }

    const pairKey = `${matchup.week}:${normalizeMatchupPairKey(matchup.homeTeamId, matchup.awayTeamId)}`;
    const existingPairMatchupId = pairByWeek.get(pairKey);
    if (existingPairMatchupId) {
      issues.push({
        code: "duplicate_logical_matchup",
        week: matchup.week,
        matchupId: matchup.id,
        conflictingMatchupId: existingPairMatchupId,
      });
    } else {
      pairByWeek.set(pairKey, matchup.id ?? pairKey);
    }

    for (const teamId of new Set([matchup.homeTeamId, matchup.awayTeamId])) {
      const teamWeekKey = `${matchup.week}:${teamId}`;
      const existingTeamMatchupId = teamByWeek.get(teamWeekKey);
      if (existingTeamMatchupId) {
        issues.push({
          code: "duplicate_weekly_team",
          week: matchup.week,
          matchupId: matchup.id,
          conflictingMatchupId: existingTeamMatchupId,
          teamId,
        });
      } else {
        teamByWeek.set(teamWeekKey, matchup.id ?? teamWeekKey);
      }
    }
  }

  return issues;
}
