# FantasyStacks Agent Research Report

## 1) Purpose of this report
This file is a handoff for a ChatGPT coding/research agent. It summarizes the current production-critical behavior, architecture, constraints, and the highest-value improvement opportunities so an agent can quickly plan and execute meaningful upgrades without re-discovering context.

## 2) Current project snapshot
- Project: `fantasy-stacks`
- Stack: Next.js App Router, React 19, TypeScript, Tailwind CSS v4, Prisma, Postgres, NextAuth
- Branch currently used for reliability hardening: `codex/reliability-ux-hardening-v2`
- Quality gate command: `npm run verify:release`
- Latest verified gate result: pass (`lint`, `typecheck`, `build`, `test:unit`, `test:e2e:strict` all green)
- E2E strict rule: zero skipped tests enforced by `scripts/assert-playwright-no-skips.mjs`

## 2.1) Reliability hardening deltas (v2)
- Unified API envelope on all app routes:
  - Success: `{ ok: true, data, requestId }`
  - Error: `{ ok: false, error: { code, message, details? }, requestId }`
  - Header: `x-request-id`
- Structured request logging (JSON) with fixed fields (`service`, `component`, `event`, `requestId`, `latencyMs`, status, IDs).
- Idempotency framework with wait-then-replay on key mutation routes and persisted `IdempotencyRecord`.
- Serializable transaction retry helper (`P2034` retry with jittered backoff).
- Optimistic locking primitives on `League`, `Team`, `Holding` via `version` fields.
- Trust UX: quote freshness/fallback indicators and accessible (`aria-live`) status messaging.

## 3) High-level product behavior
FantasyStacks is a fantasy investing app where users:
- Authenticate (Google OAuth in production; access-code credentials in non-production)
- Create leagues and teams
- Draft assets/tickers in snake order
- Track holdings and team budgets
- Run server-side scoring from market quotes
- View standings/matchups and process trade settlements

## 4) Repository and runtime map
- App routes: `app/**`
- API routes: `app/api/**`
- Domain/backend logic: `lib/**`
- Prisma schema and migrations: `prisma/**`
- UI components: `components/**`
- Unit and E2E tests: `tests/**`
- Ops scripts: `scripts/**`

Key route files:
- Home: `app/page.tsx`
- Leagues index: `app/leagues/page.tsx`
- League detail: `app/leagues/[leagueId]/page.tsx`
- Draft room: `app/leagues/[leagueId]/draft/page.tsx`
- Login: `app/login/page.tsx`

Key API files:
- Auth: `app/api/auth/[...nextauth]/route.ts`
- Leagues: `app/api/leagues/route.ts`, `app/api/leagues/[leagueId]/route.ts`, `app/api/leagues/[leagueId]/teams/route.ts`
- Draft pick: `app/api/leagues/[leagueId]/draft/pick/route.ts`
- Holdings: `app/api/holdings/route.ts`
- Matchups: `app/api/matchups/route.ts`
- Transactions: `app/api/transactions/route.ts`
- Quotes: `app/api/quotes/route.ts`
- Scoring cron: `app/api/cron/score/route.ts`
- Health: `app/api/health/route.ts`

## 5) Auth and authorization model
Core files:
- `lib/auth.ts`
- `lib/current-user.ts`
- `lib/authz.ts`
- `lib/demo.ts`

Behavior:
- Production:
  - Google OAuth required (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`), credentials auth disabled.
  - NextAuth session is source of identity.
  - Demo mode is force-disabled in production even if set.
- Non-production:
  - Credentials auth allowed if `AUTH_SHARED_SECRET` matches.
  - Demo mode can auto-provision a demo user via `resolveDemoUser()`.

Authorization helpers in `lib/authz.ts`:
- `getRequiredUser()` -> 401 wrapper
- `assertLeagueAccess(userId, leagueId)` -> owner or active member, 404 if missing, 403 if forbidden
- `assertTeamInLeague(teamId, leagueId)` -> 404 if team missing/wrong league
- `assertTeamAccess(userId, teamId)` -> team owner or league access

## 6) Domain model summary (Prisma)
Schema file: `prisma/schema.prisma`

Main entities:
- `User`, `Account`, `Session`, `VerificationToken` (NextAuth)
- `League`, `LeagueMembership`, `Team`
- `Asset`, `Quote`, `Holding`
- `Matchup`, `DraftPick`, `Transaction`

Important constraints:
- `Holding` unique: `[teamId, assetId]`
- `DraftPick` unique: `[leagueId, round, pick]` and `[leagueId, overall]`
- `Quote` unique: `[assetId, asOf]`
- `Matchup` unique: `[leagueId, week, homeTeamId, awayTeamId]`
- `IdempotencyRecord` unique: `[userId, method, route, key]`

## 7) Core server-authoritative flows

### 7.1 Draft flow
Files:
- `lib/draft.ts`
- `app/api/leagues/[leagueId]/draft/pick/route.ts`

Behavior:
- Team order is deterministic: `wins desc`, `pointsFor desc`, `id asc`.
- Snake order per round.
- On pick POST, server re-computes on-clock team inside DB transaction.
- Critical draft mutation runs in serializable transaction with retry on write conflicts.
- Budget validated server-side.
- Holding and budget updated server-side.
- Draft pick row created with `round`, `pick` (round-local), `overall`.
- Returns 409 for stale/conflicting pick state (including DB unique collisions).

### 7.2 Scoring flow
Files:
- `lib/scoring.ts`
- `app/api/cron/score/route.ts`

Behavior:
- Scoring is server-side, based on holdings and quote prices.
- Quote resolution uses stored quotes first, then fetch for missing symbols.
- Fallback quote usage is counted and emitted in structured logs.
- Updates matchup scores/projections and score breakdown JSON.
- Recomputes team standings fields (`wins/losses/ties/pointsFor/pointsAgainst/streak`).
- Endpoint supports `GET` and `POST`.
- Production requires `CRON_SECRET` via bearer or `x-cron-secret`.
- Scoring write transaction runs through serializable retry wrapper.

### 7.3 Trade settlement flow
Files:
- `lib/trade-settlement.ts`
- `lib/db/transactions.ts`
- `app/api/transactions/route.ts`

Behavior:
- Trade validation: quantity > 0, price > 0, seller has quantity, buyer has budget.
- Settlement and persistence in one DB transaction.
- Seller holdings decrement/delete, buyer holdings increment/create.
- Cash moves both ways on team budgets.
- Transaction stored as `COMPLETED` with `processedAt`.

### 7.4 Quote caching flow
Files:
- `lib/finnhub.ts`
- `lib/quote-store.ts`
- `app/api/quotes/route.ts`

Behavior:
- DB-backed quote storage (`Quote` table), not filesystem cache.
- Symbol normalization uppercase.
- Finnhub calls throttled and retried for 429/5xx.
- TTL check in app logic for freshness.
- Fallback quote generation if no key or fetch failure.

## 8) UI/UX system state
Core style + motion:
- Global style and tokens: `app/globals.css`
- Home scrollytelling behavior: `components/home/home-scroll-effects.tsx`
- Home sections: `app/page.tsx`

Current UI direction:
- Minimal, structured, calm surfaces
- Large whitespace and typography hierarchy
- Scroll-snap slideshow on desktop; downgraded behavior for reduced motion and mobile
- Subtle motion and reveal patterns (`reveal-section`, staggered items)

Core shared primitives:
- Button: `components/ui/button.tsx`
- Card: `components/ui/card.tsx`
- Page header/sections: `components/ui/page-header.tsx`, `components/ui/page-section.tsx`
- Command palette: `components/ui/command-palette.tsx`
- Scroll progress + route transition: `components/ui/scroll-progress.tsx`, `components/ui/route-transition.tsx`

## 9) Test and quality system
Config files:
- `playwright.config.ts`
- `vitest.config.ts`
- `scripts/assert-playwright-no-skips.mjs`
- `scripts/run-playwright.mjs`

Tests:
- Unit:
  - `tests/unit/draft.test.ts`
  - `tests/unit/scoring.test.ts`
  - `tests/unit/trade-settlement.test.ts`
  - `tests/unit/cron-score-route.test.ts`
- E2E:
  - `tests/e2e/auth-access.spec.ts`
  - `tests/e2e/create-draft-settle.spec.ts`
  - `tests/e2e/scorer.spec.ts`
  - `tests/e2e/home-slideshow.spec.ts`
  - `tests/e2e/a11y-smoke.spec.ts`

Gate scripts:
- `npm run test:e2e:strict` fails if any skipped tests exist
- `npm run verify:release` is the canonical release gate

## 10) Environment and deployment expectations
Env template: `.env.example`

Required production vars:
- `DATABASE_URL`
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `CRON_SECRET`

Recommended:
- `FINNHUB_API_KEY`

Other:
- `AUTH_SHARED_SECRET` is non-production fallback only
- `DEMO_MODE` and `NEXT_PUBLIC_DEMO_MODE` should be false in production
- Production preflight script: `npm run preflight:prod`
- Vercel cron config: `vercel.json` (`/api/cron/score` every 10 min)

## 11) Known limitations and technical debt
- Quote fallback mode can mask upstream market-data outages unless observability is added.
- Scoring model is market-value MVP; no dividends/splits/corporate actions modeled.
- No optimistic concurrency token for non-draft entity edits.
- `lib/db/*` still mixes broad CRUD exports with route-level auth enforcement (architecture is serviceable but not strongly layered).
- `useGuestIdentity` hook appears isolated utility and may be underused/dead unless planned for future guest UX.
- Unit tests pass but Vitest prints non-blocking Vite CJS deprecation warning.

## 12) Highest-value improvement themes for research

### 12.1 Product and UX research
- Improve league onboarding completion rate.
- Reduce cognitive load in draft room (filter defaults, clearer “on clock” context).
- Improve empty/loading/error state consistency.
- Add explicit user-facing trust indicators around scoring timestamps and quote staleness.

### 12.2 Frontend quality
- Broader accessibility audit beyond smoke routes.
- Component-level visual regression tests.
- Performance audit for home scrollytelling on low-power devices.
- Reduce hydration/client state complexity in large client components.

### 12.3 Backend and data integrity
- Add idempotency keys for mutation endpoints.
- Add stricter zod validation on all write APIs.
- Add more explicit domain services separating HTTP from business logic.
- Improve audit logging around scoring runs and trade execution.

### 12.4 Operations and reliability
- Add structured logging and request correlation IDs.
- Add monitoring for cron failures and quote fetch degradation.
- Add backup/recovery docs and migration rollback notes.

## 13) Suggested agent execution order for improvements
1. Run `npm run verify:release` and establish baseline.
2. Pick one vertical slice (e.g., Draft UX, Scoring trust visibility, or A11Y hardening).
3. Implement minimal, server-authoritative changes only.
4. Add/adjust tests for that slice.
5. Re-run full gate.
6. Document changes in README and this report.

## 14) Guardrails for future agent work
- Do not introduce client-trusted auth or scoring logic.
- Preserve `401/403/404` semantics in auth/authz paths.
- Keep demo behavior non-production only.
- Keep draft/trade/scoring mutations transaction-safe.
- Avoid broad rewrites; prefer targeted diffs.
- Keep strict test gate intact (no skips).

## 15) Commands reference
- Install deps: `npm install`
- Dev: `npm run dev`
- Build: `npm run build`
- Unit tests: `npm run test:unit`
- E2E tests: `npm run test:e2e`
- Strict E2E: `npm run test:e2e:strict`
- Release gate: `npm run verify:release`
- Migrate prod DB: `npm run db:migrate:deploy`
- Seed DB: `npm run db:seed`
- Production env preflight: `npm run preflight:prod`

## 16) Notes for researcher agents
When proposing improvements, always map each recommendation to:
- user outcome impact,
- implementation complexity,
- risk level,
- required test coverage changes,
- rollback strategy.

That framing is expected for any meaningful roadmap PR.
