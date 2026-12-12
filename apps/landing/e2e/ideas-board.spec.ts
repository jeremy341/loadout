import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [[390, 844], [1440, 900]] as const;
const SCHEMES = ["dark", "light"] as const;
const BASE_URL = process.env.LOADOUT_TEST_BASE_URL ?? `http://localhost:${process.env.LOADOUT_TEST_PORT ?? "3200"}`;
const ideaTitle = `Vote controls ${Date.now()}`;
const sortFixtureLabel = `Sort fixture ${Date.now()}`;
const sortOlderTitle = `${sortFixtureLabel} older high`;
const sortNewerTitle = `${sortFixtureLabel} newer low`;
let ideaId = "";
let authorId = "";
let voterId = "";
let databaseConnected = false;
const sortIdeaIds: string[] = [];
const createdIdeaIds: string[] = [];
const createdIdeaTitles: string[] = [];
const database = new Client({ connectionString: process.env.DATABASE_URL });

async function voteCount(): Promise<number> {
  const { rows } = await database.query<{ count: string }>(
    'SELECT COUNT(*) AS "count" FROM "IdeaVote" WHERE "ideaId" = $1 AND "personId" = $2',
    [ideaId, voterId],
  );
  return Number(rows[0]?.count ?? 0);
}

async function setRole(page: Page, role: "builder" | "owner") {
  await page.context().addCookies([{ name: "loadout_preview_role", value: role, url: BASE_URL }]);
}

async function setTheme(page: Page, width: number, height: number, scheme: (typeof SCHEMES)[number]) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.length} node(s)`)).toEqual([]);
}

test.beforeAll(async () => {
  await database.connect();
  databaseConnected = true;
  const [authorResult, voterResult] = await Promise.all([
    database.query<{ id: string }>('SELECT "id" FROM "Person" WHERE "email" = $1 LIMIT 1', ["builder@loadout.test"]),
    database.query<{ id: string }>('SELECT "id" FROM "Person" WHERE "email" = $1 LIMIT 1', ["staff@loadout.test"]),
  ]);
  const author = authorResult.rows[0];
  const voter = voterResult.rows[0];
  expect(author).not.toBeNull();
  expect(voter).not.toBeNull();
  authorId = author!.id;
  voterId = voter!.id;
  ideaId = `e2e_vote_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const olderId = `e2e_old_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const newerId = `e2e_new_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  sortIdeaIds.push(olderId, newerId);

  await database.query(
    'INSERT INTO "Idea" ("id", "authorId", "title", "body") VALUES ($1, $2, $3, $4)',
    [ideaId, authorId, ideaTitle, "A small voting fixture for checking how builders compare and join ideas."],
  );
  await database.query(
    'INSERT INTO "Idea" ("id", "authorId", "title", "body", "createdAt") VALUES ($1, $2, $3, $4, $5)',
    [olderId, authorId, sortOlderTitle, "An older, highly rated sorting fixture for the ideas board.", new Date(Date.now() - 86_400_000)],
  );
  await database.query(
    'INSERT INTO "Idea" ("id", "authorId", "title", "body") VALUES ($1, $2, $3, $4)',
    [newerId, authorId, sortNewerTitle, "A newer, lower rated sorting fixture for the ideas board."],
  );
  await Promise.all([
    database.query(
      'INSERT INTO "IdeaVote" ("ideaId", "personId", "value") VALUES ($1, $2, $3)',
      [olderId, voterId, 1],
    ),
    database.query(
      'INSERT INTO "IdeaVote" ("ideaId", "personId", "value") VALUES ($1, $2, $3)',
      [newerId, voterId, -1],
    ),
  ]);
});

test.beforeEach(async ({ page }) => {
  await database.query('DELETE FROM "IdeaVote" WHERE "ideaId" = $1', [ideaId]);
  await setRole(page, "owner");
});

test.afterEach(async () => {
  if (createdIdeaIds.length) {
    await database.query('DELETE FROM "Idea" WHERE "id" = ANY($1::text[])', [createdIdeaIds]);
    createdIdeaIds.length = 0;
  }
  if (createdIdeaTitles.length) {
    await database.query('DELETE FROM "Idea" WHERE "authorId" = $1 AND "title" = ANY($2::text[])', [voterId, createdIdeaTitles]);
    createdIdeaTitles.length = 0;
  }
});

test.afterAll(async () => {
  if (!databaseConnected) return;
  const fixtureIds = [ideaId, ...sortIdeaIds].filter(Boolean);
  try {
    if (fixtureIds.length) await database.query('DELETE FROM "Idea" WHERE "id" = ANY($1::text[])', [fixtureIds]);
  } finally {
    await database.end();
  }
});

test("the board searches, filters and sorts from URL state", async ({ page }) => {
  await page.goto("/dashboard/ideas");
  await expect(page.getByRole("heading", { level: 1, name: "Ideas" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("navigation", { name: "Explore sections" }).getByRole("link")).toHaveText(["Builders", "Ideas"]);

  // The field searches as you type.
  await page.getByLabel("Search ideas").fill(ideaTitle);
  await expect(page).toHaveURL(/q=/);
  const row = page.locator(".pf-id-row").filter({ hasText: ideaTitle });
  await expect(row).toHaveCount(1);
  await expect(row.getByText("Open", { exact: true })).toBeVisible();

  const order = page.getByRole("combobox", { name: "Sort" });
  await expect(order.locator("option")).toHaveText(["New", "Top"]);
  await order.selectOption("top");
  await expect(page).toHaveURL(/sort=top/);
  expect(new URL(page.url()).searchParams.get("q")).toBe(ideaTitle);
  await page.getByRole("navigation", { name: "Filter by status" }).getByRole("link", { name: "Taken" }).click();
  await expect(page).toHaveURL(/status=taken/);
  expect(new URL(page.url()).searchParams.get("q")).toBe(ideaTitle);
  await expect(page.getByRole("heading", { level: 3, name: "No ideas match" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search and filters" }).click();
  await expect(page).toHaveURL("/dashboard/ideas");

  await page.goto("/dashboard/ideas?status=unknown&sort=unknown&q=unknown");
  await expect(page.getByRole("navigation", { name: "Filter by status" }).getByRole("link", { name: "Open" })).toHaveAttribute("aria-current", "page");
  await expect(order).toHaveValue("new");

  await page.goto(`/dashboard/ideas?q=${encodeURIComponent(sortFixtureLabel)}`);
  const titles = page.locator(".pf-id-title a");
  await expect(titles).toHaveText([sortNewerTitle, sortOlderTitle]);
  await order.selectOption("top");
  await expect(titles).toHaveText([sortOlderTitle, sortNewerTitle]);
});

test("builders can add, change and remove one vote, and cannot vote on their own idea", async ({ page }) => {
  await setRole(page, "builder");
  await page.goto(`/dashboard/ideas?q=${encodeURIComponent(ideaTitle)}`);
  const ownRow = page.locator(".pf-id-row").filter({ hasText: ideaTitle });
  await expect(ownRow).toHaveCount(1);
  await expect(ownRow.getByRole("button", { name: /vote:/i })).toHaveCount(0);
  await expect(ownRow.locator(".pf-id-tally")).toHaveText("0 up · 0 down");
  await ownRow.getByRole("link", { name: ideaTitle }).click();
  await expect(page.locator(".pf-id-detail")).toBeVisible();
  await expect(page.getByRole("button", { name: /vote:/i })).toHaveCount(0);

  await setRole(page, "owner");
  await page.goto(`/dashboard/ideas?q=${encodeURIComponent(ideaTitle)}`);
  const row = page.locator(".pf-id-row").filter({ hasText: ideaTitle });
  const up = row.getByRole("button", { name: `Upvote: ${ideaTitle}` });
  const down = row.getByRole("button", { name: `Downvote: ${ideaTitle}` });
  await expect(up).toHaveAttribute("aria-pressed", "false");
  const target = await up.boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(44);
  expect(target?.width).toBeGreaterThanOrEqual(44);

  await up.click();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".pf-id-tally")).toHaveText("1 up · 0 down");
  await expect(row.locator(".pf-id-score")).toHaveText("1");
  await expect(up).toBeEnabled();
  expect(await voteCount()).toBe(1);

  await down.click();
  await expect(up).toHaveAttribute("aria-pressed", "false");
  await expect(down).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".pf-id-tally")).toHaveText("0 up · 1 down");
  await expect(row.locator(".pf-id-score")).toHaveText("-1");
  await expect(down).toBeEnabled();
  expect(await voteCount()).toBe(1);

  await down.click();
  await expect(down).toHaveAttribute("aria-pressed", "false");
  await expect(row.locator(".pf-id-tally")).toHaveText("0 up · 0 down");
  await expect(row.locator(".pf-id-score")).toHaveText("0");
  await expect(down).toBeEnabled();
  expect(await voteCount()).toBe(0);

  await row.getByRole("link", { name: ideaTitle }).click();
  await expect(page.locator(".pf-id-detail")).toBeVisible();
  const detailUp = page.getByRole("button", { name: `Upvote: ${ideaTitle}` });
  const detailDown = page.getByRole("button", { name: `Downvote: ${ideaTitle}` });
  const detailTarget = await detailUp.boundingBox();
  expect(detailTarget?.height).toBeGreaterThanOrEqual(44);
  expect(detailTarget?.width).toBeGreaterThanOrEqual(44);
  await expect(detailUp).toHaveAttribute("aria-pressed", "false");
  await detailUp.click();
  await expect(detailUp).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pf-id-detail .pf-id-tally")).toHaveText("1 up · 0 down");
  await expect(page.locator(".pf-id-detail .pf-id-score")).toHaveText("1");
  await expect(detailUp).toBeEnabled();
  expect(await voteCount()).toBe(1);

  await detailDown.click();
  await expect(detailUp).toHaveAttribute("aria-pressed", "false");
  await expect(detailDown).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pf-id-detail .pf-id-tally")).toHaveText("0 up · 1 down");
  await expect(page.locator(".pf-id-detail .pf-id-score")).toHaveText("-1");
  await expect(detailDown).toBeEnabled();
  expect(await voteCount()).toBe(1);

  await detailDown.click();
  await expect(detailDown).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".pf-id-detail .pf-id-tally")).toHaveText("0 up · 0 down");
  await expect(page.locator(".pf-id-detail .pf-id-score")).toHaveText("0");
  await expect(detailDown).toBeEnabled();
  expect(await voteCount()).toBe(0);
});

test("Share idea opens a modal that keeps its draft and shares an idea", async ({ page }) => {
  const { rows } = await database.query<{ count: string }>(
    'SELECT COUNT(*) AS "count" FROM "Idea" WHERE "authorId" = $1 AND "status" = $2',
    [voterId, "open"],
  );
  const openCount = Number(rows[0]?.count ?? 0);
  expect(openCount).toBeLessThan(5);

  await page.goto("/dashboard/ideas");
  const titleBox = page.getByRole("textbox", { name: "Title", exact: true });
  const bodyBox = page.getByRole("textbox", { name: "What do you want to build, and who could help?" });
  const opener = page.getByRole("button", { name: "Share idea", exact: true });
  const dialog = page.getByRole("dialog", { name: "Share an idea" });
  // The form is not on the page until it is asked for.
  await expect(opener).toBeVisible({ timeout: 30000 });
  await expect(titleBox).toHaveCount(0);
  await opener.click();
  await expect(titleBox).toBeFocused();

  const title = `Composer flow ${Date.now()}`;
  const body = "A small build idea that needs another builder to help with testing and documentation.";
  await titleBox.fill(title);
  await bodyBox.fill(body);
  // Escape closes the modal, gives focus back to its button and keeps what was typed.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(titleBox).toHaveValue(title);
  await expect(bodyBox).toHaveValue(body);
  createdIdeaTitles.push(title);
  await dialog.getByRole("button", { name: "Share idea", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });

  const openIdea = page.locator(".pf-id-share").getByRole("link", { name: "Open it" });
  await expect(openIdea).toBeVisible({ timeout: 15000 });
  const href = await openIdea.getAttribute("href");
  expect(href).toMatch(/^\/dashboard\/ideas\//);
  createdIdeaIds.push(href!.split("/").at(-1)!);
});

test("the share form stops at the caps and says so without moving", async ({ page }) => {
  await page.goto("/dashboard/ideas");
  await expect(page.getByRole("heading", { level: 1, name: "Ideas" })).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Share idea", exact: true }).click();
  const titleBox = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(titleBox).toBeVisible();

  const counter = page.locator(".pf-id-compose .pf-id-counter").first();
  const before = (await counter.boundingBox())?.height;
  await titleBox.fill("t".repeat(90));
  await expect(titleBox).toHaveValue("t".repeat(80));
  await expect(counter).toContainText("80 / 80");
  await expect(counter.locator("[data-on]")).toHaveText("Limit reached");
  expect((await counter.boundingBox())?.height).toBe(before);
});

test("a long idea is cut on the board and complete on its own page", async ({ page }) => {
  const id = `e2e_long_${Date.now()}`;
  const title = `Long text ${Date.now()}`;
  const ending = "and this is the last sentence.";
  const body = `${"A long description of what to build. ".repeat(12)}${ending}`;
  await database.query('INSERT INTO "Idea" ("id", "authorId", "title", "body") VALUES ($1, $2, $3, $4)', [id, authorId, title, body]);
  createdIdeaIds.push(id);

  await page.goto(`/dashboard/ideas?q=${encodeURIComponent(title)}`);
  const row = page.locator(".pf-id-row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).not.toContainText(ending);
  await row.getByRole("link", { name: "Read all" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".pf-id-full")).toHaveText(body);
});

for (const [width, height] of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test(`the Ideas board has no WCAG 2.2 AA violations at ${width}px in ${scheme}`, async ({ page }) => {
      await setTheme(page, width, height, scheme);
      await page.goto("/dashboard/ideas");
      await expect(page.getByRole("heading", { level: 1, name: "Ideas" })).toBeVisible({ timeout: 30000 });
      await axe(page);
    });

    test(`an idea detail has no WCAG 2.2 AA violations at ${width}px in ${scheme}`, async ({ page }) => {
      await setTheme(page, width, height, scheme);
      await page.goto(`/dashboard/ideas/${ideaId}`);
      await expect(page.getByRole("heading", { level: 1, name: ideaTitle })).toBeVisible({ timeout: 30000 });
      await axe(page);
    });
  }
}

test("the Ideas board and detail do not scroll sideways at 320px or 390px", async ({ page }) => {
  await setRole(page, "owner");
  for (const width of [320, 390]) {
    await setTheme(page, width, 844, "dark");
    for (const path of ["/dashboard/ideas", `/dashboard/ideas/${ideaId}`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
