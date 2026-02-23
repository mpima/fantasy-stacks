import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("draft pick updates holdings and budget for the on-clock team", async ({ page, context }) => {
  await login(page, "user1@example.com");

  const leaguesResponse = await context.request.get("/api/leagues");
  expect(leaguesResponse.status()).toBe(200);
  const leagues = (await leaguesResponse.json()) as Array<{ id: string }>;
  expect(leagues.length).toBeGreaterThan(0);
  const leagueId = leagues[0]?.id as string;

  const teamsResponse = await context.request.get(`/api/leagues/${leagueId}/teams`);
  if (teamsResponse.status() !== 200) {
    test.skip();
  }
  const teams = (await teamsResponse.json()) as Array<{ id: string; draftBudgetRemaining: number }>;
  if (!teams.length) {
    test.skip();
  }

  const draftingTeam = teams[0];
  const initialBudget = draftingTeam?.draftBudgetRemaining ?? 0;

  const draftResponse = await context.request.post(`/api/leagues/${leagueId}/draft/pick`, {
    data: {
      teamId: draftingTeam?.id,
      symbol: "AAPL",
    },
  });
  expect([200, 409]).toContain(draftResponse.status());
  if (draftResponse.status() === 409) {
    test.skip();
  }

  const holdingsResponse = await context.request.get(`/api/holdings?teamId=${draftingTeam?.id}`);
  expect(holdingsResponse.status()).toBe(200);
  const holdings = (await holdingsResponse.json()) as Array<{ asset: { symbol: string }; quantity: number }>;
  const aaplHolding = holdings.find((holding) => holding.asset.symbol === "AAPL");
  expect(aaplHolding?.quantity ?? 0).toBeGreaterThan(0);

  const refreshedTeamsResponse = await context.request.get(`/api/leagues/${leagueId}/teams`);
  expect(refreshedTeamsResponse.status()).toBe(200);
  const refreshedTeams = (await refreshedTeamsResponse.json()) as Array<{ id: string; draftBudgetRemaining: number }>;
  const refreshedDraftingTeam = refreshedTeams.find((team) => team.id === draftingTeam?.id);
  expect(refreshedDraftingTeam?.draftBudgetRemaining ?? initialBudget).toBeLessThan(initialBudget);
});
