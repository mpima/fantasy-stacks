"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageSection } from "@/components/ui/page-section";
import { useToast } from "@/components/ui/toast";
import {
  executeIntegrityRepairAction,
  refreshIntegrityReportAction,
} from "@/app/internal/leagues/[leagueId]/integrity/actions";
import {
  buildApplyPayloadFromDryRun,
  type RepairWorkflowMetadata,
} from "@/lib/integrity-repair-workflow";
import {
  buildDiagnosticContextIndex,
  buildDiagnosticElementId,
  buildIntegrityConsoleScope,
  DEFAULT_INTEGRITY_CONSOLE_FILTERS,
  filterIntegrityConsoleView,
  resolveDiagnosticContextForPrimitive,
  type IntegrityConsoleFilters,
  type IntegrityConsoleItem,
  type IntegrityConsoleSectionKey,
} from "@/lib/integrity-operator-console-view";
import {
  buildIntegrityConsoleFiltersFromUrlState,
  parseIntegrityConsoleUrlState,
  serializeIntegrityConsoleUrlState,
  type IntegrityConsoleUrlState,
} from "@/lib/integrity-operator-console-url-state";
import type {
  IntegrityRepairPrimitive,
  IntegritySeverity,
  LeagueIntegrityOperatorReport,
} from "@/lib/integrity-report";
import type { IntegrityRepairResult } from "@/lib/internal-repairs";
import { ApiClientError } from "@/lib/api/client";

type TeamOption = {
  id: string;
  name: string;
};

type IntegrityOperatorConsoleProps = {
  leagueId: string;
  initialReport: LeagueIntegrityOperatorReport;
  teams: TeamOption[];
  initialTeamId?: string;
  initialViewState: IntegrityConsoleUrlState;
};

function toneForSeverity(severity: IntegritySeverity | null) {
  if (severity === "CRITICAL") return "warning";
  if (severity === "HIGH") return "accent";
  if (severity === "MEDIUM") return "outline";
  return "default";
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) {
    return "—";
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }

  return JSON.stringify(value);
}

function getFieldEntries(item: Record<string, unknown>) {
  return Object.entries(item).filter(([key, value]) => {
    if (key === "repair" || key === "severity") {
      return false;
    }

    if (value === null || value === undefined) {
      return false;
    }

    if (Array.isArray(value) && value.length === 0) {
      return false;
    }

    return true;
  });
}

function getTeamLabel(teams: TeamOption[], teamId?: string) {
  if (!teamId) {
    return "League-wide";
  }

  const team = teams.find((candidate) => candidate.id === teamId);
  return team ? `${team.name} (${team.id})` : teamId;
}

function getRepairStateLabel(options: {
  workflow?: RepairWorkflowMetadata | null;
  result?: IntegrityRepairResult;
  error?: string;
}) {
  if (options.error) {
    return {
      tone: "warning" as const,
      label: "Last attempt failed",
    };
  }

  if (options.result?.dryRun) {
    return {
      tone: "accent" as const,
      label: "Dry-run ready",
    };
  }

  if (options.result && !options.result.dryRun) {
    return {
      tone: "positive" as const,
      label: "Applied",
    };
  }

  if (!options.workflow) {
    return {
      tone: "default" as const,
      label: "No execution contract",
    };
  }

  return {
    tone: options.workflow.executable ? ("positive" as const) : ("warning" as const),
    label: options.workflow.executable ? "Actionable" : "Blocked",
  };
}

function ResultSummary({ result }: { result: IntegrityRepairResult }) {
  return (
    <div className="space-y-3 rounded-lg border border-soft bg-surface-soft p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={result.dryRun ? "accent" : "positive"}>
          {result.dryRun ? "Dry run complete" : "Repair applied"}
        </Badge>
        <Badge tone="outline">{result.diagnosticCode}</Badge>
        <Badge tone="outline">{result.correlationId}</Badge>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
            Preview hash
          </dt>
          <dd className="font-mono text-xs text-foreground">{result.previewHash}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
            Diff summary
          </dt>
          <dd className="text-foreground">
            {`create ${result.diffSummary.createCount} · update ${result.diffSummary.updateCount} · delete ${result.diffSummary.deleteCount} · noop ${result.diffSummary.noopCount}`}
          </dd>
        </div>
      </dl>
      <details className="rounded-md border border-soft bg-surface p-3">
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          Raw result payload
        </summary>
        <pre className="mt-3 overflow-x-auto text-xs text-muted-foreground">
          {JSON.stringify(result, null, 2)}
        </pre>
      </details>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="space-y-2">
      <span className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </span>
      <select
        className="input-field h-10 w-full py-0 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function DiagnosticCard({
  item,
  sectionKey,
  highlighted,
}: {
  item: IntegrityConsoleItem;
  sectionKey: IntegrityConsoleSectionKey;
  highlighted: boolean;
}) {
  const repair = item.repair;
  const elementId = repair
    ? buildDiagnosticElementId(sectionKey, repair.correlationId)
    : undefined;

  return (
    <Card
      id={elementId}
      className={`p-4 transition-colors ${
        highlighted ? "border-accent-soft ring-2 ring-accent/25" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={toneForSeverity(item.severity)}>{item.severity}</Badge>
        {"code" in item && typeof item.code === "string" ? (
          <Badge tone="outline">{item.code}</Badge>
        ) : null}
        {repair ? (
          <>
            <Badge tone={repair.executable ? "positive" : "warning"}>
              {repair.executable ? "Repairable" : "Blocked"}
            </Badge>
            <Badge tone="outline">{repair.repairCode}</Badge>
            <Badge tone="outline">{repair.diagnosticCode}</Badge>
          </>
        ) : (
          <Badge tone="default">No automated repair</Badge>
        )}
      </div>
      {repair ? (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Correlation ID
            </dt>
            <dd className="break-all font-mono text-xs text-foreground">
              {repair.correlationId}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Apply fields
            </dt>
            <dd className="text-foreground">{repair.requiredFields.apply.join(", ")}</dd>
          </div>
        </dl>
      ) : null}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        {getFieldEntries(item as Record<string, unknown>).map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              {key}
            </dt>
            <dd className="mt-1 break-all text-foreground">{formatValue(value)}</dd>
          </div>
        ))}
      </dl>
      {repair ? (
        <details className="mt-4 rounded-md border border-soft bg-surface-soft p-3">
          <summary className="cursor-pointer text-sm font-medium text-foreground">
            Repair metadata
          </summary>
          <pre className="mt-3 overflow-x-auto text-xs text-muted-foreground">
            {JSON.stringify(repair, null, 2)}
          </pre>
        </details>
      ) : null}
    </Card>
  );
}

function RepairQueueCard({
  primitive,
  teamLabel,
  result,
  errorMessage,
  activeCorrelationId,
  onDryRun,
  onApply,
  onShowDiagnostic,
}: {
  primitive: IntegrityRepairPrimitive;
  teamLabel: string;
  result?: IntegrityRepairResult;
  errorMessage?: string;
  activeCorrelationId: string | null;
  onDryRun: (workflow: RepairWorkflowMetadata) => void;
  onApply: (workflow: RepairWorkflowMetadata, previewHash: string) => void;
  onShowDiagnostic: (primitive: IntegrityRepairPrimitive) => void;
}) {
  const workflow = primitive.execution?.workflow;
  const isBusy = workflow ? activeCorrelationId === workflow.correlationId : false;
  const canApply = Boolean(result?.dryRun && workflow?.executable);
  const repairState = getRepairStateLabel({
    workflow,
    result,
    error: errorMessage,
  });

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={toneForSeverity(primitive.severity)}>{primitive.severity}</Badge>
        <Badge tone="outline">{primitive.code}</Badge>
        <Badge tone={repairState.tone}>{repairState.label}</Badge>
        {workflow ? <Badge tone="outline">{workflow.diagnosticCode}</Badge> : null}
      </div>
      <div className="mt-4 space-y-2">
        <p className="text-sm font-medium text-foreground">{primitive.description}</p>
        <p className="text-sm text-muted-foreground">{primitive.reason}</p>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
            Scope
          </dt>
          <dd className="text-foreground">
            {primitive.scope === "TEAM"
              ? teamLabel
              : primitive.matchupId ?? "Matchup scope"}
          </dd>
        </div>
        {workflow ? (
          <>
            <div>
              <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
                Correlation ID
              </dt>
              <dd className="break-all font-mono text-xs text-foreground">
                {workflow.correlationId}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
                Required apply fields
              </dt>
              <dd className="text-foreground">{workflow.requiredFields.apply.join(", ")}</dd>
            </div>
          </>
        ) : null}
      </dl>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          intent="secondary"
          disabled={!workflow}
          loading={isBusy && !canApply}
          onClick={() => workflow && onDryRun(workflow)}
        >
          Run dry run
        </Button>
        <Button
          disabled={!workflow || !canApply}
          loading={isBusy && canApply}
          onClick={() => workflow && result?.dryRun && onApply(workflow, result.previewHash)}
        >
          Apply repair
        </Button>
        <Button
          intent="ghost"
          disabled={!workflow}
          onClick={() => onShowDiagnostic(primitive)}
        >
          Show diagnostic
        </Button>
      </div>
      {errorMessage ? (
        <div className="mt-4 rounded-lg border border-warning-soft bg-warning-soft/40 p-3 text-sm text-warning">
          {errorMessage}
        </div>
      ) : null}
      {workflow ? (
        <details className="mt-4 rounded-md border border-soft bg-surface-soft p-3">
          <summary className="cursor-pointer text-sm font-medium text-foreground">
            Contract payloads
          </summary>
          <pre className="mt-3 overflow-x-auto text-xs text-muted-foreground">
            {JSON.stringify(
              {
                dryRunPayload: workflow.dryRunPayload,
                applyPayload: workflow.applyPayload,
              },
              null,
              2
            )}
          </pre>
        </details>
      ) : null}
      {result ? (
        <div className="mt-4">
          <ResultSummary result={result} />
        </div>
      ) : null}
    </Card>
  );
}

export function IntegrityOperatorConsole({
  leagueId,
  initialReport,
  teams,
  initialTeamId,
  initialViewState,
}: IntegrityOperatorConsoleProps) {
  const { push } = useToast();
  const [report, setReport] = useState(initialReport);
  const [selectedTeamId, setSelectedTeamId] = useState(
    initialViewState.teamId || initialTeamId || initialReport.teamDrilldown?.teamId || ""
  );
  const [activeTeamId, setActiveTeamId] = useState(
    initialViewState.teamId || initialTeamId || initialReport.teamDrilldown?.teamId || ""
  );
  const [filters, setFilters] = useState<IntegrityConsoleFilters>(
    buildIntegrityConsoleFiltersFromUrlState(initialViewState)
  );
  const [repairResults, setRepairResults] = useState<
    Record<string, IntegrityRepairResult>
  >({});
  const [repairErrors, setRepairErrors] = useState<Record<string, string>>({});
  const [activeCorrelationId, setActiveCorrelationId] = useState<string | null>(null);
  const [pendingJumpCorrelationId, setPendingJumpCorrelationId] = useState<string | null>(
    initialViewState.focusCorrelationId || null
  );
  const [highlightedCorrelationId, setHighlightedCorrelationId] = useState<string | null>(
    initialViewState.focusCorrelationId || null
  );
  const [isPending, startTransition] = useTransition();
  const teamIds = teams.map((team) => team.id);

  const activeScope = buildIntegrityConsoleScope(report, activeTeamId || undefined);
  const filteredView = filterIntegrityConsoleView(activeScope, filters);
  const diagnosticContextIndex = buildDiagnosticContextIndex(activeScope.sections);
  const summary = activeScope.summary;
  const loadingDifferentTeam = selectedTeamId !== activeTeamId;

  function clearRepairError(correlationId: string) {
    setRepairErrors((current) => {
      if (!current[correlationId]) {
        return current;
      }

      const next = { ...current };
      delete next[correlationId];
      return next;
    });
  }

  function getCurrentUrlState(overrides?: Partial<IntegrityConsoleUrlState>) {
    return {
      teamId: selectedTeamId,
      category: filters.category,
      severity: filters.severity,
      repairability: filters.repairability,
      actionableOnly: filters.actionableOnly,
      focusCorrelationId: highlightedCorrelationId ?? "",
      ...overrides,
    };
  }

  function syncUrlState(
    nextState: IntegrityConsoleUrlState,
    mode: "push" | "replace" = "push"
  ) {
    if (typeof window === "undefined") {
      return;
    }

    const nextQuery = serializeIntegrityConsoleUrlState(nextState);
    const nextUrl = nextQuery
      ? `${window.location.pathname}?${nextQuery}`
      : window.location.pathname;

    if (mode === "replace") {
      window.history.replaceState(null, "", nextUrl);
      return;
    }

    window.history.pushState(null, "", nextUrl);
  }

  function refreshReport(nextTeamId?: string) {
    const normalizedTeamId = nextTeamId || undefined;
    startTransition(async () => {
      try {
        const nextReport = await refreshIntegrityReportAction(leagueId, normalizedTeamId
          ? { teamId: normalizedTeamId }
          : undefined);
        setReport(nextReport);
        setActiveTeamId(normalizedTeamId ?? "");
      } catch (error) {
        const message =
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Unable to refresh integrity report.";
        push({
          title: "Refresh failed",
          description: message,
          tone: "error",
        });
      }
    });
  }

  function loadReportForTeam(
    nextTeamId: string,
    errorTitle: string,
    errorDescription: string,
    options?: {
      revertTo?: IntegrityConsoleUrlState;
    }
  ) {
    startTransition(async () => {
      try {
        const nextReport = await refreshIntegrityReportAction(
          leagueId,
          nextTeamId ? { teamId: nextTeamId } : undefined
        );
        setReport(nextReport);
        setActiveTeamId(nextTeamId);
      } catch (error) {
        if (options?.revertTo) {
          const revertedFilters = buildIntegrityConsoleFiltersFromUrlState(
            options.revertTo
          );
          setSelectedTeamId(options.revertTo.teamId);
          setFilters(revertedFilters);
          setHighlightedCorrelationId(options.revertTo.focusCorrelationId || null);
          setPendingJumpCorrelationId(options.revertTo.focusCorrelationId || null);
          syncUrlState(options.revertTo, "replace");
        }
        const message =
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : errorDescription;
        push({
          title: errorTitle,
          description: message,
          tone: "error",
        });
      }
    });
  }

  function handleTeamChange(nextValue: string) {
    const nextTeamId = nextValue || "";
    const previousState = getCurrentUrlState();
    setSelectedTeamId(nextTeamId);
    setHighlightedCorrelationId(null);
    setPendingJumpCorrelationId(null);
    syncUrlState(
      getCurrentUrlState({
        teamId: nextTeamId,
        focusCorrelationId: "",
      })
    );
    loadReportForTeam(
      nextTeamId,
      "Team drilldown failed",
      "Unable to load the requested team drilldown.",
      {
        revertTo: previousState,
      }
    );
  }

  function updateFilters(
    updater:
      | IntegrityConsoleFilters
      | ((current: IntegrityConsoleFilters) => IntegrityConsoleFilters)
  ) {
    const nextFilters =
      typeof updater === "function" ? updater(filters) : updater;
    setFilters(nextFilters);
    setHighlightedCorrelationId(null);
    setPendingJumpCorrelationId(null);
    syncUrlState({
      teamId: selectedTeamId,
      category: nextFilters.category,
      severity: nextFilters.severity,
      repairability: nextFilters.repairability,
      actionableOnly: nextFilters.actionableOnly,
      focusCorrelationId: "",
    });
  }

  function runRepairPayload(workflow: RepairWorkflowMetadata, payload: Record<string, unknown>) {
    clearRepairError(workflow.correlationId);
    setActiveCorrelationId(workflow.correlationId);
    startTransition(async () => {
      try {
        const result = await executeIntegrityRepairAction(leagueId, payload);
        setRepairResults((current) => ({
          ...current,
          [workflow.correlationId]: result,
        }));

        if (result.dryRun) {
          push({
            title: "Dry run complete",
            description: `${workflow.repairCode} is ready to apply with preview ${result.previewHash.slice(0, 12)}.`,
            tone: "success",
          });
          return;
        }

        const nextReport = await refreshIntegrityReportAction(
          leagueId,
          selectedTeamId ? { teamId: selectedTeamId } : undefined
        );
        setReport(nextReport);
        setActiveTeamId(selectedTeamId);
        push({
          title: "Repair applied",
          description: `${workflow.repairCode} completed for ${workflow.correlationId}.`,
          tone: "success",
        });
      } catch (error) {
        const message =
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Repair request failed.";
        setRepairErrors((current) => ({
          ...current,
          [workflow.correlationId]: message,
        }));
        push({
          title: "Repair failed",
          description: message,
          tone: "error",
        });
      } finally {
        setActiveCorrelationId(null);
      }
    });
  }

  function handleShowDiagnostic(primitive: IntegrityRepairPrimitive) {
    const context = resolveDiagnosticContextForPrimitive(activeScope, primitive);
    if (!context) {
      push({
        title: "Diagnostic not found",
        description: "This repair queue item does not have a matching diagnostic context.",
        tone: "error",
      });
      return;
    }

    const nextFilters = {
      ...DEFAULT_INTEGRITY_CONSOLE_FILTERS,
      category: context.category,
    } satisfies IntegrityConsoleFilters;
    setFilters(nextFilters);
    setHighlightedCorrelationId(context.correlationId);
    syncUrlState({
      teamId: primitive.teamId ?? selectedTeamId,
      category: nextFilters.category,
      severity: nextFilters.severity,
      repairability: nextFilters.repairability,
      actionableOnly: nextFilters.actionableOnly,
      focusCorrelationId: context.correlationId,
    });

    if (context.sampled) {
      setPendingJumpCorrelationId(context.correlationId);
      return;
    }

    if (primitive.teamId && primitive.teamId !== activeTeamId) {
      const nextTeamId = primitive.teamId;
      const previousState = getCurrentUrlState();
      setSelectedTeamId(nextTeamId);
      setPendingJumpCorrelationId(context.correlationId);
      loadReportForTeam(
        nextTeamId,
        "Diagnostic drilldown failed",
        "Unable to load the team drilldown for this diagnostic.",
        {
          revertTo: previousState,
        }
      );
      return;
    }

    push({
      title: "Sampled context not loaded",
      description:
        "The matching diagnostic is outside the current bounded sample. Narrow the team drilldown or refresh the report.",
      tone: "warning",
    });
  }

  useEffect(() => {
    if (!pendingJumpCorrelationId) {
      return;
    }

    const context = diagnosticContextIndex.get(pendingJumpCorrelationId);
    if (!context || !context.sampled) {
      push({
        title: "Sampled context not loaded",
        description:
          "The matching diagnostic is outside the current bounded sample. Narrow the team drilldown or refresh the report.",
        tone: "warning",
      });
      setPendingJumpCorrelationId(null);
      return;
    }

    const element = document.getElementById(context.elementId);
    if (!element) {
      return;
    }

    element.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    setHighlightedCorrelationId(context.correlationId);
    setPendingJumpCorrelationId(null);
  }, [diagnosticContextIndex, pendingJumpCorrelationId, push]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handlePopState = () => {
      const nextUrlState = parseIntegrityConsoleUrlState(
        new URLSearchParams(window.location.search),
        { validTeamIds: teamIds }
      );
      const nextFilters = buildIntegrityConsoleFiltersFromUrlState(nextUrlState);
      const nextTeamId = nextUrlState.teamId;

      setSelectedTeamId(nextTeamId);
      setFilters(nextFilters);
      setHighlightedCorrelationId(nextUrlState.focusCorrelationId || null);
      setPendingJumpCorrelationId(nextUrlState.focusCorrelationId || null);

      if (nextTeamId !== activeTeamId) {
        loadReportForTeam(
          nextTeamId,
          "Team drilldown failed",
          "Unable to restore the requested team drilldown."
        );
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [activeTeamId, leagueId, push, teamIds]);

  return (
    <div className="space-y-8">
      <PageSection
        eyebrow="Summary"
        title="Integrity status"
        description="This page only renders the backend contract, narrows the bounded samples already returned by the API, and forwards repair payloads unchanged."
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge tone={report.scoringBlocked ? "warning" : "positive"}>
              {report.scoringBlocked ? "Scoring blocked" : "Scoring clear"}
            </Badge>
            <Badge tone={activeScope.scope === "team" ? "accent" : "outline"}>
              {activeScope.scope === "team"
                ? `Team drilldown: ${getTeamLabel(teams, activeTeamId)}`
                : "League-wide view"}
            </Badge>
            {loadingDifferentTeam ? (
              <Badge tone="outline">Loading team drilldown…</Badge>
            ) : null}
            <Button
              intent="secondary"
              disabled={isPending}
              loading={isPending && activeCorrelationId === null}
              onClick={() => refreshReport(selectedTeamId)}
            >
              Refresh report
            </Button>
          </div>
        }
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <Card className="p-4">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Primary issues
            </p>
            <p className="mt-2 text-2xl text-foreground">{summary.primaryIssueCount}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Ledger diagnostics
            </p>
            <p className="mt-2 text-2xl text-foreground">
              {summary.ledgerDiagnosticCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Budget planning
            </p>
            <p className="mt-2 text-2xl text-foreground">{summary.budgetPlanningCount}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Matchup diagnostics
            </p>
            <p className="mt-2 text-2xl text-foreground">
              {summary.matchupDiagnosticCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
              Repair queue
            </p>
            <p className="mt-2 text-2xl text-foreground">{summary.repairPrimitiveCount}</p>
          </Card>
        </div>

        <Card className="p-5">
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-5">
            <FilterSelect
              label="Team drilldown"
              value={selectedTeamId}
              onChange={handleTeamChange}
            >
              <option value="">League-wide</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label="Category"
              value={filters.category}
              onChange={(value) =>
                updateFilters((current) => ({
                  ...current,
                  category: value as IntegrityConsoleFilters["category"],
                }))
              }
            >
              <option value="all">All categories</option>
              <option value="primary">Primary issues</option>
              <option value="ledger">Ledger diagnostics</option>
              <option value="budget">Budget planning</option>
              <option value="matchup">Matchup diagnostics</option>
            </FilterSelect>

            <FilterSelect
              label="Severity"
              value={filters.severity}
              onChange={(value) =>
                updateFilters((current) => ({
                  ...current,
                  severity: value as IntegrityConsoleFilters["severity"],
                }))
              }
            >
              <option value="all">All severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
            </FilterSelect>

            <FilterSelect
              label="Repairability"
              value={filters.repairability}
              onChange={(value) =>
                updateFilters((current) => ({
                  ...current,
                  repairability: value as IntegrityConsoleFilters["repairability"],
                }))
              }
            >
              <option value="all">All repair states</option>
              <option value="executable">Executable only</option>
              <option value="blocked">Blocked only</option>
              <option value="none">No automated repair</option>
            </FilterSelect>

            <div className="space-y-2">
              <span className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
                Focus
              </span>
              <div className="flex h-10 items-center justify-between rounded-lg border border-soft bg-surface px-3">
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={filters.actionableOnly}
                    onChange={(event) =>
                      updateFilters((current) => ({
                        ...current,
                        actionableOnly: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-soft"
                  />
                  Actionable only
                </label>
                <Button
                  intent="ghost"
                  size="sm"
                  disabled={
                    filters.category === DEFAULT_INTEGRITY_CONSOLE_FILTERS.category &&
                    filters.severity === DEFAULT_INTEGRITY_CONSOLE_FILTERS.severity &&
                    filters.repairability ===
                      DEFAULT_INTEGRITY_CONSOLE_FILTERS.repairability &&
                    filters.actionableOnly ===
                      DEFAULT_INTEGRITY_CONSOLE_FILTERS.actionableOnly
                  }
                  onClick={() => updateFilters(DEFAULT_INTEGRITY_CONSOLE_FILTERS)}
                >
                  Reset
                </Button>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Filters only narrow the bounded samples already returned by the backend.
            Repairs still use the exact dry-run and apply payloads emitted by the integrity
            report.
          </p>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Execution"
        title="Repair queue"
        description={`Showing ${filteredView.repairPrimitives.length} of ${activeScope.repairPrimitives.length} repair items in the current scope. Dry runs and applies are still routed through the existing internal repair API with the exact payloads emitted by the integrity report.`}
      >
        {filteredView.repairPrimitives.length ? (
          <div className="space-y-4">
            {filteredView.repairPrimitives.map((primitive) => {
              const workflow = primitive.execution?.workflow;
              return (
                <RepairQueueCard
                  key={`${primitive.code}:${workflow?.correlationId ?? primitive.teamId ?? primitive.matchupId ?? primitive.reason}`}
                  primitive={primitive}
                  teamLabel={getTeamLabel(teams, primitive.teamId)}
                  result={workflow ? repairResults[workflow.correlationId] : undefined}
                  errorMessage={workflow ? repairErrors[workflow.correlationId] : undefined}
                  activeCorrelationId={activeCorrelationId}
                  onDryRun={(nextWorkflow) => runRepairPayload(nextWorkflow, nextWorkflow.dryRunPayload)}
                  onApply={(nextWorkflow, previewHash) =>
                    runRepairPayload(
                      nextWorkflow,
                      buildApplyPayloadFromDryRun({
                        dryRunPayload: nextWorkflow.dryRunPayload,
                        previewHash,
                      })
                    )
                  }
                  onShowDiagnostic={handleShowDiagnostic}
                />
              );
            })}
          </div>
        ) : (
          <Card className="p-5 text-sm text-muted-foreground">
            No repair queue items match the current scope and filters.
          </Card>
        )}
      </PageSection>

      {filteredView.sections.map((section) => (
        <PageSection
          key={section.key}
          eyebrow="Diagnostics"
          title={section.title}
          description={`${section.description} Showing ${section.filteredSample.length} of ${section.section.sample.length} sampled items (${section.section.count} total in scope).`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Badge tone={toneForSeverity(section.section.highestSeverity)}>
                {section.section.highestSeverity ?? "CLEAR"}
              </Badge>
              <Badge tone="outline">
                {section.filteredSample.length}/{section.section.sample.length} sampled
              </Badge>
            </div>
          }
        >
          {section.filteredSample.length ? (
            <div className="space-y-4">
              {section.filteredSample.map((item, index) => (
                <DiagnosticCard
                  key={`${section.key}:${item.repair?.correlationId ?? index}`}
                  item={item}
                  sectionKey={section.key}
                  highlighted={
                    Boolean(
                      item.repair &&
                        highlightedCorrelationId &&
                        item.repair.correlationId === highlightedCorrelationId
                    )
                  }
                />
              ))}
            </div>
          ) : (
            <Card className="p-5 text-sm text-muted-foreground">
              {section.section.count
                ? "No sampled diagnostics in this section match the current filters."
                : "No sampled diagnostics in this section."}
            </Card>
          )}
        </PageSection>
      ))}
    </div>
  );
}
