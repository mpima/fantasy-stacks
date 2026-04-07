import { expect, test, type APIResponse } from "@playwright/test";
import { computeOnClockTeamId, createLeague, createTeam, getLeagueTeams, login } from "./helpers";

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

test("draft pick updates holdings and budget for the on-clock team", async ({ page, context }) => {
  await login(page, "user1@example.com");

  const league = await createLeague(context.request, `Draft League ${Date.now()}`, 1000);
  const leagueId = league.id as string;

  await createTeam(context.request, leagueId, `Team Alpha ${Date.now()}`);
  await createTeam(context.request, leagueId, `Team Beta ${Date.now()}`);

  const teams = await getLeagueTeams(context.request, leagueId);
  expect(teams.length).toBeGreaterThanOrEqual(2);

  const onClockTeamId = computeOnClockTeamId(teams, 0);
  expect(onClockTeamId).toBeTruthy();
  const onClockTeam = teams.find((team) => team.id === onClockTeamId);
  expect(onClockTeam).toBeTruthy();

  const initialBudget = onClockTeam?.draftBudgetRemaining ?? 0;
  const draftResponse = await context.request.post(`/api/leagues/${leagueId}/draft/pick`, {
    headers: {
      "Idempotency-Key": `pick-${Date.now()}`,
    },
    data: {
      teamId: onClockTeamId,
      symbol: "AAPL",
    },
  });
  await readEnvelope<{ league: { id: string } }>(draftResponse, 200);

  const holdingsResponse = await context.request.get(`/api/holdings?teamId=${onClockTeamId}`);
  const holdings = await readEnvelope<Array<{ asset: { symbol: string }; quantity: number }>>(holdingsResponse, 200);
  const aaplHolding = holdings.find((holding) => holding.asset.symbol === "AAPL");
  expect(aaplHolding?.quantity ?? 0).toBeGreaterThan(0);

  const refreshedTeams = await getLeagueTeams(context.request, leagueId);
  const refreshedOnClockTeam = refreshedTeams.find((team) => team.id === onClockTeamId);
  expect(refreshedOnClockTeam?.draftBudgetRemaining ?? initialBudget).toBeLessThan(initialBudget);
});

test("replays idempotent draft pick responses without duplicate picks", async ({ page, context }) => {
  await login(page, `user-${Date.now()}@example.com`);

  const league = await createLeague(context.request, `Idempotent Draft ${Date.now()}`, 1000);
  const leagueId = league.id as string;

  await createTeam(context.request, leagueId, `Alpha ${Date.now()}`);
  await createTeam(context.request, leagueId, `Beta ${Date.now()}`);
  const teams = await getLeagueTeams(context.request, leagueId);
  const onClockTeamId = computeOnClockTeamId(teams, 0);
  expect(onClockTeamId).toBeTruthy();

  const key = `draft-replay-${Date.now()}`;
  const body = {
    teamId: onClockTeamId,
    symbol: "MSFT",
  };

  const first = await context.request.post(`/api/leagues/${leagueId}/draft/pick`, {
    headers: {
      "Idempotency-Key": key,
    },
    data: body,
  });
  await readEnvelope<{ league: { id: string } }>(first, 200);
  const teamsAfterFirst = await getLeagueTeams(context.request, leagueId);
  const budgetAfterFirst = teamsAfterFirst.find((team) => team.id === onClockTeamId)?.draftBudgetRemaining ?? 0;

  const second = await context.request.post(`/api/leagues/${leagueId}/draft/pick`, {
    headers: {
      "Idempotency-Key": key,
    },
    data: body,
  });
  await readEnvelope<{ league: { id: string } }>(second, 200);

  expect(second.headers()["x-idempotent-replay"]).toBe("true");

  const teamsAfterSecond = await getLeagueTeams(context.request, leagueId);
  const budgetAfterSecond = teamsAfterSecond.find((team) => team.id === onClockTeamId)?.draftBudgetRemaining ?? 0;
  expect(budgetAfterSecond).toBe(budgetAfterFirst);

  const holdingsResponse = await context.request.get(`/api/holdings?teamId=${onClockTeamId}`);
  const holdings = await readEnvelope<Array<{ asset: { symbol: string }; quantity: number }>>(holdingsResponse, 200);
  const msftHolding = holdings.find((holding) => holding.asset.symbol === "MSFT");
  expect(msftHolding?.quantity ?? 0).toBe(1);
});

test("rejects draft picks for symbols that are not on the active draft board", async ({ page, context }) => {
  await login(page, `invalid-draft-${Date.now()}@example.com`);

  const league = await createLeague(context.request, `Invalid Draft ${Date.now()}`, 1000);
  const leagueId = league.id as string;

  await createTeam(context.request, leagueId, `Alpha ${Date.now()}`);
  await createTeam(context.request, leagueId, `Beta ${Date.now()}`);

  const teams = await getLeagueTeams(context.request, leagueId);
  const onClockTeamId = computeOnClockTeamId(teams, 0);
  expect(onClockTeamId).toBeTruthy();
  const initialBudget = teams.find((team) => team.id === onClockTeamId)?.draftBudgetRemaining ?? 0;

  const missingSymbol = `ZZ${Date.now().toString().slice(-8)}`;
  const draftResponse = await context.request.post(`/api/leagues/${leagueId}/draft/pick`, {
    headers: {
      "Idempotency-Key": `invalid-pick-${Date.now()}`,
    },
    data: {
      teamId: onClockTeamId,
      symbol: missingSymbol,
    },
  });

  const raw = await draftResponse.text();
  expect(draftResponse.status(), raw).toBe(404);
  const payload = JSON.parse(raw) as { ok: boolean; error: { code: string } };
  expect(payload.ok).toBe(false);
  expect(payload.error.code).toBe("asset_not_draftable");

  const refreshedTeams = await getLeagueTeams(context.request, leagueId);
  const refreshedBudget = refreshedTeams.find((team) => team.id === onClockTeamId)?.draftBudgetRemaining ?? 0;
  expect(refreshedBudget).toBe(initialBudget);

  const holdingsResponse = await context.request.get(`/api/holdings?teamId=${onClockTeamId}`);
  const holdings = await readEnvelope<Array<{ asset: { symbol: string } }>>(holdingsResponse, 200);
  expect(holdings.some((holding) => holding.asset.symbol === missingSymbol)).toBe(false);
});
