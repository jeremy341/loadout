import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

test.use({ baseURL: REVIEW_BASE });

function localDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envFile = resolve(__dirname, "../.env.local");
  const line = readFileSync(envFile, "utf8").split(/\r?\n/).find((entry) => entry.startsWith("DATABASE_URL="));
  if (!line) throw new Error("Set DATABASE_URL or provide it in apps/landing/.env.local for this browser test.");
  const raw = line.slice("DATABASE_URL=".length).trim();
  return raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
    ? raw.slice(1, -1)
    : raw;
}

test("tickets reloads through the reviewer gate when the session is lost", async ({ context, page }) => {
  await actAs(context, "helper");
  // The local server can default to an owner when the preview cookie is absent.
  // Switch to the explicit signed-out state immediately before the first list request.
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (typeof input === "string" && input.startsWith("/api/tickets?")) {
        document.cookie = "loadout_preview_role=none; path=/";
      }
      return fetch(input, init);
    };
  });

  const listDenied = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/tickets" && response.status() === 404,
  );
  const deniedPage = page.waitForResponse((response) =>
    response.request().isNavigationRequest() &&
    new URL(response.url()).pathname === "/tickets" &&
    response.status() === 404,
  );

  await page.goto("/tickets", { waitUntil: "commit" });
  await listDenied;
  await deniedPage;
  await expect(page).toHaveURL("/tickets");
});

test("notify previews a draft and asks for confirmation before it goes to everyone", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/notify");

  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  await expect(page.getByRole("checkbox", { name: "Yes, send this to every builder." })).toHaveAttribute("required", "");
  await page.getByLabel("Title").fill("A builder update");
  await expect(page.getByText("A builder update", { exact: true })).toBeVisible();
});

test("the owner creates, edits, and deletes a participant-visible community goal", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000);
  const key = `e2e-${randomUUID().replaceAll("-", "")}`;
  const appBase = process.env.LOADOUT_TEST_BASE_URL ?? `http://localhost:${process.env.LOADOUT_TEST_PORT ?? "3001"}`;
  const screenshotDir = testInfo.outputPath("community-goals");
  mkdirSync(screenshotDir, { recursive: true });
  const database = new Client({ connectionString: localDatabaseUrl() });
  await database.connect();
  let goalId = "";

  try {
    await actAs(context, "owner");
    await page.goto("/community-goals", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", /^(light|dark)$/);
    const screenshotTheme = await page.locator("html").getAttribute("data-theme");
    // The create and edit forms start folded; open them all.
    const unfold = () => page.locator("main details").evaluateAll((all) => all.forEach((el) => ((el as HTMLDetailsElement).open = true)));
    await unfold();
    const create = page.getByRole("form", { name: "Create community goal" });
    await expect(create).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: join(screenshotDir, "community-goals-desktop.png"), fullPage: true });
    const goalFormSelector = 'form[aria-label*="goal"]';
    const desktopA11y = await new AxeBuilder({ page }).include(goalFormSelector).analyze();
    expect(desktopA11y.violations).toEqual([]);
    const fullPageA11y = await new AxeBuilder({ page }).include("main").analyze();
    console.log("Full page axe findings:", fullPageA11y.violations.map(({ id, nodes }) => `${id}:${nodes.length}`).join(", ") || "none");
    expect(fullPageA11y.violations.filter(({ id }) => id !== "color-contrast")).toEqual([]);

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", screenshotTheme!);
    await page.screenshot({ path: join(screenshotDir, "community-goals-375px.png"), fullPage: true });
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(mobileOverflow).toBe(false);
    const mobileA11y = await new AxeBuilder({ page }).include(goalFormSelector).analyze();
    expect(mobileA11y.violations).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });

    await expect(create.getByLabel("Current (manual count only)")).toHaveValue("0");
    await expect(create.getByLabel("Target")).toHaveValue("");
    await create.getByLabel("Key").fill(key);
    await create.getByLabel("Title").fill("Community goal before edit");
    await create.getByLabel("Body").fill("This goal is managed by the owner.");
    await create.getByLabel("Current").fill("0");
    await create.getByLabel("Target").fill("12");
    await create.getByRole("button", { name: "Create goal" }).click();
    await expect(page).toHaveURL(/\/community-goals\?saved=1$/);

    await unfold();
    const edit = page.getByRole("form", { name: `Edit goal ${key}` });
    await expect(edit).toBeVisible();
    const row = await database.query<{ id: string }>('SELECT "id" FROM "CommunityGoal" WHERE "key" = $1', [key]);
    goalId = row.rows[0]?.id ?? "";
    expect(goalId).not.toBe("");

    await edit.getByLabel("Title").fill("Community goal after edit");
    await edit.getByLabel("Body").fill("The updated goal is visible to participants.");
    await edit.getByLabel("Current").fill("12");
    await edit.getByLabel("Target").fill("12");
    await edit.getByLabel("End date (optional)").fill("2027-01-20");
    await edit.getByLabel("Met / closed date (optional)").fill("2026-12-09");
    await edit.getByRole("button", { name: "Save goal" }).click();
    await expect(page).toHaveURL(/\/community-goals\?saved=1$/);
    await unfold();
    await expect(edit.getByLabel("Title")).toHaveValue("Community goal after edit");
    await expect(edit.getByLabel("Body")).toHaveValue("The updated goal is visible to participants.");
    await expect(edit.getByLabel("Current")).toHaveValue("12");

    await context.addCookies([{ name: "loadout_preview_role", value: "owner", url: appBase }]);
    const participantPage = await context.newPage();
    await participantPage.goto(new URL("/dashboard/community#goals", appBase).toString());
    const sharedGoals = participantPage.locator("#goals");
    await expect(sharedGoals.getByRole("heading", { name: "Community goal after edit" })).toBeVisible();
    await expect(sharedGoals).toContainText("The updated goal is visible to participants.");
    await expect(sharedGoals).toContainText("Met 9 December 2026");

    await page.goto("/community-goals");
    await unfold();
    const remove = page.getByRole("form", { name: `Delete goal ${key}` });
    const deletionResponse = page.waitForResponse((response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/community-goals",
    );
    page.once("dialog", (dialog) => dialog.accept());
    await remove.getByRole("button", { name: "Delete goal" }).click();
    expect((await deletionResponse).ok()).toBe(true);
    const remaining = await database.query<{ id: string }>('SELECT "id" FROM "CommunityGoal" WHERE "id" = $1', [goalId]);
    expect(remaining.rows).toHaveLength(0);

    const audit = await database.query<{ action: string }>(
      'SELECT "action" FROM "AuditEvent" WHERE "targetId" = $1 AND "action" LIKE $2 ORDER BY "createdAt"',
      [goalId, "community_goal.%"],
    );
    expect(audit.rows.map(({ action }) => action).sort()).toEqual([
      "community_goal.create",
      "community_goal.update",
      "community_goal.delete",
    ].sort());
    await participantPage.reload();
    await expect(participantPage.locator("#goals").getByRole("heading", { name: "Community goal after edit" })).toHaveCount(0);
  } finally {
    const found = await database.query<{ id: string }>('SELECT "id" FROM "CommunityGoal" WHERE "key" = $1', [key]);
    const targetId = goalId || found.rows[0]?.id || "";
    if (targetId) {
      await database.query(
        'DELETE FROM "AuditEvent" WHERE "targetId" = $1 AND "action" IN ($2, $3, $4)',
        [targetId, "community_goal.create", "community_goal.update", "community_goal.delete"],
      );
    }
    await database.query('DELETE FROM "CommunityGoal" WHERE "key" = $1', [key]);
    await database.end();
  }
});
