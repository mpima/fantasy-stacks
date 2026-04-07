import type {
  IntegrityRepairPrimitive,
  IntegritySection,
  IntegritySeverity,
  LeagueIntegrityOperatorReport,
  OperatorBudgetRepairPlan,
  OperatorLedgerDiagnostic,
  OperatorMatchupDiagnostic,
  OperatorPrimaryIssue,
} from "@/lib/integrity-report";
import type { RepairWorkflowMetadata } from "@/lib/integrity-repair-workflow";

export type IntegrityConsoleSectionKey = "primary" | "ledger" | "budget" | "matchup";

export type IntegrityConsoleCategory = "all" | IntegrityConsoleSectionKey;

export type IntegrityConsoleRepairabilityFilter =
  | "all"
  | "executable"
  | "blocked"
  | "none";

export type IntegrityConsoleFilters = {
  category: IntegrityConsoleCategory;
  severity: IntegritySeverity | "all";
  repairability: IntegrityConsoleRepairabilityFilter;
  actionableOnly: boolean;
};

export const DEFAULT_INTEGRITY_CONSOLE_FILTERS: IntegrityConsoleFilters = {
  category: "all",
  severity: "all",
  repairability: "all",
  actionableOnly: false,
};

export type IntegrityConsoleItem =
  | OperatorPrimaryIssue
  | OperatorLedgerDiagnostic
  | OperatorBudgetRepairPlan
  | OperatorMatchupDiagnostic;

export type IntegrityConsoleSectionDescriptor = {
  key: IntegrityConsoleSectionKey;
  title: string;
  description: string;
  section:
    | IntegritySection<OperatorPrimaryIssue>
    | IntegritySection<OperatorLedgerDiagnostic>
    | IntegritySection<OperatorBudgetRepairPlan>
    | IntegritySection<OperatorMatchupDiagnostic>;
};

export type IntegrityConsoleScope = {
  scope: "league" | "team";
  teamId?: string;
  sections: IntegrityConsoleSectionDescriptor[];
  repairPrimitives: IntegrityRepairPrimitive[];
  summary: LeagueIntegrityOperatorReport["summary"];
};

export type FilteredIntegrityConsoleSection = IntegrityConsoleSectionDescriptor & {
  filteredSample: IntegrityConsoleItem[];
};

export type FilteredIntegrityConsoleView = {
  sections: FilteredIntegrityConsoleSection[];
  repairPrimitives: IntegrityRepairPrimitive[];
};

export type IntegrityDiagnosticContext = {
  category: IntegrityConsoleSectionKey;
  title: string;
  correlationId: string;
  diagnosticCode: string;
  repairCode: RepairWorkflowMetadata["repairCode"];
  executable: boolean;
  sampled: boolean;
  elementId: string;
  teamId?: string;
  matchupId?: string;
};

function createEmptySummary(): LeagueIntegrityOperatorReport["summary"] {
  return {
    highestSeverity: null,
    primaryIssueCount: 0,
    ledgerDiagnosticCount: 0,
    budgetPlanningCount: 0,
    matchupDiagnosticCount: 0,
    repairPrimitiveCount: 0,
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

function buildScopedSummary(scope: {
  primaryIssues: IntegritySection<OperatorPrimaryIssue>;
  ledgerDiagnostics: IntegritySection<OperatorLedgerDiagnostic>;
  budgetPlanning: IntegritySection<OperatorBudgetRepairPlan>;
  matchupDiagnostics: IntegritySection<OperatorMatchupDiagnostic>;
  repairPrimitives: IntegrityRepairPrimitive[];
}): LeagueIntegrityOperatorReport["summary"] {
  return {
    highestSeverity: pickHighestSeverity(
      scope.primaryIssues.highestSeverity,
      scope.ledgerDiagnostics.highestSeverity,
      scope.budgetPlanning.highestSeverity,
      scope.matchupDiagnostics.highestSeverity
    ),
    primaryIssueCount: scope.primaryIssues.count,
    ledgerDiagnosticCount: scope.ledgerDiagnostics.count,
    budgetPlanningCount: scope.budgetPlanning.count,
    matchupDiagnosticCount: scope.matchupDiagnostics.count,
    repairPrimitiveCount: scope.repairPrimitives.length,
  };
}

export function buildIntegrityConsoleScope(
  report: LeagueIntegrityOperatorReport,
  selectedTeamId?: string | null
): IntegrityConsoleScope {
  if (
    selectedTeamId &&
    report.teamDrilldown &&
    report.teamDrilldown.teamId === selectedTeamId
  ) {
    return {
      scope: "team",
      teamId: selectedTeamId,
      sections: [
        {
          key: "primary",
          title: "Blocking issues",
          description:
            "Current scoring blockers for the selected team. These stay authoritative; the UI does not reinterpret them.",
          section: report.teamDrilldown.primaryIssues,
        },
        {
          key: "ledger",
          title: "Ledger diagnostics",
          description:
            "Holdings and budget diagnostics emitted by the integrity report for the selected team.",
          section: report.teamDrilldown.ledgerDiagnostics,
        },
        {
          key: "budget",
          title: "Budget planning",
          description:
            "Read-only planner output showing reconstructability and repair eligibility for the selected team.",
          section: report.teamDrilldown.budgetPlanning,
        },
        {
          key: "matchup",
          title: "Matchup diagnostics",
          description:
            "Structural matchup issues that touch the selected team.",
          section: report.teamDrilldown.matchupDiagnostics,
        },
      ],
      repairPrimitives: report.teamDrilldown.repairPrimitives,
      summary: buildScopedSummary(report.teamDrilldown),
    };
  }

  return {
    scope: "league",
    sections: [
      {
        key: "primary",
        title: "Blocking issues",
        description:
          "Current scoring blockers. These stay authoritative; the UI does not reinterpret them.",
        section: report.primaryIssues,
      },
      {
        key: "ledger",
        title: "Ledger diagnostics",
        description: "Holdings and budget diagnostics emitted by the integrity report.",
        section: report.ledgerDiagnostics,
      },
      {
        key: "budget",
        title: "Budget planning",
        description:
          "Read-only planner output showing reconstructability and repair eligibility.",
        section: report.budgetPlanning,
      },
      {
        key: "matchup",
        title: "Matchup diagnostics",
        description: "Structural matchup issues and participant drift.",
        section: report.matchupDiagnostics,
      },
    ],
    repairPrimitives: report.repairPrimitives,
    summary: report.summary ?? createEmptySummary(),
  };
}

function getRepairabilityState(repair: RepairWorkflowMetadata | null | undefined) {
  if (!repair) {
    return "none" as const;
  }

  return repair.executable ? ("executable" as const) : ("blocked" as const);
}

function itemMatchesFilters(
  item: IntegrityConsoleItem,
  filters: IntegrityConsoleFilters
) {
  if (filters.severity !== "all" && item.severity !== filters.severity) {
    return false;
  }

  const repairability = getRepairabilityState(item.repair);
  if (filters.repairability !== "all" && repairability !== filters.repairability) {
    return false;
  }

  if (filters.actionableOnly && repairability !== "executable") {
    return false;
  }

  return true;
}

function inferDiagnosticCategory(
  workflow: RepairWorkflowMetadata
): IntegrityConsoleSectionKey {
  if (workflow.repairCode === "REBUILD_MATCHUP_PARTICIPANTS") {
    return "matchup";
  }

  if (workflow.repairCode === "RESYNC_BUDGET_FROM_LEDGER") {
    return workflow.diagnosticCode.startsWith("LEDGER_") ? "ledger" : "budget";
  }

  return workflow.diagnosticCode.startsWith("LEDGER_") ? "ledger" : "primary";
}

export function buildDiagnosticElementId(
  category: IntegrityConsoleSectionKey,
  correlationId: string
) {
  return `integrity-diagnostic-${category}-${correlationId}`;
}

export function buildDiagnosticContextIndex(
  sections: IntegrityConsoleSectionDescriptor[]
) {
  const contexts = new Map<string, IntegrityDiagnosticContext>();

  for (const section of sections) {
    for (const item of section.section.sample as IntegrityConsoleItem[]) {
      const repair = item.repair;
      if (!repair) {
        continue;
      }

      contexts.set(repair.correlationId, {
        category: section.key,
        title: section.title,
        correlationId: repair.correlationId,
        diagnosticCode: repair.diagnosticCode,
        repairCode: repair.repairCode,
        executable: repair.executable,
        sampled: true,
        elementId: buildDiagnosticElementId(section.key, repair.correlationId),
        teamId: "teamId" in item ? item.teamId ?? undefined : undefined,
        matchupId: "matchupId" in item ? item.matchupId ?? undefined : undefined,
      });
    }
  }

  return contexts;
}

export function resolveDiagnosticContextForPrimitive(
  scope: IntegrityConsoleScope,
  primitive: IntegrityRepairPrimitive
) {
  const workflow = primitive.execution?.workflow;
  if (!workflow) {
    return null;
  }

  const sampledContexts = buildDiagnosticContextIndex(scope.sections);
  const sampled = sampledContexts.get(workflow.correlationId);
  if (sampled) {
    return sampled;
  }

  const category = inferDiagnosticCategory(workflow);
  const matchingSection = scope.sections.find((section) => section.key === category);

  return {
    category,
    title: matchingSection?.title ?? "Diagnostics",
    correlationId: workflow.correlationId,
    diagnosticCode: workflow.diagnosticCode,
    repairCode: workflow.repairCode,
    executable: workflow.executable,
    sampled: false,
    elementId: buildDiagnosticElementId(category, workflow.correlationId),
    teamId: primitive.teamId,
    matchupId: primitive.matchupId,
  } satisfies IntegrityDiagnosticContext;
}

function primitiveMatchesFilters(
  primitive: IntegrityRepairPrimitive,
  filters: IntegrityConsoleFilters,
  scope: IntegrityConsoleScope
) {
  if (filters.severity !== "all" && primitive.severity !== filters.severity) {
    return false;
  }

  if (filters.actionableOnly && !primitive.executable) {
    return false;
  }

  if (filters.repairability === "executable" && !primitive.executable) {
    return false;
  }

  if (filters.repairability === "blocked" && primitive.executable) {
    return false;
  }

  if (filters.repairability === "none") {
    return false;
  }

  if (filters.category !== "all") {
    const context = resolveDiagnosticContextForPrimitive(scope, primitive);
    if (!context || context.category !== filters.category) {
      return false;
    }
  }

  return true;
}

export function filterIntegrityConsoleView(
  scope: IntegrityConsoleScope,
  filters: IntegrityConsoleFilters
): FilteredIntegrityConsoleView {
  const sections = scope.sections
    .filter((section) => filters.category === "all" || section.key === filters.category)
    .map((section) => ({
      ...section,
      filteredSample: (section.section.sample as IntegrityConsoleItem[]).filter((item) =>
        itemMatchesFilters(item, filters)
      ),
    }));

  const repairPrimitives = scope.repairPrimitives.filter((primitive) =>
    primitiveMatchesFilters(primitive, filters, scope)
  );

  return {
    sections,
    repairPrimitives,
  };
}
