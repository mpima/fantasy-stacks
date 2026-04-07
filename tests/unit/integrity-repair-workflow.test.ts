import { describe, expect, it } from "vitest";
import {
  assertRepairRequestSequence,
  buildApplyPayloadFromDryRun,
  buildRepairWorkflowDescriptor,
} from "@/lib/integrity-repair-workflow";

describe("integrity repair workflow helpers", () => {
  it("builds deterministic diagnostic repair payloads", () => {
    const workflow = buildRepairWorkflowDescriptor({
      leagueId: "league-1",
      repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
      diagnosticCode: "LEDGER_RECON_MISMATCH",
      executable: true,
      generatedAt: "2026-03-25T12:00:00.000Z",
      body: {
        code: "RESYNC_HOLDINGS_FROM_LEDGER",
        teamId: "team-1",
      },
    });

    expect(workflow).toEqual(
      expect.objectContaining({
        executable: true,
        repairCode: "RESYNC_HOLDINGS_FROM_LEDGER",
        diagnosticCode: "LEDGER_RECON_MISMATCH",
        requiredFields: {
          dryRun: ["correlationId", "diagnosticCode"],
          apply: ["correlationId", "diagnosticCode", "previewHash"],
        },
        dryRunPayload: {
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          dryRun: true,
          correlationId: workflow.correlationId,
          diagnosticCode: "LEDGER_RECON_MISMATCH",
        },
        applyPayload: {
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          teamId: "team-1",
          dryRun: false,
          correlationId: workflow.correlationId,
          diagnosticCode: "LEDGER_RECON_MISMATCH",
          previewHash: "<from_dry_run>",
        },
      })
    );
  });

  it("builds apply payloads from dry-run results", () => {
    const applyPayload = buildApplyPayloadFromDryRun({
      dryRunPayload: {
        code: "RESYNC_BUDGET_FROM_LEDGER",
        teamId: "team-1",
        dryRun: true,
        correlationId: "corr-1",
        diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
      },
      previewHash: "preview-1",
    });

    expect(applyPayload).toEqual({
      code: "RESYNC_BUDGET_FROM_LEDGER",
      teamId: "team-1",
      dryRun: false,
      correlationId: "corr-1",
      diagnosticCode: "LEDGER_BUDGET_RECON_MISMATCH",
      previewHash: "preview-1",
    });
  });

  it("enforces correlation metadata for dry-run and preview hashes for apply", () => {
    try {
      assertRepairRequestSequence({
        correlationId: undefined,
        diagnosticCode: "LEDGER_RECON_MISMATCH",
        dryRun: true,
        previewHash: undefined,
        repairLabel: "holdings resync",
      });
      throw new Error("expected helper to throw");
    } catch (error) {
      expect(error).toMatchObject({
        code: "correlation_id_required",
      });
    }

    try {
      assertRepairRequestSequence({
        correlationId: "corr-1",
        diagnosticCode: "LEDGER_RECON_MISMATCH",
        dryRun: false,
        previewHash: undefined,
        repairLabel: "holdings resync",
      });
      throw new Error("expected helper to throw");
    } catch (error) {
      expect(error).toMatchObject({
        code: "preview_hash_required",
      });
    }
  });
});
