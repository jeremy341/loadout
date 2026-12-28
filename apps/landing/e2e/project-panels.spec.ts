import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PROJECT = "/dashboard/projects/seed-cable-tidy";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("the owner project shows its ship controls and loadout, and fits the checked widths", async ({ page }) => {
  for (const width of [320, 390, 700, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PROJECT);
    await expect(page.getByRole("heading", { level: 1, name: "Cable Tidy" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("heading", { level: 2, name: "Project sections" })).toBeVisible();
    for (const title of ["Description", "Journal"]) {
      await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeAttached();
    }
    // The Toolbelt always has two slots, filled or free.
    const belt = page.getByTestId("project-loadout").getByRole("link", { name: /^Toolbelt/ });
    await expect(belt).toHaveAttribute("href", /\?tab=toolbelt$/);
    await expect(belt.locator(".pf-slot")).toHaveCount(2);
    // The picture and the title lead, the loadout comes next, then the tabs.
    const [row, tabs] = await Promise.all([page.locator(".pf-show-row").boundingBox(), page.getByRole("tablist", { name: "Project sections" }).boundingBox()]);
    expect(row!.y + row!.height, `loadout above the tabs at ${width}px`).toBeLessThanOrEqual(tabs!.y);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});

// Read only: it follows links, and sends nothing.
test("the header has one filled button, and Edit opens its own page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const actions = page.locator("#ship");
  const filled = actions.locator('[data-variant="primary"]');

  // Something still blocks the ship: the journal is the filled button and Ship says how much is left.
  await page.goto("/dashboard/projects/seed-mini-router", { waitUntil: "networkidle" });
  await expect(filled).toHaveText("New journal entry", { timeout: 30000 });
  await expect(actions.getByRole("link", { name: /^Ship · \d+ left$/ })).toBeVisible();
  await actions.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/\?tab=settings$/);
  await expect(page.getByRole("heading", { level: 1, name: "Edit project" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("region", { name: "Hackatime projects" })).toBeVisible();

  // An approved project has nothing to push: no filled button and no journal link.
  await page.goto("/dashboard/projects/seed-cable-tidy");
  await expect(page.getByRole("link", { name: "View ship status" })).toBeVisible({ timeout: 30000 });
  await expect(filled).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New journal entry" })).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const) {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    test(`the owner project page has no WCAG 2.2 AA violations at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
      await page.addInitScript((choice) => localStorage.setItem("loadout-theme", choice), theme);
      await page.goto(PROJECT);
      await expect(page.locator("html")).toHaveAttribute("data-display-theme", theme, { timeout: 30000 });
      await expect(page.getByRole("heading", { level: 1, name: "Cable Tidy" })).toBeVisible({ timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);

      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }
}
