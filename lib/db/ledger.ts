import {
  LedgerEntryType,
  LedgerSourceType,
  type Prisma,
} from "@prisma/client";

type LedgerTx = Prisma.TransactionClient;
type LedgerEntryInput = Prisma.LedgerEntryCreateManyInput;

export type DraftLedgerEntryParams = {
  draftPickId: string;
  leagueId: string;
  teamId: string;
  assetId: string;
  price: number;
  occurredAt: Date;
};

export type TradeLedgerEntriesParams = {
  transactionId: string;
  leagueId: string;
  sellerTeamId: string;
  buyerTeamId: string;
  assetId: string;
  quantity: number;
  price: number;
  cashValue: number;
  occurredAt: Date;
};

export function buildDraftLedgerEntry(params: DraftLedgerEntryParams): LedgerEntryInput {
  return {
    entryType: LedgerEntryType.DRAFT_ACQUISITION,
    sourceType: LedgerSourceType.DRAFT_PICK,
    sourceId: params.draftPickId,
    leagueId: params.leagueId,
    teamId: params.teamId,
    assetId: params.assetId,
    quantity: 1,
    price: params.price,
    cashDelta: -params.price,
    occurredAt: params.occurredAt,
  };
}

export function buildTradeLedgerEntries(
  params: TradeLedgerEntriesParams
): LedgerEntryInput[] {
  return [
    {
      entryType: LedgerEntryType.TRADE_SELL,
      sourceType: LedgerSourceType.TRANSACTION,
      sourceId: params.transactionId,
      leagueId: params.leagueId,
      teamId: params.sellerTeamId,
      counterpartyTeamId: params.buyerTeamId,
      assetId: params.assetId,
      quantity: -params.quantity,
      price: params.price,
      cashDelta: params.cashValue,
      occurredAt: params.occurredAt,
    },
    {
      entryType: LedgerEntryType.TRADE_BUY,
      sourceType: LedgerSourceType.TRANSACTION,
      sourceId: params.transactionId,
      leagueId: params.leagueId,
      teamId: params.buyerTeamId,
      counterpartyTeamId: params.sellerTeamId,
      assetId: params.assetId,
      quantity: params.quantity,
      price: params.price,
      cashDelta: -params.cashValue,
      occurredAt: params.occurredAt,
    },
  ];
}

export async function appendLedgerEntries(tx: LedgerTx, entries: LedgerEntryInput[]) {
  if (!entries.length) {
    return;
  }

  await tx.ledgerEntry.createMany({
    data: entries,
    skipDuplicates: true,
  });
}
