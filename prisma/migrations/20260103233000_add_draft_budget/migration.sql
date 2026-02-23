-- Add draft budget to leagues
ALTER TABLE "League" ADD COLUMN IF NOT EXISTS "draftBudget" DOUBLE PRECISION NOT NULL DEFAULT 100000;

-- Add budget remaining to teams
ALTER TABLE "Team" ADD COLUMN IF NOT EXISTS "draft_budget_remaining" DOUBLE PRECISION NOT NULL DEFAULT 100000;

-- Backfill existing teams from their league budgets where possible
UPDATE "Team" t
SET "draft_budget_remaining" = COALESCE(
  (SELECT "draftBudget" FROM "League" l WHERE l.id = t.league_id),
  100000
);
