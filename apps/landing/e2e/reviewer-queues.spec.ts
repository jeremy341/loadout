import { expect, test } from "@playwright/test";
import { REVIEW_SHIPS } from "../lib/platform/review";
import { actAs, reviewClient, REVIEW_BASE } from "./reviewer-helpers";

test.use({ baseURL: REVIEW_BASE });
test.setTimeout(90_000);
const navigationTimeout = { timeout: 15_000 };

test("legacy bookmarks redirect with their filters and the owner tabs keep their gate", async ({ context, page }) => {
  await actAs(context, "owner");
  for (const [from, to] of [
    ["/review/second-pass", "/review/spot-check"],
    ["/review/second-pass?view=bans", "/review/proposed-bans"],
    ["/review/history", "/review/log"],
    ["/review/history?view=verdicts", "/review/log"],
    ["/review/history?view=notes&sort=hours&page=2", "/review/audit?sort=hours&page=2"],
  ]) {
    await page.goto(from);
    await expect(page, from).toHaveURL(REVIEW_BASE + to, navigationTimeout);
  }

  await actAs(context, "final-reviewer");
  await page.goto("/review/spot-check");
  const tabs = page.getByRole("navigation", { name: "Review sections" });
  await expect(tabs.getByRole("link", { name: /^Spot check/ })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: /^Proposed bans/ })).toHaveCount(0);
  for (const path of ["/review/proposed-bans", "/review/log", "/review/audit", "/review/history"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/review$/, navigationTimeout);
  }

  const builder = await reviewClient("builder");
  try {
    expect((await builder.get("/review/log")).status()).toBe(404);
    // An old address is a redirect in the proxy for everyone, like the other moved addresses; the page it leads to keeps the gate.
    const moved = await builder.get("/review/second-pass?view=bans");
    expect(moved.status()).toBe(308);
    expect(moved.headers().location).toContain("/review/proposed-bans");
    expect((await builder.get("/review/proposed-bans")).status()).toBe(404);
  } finally {
    await builder.dispose();
  }
});

test("integrity-only staff see ship titles without review links", async ({ context, page }) => {
  await actAs(context, "integrity-reviewer");
  await page.goto("/review/fraud-reviews");
  const table = page.getByRole("table");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  await expect(table.locator('a[href^="/review/"]')).toHaveCount(0);
  await expect(table.locator("tbody tr td:first-child strong").first()).toBeVisible();

  await actAs(context, "owner");
  await page.goto("/review/fraud-reviews");
  await expect(table.locator('a[href^="/review/"]').first()).toBeVisible();
});

test("pagination preserves filters and a new size starts from page one", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/review?kind=software&sort=newest&size=15");
  const next = page.getByRole("link", { name: "Next", exact: true });
  await expect(next).toBeVisible();
  await next.click();
  await expect(page).toHaveURL(/kind=software.*sort=newest.*size=15.*page=2/, navigationTimeout);
  await expect(page.getByText(/^Showing 16 to \d+ of \d+$/)).toBeVisible();
  await page.getByLabel("Rows per page").selectOption("50");
  await page.getByRole("button", { name: "Set size" }).click();
  await expect(page).toHaveURL(/kind=software.*sort=newest.*size=50$/, navigationTimeout);
  await expect(page.getByText(/^Showing 1 to \d+ of \d+$/)).toBeVisible();

  await page.goto("/review/audit");
  await expect(page.getByRole("navigation", { name: "Review sections" }).getByRole("button", { name: "Audit notes" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByText(/^Showing \d+ to \d+ of \d+$/)).toBeVisible();
});

test("Reviewed and the pending endpoint honor both single-queue roles", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/review");
  const queueNav = page.getByRole("navigation", { name: "Review queue" });
  const fixtures = new Map(REVIEW_SHIPS.map((ship) => [ship.id.replace(/^sh-/, ""), ship.kind]));
  const expected = {
    hardware: Number((await queueNav.getByRole("link", { name: "Hardware queue" }).innerText()).match(/\d+$/)?.[0]),
    software: Number((await queueNav.getByRole("link", { name: "Software queue" }).innerText()).match(/\d+$/)?.[0]),
  };
  expect(expected.hardware).toBeGreaterThan(0);
  expect(expected.software).toBeGreaterThan(0);

  for (const [kind, role] of [["hardware", "hardware-reviewer"], ["software", "software-reviewer"]] as const) {
    await actAs(context, role);
    await page.goto("/review/reviewed?size=100");
    // The table streams in after the page loads; read the links only once the first row is there.
    await expect(page.getByRole("table").locator('a[href^="/review/"]').first()).toBeVisible({ timeout: 30000 });
    const ids = await page.getByRole("table").locator('a[href^="/review/"]').evaluateAll((links) =>
      links.map((link) => link.getAttribute("href")!.split("/").at(-1)!),
    );
    const fixtureKinds = ids.map((id) => fixtures.get(id)).filter(Boolean);
    expect(fixtureKinds, role).toContain(kind);
    expect(fixtureKinds, role).not.toContain(kind === "hardware" ? "software" : "hardware");
    const client = await reviewClient(role);
    try {
      const response = await client.get("/api/review/pending");
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ count: expected[kind] });
    } finally {
      await client.dispose();
    }
  }
});

test("queue integrity labels and filtering follow the existing integrity grant", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/review?integrity=flagged");
  const rows = page.getByRole("table").first().locator("tbody tr");
  await expect(rows.first().getByText("Integrity flag", { exact: true })).toBeVisible();
  expect(await rows.getByText("Integrity flag", { exact: true }).count()).toBe(await rows.count());
  await expect(page.getByLabel("Integrity", { exact: true })).toHaveValue("flagged");

  await actAs(context, "reviewer");
  await page.goto("/review?integrity=flagged");
  await expect(page.getByRole("table").first().locator("tbody tr").first()).toBeVisible();
  await expect(page.getByLabel("Integrity", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Integrity flag", { exact: true })).toHaveCount(0);
});

test("the five owner tools share a settings strip and keep their original URLs", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/review/macros");
  const nav = page.getByRole("navigation", { name: "Review settings" });
  await expect(nav.getByRole("link")).toHaveCount(5);
  for (const [label, path] of [["Review fields", "fields"], ["Pay and perks", "pay"], ["Age exceptions", "age-exceptions"], ["Erasure", "erasure"], ["Macros", "macros"]]) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(page).toHaveURL(REVIEW_BASE + "/review/" + path, navigationTimeout);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Review settings" })).toBeVisible();
  }
});
