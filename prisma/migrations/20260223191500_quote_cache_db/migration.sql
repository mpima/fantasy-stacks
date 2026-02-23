-- Add DB-backed quote cache fields
ALTER TABLE "Quote"
  ADD COLUMN IF NOT EXISTS "high" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "low" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "open" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "previous_close" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "as_of" TIMESTAMP(3);

-- Keep one quote per asset/day before enforcing uniqueness.
WITH ranked AS (
  SELECT
    ctid,
    ROW_NUMBER() OVER (
      PARTITION BY "asset_id", date_trunc('day', "timestamp")
      ORDER BY "timestamp" DESC, "id" DESC
    ) AS row_num
  FROM "Quote"
)
DELETE FROM "Quote" q
USING ranked r
WHERE q.ctid = r.ctid
  AND r.row_num > 1;

UPDATE "Quote"
SET "as_of" = date_trunc('day', "timestamp")
WHERE "as_of" IS NULL;

ALTER TABLE "Quote"
  ALTER COLUMN "as_of" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Quote_asset_id_as_of_key" ON "Quote"("asset_id", "as_of");
