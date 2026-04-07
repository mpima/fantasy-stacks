import { createHash } from "node:crypto";
import { LedgerEntryType, LedgerSourceType, type Prisma } from "@prisma/client";
import {
  reconstructHoldingsFromLedger,
  type ReconstructedHolding,
} from "@/lib/ledger-reconciliation";
import { runSerializableTransaction } from "@/lib/db/transaction-retry";
import { HttpError } from "@/lib/http-error";
import { type RepairDiffSummary } from "@/lib/integrity-repair-workflow";

const QUANTITY_TOLERANCE = 0.000001;
const PRICE_TOLERANCE = 0.000001;

export type ResyncHoldingsFromLedgerRepairRequest = {
  leagueId: string;
  teamId: string;
  dryRun?: boolean;
  previewHash?: string;
  correlationId?: string;
  diagnosticCode?: string;
};

type HoldingSnapshot = {
  assetId: string;
  quantity: number;
  averageCost: number;
  lastPrice: number | null;
  lastUpdated: string | null;
};

type HoldingDiff = {
  assetId: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "NOOP";
  before: HoldingSnapshot | null;
  after: HoldingSnapshot | null;
  fieldsChanged: Array<"quantity" | "averageCost" | "lastPrice" | "lastUpdated">;
};

export type ResyncHoldingsFromLedgerRepairResult = {
  code: "RESYNC_HOLDINGS_FROM_LEDGER";
  leagueId: string;
  teamId: string;
  dryRun: boolean;
  changed: boolean;
  eligible: boolean;
  previewHash: string;
  correlationId: string;
  diagnosticCode: string;
  beforeHoldings: HoldingSnapshot[];
  afterHoldings: HoldingSnapshot[];
  diff: HoldingDiff[];
  diffSummary: RepairDiffSummary;
  repairedAt: string;
};

type LedgerEntryRow = {
  entryType: LedgerEntryType;
  assetId: string | null;
  quantity: number;
  price: number | null;
  cashDelta: number | null;
  occurredAt: Date;
  sourceType: LedgerSourceType;
  sourceId: string;
  counterpartyTeamId: string | null;
};

function toRepairPath(leagueId: string) {
  return `/api/internal/leagues/${leagueId}/integrity/repair`;
}

function numbersMatch(left: number, right: number, tolerance = PRICE_TOLERANCE) {
  return Math.abs(left - right) <= tolerance;
}

function snapshotHolding(input: {
  assetId: string;
  quantity: number;
  averageCost: number;
  lastPrice: number | null;
  lastUpdated: Date | string | null;
}): HoldingSnapshot {
  return {
    assetId: input.assetId,
    quantity: input.quantity,
    averageCost: input.averageCost,
    lastPrice: input.lastPrice,
    lastUpdated: input.lastUpdated ? new Date(input.lastUpdated).toISOString() : null,
  };
}

function buildExpectedHoldingSnapshot(holding: ReconstructedHolding): HoldingSnapshot {
  return {
    assetId: holding.assetId,
    quantity: holding.quantity,
    averageCost: holding.averageCost,
    lastPrice: holding.lastPrice ?? holding.averageCost,
    lastUpdated: holding.lastOccurredAt?.toISOString() ?? null,
  };
}

function buildPreviewHash(input: {
  leagueId: string;
  teamId: string;
  beforeHoldings: HoldingSnapshot[];
  afterHoldings: HoldingSnapshot[];
  diff: HoldingDiff[];
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        leagueId: input.leagueId,
        teamId: input.teamId,
        beforeHoldings: input.beforeHoldings,
        afterHoldings: input.afterHoldings,
        diff: input.diff,
      })
    )
    .digest("hex");
}

function buildHoldingDiff(options: {
  currentHoldings: Array<{
    id: string;
    assetId: string;
    quantity: number;
    averageCost: number;
    lastPrice: number | null;
    lastUpdated: Date | null;
  }>;
  reconstructedHoldings: ReconstructedHolding[];
}) {
  const currentByAssetId = new Map(
    options.currentHoldings.map((holding) => [holding.assetId, holding])
  );
  const expectedByAssetId = new Map(
    options.reconstructedHoldings.map((holding) => [holding.assetId, holding])
  );
  const beforeHoldings = options.currentHoldings
    .map((holding) =>
      snapshotHolding({
        assetId: holding.assetId,
        quantity: holding.quantity,
        averageCost: holding.averageCost,
        lastPrice: holding.lastPrice,
        lastUpdated: holding.lastUpdated,
      })
    )
    .sort((left, right) => left.assetId.localeCompare(right.assetId));
  const afterHoldings = options.reconstructedHoldings
    .map(buildExpectedHoldingSnapshot)
    .sort((left, right) => left.assetId.localeCompare(right.assetId));
  const assetIds = new Set([...currentByAssetId.keys(), ...expectedByAssetId.keys()]);
  const diff: HoldingDiff[] = [...assetIds]
    .sort()
    .map((assetId) => {
      const current = currentByAssetId.get(assetId);
      const expected = expectedByAssetId.get(assetId);
      const before = current
        ? snapshotHolding({
            assetId: current.assetId,
            quantity: current.quantity,
            averageCost: current.averageCost,
            lastPrice: current.lastPrice,
            lastUpdated: current.lastUpdated,
          })
        : null;
      const after = expected ? buildExpectedHoldingSnapshot(expected) : null;

      if (!current && after) {
        return {
          assetId,
          action: "CREATE" as const,
          before,
          after,
          fieldsChanged: ["quantity", "averageCost", "lastPrice", "lastUpdated"],
        };
      }

      if (current && !after) {
        return {
          assetId,
          action: "DELETE" as const,
          before,
          after,
          fieldsChanged: ["quantity", "averageCost", "lastPrice", "lastUpdated"],
        };
      }

      if (!current || !after) {
        return {
          assetId,
          action: "NOOP" as const,
          before,
          after,
          fieldsChanged: [],
        };
      }

      const fieldsChanged: HoldingDiff["fieldsChanged"] = [];
      if (!numbersMatch(current.quantity, after.quantity, QUANTITY_TOLERANCE)) {
        fieldsChanged.push("quantity");
      }
      if (!numbersMatch(current.averageCost, after.averageCost)) {
        fieldsChanged.push("averageCost");
      }
      if (
        (current.lastPrice === null) !== (after.lastPrice === null) ||
        (current.lastPrice !== null &&
          after.lastPrice !== null &&
          !numbersMatch(current.lastPrice, after.lastPrice))
      ) {
        fieldsChanged.push("lastPrice");
      }
      const currentLastUpdated = current.lastUpdated?.toISOString() ?? null;
      if (currentLastUpdated !== after.lastUpdated) {
        fieldsChanged.push("lastUpdated");
      }

      return {
        assetId,
        action: fieldsChanged.length > 0 ? "UPDATE" : "NOOP",
        before,
        after,
        fieldsChanged,
      };
    });

  return {
    beforeHoldings,
    afterHoldings,
    diff,
    diffSummary: {
      createCount: diff.filter((entry) => entry.action === "CREATE").length,
      updateCount: diff.filter((entry) => entry.action === "UPDATE").length,
      deleteCount: diff.filter((entry) => entry.action === "DELETE").length,
      noopCount: diff.filter((entry) => entry.action === "NOOP").length,
    },
  };
}

async function validateLedgerSources(
  tx: Prisma.TransactionClient,
  request: ResyncHoldingsFromLedgerRepairRequest,
  ledgerEntries: LedgerEntryRow[]
) {
  const [draftPicks, transactions] = await Promise.all([
    tx.draftPick.findMany({
      where: {
        leagueId: request.leagueId,
        teamId: request.teamId,
        assetId: { not: null },
      },
      select: {
        id: true,
        assetId: true,
      },
    }),
    tx.transaction.findMany({
      where: {
        leagueId: request.leagueId,
        type: "TRADE",
        status: "COMPLETED",
        OR: [
          { teamId: request.teamId },
          { counterpartyTeamId: request.teamId },
        ],
      },
      select: {
        id: true,
        teamId: true,
        counterpartyTeamId: true,
        assetId: true,
        details: true,
      },
    }),
  ]);

  const ledgerSourceKeys = new Set(
    ledgerEntries.map((entry) => `${entry.sourceType}:${entry.sourceId}`)
  );
  const draftPickById = new Map(draftPicks.map((draftPick) => [draftPick.id, draftPick]));
  const transactionById = new Map(transactions.map((transaction) => [transaction.id, transaction]));

  for (const draftPick of draftPicks) {
    if (!ledgerSourceKeys.has(`${LedgerSourceType.DRAFT_PICK}:${draftPick.id}`)) {
      throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
        code: "holdings_repair_ineligible",
        details: {
          reason: "missing_draft_pick_ledger_entry",
          sourceId: draftPick.id,
          assetId: draftPick.assetId,
        },
      });
    }
  }

  for (const transaction of transactions) {
    if (!ledgerSourceKeys.has(`${LedgerSourceType.TRANSACTION}:${transaction.id}`)) {
      throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
        code: "holdings_repair_ineligible",
        details: {
          reason: "missing_transaction_ledger_entry",
          sourceId: transaction.id,
          assetId: transaction.assetId,
        },
      });
    }
  }

  for (const entry of ledgerEntries) {
    if (!entry.assetId || !Number.isFinite(entry.quantity)) {
      throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
        code: "holdings_repair_ineligible",
        details: {
          reason: "invalid_ledger_entry",
          assetId: entry.assetId,
          sourceType: entry.sourceType,
          sourceId: entry.sourceId,
        },
      });
    }

    if (typeof entry.price !== "number" || !Number.isFinite(entry.price)) {
      throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
        code: "holdings_repair_ineligible",
        details: {
          reason: "incomplete_price_history",
          assetId: entry.assetId,
          sourceType: entry.sourceType,
          sourceId: entry.sourceId,
        },
      });
    }

    if (entry.sourceType === LedgerSourceType.DRAFT_PICK) {
      const draftPick = draftPickById.get(entry.sourceId);
      if (
        !draftPick ||
        draftPick.assetId !== entry.assetId ||
        entry.entryType !== LedgerEntryType.DRAFT_ACQUISITION ||
        !numbersMatch(entry.quantity, 1, QUANTITY_TOLERANCE)
      ) {
        throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
          code: "holdings_repair_ineligible",
          details: {
            reason: "draft_pick_source_mismatch",
            assetId: entry.assetId,
            sourceId: entry.sourceId,
          },
        });
      }
      continue;
    }

    if (entry.sourceType === LedgerSourceType.TRANSACTION) {
      const transaction = transactionById.get(entry.sourceId);
      if (!transaction || transaction.assetId !== entry.assetId) {
        throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
          code: "holdings_repair_ineligible",
          details: {
            reason: "transaction_source_missing",
            assetId: entry.assetId,
            sourceId: entry.sourceId,
          },
        });
      }

      const isSeller = transaction.teamId === request.teamId;
      const isBuyer = transaction.counterpartyTeamId === request.teamId;
      const tradeDetails =
        typeof transaction.details === "object" &&
        transaction.details !== null &&
        !Array.isArray(transaction.details)
          ? (transaction.details as { quantity?: unknown; price?: unknown })
          : null;
      const expectedQuantity =
        typeof tradeDetails?.quantity === "number" && Number.isFinite(tradeDetails.quantity)
          ? tradeDetails.quantity
          : null;
      const expectedPrice =
        typeof tradeDetails?.price === "number" && Number.isFinite(tradeDetails.price)
          ? tradeDetails.price
          : null;

      if (
        !isSeller && !isBuyer ||
        expectedQuantity === null ||
        expectedPrice === null ||
        (isSeller &&
          (entry.entryType !== LedgerEntryType.TRADE_SELL ||
            entry.quantity >= 0 ||
            !numbersMatch(Math.abs(entry.quantity), expectedQuantity, QUANTITY_TOLERANCE) ||
            entry.counterpartyTeamId !== transaction.counterpartyTeamId)) ||
        (isBuyer &&
          (entry.entryType !== LedgerEntryType.TRADE_BUY ||
            entry.quantity <= 0 ||
            !numbersMatch(entry.quantity, expectedQuantity, QUANTITY_TOLERANCE) ||
            entry.counterpartyTeamId !== transaction.teamId)) ||
        !numbersMatch(entry.price, expectedPrice)
      ) {
        throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
          code: "holdings_repair_ineligible",
          details: {
            reason: "transaction_direction_mismatch",
            assetId: entry.assetId,
            sourceId: entry.sourceId,
          },
        });
      }
      continue;
    }

    throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
      code: "holdings_repair_ineligible",
      details: {
        reason: "unsupported_source_type",
        assetId: entry.assetId,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
      },
    });
  }
}

export async function resyncHoldingsFromLedger(
  request: ResyncHoldingsFromLedgerRepairRequest
): Promise<ResyncHoldingsFromLedgerRepairResult> {
  return runSerializableTransaction(
    async (tx) => {
      const team = await tx.team.findFirst({
        where: {
          id: request.teamId,
          leagueId: request.leagueId,
        },
        include: {
          holdings: {
            orderBy: { assetId: "asc" },
            select: {
              id: true,
              assetId: true,
              quantity: true,
              averageCost: true,
              lastPrice: true,
              lastUpdated: true,
            },
          },
        },
      });

      if (!team) {
        throw new HttpError(404, "Team not found", { code: "not_found" });
      }

      const ledgerEntries = await tx.ledgerEntry.findMany({
        where: {
          leagueId: request.leagueId,
          teamId: request.teamId,
        },
        orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
        select: {
          entryType: true,
          assetId: true,
          quantity: true,
          price: true,
          cashDelta: true,
          occurredAt: true,
          sourceType: true,
          sourceId: true,
          counterpartyTeamId: true,
        },
      });

      await validateLedgerSources(tx, request, ledgerEntries);

      const holdingsProjection = reconstructHoldingsFromLedger({
        ledgerEntries,
      });
      if (
        holdingsProjection.incompleteAssetIds.length > 0 ||
        holdingsProjection.negativeAssetIds.length > 0
      ) {
        throw new HttpError(409, "Ledger history is incomplete or invalid for holdings resync.", {
          code: "holdings_repair_ineligible",
          details: {
            reason:
              holdingsProjection.incompleteAssetIds.length > 0
                ? "incomplete_asset_history"
                : "negative_expected_position",
            incompleteAssetIds: holdingsProjection.incompleteAssetIds,
            negativeAssetIds: holdingsProjection.negativeAssetIds,
          },
        });
      }

      const expectedAssetIds = holdingsProjection.holdings.map((holding) => holding.assetId);
      if (expectedAssetIds.length > 0) {
        const existingAssets = await tx.asset.findMany({
          where: {
            id: { in: expectedAssetIds },
          },
          select: { id: true },
        });
        if (existingAssets.length !== expectedAssetIds.length) {
          throw new HttpError(409, "Ledger history references missing assets.", {
            code: "holdings_repair_ineligible",
            details: {
              reason: "missing_asset_reference",
            },
          });
        }
      }

      const plan = buildHoldingDiff({
        currentHoldings: team.holdings,
        reconstructedHoldings: holdingsProjection.holdings,
      });
      const previewHash = buildPreviewHash({
        leagueId: request.leagueId,
        teamId: request.teamId,
        beforeHoldings: plan.beforeHoldings,
        afterHoldings: plan.afterHoldings,
        diff: plan.diff,
      });
      const repairedAt = new Date().toISOString();
      const dryRun = request.dryRun !== false;
      const correlationId = request.correlationId ?? `manual-holdings-${request.teamId}`;
      const diagnosticCode = request.diagnosticCode ?? "manual_holdings_repair";

      if (dryRun) {
        return {
          code: "RESYNC_HOLDINGS_FROM_LEDGER",
          leagueId: request.leagueId,
          teamId: request.teamId,
          dryRun: true,
          changed: plan.diffSummary.createCount + plan.diffSummary.updateCount + plan.diffSummary.deleteCount > 0,
          eligible: true,
          previewHash,
          correlationId,
          diagnosticCode,
          beforeHoldings: plan.beforeHoldings,
          afterHoldings: plan.afterHoldings,
          diff: plan.diff,
          diffSummary: plan.diffSummary,
          repairedAt,
        };
      }

      if (!request.previewHash || request.previewHash !== previewHash) {
        throw new HttpError(409, "Repair preview is stale. Re-run dryRun before applying.", {
          code: "stale_repair_preview",
          details: {
            previewHash,
          },
        });
      }

      for (const entry of plan.diff) {
        if (entry.action === "CREATE" && entry.after) {
          await tx.holding.create({
            data: {
              teamId: request.teamId,
              assetId: entry.assetId,
              quantity: entry.after.quantity,
              averageCost: entry.after.averageCost,
              lastPrice: entry.after.lastPrice ?? entry.after.averageCost,
              lastUpdated: entry.after.lastUpdated ? new Date(entry.after.lastUpdated) : null,
            },
          });
          continue;
        }

        if (entry.action === "DELETE" && entry.before) {
          const existingHolding = team.holdings.find((holding) => holding.assetId === entry.assetId);
          if (!existingHolding) {
            continue;
          }

          await tx.holding.delete({
            where: { id: existingHolding.id },
          });
          continue;
        }

        if (entry.action === "UPDATE" && entry.after) {
          const existingHolding = team.holdings.find((holding) => holding.assetId === entry.assetId);
          if (!existingHolding) {
            throw new HttpError(409, "Repair preview is stale. Re-run dryRun before applying.", {
              code: "stale_repair_preview",
            });
          }

          await tx.holding.update({
            where: { id: existingHolding.id },
            data: {
              quantity: entry.after.quantity,
              averageCost: entry.after.averageCost,
              lastPrice: entry.after.lastPrice ?? entry.after.averageCost,
              lastUpdated: entry.after.lastUpdated ? new Date(entry.after.lastUpdated) : null,
              version: {
                increment: 1,
              },
            },
          });
        }
      }

      return {
        code: "RESYNC_HOLDINGS_FROM_LEDGER",
        leagueId: request.leagueId,
        teamId: request.teamId,
        dryRun: false,
        changed: plan.diffSummary.createCount + plan.diffSummary.updateCount + plan.diffSummary.deleteCount > 0,
        eligible: true,
        previewHash,
        correlationId,
        diagnosticCode,
        beforeHoldings: plan.beforeHoldings,
        afterHoldings: plan.afterHoldings,
        diff: plan.diff,
        diffSummary: plan.diffSummary,
        repairedAt,
      };
    },
    {
      retryMeta: {
        component: "internal-repair-holdings",
        method: "POST",
        path: toRepairPath(request.leagueId),
      },
    }
  );
}
