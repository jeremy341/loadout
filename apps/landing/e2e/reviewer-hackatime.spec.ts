import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

// The Hackatime tab of a sample ship: the figures, the charts drawn from the sample's own days, and the words that carry the same facts.
test.use({ baseURL: REVIEW_BASE });
test.beforeEach(async ({ context }) => actAs(context, "owner"));

const PANEL = "#evidence-panel-hackatime";
async function openTab(page: Page) {
  await page.goto("/review/2043#hackatime");
  await expect(page.getByRole("tab", { name: "Hackatime" })).toHaveAttribute("aria-selected", "true", { timeout: 20_000 });
  return page.locator(PANEL);
}

test("shows the totals, both charts and a bar per project, with every value in words", async ({ page }) => {
  const panel = await openTab(page);
  const totals = panel.getByRole("list", { name: "Hackatime totals" });
  for (const label of ["Coded on this project", "Coding sessions", "Days coded", "Longest day"]) await expect(totals.getByText(label, { exact: true })).toBeVisible();

  // Both charts are drawn: a hidden tab measures zero, so a chart that never resized would have no bars or slices.
  const days = panel.getByRole("region", { name: "Coded time by day" });
  await expect.poll(() => days.locator("svg rect").count()).toBeGreaterThan(2);
  const box = await days.locator("svg").last().boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(200);
  const breakdown = panel.getByRole("region", { name: "Hackatime time breakdown" });
  await expect.poll(() => breakdown.locator("svg path").count()).toBeGreaterThan(1);
  await expect(breakdown.getByRole("list", { name: "Languages here: share of time" }).getByRole("listitem").first()).toContainText("%");

  await days.getByText("Day by day").click();
  await expect(days.getByRole("columnheader", { name: "Coded", exact: true })).toBeVisible();
  await expect(panel.getByText("Hackatime projects linked to this ship")).toBeVisible();
  await expect(panel.getByText("Trust factor")).toBeVisible();
});

for (const scheme of ["dark", "light"] as const) {
  test(`has no WCAG 2.2 AA violations in ${scheme}`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
    const panel = await openTab(page);
    await panel.getByText("Day by day").click();
    await page.evaluate(() => document.fonts.ready);
    const result = await new AxeBuilder({ page }).include(PANEL).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((node) => node.html).join(" | ")}`)).toEqual([]);
  });
}

test.describe("a 390 px screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("does not scroll sideways", async ({ page }) => {
    await openTab(page);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
