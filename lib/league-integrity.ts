import {
  findMatchupAdmissionConflict,
  validateLeagueMatchupIntegrity,
  type MatchupValidationInput,
} from "@/lib/matchup-policy";
import {
  reconcileHoldingsAgainstLedger,
  reconstructBudgetFromLedger,
  type LedgerReconciliationIssue,
} from "@/lib/ledger-reconciliation";

const QUANTITY_TOLERANCE = 0.000001;
const BUDGET_TOLERANCE = 0.0001;
const LEDGER_DIAGNOSTIC_SAMPLE_LIMIT = 5;
const MATCHUP_DIAGNOSTIC_SAMPLE_LIMIT = 5;
const PRIMARY_ISSUE_SAMPLE_LIMIT = 5;

export type LeagueIntegrityIssueCode =
  | "negative_budget"
  | "invalid_holding_quantity"
  | "orphan_holding"
  | "missing_holding"
  | "holding_quantity_mismatch"
  | "negative_expected_holding"
  | "malformed_completed_trade"
  | "self_matchup"
  | "invalid_matchup_window"
  | "duplicate_weekly_team"
  | "duplicate_logical_matchup";

export type LeagueLedgerDiagnosticCode =
  | "LEDGER_RECON_MISMATCH"
  | "LEDGER_INCOMPLETE_HISTORY"
  | "LEDGER_BUDGET_INCOMPLETE_HISTORY"
  | "LEDGER_BUDGET_RECON_MISMATCH";

export type LeagueMatchupDiagnosticCode =
  | "MATCHUP_PARTICIPANT_MISSING"
  | "MATCHUP_PARTICIPANT_DRIFT"
  | "MATCHUP_OVERLAPPING_WINDOW";

export type LeagueIntegrityIssue = {
  code: LeagueIntegrityIssueCode;
  teamId?: string;
  assetId?: string;
  transactionId?: string;
  matchupId?: string;
  conflictingMatchupId?: string;
  actualQuantity?: number;
  expectedQuantity?: number;
  budget?: number;
  week?: number;
};

export type LeagueLedgerDiagnostic = {
  code: LeagueLedgerDiagnosticCode;
  teamId?: string;
  assetId?: string;
  sourceType?: "DRAFT_PICK" | "TRANSACTION";
  sourceId?: string;
  actualQuantity?: number;
  expectedQuantity?: number;
  actualBudget?: number;
  expectedBudget?: number;
  unknownCashEventCount?: number;
  reason?: string;
};

export type LeagueMatchupDiagnostic = {
  code: LeagueMatchupDiagnosticCode;
  matchupId?: string;
  conflictingMatchupId?: string;
  teamId?: string;
  week?: number;
  slot?: "HOME" | "AWAY";
  actualTeamId?: string;
  expectedTeamId?: string;
  reason?: string;
};

export type LeagueIntegrityReport = {
  primaryIssueCount: number;
  primaryIssues: LeagueIntegrityIssue[];
  primaryIssuesSample: LeagueIntegrityIssue[];
  ledgerDiagnostics: LeagueLedgerDiagnostic[];
  ledgerDiagnosticCount: number;
  ledgerDiagnosticsSample: LeagueLedgerDiagnostic[];
  matchupDiagnostics: LeagueMatchupDiagnostic[];
  matchupDiagnosticCount: number;
  matchupDiagnosticsSample: LeagueMatchupDiagnostic[];
};

type IntegrityInput = {
  leagueDraftBudget?: number;
  teams: Array<{
    id: string;
    draftBudgetRemaining: number;
    holdings: Array<{
      assetId: string;
      quantity: number;
    }>;
  }>;
  draftPicks?: Array<{
    id?: string;
    teamId: string;
    assetId: string | null;
  }>;
  transactions?: Array<{
    id: string;
    type: string;
    status: string;
    teamId: string;
    counterpartyTeamId: string | null;
    assetId: string | null;
    details: unknown;
  }>;
  matchups?: Array<{
    id: string;
    week: number;
    homeTeamId: string;
    awayTeamId: string;
    startDate: Date;
    endDate: Date;
  }>;
  matchupParticipants?: Array<{
    matchupId: string;
    leagueId: string;
    teamId: string;
    week: number;
    slot: "HOME" | "AWAY";
    startDate: Date;
    endDate: Date;
  }>;
  ledgerEntries?: Array<{
    teamId: string;
    assetId: string | null;
    quantity: number;
    sourceType?: "DRAFT_PICK" | "TRANSACTION";
    sourceId?: string;
    cashDelta?: number | null;
    metadata?: unknown;
  }>;
};

function toTeamAssetKey(teamId: string, assetId: string) {
  return `${teamId}:${assetId}`;
}

function addExpectedQuantity(
  quantities: Map<string, number>,
  teamId: string,
  assetId: string,
  delta: number
) {
  const key = toTeamAssetKey(teamId, assetId);
  quantities.set(key, (quantities.get(key) ?? 0) + delta);
}

function quantitiesMatch(left: number, right: number) {
  return Math.abs(left - right) <= QUANTITY_TOLERANCE;
}

function budgetsMatch(left: number, right: number) {
  return Math.abs(left - right) <= BUDGET_TOLERANCE;
}

function parseTradeQuantity(details: unknown) {
  if (typeof details !== "object" || details === null || Array.isArray(details)) {
    return null;
  }

  const quantity = (details as { quantity?: unknown }).quantity;
  return typeof quantity === "number" && Number.isFinite(quantity) ? quantity : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLedgerHistoryIncomplete(entry: NonNullable<IntegrityInput["ledgerEntries"]>[number]) {
  if (entry.cashDelta === null || entry.cashDelta === undefined) {
    return true;
  }

  if (!isRecord(entry.metadata)) {
    return false;
  }

  return entry.metadata.backfilled === true && entry.metadata.priceUnavailable === true;
}

function toLedgerSourceKey(
  sourceType: "DRAFT_PICK" | "TRANSACTION",
  sourceId: string,
  teamId: string
) {
  return `${sourceType}:${sourceId}:${teamId}`;
}

function toDiagnosticKey(code: LeagueLedgerDiagnosticCode, teamId?: string, assetId?: string, sourceId?: string) {
  return `${code}:${teamId ?? "none"}:${assetId ?? "none"}:${sourceId ?? "none"}`;
}

function toMatchupDiagnosticKey(
  code: LeagueMatchupDiagnosticCode,
  matchupId?: string,
  conflictingMatchupId?: string,
  teamId?: string,
  slot?: "HOME" | "AWAY"
) {
  return [
    code,
    matchupId ?? "none",
    conflictingMatchupId ?? "none",
    teamId ?? "none",
    slot ?? "none",
  ].join(":");
}

function toLedgerMismatchDiagnostic(
  issue: LedgerReconciliationIssue
): LeagueLedgerDiagnostic {
  return {
    code: "LEDGER_RECON_MISMATCH",
    teamId: issue.teamId,
    assetId: issue.assetId,
    actualQuantity: issue.actualQuantity,
    expectedQuantity: issue.expectedQuantity,
    reason: issue.code,
  };
}

function instantsMatch(left: Date, right: Date) {
  return left.getTime() === right.getTime();
}

function buildMatchupDiagnostics(input: IntegrityInput): LeagueMatchupDiagnostic[] {
  const diagnostics: LeagueMatchupDiagnostic[] = [];
  const seenDiagnostics = new Set<string>();
  const matchups = [...(input.matchups ?? [])].sort(
    (left, right) => left.week - right.week || left.id.localeCompare(right.id)
  );
  const existingMatchups: MatchupValidationInput[] = [];
  const participantsByMatchupId = new Map<
    string,
    NonNullable<IntegrityInput["matchupParticipants"]>[number][]
  >();

  for (const participant of input.matchupParticipants ?? []) {
    const participants = participantsByMatchupId.get(participant.matchupId);
    if (participants) {
      participants.push(participant);
    } else {
      participantsByMatchupId.set(participant.matchupId, [participant]);
    }
  }

  for (const matchup of matchups) {
    const admissionConflict = findMatchupAdmissionConflict(existingMatchups, matchup);
    if (admissionConflict?.code === "overlapping_matchup_window") {
      const key = toMatchupDiagnosticKey(
        "MATCHUP_OVERLAPPING_WINDOW",
        matchup.id,
        admissionConflict.conflictingMatchupId,
        admissionConflict.teamId
      );
      if (!seenDiagnostics.has(key)) {
        seenDiagnostics.add(key);
        diagnostics.push({
          code: "MATCHUP_OVERLAPPING_WINDOW",
          matchupId: matchup.id,
          conflictingMatchupId: admissionConflict.conflictingMatchupId,
          teamId: admissionConflict.teamId,
          week: matchup.week,
          reason: "overlapping_matchup_window",
        });
      }
    }
    existingMatchups.push(matchup);

    const actualParticipants = participantsByMatchupId.get(matchup.id) ?? [];
    const expectedParticipants: Array<{
      slot: "HOME" | "AWAY";
      teamId: string;
    }> = [
      { slot: "HOME", teamId: matchup.homeTeamId },
      { slot: "AWAY", teamId: matchup.awayTeamId },
    ];

    for (const expectedParticipant of expectedParticipants) {
      const actualParticipant = actualParticipants.find(
        (participant) => participant.slot === expectedParticipant.slot
      );

      if (!actualParticipant) {
        const key = toMatchupDiagnosticKey(
          "MATCHUP_PARTICIPANT_MISSING",
          matchup.id,
          undefined,
          expectedParticipant.teamId,
          expectedParticipant.slot
        );
        if (!seenDiagnostics.has(key)) {
          seenDiagnostics.add(key);
          diagnostics.push({
            code: "MATCHUP_PARTICIPANT_MISSING",
            matchupId: matchup.id,
            teamId: expectedParticipant.teamId,
            week: matchup.week,
            slot: expectedParticipant.slot,
            expectedTeamId: expectedParticipant.teamId,
            reason: "missing_matchup_participant",
          });
        }
        continue;
      }

      const driftReasons: string[] = [];
      if (actualParticipant.teamId !== expectedParticipant.teamId) {
        driftReasons.push("team");
      }
      if (actualParticipant.week !== matchup.week) {
        driftReasons.push("week");
      }
      if (!instantsMatch(actualParticipant.startDate, matchup.startDate)) {
        driftReasons.push("startDate");
      }
      if (!instantsMatch(actualParticipant.endDate, matchup.endDate)) {
        driftReasons.push("endDate");
      }

      if (driftReasons.length > 0) {
        const key = toMatchupDiagnosticKey(
          "MATCHUP_PARTICIPANT_DRIFT",
          matchup.id,
          undefined,
          expectedParticipant.teamId,
          expectedParticipant.slot
        );
        if (!seenDiagnostics.has(key)) {
          seenDiagnostics.add(key);
          diagnostics.push({
            code: "MATCHUP_PARTICIPANT_DRIFT",
            matchupId: matchup.id,
            teamId: expectedParticipant.teamId,
            week: matchup.week,
            slot: expectedParticipant.slot,
            actualTeamId: actualParticipant.teamId,
            expectedTeamId: expectedParticipant.teamId,
            reason: driftReasons.join(","),
          });
        }
      }
    }
  }

  return diagnostics;
}

function validatePrimaryLeagueIntegrity(input: IntegrityInput): LeagueIntegrityIssue[] {
  const issues: LeagueIntegrityIssue[] = [];
  const expectedQuantities = new Map<string, number>();
  const actualQuantities = new Map<string, number>();

  for (const team of input.teams) {
    if (team.draftBudgetRemaining < 0) {
      issues.push({
        code: "negative_budget",
        teamId: team.id,
        budget: team.draftBudgetRemaining,
      });
    }

    for (const holding of team.holdings) {
      actualQuantities.set(toTeamAssetKey(team.id, holding.assetId), holding.quantity);

      if (!Number.isFinite(holding.quantity) || holding.quantity <= 0) {
        issues.push({
          code: "invalid_holding_quantity",
          teamId: team.id,
          assetId: holding.assetId,
          actualQuantity: holding.quantity,
        });
      }
    }
  }

  for (const draftPick of input.draftPicks ?? []) {
    if (!draftPick.assetId) {
      continue;
    }

    addExpectedQuantity(expectedQuantities, draftPick.teamId, draftPick.assetId, 1);
  }

  for (const transaction of input.transactions ?? []) {
    if (transaction.type !== "TRADE" || transaction.status !== "COMPLETED") {
      continue;
    }

    const quantity = parseTradeQuantity(transaction.details);
    if (
      !transaction.assetId ||
      !transaction.counterpartyTeamId ||
      quantity === null ||
      quantity <= 0
    ) {
      issues.push({
        code: "malformed_completed_trade",
        transactionId: transaction.id,
        teamId: transaction.teamId,
        assetId: transaction.assetId ?? undefined,
      });
      continue;
    }

    addExpectedQuantity(expectedQuantities, transaction.teamId, transaction.assetId, -quantity);
    addExpectedQuantity(expectedQuantities, transaction.counterpartyTeamId, transaction.assetId, quantity);
  }

  const keys = new Set([...expectedQuantities.keys(), ...actualQuantities.keys()]);
  for (const key of keys) {
    const [teamId, assetId] = key.split(":");
    const expectedQuantity = expectedQuantities.get(key) ?? 0;
    const actualQuantity = actualQuantities.get(key);

    if (expectedQuantity < -QUANTITY_TOLERANCE) {
      issues.push({
        code: "negative_expected_holding",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity: actualQuantity ?? 0,
      });
    }

    if (actualQuantity === undefined) {
      if (expectedQuantity > QUANTITY_TOLERANCE) {
        issues.push({
          code: "missing_holding",
          teamId,
          assetId,
          expectedQuantity,
          actualQuantity: 0,
        });
      }
      continue;
    }

    if (expectedQuantity <= QUANTITY_TOLERANCE && actualQuantity > QUANTITY_TOLERANCE) {
      issues.push({
        code: "orphan_holding",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity,
      });
      continue;
    }

    if (expectedQuantity > QUANTITY_TOLERANCE && !quantitiesMatch(actualQuantity, expectedQuantity)) {
      issues.push({
        code: "holding_quantity_mismatch",
        teamId,
        assetId,
        expectedQuantity,
        actualQuantity,
      });
    }
  }

  issues.push(...validateLeagueMatchupIntegrity(input.matchups ?? []));

  return issues;
}

function buildLedgerDiagnostics(input: IntegrityInput): LeagueLedgerDiagnostic[] {
  const diagnostics: LeagueLedgerDiagnostic[] = [];
  const seenDiagnostics = new Set<string>();
  const incompleteTeamAssetKeys = new Set<string>();
  const ledgerEntryKeys = new Set<string>();
  const ledgerEntries = input.ledgerEntries ?? [];
  const missingBudgetEventCountByTeam = new Map<string, number>();

  function incrementMissingBudgetEvent(teamId: string) {
    missingBudgetEventCountByTeam.set(teamId, (missingBudgetEventCountByTeam.get(teamId) ?? 0) + 1);
  }

  for (const ledgerEntry of ledgerEntries) {
    if (ledgerEntry.sourceType && ledgerEntry.sourceId) {
      ledgerEntryKeys.add(toLedgerSourceKey(ledgerEntry.sourceType, ledgerEntry.sourceId, ledgerEntry.teamId));
    }

    if (!ledgerEntry.assetId || !isLedgerHistoryIncomplete(ledgerEntry)) {
      continue;
    }

    incompleteTeamAssetKeys.add(toTeamAssetKey(ledgerEntry.teamId, ledgerEntry.assetId));
    const key = toDiagnosticKey(
      "LEDGER_INCOMPLETE_HISTORY",
      ledgerEntry.teamId,
      ledgerEntry.assetId,
      ledgerEntry.sourceId
    );
    if (seenDiagnostics.has(key)) {
      continue;
    }

    seenDiagnostics.add(key);
    diagnostics.push({
      code: "LEDGER_INCOMPLETE_HISTORY",
      teamId: ledgerEntry.teamId,
      assetId: ledgerEntry.assetId,
      sourceType: ledgerEntry.sourceType,
      sourceId: ledgerEntry.sourceId,
      reason: "legacy_history",
    });
  }

  for (const draftPick of input.draftPicks ?? []) {
    if (!draftPick.id || !draftPick.assetId) {
      continue;
    }

    const sourceKey = toLedgerSourceKey("DRAFT_PICK", draftPick.id, draftPick.teamId);
    if (ledgerEntryKeys.has(sourceKey)) {
      continue;
    }

    incompleteTeamAssetKeys.add(toTeamAssetKey(draftPick.teamId, draftPick.assetId));
    incrementMissingBudgetEvent(draftPick.teamId);
    const key = toDiagnosticKey("LEDGER_INCOMPLETE_HISTORY", draftPick.teamId, draftPick.assetId, draftPick.id);
    if (seenDiagnostics.has(key)) {
      continue;
    }

    seenDiagnostics.add(key);
    diagnostics.push({
      code: "LEDGER_INCOMPLETE_HISTORY",
      teamId: draftPick.teamId,
      assetId: draftPick.assetId,
      sourceType: "DRAFT_PICK",
      sourceId: draftPick.id,
      reason: "missing_ledger_entry",
    });
  }

  for (const transaction of input.transactions ?? []) {
    if (transaction.type !== "TRADE" || transaction.status !== "COMPLETED") {
      continue;
    }

    const quantity = parseTradeQuantity(transaction.details);
    if (!transaction.id || !transaction.assetId || !transaction.counterpartyTeamId || quantity === null || quantity <= 0) {
      continue;
    }

    const sellerSourceKey = toLedgerSourceKey("TRANSACTION", transaction.id, transaction.teamId);
    if (!ledgerEntryKeys.has(sellerSourceKey)) {
      incompleteTeamAssetKeys.add(toTeamAssetKey(transaction.teamId, transaction.assetId));
      incrementMissingBudgetEvent(transaction.teamId);
      const key = toDiagnosticKey(
        "LEDGER_INCOMPLETE_HISTORY",
        transaction.teamId,
        transaction.assetId,
        transaction.id
      );
      if (!seenDiagnostics.has(key)) {
        seenDiagnostics.add(key);
        diagnostics.push({
          code: "LEDGER_INCOMPLETE_HISTORY",
          teamId: transaction.teamId,
          assetId: transaction.assetId,
          sourceType: "TRANSACTION",
          sourceId: transaction.id,
          reason: "missing_ledger_entry",
        });
      }
    }

    const buyerSourceKey = toLedgerSourceKey(
      "TRANSACTION",
      transaction.id,
      transaction.counterpartyTeamId
    );
    if (!ledgerEntryKeys.has(buyerSourceKey)) {
      incompleteTeamAssetKeys.add(toTeamAssetKey(transaction.counterpartyTeamId, transaction.assetId));
      incrementMissingBudgetEvent(transaction.counterpartyTeamId);
      const key = toDiagnosticKey(
        "LEDGER_INCOMPLETE_HISTORY",
        transaction.counterpartyTeamId,
        transaction.assetId,
        transaction.id
      );
      if (!seenDiagnostics.has(key)) {
        seenDiagnostics.add(key);
        diagnostics.push({
          code: "LEDGER_INCOMPLETE_HISTORY",
          teamId: transaction.counterpartyTeamId,
          assetId: transaction.assetId,
          sourceType: "TRANSACTION",
          sourceId: transaction.id,
          reason: "missing_ledger_entry",
        });
      }
    }
  }

  const reconciliationIssues = reconcileHoldingsAgainstLedger({
    teams: input.teams,
    ledgerEntries,
  });

  for (const issue of reconciliationIssues) {
    const teamAssetKey = toTeamAssetKey(issue.teamId, issue.assetId);
    if (incompleteTeamAssetKeys.has(teamAssetKey)) {
      continue;
    }

    const diagnostic = toLedgerMismatchDiagnostic(issue);
    const key = toDiagnosticKey(diagnostic.code, diagnostic.teamId, diagnostic.assetId);
    if (seenDiagnostics.has(key)) {
      continue;
    }

    seenDiagnostics.add(key);
    diagnostics.push(diagnostic);
  }

  if (typeof input.leagueDraftBudget === "number" && Number.isFinite(input.leagueDraftBudget)) {
    for (const team of input.teams) {
      const budgetReconstruction = reconstructBudgetFromLedger({
        startingBudget: input.leagueDraftBudget,
        ledgerEntries: ledgerEntries
          .filter((entry) => entry.teamId === team.id)
          .map((entry) => ({
            cashDelta: entry.cashDelta ?? null,
          })),
      });
      const unknownCashEventCount =
        budgetReconstruction.unknownCashEventCount + (missingBudgetEventCountByTeam.get(team.id) ?? 0);

      if (unknownCashEventCount > 0) {
        const key = toDiagnosticKey("LEDGER_BUDGET_INCOMPLETE_HISTORY", team.id);
        if (!seenDiagnostics.has(key)) {
          seenDiagnostics.add(key);
          diagnostics.push({
            code: "LEDGER_BUDGET_INCOMPLETE_HISTORY",
            teamId: team.id,
            actualBudget: team.draftBudgetRemaining,
            expectedBudget: budgetReconstruction.reconstructedBudget,
            unknownCashEventCount,
            reason: "incomplete_cash_history",
          });
        }
        continue;
      }

      if (!budgetsMatch(team.draftBudgetRemaining, budgetReconstruction.reconstructedBudget)) {
        const key = toDiagnosticKey("LEDGER_BUDGET_RECON_MISMATCH", team.id);
        if (!seenDiagnostics.has(key)) {
          seenDiagnostics.add(key);
          diagnostics.push({
            code: "LEDGER_BUDGET_RECON_MISMATCH",
            teamId: team.id,
            actualBudget: team.draftBudgetRemaining,
            expectedBudget: budgetReconstruction.reconstructedBudget,
            unknownCashEventCount: 0,
            reason: "budget_reconstruction_mismatch",
          });
        }
      }
    }
  }

  return diagnostics;
}

export function evaluateLeagueIntegrity(input: IntegrityInput): LeagueIntegrityReport {
  const primaryIssues = validatePrimaryLeagueIntegrity(input);
  const ledgerDiagnostics = buildLedgerDiagnostics(input);
  const matchupDiagnostics = buildMatchupDiagnostics(input);

  return {
    primaryIssueCount: primaryIssues.length,
    primaryIssues,
    primaryIssuesSample: primaryIssues.slice(0, PRIMARY_ISSUE_SAMPLE_LIMIT),
    ledgerDiagnostics,
    ledgerDiagnosticCount: ledgerDiagnostics.length,
    ledgerDiagnosticsSample: ledgerDiagnostics.slice(0, LEDGER_DIAGNOSTIC_SAMPLE_LIMIT),
    matchupDiagnostics,
    matchupDiagnosticCount: matchupDiagnostics.length,
    matchupDiagnosticsSample: matchupDiagnostics.slice(0, MATCHUP_DIAGNOSTIC_SAMPLE_LIMIT),
  };
}

export function validateLeagueHoldingsIntegrity(input: IntegrityInput): LeagueIntegrityIssue[] {
  return validatePrimaryLeagueIntegrity(input);
}
