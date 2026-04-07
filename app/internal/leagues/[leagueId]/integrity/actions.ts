"use server";

import {
  executeOperatorIntegrityRepair,
  getOperatorIntegrityReport,
} from "@/lib/operator-integrity-surface";

export async function refreshIntegrityReportAction(
  leagueId: string,
  options?: { teamId?: string }
) {
  return getOperatorIntegrityReport(leagueId, options);
}

export async function executeIntegrityRepairAction(
  leagueId: string,
  payload: Record<string, unknown>
) {
  return executeOperatorIntegrityRepair(leagueId, payload);
}
