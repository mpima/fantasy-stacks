## FantasyStacks

Premium fantasy investing surfaces for drafting stock portfolios, tracking live matchups, and showcasing leagues.

### Requirements

- Node.js 20+
- npm 10+
- Finnhub API key (optional, enables live quotes)

### Environment setup

1. Install dependencies

   ```bash
   npm install
   ```

2. Configure environment variables

   ```bash
   cp .env.example .env.local
   # update DATABASE_URL if you are not using docker-compose
   # set NEXTAUTH_URL + NEXTAUTH_SECRET
   # set GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET
   # set CRON_SECRET for production scorer calls
   # set FINNHUB_API_KEY for live quotes (recommended)
   # set DEMO_MODE/NEXT_PUBLIC_DEMO_MODE only if you explicitly want demo mode
   # AUTH_SHARED_SECRET is non-production fallback only
   # reliability rollout flags (recommended defaults):
   # IDEMPOTENCY_ENFORCED=false
   # IDEMPOTENCY_TTL_HOURS=24
   # IDEMPOTENCY_WAIT_TIMEOUT_MS=5000
   # TX_SERIALIZABLE_RETRIES=3
   # VERSION_ENFORCED=false
   # asset writes are disabled in production unless explicitly re-enabled
   # ENABLE_ASSET_WRITE_API=false
   # production also hard-requires Idempotency-Key on trade proposal POST/PATCH routes
   # TRADE_IDEMPOTENCY_REQUIRED=false
   # optionally override NEXT_PUBLIC_SITE_URL
   ```

   Without an API key the UI falls back to static sample quotes.

   > Keep `.env.local` out of version control and shared archives—rotate your API key immediately if it ever ships publicly.

3. Start the database (optional but recommended)

   A ready-to-run Postgres instance ships in `docker-compose.yml`.

   ```bash
   docker compose up -d db
   ```

   The default connection string (`postgresql://fantasy:fantasy@localhost:5432/fantasystacks?schema=public`) matches the compose file.

4. Market data persistence

   Quotes fetched from Finnhub are cached in the `Quote` table. The cache refreshes automatically (30s TTL) whenever `/api/quotes` is hit or whenever UI components request fresh data.

   Quote refreshes no longer create or reactivate assets. The draft board remains driven by the existing active asset rows in your database.

5. Database schema & sample data

   ```bash
   npm run db:migrate:deploy
   npm run db:seed
   ```

   Seeding creates two demo users plus a league, teams, holdings, matchups, and transactions you can query through the API.

### Development workflow

```bash
npm run dev
```

The script binds to `http://127.0.0.1:3000` for compatibility with restrictive environments. Update `package.json` if you prefer a different host/port.

API routes require an authenticated NextAuth session by default. Demo mode is opt-in and disabled automatically in production even if demo flags are set.
Public launch auth is Google OAuth in production. Shared access-code credentials remain available only in non-production for local testing/E2E.

All API routes return a consistent envelope and request correlation ID:

- Success: `{ ok: true, data, requestId }`
- Error: `{ ok: false, error: { code, message, details? }, requestId }`
- Header: `x-request-id`

Idempotent mutation endpoints accept `Idempotency-Key`:

- `POST /api/leagues`
- `POST /api/leagues/[leagueId]/teams`
- `POST /api/leagues/[leagueId]/draft/pick`
- `POST /api/transactions`
- `PATCH /api/transactions/[transactionId]`
- `POST /api/holdings`
- `PUT /api/holdings`
- `POST /api/matchups`

If `IDEMPOTENCY_ENFORCED=true`, missing keys return `400`.
Duplicate in-flight keys wait then replay; timeouts return `409 idempotency_in_progress_timeout` with `Retry-After`.
Reused keys with different payloads return `409 idempotency_conflict`.
Trade proposal mutations are stricter: in production both `POST /api/transactions` and `PATCH /api/transactions/[transactionId]` require `Idempotency-Key`, even if `IDEMPOTENCY_ENFORCED=false`. Use `TRADE_IDEMPOTENCY_REQUIRED=true` to opt into the same guard outside production.
League and holding updates support optimistic version checks (`409 version_conflict`).

`POST /api/assets` is intended for local/test asset seeding and is disabled in production unless `ENABLE_ASSET_WRITE_API=true`.
`POST /api/holdings` and `PUT /api/holdings` are also disabled in production unless `ENABLE_HOLDING_WRITE_API=true`, because they bypass normal draft/trade state transitions.
Server-side scoring now validates holdings against draft picks and completed trades, and validates matchup schedule integrity before updating results. In production this guard is enforced automatically; in non-production you can opt in with `SCORING_INTEGRITY_GUARD=true`.
`POST /api/transactions` now creates a `PENDING` trade proposal and never moves holdings or budget on its own. `PATCH /api/transactions/[transactionId]` resolves that proposal: the counterparty owner can `accept` or `reject`, and the proposing team owner can `cancel`. Acceptance is the only path that settles holdings, budget, the transaction record, and ledger rows atomically.
Operator runbook: [docs/integrity-operations.md](/Users/marcusima/Desktop/CascadeProjects/windsurf-project/fantasy-stacks/docs/integrity-operations.md)

### Quality gates

```bash
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:e2e:strict
```

`npm run build` produces the optimized Next.js output in `.next/`. Serve it locally with `npm start` after running `npm run build`.

One-command release verification:

```bash
npm run verify:release
```

### Scoring job

Run the server-side scoring pipeline manually:

```bash
curl -X GET http://localhost:3000/api/cron/score
```

In production, protect this endpoint with `CRON_SECRET`:

```bash
curl -X GET \
  -H "Authorization: Bearer $CRON_SECRET" \
  https://your-host/api/cron/score
```

Vercel cron can call `GET /api/cron/score` directly using `vercel.json`.

When integrity blocks scoring, the cron response includes `integrityGuardEnforced`, `integrityGuardBlockedLeagueIds`, and per-league `integrityIssuesSample` fields so operators can diagnose the block without digging through raw DB state first.

Internal repairs use `POST /api/internal/leagues/:leagueId/integrity/repair`. In production this route requires `INTERNAL_OPERATIONS_SECRET` in addition to commissioner auth and currently only supports `REBUILD_MATCHUP_PARTICIPANTS`.

### Tests

Unit tests:

```bash
npm run test:unit
```

Playwright E2E tests:

```bash
npx playwright install
npm run db:migrate:deploy
npm run db:seed
npm run test:e2e
```

Strict E2E gate (fails on skipped tests):

```bash
npm run test:e2e:strict
```

The strict E2E run also includes a core-route accessibility smoke check (critical/serious axe violations fail the run).

### Deployment checklist

- Run `npm run preflight:prod`, then `npm run build`.
- Configure production env vars: `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`.
- Provide `FINNHUB_API_KEY` for live market data.
- Run `npm run db:migrate:deploy` before serving traffic.
- Configure the deployment hostname in `metadataBase` (see `app/layout.tsx`) if different from the default placeholder.
- When sharing archives or preparing uploads, zip only the source tree (app/, components/, lib/, public/, config files). Keep `.next/`, `node_modules/`, `.DS_Store`, and any `__MACOSX` folders local so you don't leak build artifacts or OS cruft.
- Persisted market data lives in your database (`Quote` rows). Rotate API secrets and run migrations before deploys.

### Reliability rollout

1. Apply migrations:

   ```bash
   npm run db:migrate:deploy
   ```

2. Deploy with soft enforcement first:
   - `IDEMPOTENCY_ENFORCED=false`
   - `VERSION_ENFORCED=false`
3. Observe logs for 24-48h (`idempotency_*`, `tx_retry_count`, `version_conflict_count`, `fallback_quote_count`, `integrity_issue_count`, `integrity_guard_blocked_count`, `trade_request_blocked_count`).
4. Enable hard enforcement:
   - `IDEMPOTENCY_ENFORCED=true`
   - `VERSION_ENFORCED=true`
