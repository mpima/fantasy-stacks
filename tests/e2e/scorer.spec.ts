import { expect, test, type APIResponse } from "@playwright/test";
import {
  createAsset,
  createHolding,
  createLeague,
  createMatchup,
  createTeam,
  getLeagueMatchups,
  login,
} from "./helpers";

type Envelope<T> = {
  ok: true;
  data: T;
  requestId: string;
};

async function readEnvelope<T>(response: APIResponse, expectedStatus: number) {
  const raw = await response.text();
  expect(response.status(), raw).toBe(expectedStatus);
  const payload = JSON.parse(raw) as Envelope<T>;
  expect(payload.ok).toBe(true);
  return payload.data;
}

test("scorer endpoint updates matchup scores and renders trust indicators", async ({ page, context }) => {
  await login(page, "user1@example.com");

  const uniqueSuffix = `${Date.now()}`.slice(-6);
  const league = await createLeague(context.request, `Scorer League ${uniqueSuffix}`, 1000);
  const leagueId = league.id as string;

  const homeTeam = (await createTeam(context.request, leagueId, `Home ${uniqueSuffix}`)) as { id: string };
  const awayTeam = (await createTeam(context.request, leagueId, `Away ${uniqueSuffix}`)) as { id: string };

  const homeAsset = await createAsset(context.request, {
    symbol: `H${uniqueSuffix}`,
    name: `Home Asset ${uniqueSuffix}`,
  });
  const awayAsset = await createAsset(context.request, {
    symbol: `A${uniqueSuffix}`,
    name: `Away Asset ${uniqueSuffix}`,
  });

  await createHolding(context.request, {
    teamId: homeTeam.id,
    assetId: homeAsset.id,
    quantity: 5,
    averageCost: 120,
    lastPrice: 125,
  });
  await createHolding(context.request, {
    teamId: awayTeam.id,
    assetId: awayAsset.id,
    quantity: 3,
    averageCost: 140,
    lastPrice: 145,
  });

  const startDate = new Date(Date.now() - 60 * 60 * 1000);
  const endDate = new Date(Date.now() + 60 * 60 * 1000);
  const createdMatchup = await createMatchup(context.request, {
    leagueId,
    week: 1,
    homeTeamId: homeTeam.id,
    awayTeamId: awayTeam.id,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  });

  const before = await getLeagueMatchups(context.request, leagueId);
  const initialMatchup = before.find((item) => item.id === createdMatchup.id);
  expect(initialMatchup).toBeTruthy();
  expect(initialMatchup?.homeScore ?? 0).toBe(0);
  expect(initialMatchup?.awayScore ?? 0).toBe(0);

  const scoreResponse = await context.request.post(`/api/cron/score?leagueId=${leagueId}`);
  const scoreSummary = await readEnvelope<{ matchupsUpdated: number; teamsUpdated: number }>(scoreResponse, 200);
  expect(scoreSummary.matchupsUpdated).toBeGreaterThan(0);
  expect(scoreSummary.teamsUpdated).toBeGreaterThan(0);

  const refreshed = await getLeagueMatchups(context.request, leagueId);
  const updatedMatchup = refreshed.find((item) => item.id === createdMatchup.id);
  expect(updatedMatchup).toBeTruthy();
  expect(updatedMatchup?.homeScore ?? 0).toBeGreaterThan(0);
  expect(updatedMatchup?.awayScore ?? 0).toBeGreaterThan(0);
  expect(updatedMatchup?.status).toBe("IN_PROGRESS");

  await page.goto(`/leagues/${leagueId}`);
  await expect(page.getByText("Quote freshness")).toBeVisible();
  await expect(page.getByText("Scoring engine")).toBeVisible();
});
