# Integrity Operations

FantasyStacks treats holdings, budgets, transactions, matchup schedules, matchup scores, and standings as critical multiplayer state. This document records the protections currently enforced, how they fail closed in production, and how operators should interpret blocked integrity events.

## Enforced invariants

- Draft picks are server-authoritative, atomic, and limited to active draft-board assets.
- Draft settlement updates holdings and `draftBudgetRemaining` together inside a serializable transaction.
- Raw `POST /api/assets` writes do not run in production unless explicitly re-enabled.
- Raw `POST` and `PUT /api/holdings` writes do not run in production unless explicitly re-enabled.
- `POST /api/transactions` only creates `PENDING` trade proposals; it does not move holdings or budget.
- `PATCH /api/transactions/[transactionId]` is the authoritative trade resolution path. The counterparty owner can accept or reject; the proposing team owner can cancel.
- Accepted trades update seller holdings, buyer holdings, both budgets, the persisted transaction row, and ledger entries atomically.
- Matchup creation rejects self-matchups, invalid time windows, duplicate logical pairings for the same week, and repeated team participation in a league-week.
- Scoring validates holdings acquisition paths and matchup schedule integrity before it writes scores or standings.

## Fail-closed production protections

- `SCORING_INTEGRITY_GUARD` is effectively always on in production.
- Trade proposal mutations require `Idempotency-Key` in production even if global idempotency enforcement is still soft.
- Demo mode is forced off in production.
- Legacy temp team creation route returns `410 deprecated_route`.

## Operator-controlled flags

- `ENABLE_ASSET_WRITE_API=true`
  Risk: reopens raw asset curation writes in production.
- `ENABLE_HOLDING_WRITE_API=true`
  Risk: reopens raw holding mutation outside draft/trade settlement flows.
- `IDEMPOTENCY_ENFORCED=true`
  Effect: requires `Idempotency-Key` for all idempotent mutation routes, not just trades.
- `VERSION_ENFORCED=true`
  Effect: requires optimistic concurrency versions on league and holding update routes.
- `TRADE_IDEMPOTENCY_REQUIRED=true`
  Effect: opt-in non-production parity with the production trade idempotency guard.
- `SCORING_INTEGRITY_GUARD=true`
  Effect: opt-in non-production parity with the production scoring guard.

## Logs and counters to watch

- `integrity_issue_count`
  Emitted when scoring detects holdings or matchup integrity issues. Includes `leagueId`, `count`, `blocked`, and an issue sample.
- `integrity_guard_blocked_count`
  Emitted when scoring refuses to update a league because the integrity guard blocked writes.
- `trade_request_blocked_count`
  Emitted when trade proposal creation or resolution is blocked for missing idempotency or missing owner authorization.
- `deprecated_route_hit_count`
  Emitted when a disabled legacy write route is hit.
- `tx_retry_count`
  Emitted when a serializable transaction retries after a conflict.
- `version_conflict_count`
  Emitted when optimistic concurrency protection rejects a league or holding update.

## Cron scoring response

`GET /api/cron/score` now returns:

- `integrityGuardEnforced`
- `integrityIssuesDetected`
- `integrityGuardBlockedLeagues`
- `integrityGuardBlockedLeagueIds`
- per-league `integrityIssueCount`
- per-league `integrityGuardBlocked`
- per-league `integrityIssuesSample`

For targeted diagnosis, prefer `GET /api/cron/score?leagueId=<leagueId>` so the response contains only the affected league summary.

## Recovery guidance

When scoring is blocked for a league:

1. Inspect the `integrityIssuesSample` from the scoring response or the `integrity_issue_count` / `integrity_guard_blocked_count` logs.
2. Determine whether the issue is a holdings-history mismatch, malformed completed trade, or invalid matchup schedule.
3. Do not bypass the guard by editing standings or matchup scores directly.
4. If the root cause is a historical bad write, repair the underlying league state first, then rerun `GET /api/cron/score?leagueId=<leagueId>`.
5. Only use raw write escape hatches in controlled non-production/admin contexts, and disable them again immediately after repair work.

## Current limitations

- Budget history before the ledger rollout is still not fully reconstructable because legacy draft picks lack historical price and cash data.
- Team-per-week matchup integrity is currently enforced transactionally in application logic, not through a dedicated native database model.
- Trade workflow still lacks a dedicated end-user UI for proposal creation and resolution.
