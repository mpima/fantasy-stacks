import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createLeague, login } from "./helpers";

type BlockingViolation = {
  id: string;
  impact: string | null | undefined;
  nodes: number;
  targets: string[];
};

async function getBlockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map<BlockingViolation>((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.length,
      targets: violation.nodes.flatMap((node) => node.target.map(String)),
    }));
}

async function expectNoBlockingA11yIssues(page: Page, route: string) {
  const violations = await getBlockingViolations(page);
  expect(violations, `Blocking accessibility violations found on ${route}: ${JSON.stringify(violations)}`).toEqual([]);
}

test("public routes have no blocking accessibility violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expectNoBlockingA11yIssues(page, "/");

  await page.goto("/login");
  await expectNoBlockingA11yIssues(page, "/login");
});

test("authenticated leagues route has no blocking accessibility violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page, `a11y-user-${Date.now()}@example.com`);
  await page.goto("/leagues");
  await expectNoBlockingA11yIssues(page, "/leagues");
});

test("trust indicators render accessibly on league detail", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page, `a11y-trust-${Date.now()}@example.com`);
  const league = await createLeague(page.context().request, `A11y League ${Date.now()}`);
  await page.goto(`/leagues/${league.id as string}`);

  await expect(page.getByText("Quote freshness")).toBeVisible();
  await expect(page.getByText("Scoring engine")).toBeVisible();
  await expectNoBlockingA11yIssues(page, "/leagues/[leagueId]");
});
