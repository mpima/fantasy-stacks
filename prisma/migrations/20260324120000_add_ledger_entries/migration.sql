DO $$
BEGIN
  CREATE TYPE "LedgerEntryType" AS ENUM ('DRAFT_ACQUISITION', 'TRADE_BUY', 'TRADE_SELL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "LedgerSourceType" AS ENUM ('DRAFT_PICK', 'TRANSACTION');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "LedgerEntry" (
  "id" TEXT NOT NULL,
  "entry_type" "LedgerEntryType" NOT NULL,
  "source_type" "LedgerSourceType" NOT NULL,
  "source_id" TEXT NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "price" DOUBLE PRECISION,
  "cash_delta" DOUBLE PRECISION,
  "occurred_at" TIMESTAMP(3) NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "league_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "counterparty_team_id" TEXT,
  "asset_id" TEXT,

  CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LedgerEntry_source_type_source_id_team_id_key"
  ON "LedgerEntry"("source_type", "source_id", "team_id");

CREATE INDEX IF NOT EXISTS "LedgerEntry_league_id_occurred_at_idx"
  ON "LedgerEntry"("league_id", "occurred_at");

CREATE INDEX IF NOT EXISTS "LedgerEntry_team_id_occurred_at_idx"
  ON "LedgerEntry"("team_id", "occurred_at");

CREATE INDEX IF NOT EXISTS "LedgerEntry_asset_id_idx"
  ON "LedgerEntry"("asset_id");

CREATE INDEX IF NOT EXISTS "LedgerEntry_source_type_source_id_idx"
  ON "LedgerEntry"("source_type", "source_id");

ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_league_id_fkey"
    FOREIGN KEY ("league_id") REFERENCES "League"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_counterparty_team_id_fkey"
    FOREIGN KEY ("counterparty_team_id") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_asset_id_fkey"
    FOREIGN KEY ("asset_id") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "LedgerEntry" (
  "id",
  "entry_type",
  "source_type",
  "source_id",
  "quantity",
  "price",
  "cash_delta",
  "occurred_at",
  "metadata",
  "league_id",
  "team_id",
  "asset_id"
)
SELECT
  CONCAT('backfill:draft:', "DraftPick"."id", ':', "DraftPick"."team_id"),
  'DRAFT_ACQUISITION'::"LedgerEntryType",
  'DRAFT_PICK'::"LedgerSourceType",
  "DraftPick"."id",
  1,
  NULL,
  NULL,
  COALESCE("DraftPick"."madeAt", "DraftPick"."createdAt"),
  jsonb_build_object(
    'backfilled', true,
    'source', 'draft_pick',
    'priceUnavailable', true
  ),
  "DraftPick"."league_id",
  "DraftPick"."team_id",
  "DraftPick"."asset_id"
FROM "DraftPick"
WHERE "DraftPick"."asset_id" IS NOT NULL
ON CONFLICT ("source_type", "source_id", "team_id") DO NOTHING;

INSERT INTO "LedgerEntry" (
  "id",
  "entry_type",
  "source_type",
  "source_id",
  "quantity",
  "price",
  "cash_delta",
  "occurred_at",
  "metadata",
  "league_id",
  "team_id",
  "counterparty_team_id",
  "asset_id"
)
SELECT
  CONCAT('backfill:trade:sell:', "Transaction"."id", ':', "Transaction"."team_id"),
  'TRADE_SELL'::"LedgerEntryType",
  'TRANSACTION'::"LedgerSourceType",
  "Transaction"."id",
  -(("Transaction"."details"->>'quantity')::DOUBLE PRECISION),
  ("Transaction"."details"->>'price')::DOUBLE PRECISION,
  ("Transaction"."details"->>'cashValue')::DOUBLE PRECISION,
  COALESCE("Transaction"."processed_at", "Transaction"."createdAt"),
  jsonb_build_object('backfilled', true, 'source', 'transaction'),
  "Transaction"."league_id",
  "Transaction"."team_id",
  "Transaction"."counterparty_team_id",
  "Transaction"."asset_id"
FROM "Transaction"
WHERE "Transaction"."type" = 'TRADE'
  AND "Transaction"."status" = 'COMPLETED'
  AND "Transaction"."asset_id" IS NOT NULL
  AND "Transaction"."counterparty_team_id" IS NOT NULL
  AND jsonb_typeof("Transaction"."details") = 'object'
  AND COALESCE("Transaction"."details"->>'quantity', '') ~ '^[0-9]+([.][0-9]+)?$'
  AND COALESCE("Transaction"."details"->>'price', '') ~ '^[0-9]+([.][0-9]+)?$'
  AND COALESCE("Transaction"."details"->>'cashValue', '') ~ '^[0-9]+([.][0-9]+)?$'
ON CONFLICT ("source_type", "source_id", "team_id") DO NOTHING;

INSERT INTO "LedgerEntry" (
  "id",
  "entry_type",
  "source_type",
  "source_id",
  "quantity",
  "price",
  "cash_delta",
  "occurred_at",
  "metadata",
  "league_id",
  "team_id",
  "counterparty_team_id",
  "asset_id"
)
SELECT
  CONCAT('backfill:trade:buy:', "Transaction"."id", ':', "Transaction"."counterparty_team_id"),
  'TRADE_BUY'::"LedgerEntryType",
  'TRANSACTION'::"LedgerSourceType",
  "Transaction"."id",
  ("Transaction"."details"->>'quantity')::DOUBLE PRECISION,
  ("Transaction"."details"->>'price')::DOUBLE PRECISION,
  -(("Transaction"."details"->>'cashValue')::DOUBLE PRECISION),
  COALESCE("Transaction"."processed_at", "Transaction"."createdAt"),
  jsonb_build_object('backfilled', true, 'source', 'transaction'),
  "Transaction"."league_id",
  "Transaction"."counterparty_team_id",
  "Transaction"."team_id",
  "Transaction"."asset_id"
FROM "Transaction"
WHERE "Transaction"."type" = 'TRADE'
  AND "Transaction"."status" = 'COMPLETED'
  AND "Transaction"."asset_id" IS NOT NULL
  AND "Transaction"."counterparty_team_id" IS NOT NULL
  AND jsonb_typeof("Transaction"."details") = 'object'
  AND COALESCE("Transaction"."details"->>'quantity', '') ~ '^[0-9]+([.][0-9]+)?$'
  AND COALESCE("Transaction"."details"->>'price', '') ~ '^[0-9]+([.][0-9]+)?$'
  AND COALESCE("Transaction"."details"->>'cashValue', '') ~ '^[0-9]+([.][0-9]+)?$'
ON CONFLICT ("source_type", "source_id", "team_id") DO NOTHING;

CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'LedgerEntry is append-only. Record a compensating entry instead of mutating history.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "LedgerEntry_prevent_update" ON "LedgerEntry";
CREATE TRIGGER "LedgerEntry_prevent_update"
BEFORE UPDATE ON "LedgerEntry"
FOR EACH ROW
EXECUTE FUNCTION prevent_ledger_entry_mutation();

DROP TRIGGER IF EXISTS "LedgerEntry_prevent_delete" ON "LedgerEntry";
CREATE TRIGGER "LedgerEntry_prevent_delete"
BEFORE DELETE ON "LedgerEntry"
FOR EACH ROW
EXECUTE FUNCTION prevent_ledger_entry_mutation();
