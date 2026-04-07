import { prisma } from "@/lib/db/client";
import {
  planBudgetRepairs,
  isBudgetRepairPlanExecutable,
  type BudgetRepairPlan,
} from "@/lib/budget-repair-planner";
import {
  evaluateLeagueIntegrity,
  type LeagueIntegrityIssue,
  type LeagueLedgerDiagnostic,
  type LeagueMatchupDiagnostic,
} from "@/lib/league-integrity";
import {
  buildRepairWorkflowDescriptor,
  type RepairWorkflowMetadata,
} from "@/lib/integrity-repair-workflow";
import { isScoringIntegrityGuardEnforced } from "@/lib/scoring-integrity-policy";

const ENTITY_SAMPLE_LIMIT = 10;
const REPAIR_PRIMITIVE_SAMPLE_LIMIT = 5;

export type IntegritySeverity = "CRITICAL" | "HIGH" | "MEDIUM";

type SeverityCounts = Record<IntegritySeverity, number>;

type AffectedEntities = {
  teamIds: string[];
  assetIds: string[];
  matchupIds: string[];
  transactionIds: string[];
};

export type IntegritySection<T> = {
  count: number;
  highestSeverity: IntegritySeverity | null;
  severityCounts: SeverityCounts;
  affectedEntities: AffectedEntities;
  sample: T[];
};

export type IntegrityRepairPrimitiveCode =
  | "RESYNC_HOLDINGS_FROM_LEDGER"
  | "RESYNC_BUDGET_FROM_LEDGER"
  | "REBUILD_MATCHUP_PARTICIPANTS";

export type OperatorPrimaryIssue = LeagueIntegrityIssue & {
  severity: IntegritySeverity;
  repair: RepairWorkflowMetadata | null;
};

export type OperatorLedgerDiagnostic = LeagueLedgerDiagnostic & {
  severity: IntegritySeverity;
  repair: RepairWorkflowMetadata | null;
};

export type OperatorMatchupDiagnostic = LeagueMatchupDiagnostic & {
  severity: IntegritySeverity;
  repair: RepairWorkflowMetadata | null;
};

export type OperatorBudgetRepairPlan = BudgetRepairPlan & {
  severity: IntegritySeverity;
  repair: RepairWorkflowMetadata | null;
};

export type IntegrityRepairPrimitive = {
  code: IntegrityRepairPrimitiveCode;
  severity: IntegritySeverity;
  scope: "TEAM" | "MATCHUP";
  teamId?: string;
  matchupId?: string;
  description: string;
  reason: string;
  executable: boolean;
  execution?: {
    method: "POST";
    path: string;
    workflow: RepairWorkflowMetadata;
  };
};

export type TeamIntegrityDrilldown = {
  teamId: string;
  primaryIssues: IntegritySection<OperatorPrimaryIssue>;
  ledgerDiagnostics: IntegritySection<OperatorLedgerDiagnostic>;
  budgetPlanning: IntegritySection<OperatorBudgetRepairPlan>;
  matchupDiagnostics: IntegritySection<OperatorMatchupDiagnostic>;
  repairPrimitives: IntegrityRepairPrimitive[];
};

export type LeagueIntegrityOperatorReport = {
  generatedAt: string;
  leagueId: string;
  scoringBlocked: boolean;
  integrityGuardEnforced: boolean;
  summary: {
    highestSeverity: IntegritySeverity | null;
    primaryIssueCount: number;
    ledgerDiagnosticCount: number;
    budgetPlanningCount: number;
    matchupDiagnosticCount: number;
    repairPrimitiveCount: number;
  };
  primaryIssues: IntegritySection<OperatorPrimaryIssue>;
  ledgerDiagnostics: IntegritySection<OperatorLedgerDiagnostic>;
  budgetPlanning: IntegritySection<OperatorBudgetRepairPlan>;
  matchupDiagnostics: IntegritySection<OperatorMatchupDiagnostic>;
  repairPrimitives: IntegrityRepairPrimitive[];
  teamDrilldown?: TeamIntegrityDrilldown;
};

type LeagueIntegritySnapshot = {
  id: string;
  draftBudget: number;
  teams: Array<{
    id: string;
    draftBudgetRemaining: number;
    holdings: Array<{
      assetId: string;
      quantity: number;
    }>;
  }>;
  matchups: Array<{
    id: string;
    week: number;
    homeTeamId: string;
    awayTeamId: string;
    startDate: Date;
    endDate: Date;
    participants: Array<{
      matchupId: string;
      leagueId: string;
      teamId: string;
      week: number;
      slot: "HOME" | "AWAY";
      startDate: Date;
      endDate: Date;
    }>;
  }>;
  draftPicks: Array<{
    id: string;
    teamId: string;
    assetId: string | null;
  }>;
  transactions: Array<{
    id: string;
    type: string;
    status: string;
    teamId: string;
    counterpartyTeamId: string | null;
    assetId: string | null;
    details: unknown;
  }>;
  ledgerEntries: Array<{
    teamId: string;
    assetId: string | null;
    quantity: number;
    sourceType?: "DRAFT_PICK" | "TRANSACTION";
    sourceId?: string;
    cashDelta?: number | null;
    metadata?: unknown;
  }>;
};

function createSeverityCounts(): SeverityCounts {
  return {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
  };
}

function severityRank(severity: IntegritySeverity) {
  if (severity === "CRITICAL") {
    return 3;
  }
  if (severity === "HIGH") {
    return 2;
  }
  return 1;
}

function pickHighestSeverity(...severities: Array<IntegritySeverity | null>) {
  return severities.reduce<IntegritySeverity | null>((highest, current) => {
    if (!current) {
      return highest;
    }
    if (!highest || severityRank(current) > severityRank(highest)) {
      return current;
    }
    return highest;
  }, null);
}

function pushBoundedUnique(target: string[], value: string | undefined) {
  if (!value || target.includes(value) || target.length >= ENTITY_SAMPLE_LIMIT) {
    return;
  }

  target.push(value);
}

function getPrimaryIssueSeverity(_issue: LeagueIntegrityIssue): IntegritySeverity {
  return "CRITICAL";
}

function getLedgerDiagnosticSeverity(diagnostic: LeagueLedgerDiagnostic): IntegritySeverity {
  if (
    diagnostic.code === "LEDGER_INCOMPLETE_HISTORY" ||
    diagnostic.code === "LEDGER_BUDGET_INCOMPLETE_HISTORY"
  ) {
    return "MEDIUM";
  }

  return "HIGH";
}

function getMatchupDiagnosticSeverity(_diagnostic: LeagueMatchupDiagnostic): IntegritySeverity {
  return "HIGH";
}

function getBudgetPlanningSeverity(plan: BudgetRepairPlan): IntegritySeverity {
  if (plan.classification === "SAFE_TO_REPAIR" && plan.repairNeeded) {
    return "HIGH";
  }

  if (plan.classification === "REQUIRES_MANUAL_INTERVENTION") {
    return "HIGH";
  }

  return "MEDIUM";
}

function buildSection<T>(options: {
  items: T[];
  getSeverity: (item: T) => IntegritySeverity;
  getAffectedEntities: (item: T) => Partial<AffectedEntities>;
  sampleLimit?: number;
}): IntegritySection<T> {
  const severityCounts = createSeverityCounts();
  const affectedEntities: AffectedEntities = {
    teamIds: [],
    assetIds: [],
    matchupIds: [],
    transactionIds: [],
  };
  let highestSeverity: IntegritySeverity | null = null;

  for (const item of options.items) {
    const severity = options.getSeverity(item);
    severityCounts[severity] += 1;
    if (!highestSeverity || severityRank(severity) > severityRank(highestSeverity)) {
      highestSeverity = severity;
    }

    const entities = options.getAffectedEntities(item);
    for (const teamId of entities.teamIds ?? []) {
      pushBoundedUnique(affectedEntities.teamIds, teamId);
    }
    for (const assetId of entities.assetIds ?? []) {
      pushBoundedUnique(affectedEntities.assetIds, assetId);
    }
    for (const matchupId of entities.matchupIds ?? []) {
      pushBoundedUnique(affectedEntities.matchupIds, matchupId);
    }
    for (const transactionId of entities.transactionIds ?? []) {
      pushBoundedUnique(affectedEntities.transactionIds, transactionId);
    }
  }

  return {
    count: options.items.length,
    highestSeverity,
    severityCounts,
    affectedEntities,
    sample: options.items.slice(0, options.sampleLimit ?? 5),
  };
}

function buildPrimaryIssuesSection(primaryIssues: OperatorPrimaryIssue[]) {
  return buildSection({
    items: primaryIssues,
    getSeverity: getPrimaryIssueSeverity,
    getAffectedEntities: (issue) => ({
      teamIds: issue.teamId ? [issue.teamId] : [],
      assetIds: issue.assetId ? [issue.assetId] : [],
      matchupIds: [issue.matchupId, issue.conflictingMatchupId].filter(
        (value): value is string => Boolean(value)
      ),
      transactionIds: issue.transactionId ? [issue.transactionId] : [],
    }),
  });
}

function buildLedgerDiagnosticsSection(ledgerDiagnostics: OperatorLedgerDiagnostic[]) {
  return buildSection({
    items: ledgerDiagnostics,
    getSeverity: getLedgerDiagnosticSeverity,
    getAffectedEntities: (diagnostic) => ({
      teamIds: diagnostic.teamId ? [diagnostic.teamId] : [],
      assetIds: diagnostic.assetId ? [diagnostic.assetId] : [],
      matchupIds: [],
      transactionIds:
        diagnostic.sourceType === "TRANSACTION" && diagnostic.sourceId
          ? [diagnostic.sourceId]
          : [],
    }),
  });
}

function buildMatchupDiagnosticsSection(matchupDiagnostics: OperatorMatchupDiagnostic[]) {
  return buildSection({
    items: matchupDiagnostics,
    getSeverity: getMatchupDiagnosticSeverity,
    getAffectedEntities: (diagnostic) => ({
      teamIds: diagnostic.teamId ? [diagnostic.teamId] : [],
      assetIds: [],
      matchupIds: [diagnostic.matchupId, diagnostic.conflictingMatchupId].filter(
        (value): value is string => Boolean(value)
      ),
      transactionIds: [],
    }),
  });
}

function buildBudgetPlanningSection(budgetPlans: OperatorBudgetRepairPlan[]) {
  return buildSection({
    items: budgetPlans,
    getSeverity: getBudgetPlanningSeverity,
    getAffectedEntities: (plan) => ({
      teamIds: [plan.teamId],
      assetIds: [],
      matchupIds: [],
      transactionIds: [],
    }),
  });
}

function shouldIncludeBudgetPlanInLeagueSection(plan: BudgetRepairPlan) {
  return plan.repairNeeded || plan.reconstructionState !== "FULLY_RECONSTRUCTABLE";
}

function getMatchupTeamMap(snapshot: LeagueIntegritySnapshot) {
  return new Map(
    snapshot.matchups.map((matchup) => [
      matchup.id,
      new Set([matchup.homeTeamId, matchup.awayTeamId]),
    ])
  );
}

function touchesTeam(
  teamId: string,
  matchupTeamMap: Map<string, Set<string>>,
  issue:
    | LeagueIntegrityIssue
    | LeagueLedgerDiagnostic
    | LeagueMatchupDiagnostic
) {
  if ("teamId" in issue && issue.teamId === teamId) {
    return true;
  }

  if ("matchupId" in issue && issue.matchupId && matchupTeamMap.get(issue.matchupId)?.has(teamId)) {
    return true;
  }

  if (
    "conflictingMatchupId" in issue &&
    issue.conflictingMatchupId &&
    matchupTeamMap.get(issue.conflictingMatchupId)?.has(teamId)
  ) {
    return true;
  }

  return false;
}

function buildRepairPath(leagueId: string) {
  return `/api/internal/leagues/${leagueId}/integrity/repair`;
}

function buildHoldingsRepairMetadata(options: {
  leagueId: string;
  teamId: string;
  diagnosticCode: string;
  executable: boolean;
  generatedAt: string;
}) {
  return buildRepairWorkflowDescriptor({
    leagueId: options.leagueId,
    repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
    diagnosticCode: options.diagnosticCode,
    executable: options.executable,
    generatedAt: options.generatedAt,
    body: {
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      teamId: options.teamId,
    },
  });
}

function buildBudgetRepairMetadata(options: {
  leagueId: string;
  teamId: string;
  diagnosticCode: string;
  executable: boolean;
  generatedAt: string;
}) {
  return buildRepairWorkflowDescriptor({
    leagueId: options.leagueId,
    repairCode: "RESYNC_BUDGET_FROM_LEDGER",
    diagnosticCode: options.diagnosticCode,
    executable: options.executable,
    generatedAt: options.generatedAt,
    body: {
      code: "RESYNC_BUDGET_FROM_LEDGER",
      teamId: options.teamId,
    },
  });
}

function buildMatchupRepairMetadata(options: {
  leagueId: string;
  matchupId: string;
  diagnosticCode: string;
  executable: boolean;
  generatedAt: string;
}) {
  return buildRepairWorkflowDescriptor({
    leagueId: options.leagueId,
    repairCode: "REBUILD_MATCHUP_PARTICIPANTS",
    diagnosticCode: options.diagnosticCode,
    executable: options.executable,
    generatedAt: options.generatedAt,
    body: {
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      matchupId: options.matchupId,
    },
  });
}

function isHoldingsRepairPrimaryIssue(issue: LeagueIntegrityIssue) {
  return (
    (issue.code === "holding_quantity_mismatch" ||
      issue.code === "missing_holding" ||
      issue.code === "orphan_holding" ||
      issue.code === "negative_expected_holding") &&
    Boolean(issue.teamId)
  );
}

function enrichPrimaryIssues(options: {
  leagueId: string;
  generatedAt: string;
  primaryIssues: LeagueIntegrityIssue[];
  executableHoldingsRepairTeamIds: Set<string>;
}): OperatorPrimaryIssue[] {
  return options.primaryIssues.map((issue) => ({
    ...issue,
    severity: getPrimaryIssueSeverity(issue),
    repair:
      isHoldingsRepairPrimaryIssue(issue) && issue.teamId
        ? buildHoldingsRepairMetadata({
            leagueId: options.leagueId,
            teamId: issue.teamId,
            diagnosticCode: issue.code,
            executable: options.executableHoldingsRepairTeamIds.has(issue.teamId),
            generatedAt: options.generatedAt,
          })
        : null,
  }));
}

function enrichLedgerDiagnostics(options: {
  leagueId: string;
  generatedAt: string;
  ledgerDiagnostics: LeagueLedgerDiagnostic[];
  executableHoldingsRepairTeamIds: Set<string>;
  budgetPlansByTeamId: Map<string, BudgetRepairPlan>;
}): OperatorLedgerDiagnostic[] {
  return options.ledgerDiagnostics.map((diagnostic) => {
    if (
      (diagnostic.code === "LEDGER_RECON_MISMATCH" ||
        diagnostic.code === "LEDGER_INCOMPLETE_HISTORY") &&
      diagnostic.teamId
    ) {
      return {
        ...diagnostic,
        severity: getLedgerDiagnosticSeverity(diagnostic),
        repair: buildHoldingsRepairMetadata({
          leagueId: options.leagueId,
          teamId: diagnostic.teamId,
          diagnosticCode: diagnostic.code,
          executable:
            diagnostic.code === "LEDGER_RECON_MISMATCH" &&
            options.executableHoldingsRepairTeamIds.has(diagnostic.teamId),
          generatedAt: options.generatedAt,
        }),
      };
    }

    if (
      (diagnostic.code === "LEDGER_BUDGET_RECON_MISMATCH" ||
        diagnostic.code === "LEDGER_BUDGET_INCOMPLETE_HISTORY") &&
      diagnostic.teamId
    ) {
      const budgetPlan = options.budgetPlansByTeamId.get(diagnostic.teamId);
      return {
        ...diagnostic,
        severity: getLedgerDiagnosticSeverity(diagnostic),
        repair: buildBudgetRepairMetadata({
          leagueId: options.leagueId,
          teamId: diagnostic.teamId,
          diagnosticCode: diagnostic.code,
          executable: Boolean(
            budgetPlan &&
              budgetPlan.repairNeeded &&
              isBudgetRepairPlanExecutable(budgetPlan)
          ),
          generatedAt: options.generatedAt,
        }),
      };
    }

    return {
      ...diagnostic,
      severity: getLedgerDiagnosticSeverity(diagnostic),
      repair: null,
    };
  });
}

function enrichBudgetPlans(options: {
  leagueId: string;
  generatedAt: string;
  budgetPlans: BudgetRepairPlan[];
}): OperatorBudgetRepairPlan[] {
  return options.budgetPlans.map((plan) => ({
    ...plan,
    severity: getBudgetPlanningSeverity(plan),
    repair: plan.repairNeeded
      ? buildBudgetRepairMetadata({
          leagueId: options.leagueId,
          teamId: plan.teamId,
          diagnosticCode: plan.reconstructionState,
          executable: isBudgetRepairPlanExecutable(plan),
          generatedAt: options.generatedAt,
        })
      : null,
  }));
}

function enrichMatchupDiagnostics(options: {
  leagueId: string;
  generatedAt: string;
  matchupDiagnostics: LeagueMatchupDiagnostic[];
}): OperatorMatchupDiagnostic[] {
  return options.matchupDiagnostics.map((diagnostic) => ({
    ...diagnostic,
    severity: getMatchupDiagnosticSeverity(diagnostic),
    repair:
      (diagnostic.code === "MATCHUP_PARTICIPANT_MISSING" ||
        diagnostic.code === "MATCHUP_PARTICIPANT_DRIFT") &&
      diagnostic.matchupId
        ? buildMatchupRepairMetadata({
            leagueId: options.leagueId,
            matchupId: diagnostic.matchupId,
            diagnosticCode: diagnostic.code,
            executable: true,
            generatedAt: options.generatedAt,
          })
        : null,
  }));
}

function buildRepairPrimitives(options: {
  leagueId: string;
  primaryIssues: OperatorPrimaryIssue[];
  ledgerDiagnostics: OperatorLedgerDiagnostic[];
  budgetPlans: OperatorBudgetRepairPlan[];
  matchupDiagnostics: OperatorMatchupDiagnostic[];
}) {
  const repairPrimitives: IntegrityRepairPrimitive[] = [];
  const seen = new Set<string>();
  const path = buildRepairPath(options.leagueId);
  const pushRepairPrimitive = (input: {
    code: IntegrityRepairPrimitiveCode;
    severity: IntegritySeverity;
    scope: "TEAM" | "MATCHUP";
    teamId?: string;
    matchupId?: string;
    description: string;
    reason: string;
    repair: RepairWorkflowMetadata | null;
  }) => {
    if (!input.repair) {
      return;
    }

    const key = `${input.code}:${input.teamId ?? input.matchupId ?? input.reason}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);

    repairPrimitives.push({
      code: input.code,
      severity: input.severity,
      scope: input.scope,
      teamId: input.teamId,
      matchupId: input.matchupId,
      description: input.description,
      reason: input.reason,
      executable: input.repair.executable,
      execution: {
        method: "POST",
        path,
        workflow: input.repair,
      },
    });
  };

  for (const issue of options.primaryIssues) {
    if (!issue.repair || !issue.teamId) {
      continue;
    }

    pushRepairPrimitive({
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      severity: "HIGH",
      scope: "TEAM",
      teamId: issue.teamId,
      description:
        "Current holdings disagree with authoritative acquisition history. Reconcile positions before allowing scoring or further mutations.",
      reason: issue.code,
      repair: issue.repair,
    });
  }

  for (const diagnostic of options.ledgerDiagnostics) {
    if (!diagnostic.repair || !diagnostic.teamId) {
      continue;
    }

    if (
      diagnostic.repair.repairCode === "RESYNC_HOLDINGS_FROM_LEDGER"
    ) {
      pushRepairPrimitive({
        code: "RESYNC_HOLDINGS_FROM_LEDGER",
        severity: "HIGH",
        scope: "TEAM",
        teamId: diagnostic.teamId,
        description:
          "Recompute expected holdings from complete ledger history and compare them against the mutable holdings row before reopening scoring.",
        reason: diagnostic.reason ?? diagnostic.code,
        repair: diagnostic.repair,
      });
      continue;
    }

    if (diagnostic.repair.repairCode === "RESYNC_BUDGET_FROM_LEDGER") {
      pushRepairPrimitive({
        code: "RESYNC_BUDGET_FROM_LEDGER",
        severity:
          diagnostic.code === "LEDGER_BUDGET_INCOMPLETE_HISTORY" ? "MEDIUM" : "HIGH",
        scope: "TEAM",
        teamId: diagnostic.teamId,
        description:
          "Reset the stored draft budget remaining to the authoritative ledger-reconstructed balance when budget history is complete.",
        reason: diagnostic.reason ?? diagnostic.code,
        repair: diagnostic.repair,
      });
    }
  }

  for (const plan of options.budgetPlans) {
    if (!plan.repair || !plan.repairNeeded) {
      continue;
    }

    pushRepairPrimitive({
      code: "RESYNC_BUDGET_FROM_LEDGER",
      severity: "HIGH",
      scope: "TEAM",
      teamId: plan.teamId,
      description:
        "Reset the stored draft budget remaining to the authoritative ledger-reconstructed balance for this fully reconstructable team.",
      reason: "budget_reconstruction_mismatch",
      repair: plan.repair,
    });
  }

  for (const diagnostic of options.matchupDiagnostics) {
    if (!diagnostic.repair || !diagnostic.matchupId) {
      continue;
    }

    pushRepairPrimitive({
      code: "REBUILD_MATCHUP_PARTICIPANTS",
      severity: "HIGH",
      scope: "MATCHUP",
      matchupId: diagnostic.matchupId,
      teamId: diagnostic.teamId,
      description:
        "Rebuild matchup participant shadow rows from the authoritative Matchup row and re-run schedule integrity checks before scoring.",
      reason: diagnostic.reason ?? diagnostic.code,
      repair: diagnostic.repair,
    });
  }

  return repairPrimitives;
}

export function buildLeagueIntegrityOperatorReport(
  snapshot: LeagueIntegritySnapshot,
  options?: { teamId?: string }
): LeagueIntegrityOperatorReport {
  const generatedAt = new Date().toISOString();
  const integrityReport = evaluateLeagueIntegrity({
    leagueDraftBudget: snapshot.draftBudget,
    teams: snapshot.teams,
    draftPicks: snapshot.draftPicks,
    transactions: snapshot.transactions,
    matchups: snapshot.matchups,
    matchupParticipants: snapshot.matchups.flatMap((matchup) => matchup.participants),
    ledgerEntries: snapshot.ledgerEntries,
  });
  const budgetPlans = planBudgetRepairs({
    startingBudget: snapshot.draftBudget,
    teams: snapshot.teams.map((team) => ({
      id: team.id,
      draftBudgetRemaining: team.draftBudgetRemaining,
    })),
    draftPicks: snapshot.draftPicks,
    transactions: snapshot.transactions,
    ledgerEntries: snapshot.ledgerEntries,
  });
  const budgetPlansByTeamId = new Map(budgetPlans.map((plan) => [plan.teamId, plan]));
  const incompleteHoldingsTeamIds = new Set(
    integrityReport.ledgerDiagnostics
      .filter((diagnostic) => diagnostic.code === "LEDGER_INCOMPLETE_HISTORY" && diagnostic.teamId)
      .map((diagnostic) => diagnostic.teamId as string)
  );
  const executableHoldingsRepairTeamIds = new Set(
    integrityReport.ledgerDiagnostics
      .filter((diagnostic) => diagnostic.code === "LEDGER_RECON_MISMATCH" && diagnostic.teamId)
      .map((diagnostic) => diagnostic.teamId as string)
      .filter((teamId) => !incompleteHoldingsTeamIds.has(teamId))
  );
  const primaryIssues = enrichPrimaryIssues({
    leagueId: snapshot.id,
    generatedAt,
    primaryIssues: integrityReport.primaryIssues,
    executableHoldingsRepairTeamIds,
  });
  const ledgerDiagnostics = enrichLedgerDiagnostics({
    leagueId: snapshot.id,
    generatedAt,
    ledgerDiagnostics: integrityReport.ledgerDiagnostics,
    executableHoldingsRepairTeamIds,
    budgetPlansByTeamId,
  });
  const enrichedBudgetPlans = enrichBudgetPlans({
    leagueId: snapshot.id,
    generatedAt,
    budgetPlans,
  });
  const matchupDiagnostics = enrichMatchupDiagnostics({
    leagueId: snapshot.id,
    generatedAt,
    matchupDiagnostics: integrityReport.matchupDiagnostics,
  });
  const primaryIssuesSection = buildPrimaryIssuesSection(primaryIssues);
  const ledgerDiagnosticsSection = buildLedgerDiagnosticsSection(ledgerDiagnostics);
  const budgetPlanningSection = buildBudgetPlanningSection(
    enrichedBudgetPlans.filter(shouldIncludeBudgetPlanInLeagueSection)
  );
  const matchupDiagnosticsSection = buildMatchupDiagnosticsSection(matchupDiagnostics);
  const repairPrimitives = buildRepairPrimitives({
    leagueId: snapshot.id,
    primaryIssues,
    ledgerDiagnostics,
    budgetPlans: enrichedBudgetPlans,
    matchupDiagnostics,
  });
  const highestSeverity = pickHighestSeverity(
    primaryIssuesSection.highestSeverity,
    ledgerDiagnosticsSection.highestSeverity,
    budgetPlanningSection.highestSeverity,
    matchupDiagnosticsSection.highestSeverity
  );
  const scoringBlocked =
    isScoringIntegrityGuardEnforced() && integrityReport.primaryIssueCount > 0;

  let teamDrilldown: TeamIntegrityDrilldown | undefined;
  if (options?.teamId) {
    const matchupTeamMap = getMatchupTeamMap(snapshot);
    const teamPrimaryIssues = primaryIssues.filter((issue) =>
      touchesTeam(options.teamId!, matchupTeamMap, issue)
    );
    const teamLedgerDiagnostics = ledgerDiagnostics.filter((diagnostic) =>
      touchesTeam(options.teamId!, matchupTeamMap, diagnostic)
    );
    const teamMatchupDiagnostics = matchupDiagnostics.filter((diagnostic) =>
      touchesTeam(options.teamId!, matchupTeamMap, diagnostic)
    );
    const teamBudgetPlans = enrichedBudgetPlans.filter((plan) => plan.teamId === options.teamId);
    const teamRepairPrimitives = repairPrimitives.filter(
      (primitive) =>
        primitive.teamId === options.teamId ||
        (primitive.matchupId !== undefined &&
          matchupTeamMap.get(primitive.matchupId)?.has(options.teamId!))
    );

    teamDrilldown = {
      teamId: options.teamId,
      primaryIssues: buildPrimaryIssuesSection(teamPrimaryIssues),
      ledgerDiagnostics: buildLedgerDiagnosticsSection(teamLedgerDiagnostics),
      budgetPlanning: buildBudgetPlanningSection(teamBudgetPlans),
      matchupDiagnostics: buildMatchupDiagnosticsSection(teamMatchupDiagnostics),
      repairPrimitives: teamRepairPrimitives.slice(0, REPAIR_PRIMITIVE_SAMPLE_LIMIT),
    };
  }

  return {
    generatedAt,
    leagueId: snapshot.id,
    scoringBlocked,
    integrityGuardEnforced: isScoringIntegrityGuardEnforced(),
    summary: {
      highestSeverity,
      primaryIssueCount: integrityReport.primaryIssueCount,
      ledgerDiagnosticCount: integrityReport.ledgerDiagnosticCount,
      budgetPlanningCount: budgetPlanningSection.count,
      matchupDiagnosticCount: integrityReport.matchupDiagnosticCount,
      repairPrimitiveCount: repairPrimitives.length,
    },
    primaryIssues: primaryIssuesSection,
    ledgerDiagnostics: ledgerDiagnosticsSection,
    budgetPlanning: budgetPlanningSection,
    matchupDiagnostics: matchupDiagnosticsSection,
    repairPrimitives: repairPrimitives.slice(0, REPAIR_PRIMITIVE_SAMPLE_LIMIT),
    teamDrilldown,
  };
}

export async function getLeagueIntegrityOperatorReport(
  leagueId: string,
  options?: { teamId?: string }
) {
  const snapshot = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      draftBudget: true,
      teams: {
        select: {
          id: true,
          draftBudgetRemaining: true,
          holdings: {
            select: {
              assetId: true,
              quantity: true,
            },
          },
        },
      },
      matchups: {
        orderBy: [{ week: "asc" }, { id: "asc" }],
        select: {
          id: true,
          week: true,
          homeTeamId: true,
          awayTeamId: true,
          startDate: true,
          endDate: true,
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

  if (!snapshot) {
    return null;
  }

  return buildLeagueIntegrityOperatorReport(snapshot, options);
}
