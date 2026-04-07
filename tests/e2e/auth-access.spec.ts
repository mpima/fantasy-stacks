import { test, expect } from "@playwright/test";
import { createLeague, login } from "./helpers";

test("unauthenticated api access to /api/leagues returns 401", async ({ request }) => {
  const response = await request.get("/api/leagues");
  expect(response.status()).toBe(401);
  const payload = (await response.json()) as { ok: boolean; requestId?: string };
  expect(payload.ok).toBe(false);
  expect(payload.requestId).toBeTruthy();
});

test("user B cannot access user A league by id", async ({ browser }) => {
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await login(ownerPage, `owner-a-${Date.now()}@example.com`);

  const league = await createLeague(ownerContext.request, `Owner A League ${Date.now()}`);
  const leagueId = league.id as string;

  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  await login(outsiderPage, `owner-b-${Date.now()}@example.com`);

  const response = await outsiderContext.request.get(`/api/leagues/${leagueId}`);
  expect(response.status()).toBe(403);
  const payload = (await response.json()) as { ok: boolean; requestId?: string };
  expect(payload.ok).toBe(false);
  expect(payload.requestId).toBeTruthy();
});
