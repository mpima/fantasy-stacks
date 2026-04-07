import fs from "node:fs";
import path from "node:path";
import { expect, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";

function readEnvVar(name: string) {
  if (process.env[name]) {
    return process.env[name];
  }

  for (const file of [".env.local", ".env"]) {
    const filepath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(filepath)) {
      continue;
    }

    const lines = fs.readFileSync(filepath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match || match[1] !== name) {
        continue;
      }

      const value = match[2]?.trim().replace(/^["']|["']$/g, "");
      if (value) {
        return value;
      }
    }
  }

  return undefined;
}

function idempotencyKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const ACCESS_CODE = readEnvVar("AUTH_SHARED_SECRET") ?? "test-access-code";

type ApiSuccessEnvelope<T> = {
  ok: true;
  data: T;
  requestId: string;
};

type ApiErrorEnvelope = {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
};

type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

async function expectApiData<T>(response: APIResponse, expectedStatus: number) {
  const raw = await response.text();
  expect(response.status(), raw).toBe(expectedStatus);

  const payload = JSON.parse(raw) as ApiEnvelope<T>;
  expect(payload).toHaveProperty("requestId");

  if (!payload.ok) {
    throw new Error(payload.error.message);
  }

  return payload.data;
}

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="code"]').fill(ACCESS_CODE);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/leagues/, { timeout: 90_000 });
}

export async function createLeague(request: APIRequestContext, name: string, draftBudget = 1000) {
  const response = await request.post("/api/leagues", {
    headers: {
      "Idempotency-Key": idempotencyKey("league"),
    },
    data: {
      name,
      startDate: new Date("2026-01-01").toISOString(),
      endDate: new Date("2026-12-31").toISOString(),
      draftBudget,
    },
  });

  const league = await expectApiData<{ id?: string }>(response, 201);
  expect(league.id).toBeTruthy();
  return league;
}

export async function createTeam(request: APIRequestContext, leagueId: string, name: string) {
  const response = await request.post(`/api/leagues/${leagueId}/teams`, {
    headers: {
      "Idempotency-Key": idempotencyKey("team"),
    },
    data: { name },
  });

  return expectApiData<{ id: string }>(response, 201);
}

type TeamRecord = {
  id: string;
  wins: number;
  pointsFor: number;
  draftBudgetRemaining: number;
};

type MatchupRecord = {
  id: string;
  homeScore: number | null;
  awayScore: number | null;
  homeTeamId: string;
  awayTeamId: string;
  status: string;
};

export async function getLeagueTeams(request: APIRequestContext, leagueId: string): Promise<TeamRecord[]> {
  const response = await request.get(`/api/leagues/${leagueId}/teams`);
  return expectApiData<TeamRecord[]>(response, 200);
}

export async function createMatchup(
  request: APIRequestContext,
  data: {
    leagueId: string;
    week: number;
    homeTeamId: string;
    awayTeamId: string;
    startDate: string;
    endDate: string;
  }
) {
  const response = await request.post("/api/matchups", {
    headers: {
      "Idempotency-Key": idempotencyKey("matchup"),
    },
    data,
  });
  return expectApiData<MatchupRecord>(response, 201);
}

export async function getLeagueMatchups(request: APIRequestContext, leagueId: string): Promise<MatchupRecord[]> {
  const response = await request.get(`/api/matchups?leagueId=${leagueId}`);
  return expectApiData<MatchupRecord[]>(response, 200);
}

export async function createAsset(
  request: APIRequestContext,
  data: { symbol: string; name: string; exchange?: string; currency?: string; type?: "STOCK" | "ETF" | "CRYPTO" | "FOREX" | "COMMODITY" }
) {
  const response = await request.post("/api/assets", {
    data: {
      symbol: data.symbol,
      name: data.name,
      exchange: data.exchange ?? "NASDAQ",
      currency: data.currency ?? "USD",
      type: data.type ?? "STOCK",
    },
  });

  return expectApiData<{ id: string; symbol: string }>(response, 201);
}

export async function createHolding(
  request: APIRequestContext,
  data: {
    teamId: string;
    assetId: string;
    quantity: number;
    averageCost: number;
    lastPrice?: number;
  }
) {
  const response = await request.post("/api/holdings", {
    headers: {
      "Idempotency-Key": idempotencyKey("holding"),
    },
    data,
  });

  return expectApiData(response, 201);
}

export function computeOnClockTeamId(teams: TeamRecord[], pickCount: number) {
  const ordered = [...teams].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    return a.id.localeCompare(b.id);
  });

  const roundIndex = Math.floor(pickCount / ordered.length);
  const roundPick = pickCount % ordered.length;
  const teamIndex = roundIndex % 2 === 0 ? roundPick : ordered.length - roundPick - 1;
  return ordered[teamIndex]?.id ?? null;
}
