import { expect, test } from "@playwright/test";

test.describe("homepage slideshow", () => {
  test("supports nav-dot and keyboard slide navigation without trapping input focus", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/");

    const slides = page.locator("[data-story-slide]");
    await expect(slides).toHaveCount(3);
    await expect(slides.nth(0)).toHaveClass(/is-active/);

    const coreJump = page.locator('[data-story-jump="1"]');
    await expect(coreJump).toBeVisible();
    await coreJump.click();
    await expect(coreJump).toHaveAttribute("aria-current", "true");
    await expect(slides.nth(1)).toHaveClass(/is-active/);

    const activeBeforePalette = await page.locator("[data-story-slide].is-active").evaluate((node) => node.id);
    const typingProbe = page.locator('[data-testid="typing-probe"]');
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.type = "text";
      input.setAttribute("data-testid", "typing-probe");
      input.style.position = "fixed";
      input.style.top = "8px";
      input.style.left = "8px";
      input.style.zIndex = "999";
      document.body.appendChild(input);
    });
    await typingProbe.focus();
    await page.keyboard.press("ArrowDown");
    await typingProbe.evaluate((node) => node.remove());

    const activeAfterPalette = await page.locator("[data-story-slide].is-active").evaluate((node) => node.id);
    expect(activeAfterPalette).toBe(activeBeforePalette);

    await page.keyboard.press("ArrowDown");
    await expect(slides.nth(2)).toHaveClass(/is-active/);
  });

  test("disables mandatory snapping on mobile", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto("/");

    const snapType = await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType);
    expect(snapType).toContain("none");

    await context.close();
  });

  test("disables mandatory snapping when reduced motion is enabled", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");

    const snapType = await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType);
    expect(snapType).toContain("none");

    await context.close();
  });
});
