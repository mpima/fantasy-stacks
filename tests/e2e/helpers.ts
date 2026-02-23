import { expect, type APIRequestContext, type Page } from "@playwright/test";

const ACCESS_CODE = process.env.AUTH_SHARED_SECRET ?? "test-access-code";

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="code"]').fill(ACCESS_CODE);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/leagues/, { timeout: 90_000 });
}

export async function createLeague(request: APIRequestContext, name: string, draftBudget = 1000) {
  const response = await request.post("/api/leagues", {
    data: {
      name,
      startDate: new Date("2026-01-01").toISOString(),
      endDate: new Date("2026-12-31").toISOString(),
      draftBudget,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const league = (await response.json()) as { id?: string };
  expect(league.id).toBeTruthy();
  return league;
}

export async function createTeam(request: APIRequestContext, leagueId: string, name: string) {
  const response = await request.post(`/api/leagues/${leagueId}/teams`, {
    data: { name },
  });

  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}
