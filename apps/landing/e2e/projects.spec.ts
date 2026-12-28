import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createProjectViaWizard, openProjectTab, type WizardTrack } from "./new-project-helper";
import { removeOwnedTestProjects } from "./test-data";

// The own projects page: a header with the one filled button, a section line, then a grid of cards that are one link each, ending in
// the dashed New project slot. Under 640px the same cards are plate rows. Local development opens as the builder test account. Every project made here is
// made through the wizard and deleted through the project page, so no rows are left behind.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const createdTestProjects: string[] = [];

test.afterEach(async () => {
  const titles = [...createdTestProjects];
  await removeOwnedTestProjects(titles);
  createdTestProjects.length = 0;
});

async function makeProject(page: Page, name: string, track: WizardTrack) {
  createdTestProjects.push(name);
  await createProjectViaWizard(page, name, { track });
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible({ timeout: 30000 });
}

async function deleteProject(page: Page, name: string) {
  await page.goto("/dashboard/projects");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  await openProjectTab(page, "settings");
  await page.getByRole("button", { name: "Delete project..." }).click();
  await page.getByLabel(/to confirm/).fill(name.toLowerCase());
  await page.getByRole("button", { name: "Permanently delete project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
}

test("the dashed New project tile is the last tile and the card follows the Stasis anatomy", async ({ page }) => {
  const name = `Grid check ${Date.now()}`;
  await makeProject(page, name, "Hardware");
  try {
    const grid = page.locator(".pf-sg-grid");
    await expect(grid.locator("li").last().getByTestId("new-project")).toBeVisible();
    const card = grid.getByRole("link", { name: new RegExp(name) });
    await expect(card).toHaveAttribute("href", /^\/dashboard\/projects\/.+/);
    // The card: the title and one hours line, then the one Status and the track as plain text. No badges on the cover.
    await expect(card.locator(".pf-badge")).toHaveCount(0);
    await expect(card.locator(".ui-status")).toHaveText("Draft");
    await expect(card.locator(".pf-sg-track")).toHaveText("Hardware");
    await expect(card.locator(".pf-sp-tag")).toHaveCount(0);
    await expect(card.locator(".pf-sg-hours")).toHaveText("0 H");
    await expect(card).toHaveAccessibleDescription("0 H approved, 0 H pending");
    await expect(card).not.toContainText("H logged");
    // The Next up box and the four track levels are gone from this page.
    await expect(page.getByText("Next up")).toHaveCount(0);
    await expect(page.locator(".pf-next, .pf-track-list")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Tools, level/ })).toHaveCount(0);
    await expect(card).not.toContainText("Pinned");
    await expect(card).not.toContainText("Private until approved");
    await expect(page.getByText("Only approved projects are public")).toHaveCount(0);
    // The page is the title, one line of copy, one button and the cards: no filters or tabs and no hours strip.
    await expect(page.locator("#platform-main").getByRole("link", { name: "New project", exact: true })).toHaveCount(2);
    await expect(page.locator("#platform-main .ui-btn[data-variant=primary]")).toHaveText("+ New project");
    await expect(page.getByRole("heading", { level: 2, name: "Your projects" })).toBeVisible();
    await expect(page.getByText("Hours approved")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Your projects by status" })).toHaveCount(0);
    await expect(card.locator(".pf-cover-mark")).toHaveText("G");

    await expect(page.getByTestId("projects-filter")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Project stage" })).toHaveCount(0);
    await expect(card).toBeVisible();

    await page.getByRole("link", { name: new RegExp(name) }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  } finally {
    await deleteProject(page, name);
  }
});


for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the projects page has no WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const name = `Axe grid ${Date.now()}`;
    await makeProject(page, name, "Tools");
    try {
      await page.goto("/dashboard/projects");
      await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await deleteProject(page, name);
    }
  });
}

test("on a phone the cards are rows with one status, and only the button beside the title starts a project", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = `Row check ${Date.now()}`;
  await makeProject(page, name, "Systems");
  try {
    const card = page.locator(".pf-sg-grid").getByRole("link", { name: new RegExp(name) });
    // One set of cards, never a second list for phones.
    await expect(page.locator("a.pf-sg-card", { hasText: name })).toHaveCount(1);
    await expect(card.locator(".ui-status")).toBeVisible();
    await expect(card.locator(".pf-sg-track")).toBeVisible();
    await expect(card.locator(".pf-sg-hours")).toBeVisible();
    await expect(card.locator(".pf-cover-art")).toBeVisible();
    await expect(card.locator(".pf-sg-next")).toBeHidden();
    await expect(page.getByTestId("new-project")).toBeHidden();
    await expect(page.locator("#platform-main").getByRole("link", { name: "New project", exact: true })).toHaveCount(1);
    for (const width of [320, 390, 639]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
      const box = await card.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  } finally {
    await deleteProject(page, name);
  }
});

// A builder with no projects sees one calm empty state with one action, and no grid or tile.
test("the empty Projects state is one EmptyState with one action", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "loadout_preview_role", value: "none", url: baseURL ?? "http://localhost:3001" }]);
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
  const tile = page.locator(".pf-sg-grid");
  await expect(tile).toHaveCount(0);
  await expect(page.getByTestId("new-project")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Start a project" })).toHaveAttribute("href", "/dashboard/projects/new");
  await expect(page.locator(".pf-art")).toHaveAttribute("aria-hidden", "true");
});

// The whole card is one link named by the project title: the owner opens the workspace page, a visitor the public page.
test("a profile card is one link: the owner opens the workspace page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/profile?tab=projects");
  const card = page.locator(".pf-sp-grid a.pf-sp-project").first();
  await expect(card).toBeVisible({ timeout: 30000 });
  const href = await card.getAttribute("href");
  expect(href).toMatch(/^\/dashboard\/projects\/[^/]+$/);
  // One link per card, and one tab stop.
  await expect(card.locator("a")).toHaveCount(0);
  const name = (await card.locator(".pf-sp-project-title").textContent())?.trim() ?? "";
  await expect(page.getByRole("link", { name, exact: true }).first()).toHaveAttribute("href", href!);
  // No repeated tags: no Approved or Pinned tag, and one hours line.
  for (const tag of await card.locator(".pf-sp-tag").allInnerTexts()) expect(tag).not.toMatch(/^(approved|pinned)$/i);
  await expect(card.locator(".pf-sp-foot")).toHaveText(/^[\d.]+ H approved, [\d.]+ H pending$/);
  await card.click();
  await expect(page).toHaveURL(new RegExp(href!.replace(/\//g, "\\/") + "$"), { timeout: 30000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("tab", { name: "Journal", exact: true })).toBeVisible();
});

test("a visitor's profile card is one link to the public project page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/builders/juniper_dev?tab=projects");
  const card = page.locator(".pf-sp-grid a.pf-sp-project", { hasText: "Tinyparse" });
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toHaveAttribute("href", "/dashboard/explore/seed-tinyparse");
  await expect(card.locator("a")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tinyparse", exact: true })).toHaveAttribute("href", "/dashboard/explore/seed-tinyparse");
  await expect(card.locator(".pf-sp-foot")).toContainText("H approved, ");
  await card.click();
  await expect(page).toHaveURL(/\/dashboard\/explore\/seed-tinyparse$/, { timeout: 30000 });
  await expect(page.getByRole("heading", { level: 1, name: "Tinyparse" })).toBeVisible({ timeout: 30000 });
});
