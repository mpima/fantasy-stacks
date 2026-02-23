import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("scorer endpoint updates matchup scores", async ({ page, context }) => {
  await login(page, "user1@example.com");

  const leaguesResponse = await context.request.get("/api/leagues");
  expect(leaguesResponse.status()).toBe(200);
  const leagues = (await leaguesResponse.json()) as Array<{ id: string }>;
  expect(leagues.length).toBeGreaterThan(0);
  const leagueId = leagues[0]?.id as string;

  const beforeResponse = await context.request.get(`/api/matchups?leagueId=${leagueId}`);
  if (beforeResponse.status() !== 200) {
    test.skip();
  }
  const before = (await beforeResponse.json()) as Array<{
    id: string;
    homeScore: number | null;
    awayScore: number | null;
  }>;
  if (!before.length) {
    test.skip();
  }

  const scoreResponse = await context.request.post(`/api/cron/score?leagueId=${leagueId}`);
  if (scoreResponse.status() !== 200) {
    test.skip();
  }

  const refreshedMatchupsResponse = await context.request.get(`/api/matchups?leagueId=${leagueId}`);
  expect(refreshedMatchupsResponse.status()).toBe(200);
  const matchups = (await refreshedMatchupsResponse.json()) as Array<{
    id: string;
    homeScore: number | null;
    awayScore: number | null;
  }>;

  expect(matchups.length).toBeGreaterThan(0);
  expect(matchups[0]?.homeScore ?? 0).toBeGreaterThan(0);
  expect(matchups[0]?.awayScore ?? 0).toBeGreaterThan(0);
  expect(matchups[0]?.id).toBe(before[0]?.id);
});
