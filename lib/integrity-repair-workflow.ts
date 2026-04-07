import { createHash } from "node:crypto";
import { HttpError } from "@/lib/http-error";

export type RepairDiffSummary = {
  createCount: number;
  updateCount: number;
  deleteCount: number;
  noopCount: number;
};

export type RepairWorkflowMetadata = {
  executable: boolean;
  repairCode:
    | "REBUILD_MATCHUP_PARTICIPANTS"
    | "RESYNC_HOLDINGS_FROM_LEDGER"
    | "RESYNC_BUDGET_FROM_LEDGER";
  diagnosticCode: string;
  correlationId: string;
  requiredFields: {
    dryRun: string[];
    apply: string[];
  };
  dryRunPayload: Record<string, unknown>;
  applyPayload: Record<string, unknown>;
};

type RepairWorkflowDescriptorInput = {
  leagueId: string;
  repairCode: RepairWorkflowMetadata["repairCode"];
  diagnosticCode: string;
  executable: boolean;
  generatedAt: string;
  body: Record<string, unknown>;
};

export function createRepairCorrelationId(input: {
  leagueId: string;
  repairCode: string;
  diagnosticCode: string;
  generatedAt: string;
  targetKey: string;
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        leagueId: input.leagueId,
        repairCode: input.repairCode,
        diagnosticCode: input.diagnosticCode,
        generatedAt: input.generatedAt,
        targetKey: input.targetKey,
      })
    )
    .digest("hex")
    .slice(0, 16);
}

export function buildRepairWorkflowDescriptor(
  input: RepairWorkflowDescriptorInput
): RepairWorkflowMetadata {
  const targetKey = Object.entries(input.body)
    .filter(([key]) => key !== "code")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}:${String(value)}`)
    .join("|");
  const correlationId = createRepairCorrelationId({
    leagueId: input.leagueId,
    repairCode: input.repairCode,
    diagnosticCode: input.diagnosticCode,
    generatedAt: input.generatedAt,
    targetKey,
  });

  return {
    executable: input.executable,
    repairCode: input.repairCode,
    diagnosticCode: input.diagnosticCode,
    correlationId,
    requiredFields: {
      dryRun: ["correlationId", "diagnosticCode"],
      apply: ["correlationId", "diagnosticCode", "previewHash"],
    },
    dryRunPayload: {
      ...input.body,
      dryRun: true,
      correlationId,
      diagnosticCode: input.diagnosticCode,
    },
    applyPayload: {
      ...input.body,
      dryRun: false,
      correlationId,
      diagnosticCode: input.diagnosticCode,
      previewHash: "<from_dry_run>",
    },
  };
}

export function assertRepairRequestSequence(input: {
  correlationId?: string;
  diagnosticCode?: string;
  dryRun: boolean;
  previewHash?: string;
  repairLabel: string;
}) {
  if (!input.correlationId) {
    throw new HttpError(400, `correlationId is required for ${input.repairLabel}.`, {
      code: "correlation_id_required",
    });
  }

  if (!input.diagnosticCode) {
    throw new HttpError(400, `diagnosticCode is required for ${input.repairLabel}.`, {
      code: "diagnostic_code_required",
    });
  }

  if (!input.dryRun && !input.previewHash) {
    throw new HttpError(400, `previewHash is required when applying ${input.repairLabel}.`, {
      code: "preview_hash_required",
    });
  }
}

export function buildMatchupDiffSummary(input: {
  changed: boolean;
  createdCount: number;
  deletedCount: number;
}): RepairDiffSummary {
  return {
    createCount: input.createdCount,
    updateCount: 0,
    deleteCount: input.deletedCount,
    noopCount: input.changed ? 0 : 1,
  };
}

export function buildBudgetDiffSummary(input: {
  changed: boolean;
}): RepairDiffSummary {
  return {
    createCount: 0,
    updateCount: input.changed ? 1 : 0,
    deleteCount: 0,
    noopCount: input.changed ? 0 : 1,
  };
}

export function buildApplyPayloadFromDryRun(input: {
  dryRunPayload: Record<string, unknown>;
  previewHash: string;
}) {
  return {
    ...input.dryRunPayload,
    dryRun: false,
    previewHash: input.previewHash,
  };
}
