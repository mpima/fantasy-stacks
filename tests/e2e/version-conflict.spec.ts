import { expect, test, type APIResponse } from "@playwright/test";
import { createAsset, createHolding, createLeague, createTeam, getLeagueTeams, login } from "./helpers";

type SuccessEnvelope<T> = {
  ok: true;
  data: T;
  requestId: string;
};

type ErrorEnvelope = {
  ok: false;
  error: {
    code: string;
    message: string;
  };
  requestId: string;
};

async function readSuccess<T>(response: APIResponse, expectedStatus: number) {
  const raw = await response.text();
  expect(response.status(), raw).toBe(expectedStatus);
  const payload = JSON.parse(raw) as SuccessEnvelope<T>;
  expect(payload.ok).toBe(true);
  return payload.data;
}

async function readError(response: APIResponse, expectedStatus: number) {
  const raw = await response.text();
  expect(response.status(), raw).toBe(expectedStatus);
  const payload = JSON.parse(raw) as ErrorEnvelope;
  expect(payload.ok).toBe(false);
  return payload.error;
}

test("holding update returns 409 version_conflict on stale version", async ({ page, context }) => {
  await login(page, `version-${Date.now()}@example.com`);

  const league = await createLeague(context.request, `Version League ${Date.now()}`, 1000);
  const leagueId = league.id as string;
  await createTeam(context.request, leagueId, `Version Team ${Date.now()}`);

  const teams = await getLeagueTeams(context.request, leagueId);
  const teamId = teams[0]?.id;
  expect(teamId).toBeTruthy();

  const asset = await createAsset(context.request, {
    symbol: `V${Date.now().toString().slice(-6)}`,
    name: "Version Asset",
  });

  await createHolding(context.request, {
    teamId: teamId as string,
    assetId: asset.id,
    quantity: 2,
    averageCost: 100,
    lastPrice: 100,
  });

  const holdingsResponse = await context.request.get(`/api/holdings?teamId=${teamId}`);
  const holdings = await readSuccess<Array<{ assetId: string; version: number; quantity: number }>>(holdingsResponse, 200);
  const holding = holdings.find((entry) => entry.assetId === asset.id);
  expect(holding).toBeTruthy();

  const firstUpdate = await context.request.put("/api/holdings", {
    headers: {
      "Idempotency-Key": `holding-update-${Date.now()}`,
    },
    data: {
      teamId,
      assetId: asset.id,
      quantity: 3,
      version: holding?.version,
    },
  });
  const updatedHolding = await readSuccess<{ version: number; quantity: number }>(firstUpdate, 200);
  expect(updatedHolding.quantity).toBe(3);
  expect(updatedHolding.version).toBeGreaterThan(holding?.version ?? 0);

  const staleUpdate = await context.request.put("/api/holdings", {
    headers: {
      "Idempotency-Key": `holding-update-stale-${Date.now()}`,
    },
    data: {
      teamId,
      assetId: asset.id,
      quantity: 4,
      version: holding?.version,
    },
  });
  const staleError = await readError(staleUpdate, 409);
  expect(staleError.code).toBe("version_conflict");
});
