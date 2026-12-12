import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PROJECT = "/dashboard/projects/seed-cable-tidy";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("the owner project shows its loadout before the tabs, supporting facts beside them, and fits the checked widths", async ({ page }) => {
  for (const width of [320, 390, 700, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PROJECT);
    await expect(page.getByRole("heading", { level: 1, name: "Cable Tidy" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("heading", { level: 2, name: "Project sections" })).toBeVisible();
    for (const title of ["Description", "Project stats", "Project links", "Project progress", "Loadout", "Collaborators", "Next step"]) {
      await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
    }
    // The loadout: the track and its level, the tools equipped and the ship kit, each in its own region before the tabs.
    const loadout = page.getByRole("region", { name: "Loadout", exact: true });
    for (const title of ["Track level", "Toolbelt", "Ship kit"]) {
      await expect(loadout.getByRole("heading", { level: 3, name: title, exact: true })).toBeVisible();
    }
    const [kit, tabs] = await Promise.all([loadout.boundingBox(), page.getByRole("tablist", { name: "Project sections" }).boundingBox()]);
    expect(kit!.y + kit!.height, `loadout above the tabs at ${width}px`).toBeLessThanOrEqual(tabs!.y);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});

// Read only: it follows links and changes tabs, and sends nothing.
test("the next step has at most one filled control for the state, and a tab link takes focus to its tab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const next = page.locator(".pf-op-next");
  const filled = next.locator('[data-variant="primary"]');

  // A draft that is first blocked by its short description: the next step opens Settings, and the journal stays one press away.
  await page.goto("/dashboard/projects/seed-draft-radio", { waitUntil: "networkidle" });
  await expect(filled).toHaveText("Edit project details", { timeout: 30000 });
  await expect(next.getByRole("link", { name: "New journal entry" })).toBeVisible();
  // The ship kit names what is still to pack, the same blocker the next step names first.
  await expect(page.getByRole("list", { name: "Still to pack" }).getByRole("listitem").filter({ hasText: "Description written" })).toHaveCount(1);
  // The loadout only links; the one filled control stays in the next step.
  await expect(page.locator(".pf-ld .ui-btn")).toHaveCount(0);
  await filled.click();
  await expect(page.getByRole("tab", { name: "Settings" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\?tab=settings$/);

  // A project whose journal still blocks the ship: the journal is the next step.
  await page.goto("/dashboard/projects/seed-mini-router");
  await expect(filled).toHaveText("New journal entry", { timeout: 30000 });

  // An approved project has nothing to push: no filled control and no journal link.
  await page.goto("/dashboard/projects/seed-cable-tidy");
  await expect(next.getByRole("link", { name: "Open Ship" })).toBeVisible({ timeout: 30000 });
  await expect(filled).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New journal entry" })).toHaveCount(0);
  // A shipped project has nothing left to pack.
  await expect(page.getByTestId("project-requirements-summary")).toHaveText("Packed and shipped.");
  await expect(page.getByRole("list", { name: "Still to pack" })).toHaveCount(0);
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
