CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Matchup"
    WHERE "home_team_id" = "away_team_id"
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: self-matchup rows already exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Matchup"
    WHERE "start_date" >= "end_date"
       OR "week" <= 0
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: invalid matchup time windows or weeks already exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Matchup" m
    JOIN "Team" ht ON ht."id" = m."home_team_id"
    JOIN "Team" at ON at."id" = m."away_team_id"
    WHERE ht."league_id" <> m."league_id"
       OR at."league_id" <> m."league_id"
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: cross-league matchup rows already exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Matchup" m1
    JOIN "Matchup" m2
      ON m1."id" < m2."id"
     AND m1."league_id" = m2."league_id"
     AND m1."week" = m2."week"
     AND LEAST(m1."home_team_id", m1."away_team_id") = LEAST(m2."home_team_id", m2."away_team_id")
     AND GREATEST(m1."home_team_id", m1."away_team_id") = GREATEST(m2."home_team_id", m2."away_team_id")
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: duplicate logical matchup pairs already exist for a league week.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Matchup" m1
    JOIN "Matchup" m2
      ON m1."id" < m2."id"
     AND m1."league_id" = m2."league_id"
     AND m1."week" = m2."week"
     AND (
       m1."home_team_id" IN (m2."home_team_id", m2."away_team_id")
       OR m1."away_team_id" IN (m2."home_team_id", m2."away_team_id")
     )
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: duplicate weekly team participation already exists.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Matchup" m1
    JOIN "Matchup" m2
      ON m1."id" < m2."id"
     AND m1."league_id" = m2."league_id"
     AND tsrange(m1."start_date", m1."end_date", '[)') && tsrange(m2."start_date", m2."end_date", '[)')
     AND (
       m1."home_team_id" IN (m2."home_team_id", m2."away_team_id")
       OR m1."away_team_id" IN (m2."home_team_id", m2."away_team_id")
     )
  ) THEN
    RAISE EXCEPTION 'Cannot add matchup DB guarantees: overlapping matchup windows already exist for a team.';
  END IF;
END $$;

CREATE TYPE "MatchupParticipantSlot" AS ENUM ('HOME', 'AWAY');

CREATE UNIQUE INDEX "Team_league_id_id_key" ON "Team"("league_id", "id");
CREATE UNIQUE INDEX "Matchup_id_league_id_key" ON "Matchup"("id", "league_id");
CREATE UNIQUE INDEX "matchup_pair_by_week_unique" ON "Matchup"(
  "league_id",
  "week",
  LEAST("home_team_id", "away_team_id"),
  GREATEST("home_team_id", "away_team_id")
);

ALTER TABLE "Matchup"
  ADD CONSTRAINT "matchup_distinct_teams_check" CHECK ("home_team_id" <> "away_team_id"),
  ADD CONSTRAINT "matchup_valid_window_check" CHECK ("start_date" < "end_date"),
  ADD CONSTRAINT "matchup_positive_week_check" CHECK ("week" > 0);

CREATE TABLE "MatchupParticipant" (
  "matchup_id" TEXT NOT NULL,
  "league_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "week" INTEGER NOT NULL,
  "slot" "MatchupParticipantSlot" NOT NULL,
  "start_date" TIMESTAMP(3) NOT NULL,
  "end_date" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MatchupParticipant_pkey" PRIMARY KEY ("matchup_id", "team_id"),
  CONSTRAINT "MatchupParticipant_matchup_id_slot_key" UNIQUE ("matchup_id", "slot"),
  CONSTRAINT "MatchupParticipant_league_id_week_team_id_key" UNIQUE ("league_id", "week", "team_id"),
  CONSTRAINT "matchup_participant_window_check" CHECK ("start_date" < "end_date"),
  CONSTRAINT "MatchupParticipant_matchup_id_league_id_fkey" FOREIGN KEY ("matchup_id", "league_id")
    REFERENCES "Matchup"("id", "league_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MatchupParticipant_league_id_team_id_fkey" FOREIGN KEY ("league_id", "team_id")
    REFERENCES "Team"("league_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "MatchupParticipant_team_id_idx" ON "MatchupParticipant"("team_id");
CREATE INDEX "MatchupParticipant_league_id_start_date_end_date_idx" ON "MatchupParticipant"("league_id", "start_date", "end_date");

INSERT INTO "MatchupParticipant" (
  "matchup_id",
  "league_id",
  "team_id",
  "week",
  "slot",
  "start_date",
  "end_date"
)
SELECT
  m."id",
  m."league_id",
  m."home_team_id",
  m."week",
  'HOME'::"MatchupParticipantSlot",
  m."start_date",
  m."end_date"
FROM "Matchup" m
UNION ALL
SELECT
  m."id",
  m."league_id",
  m."away_team_id",
  m."week",
  'AWAY'::"MatchupParticipantSlot",
  m."start_date",
  m."end_date"
FROM "Matchup" m;

ALTER TABLE "MatchupParticipant"
  ADD CONSTRAINT "matchup_participant_window_overlap_excl"
  EXCLUDE USING gist (
    "league_id" WITH =,
    "team_id" WITH =,
    tsrange("start_date", "end_date", '[)') WITH &&
  );
