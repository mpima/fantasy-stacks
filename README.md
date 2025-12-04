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
   # set FINNHUB_API_KEY for live quotes (optional)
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

   Quotes fetched from Finnhub are cached to disk at `.data/quotes.json`. The cache refreshes automatically (30s TTL) whenever `/api/quotes` is hit or whenever UI components request fresh data.

5. Database schema & sample data

   ```bash
   npx prisma migrate dev --name init
   npx prisma db seed
   ```

   Seeding creates two demo users plus a league, teams, holdings, matchups, and transactions you can query through the API.

### Development workflow

```bash
npm run dev
```

The script binds to `http://127.0.0.1:3000` for compatibility with restrictive environments. Update `package.json` if you prefer a different host/port.

API routes default to an authenticated “demo” user. Override it by sending `x-user-email` or `x-user-id` headers (or by setting `DEV_USER_EMAIL` / `DEV_USER_ID` in `.env.local`)—handy while exercising the endpoints with different seeded identities.

### Quality gates

```bash
npm run lint
npm run build
```

`npm run build` produces the optimized Next.js output in `.next/`. Serve it locally with `npm start` after running `npm run build`.

### Deployment checklist

- Run `npm run build` and ensure it completes without warnings.
- Provide `FINNHUB_API_KEY` (or equivalent data source) in the production environment.
- Configure the deployment hostname in `metadataBase` (see `app/layout.tsx`) if different from the default placeholder.
- When sharing archives or preparing uploads, zip only the source tree (app/, components/, lib/, public/, config files). Keep `.next/`, `node_modules/`, `.DS_Store`, and any `__MACOSX` folders local so you don't leak build artifacts or OS cruft.
- Persisted market data lives under `.data/`; the folder is safe to delete locally if you want to clear the cache, but never include it when distributing the project.
