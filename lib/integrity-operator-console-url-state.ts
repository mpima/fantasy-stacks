import {
  DEFAULT_INTEGRITY_CONSOLE_FILTERS,
  type IntegrityConsoleCategory,
  type IntegrityConsoleFilters,
  type IntegrityConsoleRepairabilityFilter,
} from "@/lib/integrity-operator-console-view";
import type { IntegritySeverity } from "@/lib/integrity-report";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

type SearchParamsLike = {
  get(name: string): string | null;
};

export type IntegrityConsoleUrlState = {
  teamId: string;
  category: IntegrityConsoleCategory;
  severity: IntegrityConsoleFilters["severity"];
  repairability: IntegrityConsoleRepairabilityFilter;
  actionableOnly: boolean;
  focusCorrelationId: string;
};

const VALID_CATEGORIES = new Set<IntegrityConsoleCategory>([
  "all",
  "primary",
  "ledger",
  "budget",
  "matchup",
]);

const VALID_SEVERITIES = new Set<IntegritySeverity | "all">([
  "all",
  "CRITICAL",
  "HIGH",
  "MEDIUM",
]);

const VALID_REPAIRABILITY = new Set<IntegrityConsoleRepairabilityFilter>([
  "all",
  "executable",
  "blocked",
  "none",
]);

function createSearchParams(input?: SearchParamsLike | SearchParamsRecord) {
  if (!input) {
    return new URLSearchParams();
  }

  if (typeof (input as SearchParamsLike).get === "function") {
    const source = input as SearchParamsLike;
    const params = new URLSearchParams();

    for (const key of [
      "teamId",
      "category",
      "severity",
      "repairability",
      "actionableOnly",
      "focus",
    ]) {
      const value = source.get(key);
      if (value) {
        params.set(key, value);
      }
    }

    return params;
  }

  const params = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(input)) {
    const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
    if (value) {
      params.set(key, value);
    }
  }

  return params;
}

function normalizeTeamId(teamId: string, validTeamIds?: Iterable<string>) {
  if (!teamId) {
    return "";
  }

  if (!validTeamIds) {
    return teamId;
  }

  const teamIdSet = validTeamIds instanceof Set ? validTeamIds : new Set(validTeamIds);
  return teamIdSet.has(teamId) ? teamId : "";
}

export function parseIntegrityConsoleUrlState(
  input?: SearchParamsLike | SearchParamsRecord,
  options?: { validTeamIds?: Iterable<string> }
): IntegrityConsoleUrlState {
  const params = createSearchParams(input);
  const teamId = normalizeTeamId(params.get("teamId") ?? "", options?.validTeamIds);
  const category = params.get("category");
  const severity = params.get("severity");
  const repairability = params.get("repairability");
  const actionableOnly = params.get("actionableOnly");
  const focusCorrelationId = params.get("focus") ?? "";

  return {
    teamId,
    category:
      category && VALID_CATEGORIES.has(category as IntegrityConsoleCategory)
        ? (category as IntegrityConsoleCategory)
        : DEFAULT_INTEGRITY_CONSOLE_FILTERS.category,
    severity:
      severity && VALID_SEVERITIES.has(severity as IntegritySeverity | "all")
        ? (severity as IntegritySeverity | "all")
        : DEFAULT_INTEGRITY_CONSOLE_FILTERS.severity,
    repairability:
      repairability &&
      VALID_REPAIRABILITY.has(repairability as IntegrityConsoleRepairabilityFilter)
        ? (repairability as IntegrityConsoleRepairabilityFilter)
        : DEFAULT_INTEGRITY_CONSOLE_FILTERS.repairability,
    actionableOnly:
      actionableOnly === "1" || actionableOnly?.toLowerCase() === "true",
    focusCorrelationId,
  };
}

export function buildIntegrityConsoleFiltersFromUrlState(
  state: IntegrityConsoleUrlState
): IntegrityConsoleFilters {
  return {
    category: state.category,
    severity: state.severity,
    repairability: state.repairability,
    actionableOnly: state.actionableOnly,
  };
}

export function serializeIntegrityConsoleUrlState(state: IntegrityConsoleUrlState) {
  const params = new URLSearchParams();

  if (state.teamId) {
    params.set("teamId", state.teamId);
  }

  if (state.category !== DEFAULT_INTEGRITY_CONSOLE_FILTERS.category) {
    params.set("category", state.category);
  }

  if (state.severity !== DEFAULT_INTEGRITY_CONSOLE_FILTERS.severity) {
    params.set("severity", state.severity);
  }

  if (state.repairability !== DEFAULT_INTEGRITY_CONSOLE_FILTERS.repairability) {
    params.set("repairability", state.repairability);
  }

  if (state.actionableOnly !== DEFAULT_INTEGRITY_CONSOLE_FILTERS.actionableOnly) {
    params.set("actionableOnly", "1");
  }

  if (state.focusCorrelationId) {
    params.set("focus", state.focusCorrelationId);
  }

  return params.toString();
}
