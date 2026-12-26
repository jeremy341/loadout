import { readFileSync, mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { actAs, REVIEW_BASE, type PreviewRole } from "./reviewer-helpers";
import { SHIP_ATTESTATION } from "./new-project-helper";

// Throwaway: a click through the 7 fixes, the skip button and the parts next to them. Everything it sees is printed.
const ships = JSON.parse(readFileSync("/tmp/walk.json", "utf8")) as Record<string, { id: string; seq: number }>;
const SECOND = process.env.WALK === "second";
mkdirSync("shots", { recursive: true });
test.setTimeout(180_000);
const MAIN = REVIEW_BASE.replace("review.", "");

function listen(page: Page, name: string) {
  page.on("console", (m) => { if (m.type() === "error" || (m.type() === "warning" && /hydrat|key/i.test(m.text()))) console.log(`@@CONSOLE ${name} ${page.url()} ${m.text().slice(0, 400)}`); });
  page.on("pageerror", (e) => console.log(`@@PAGEERROR ${name} ${page.url()} ${e.message.slice(0, 400)}`));
  page.on("response", (r) => { if (r.status() >= 500) console.log(`@@HTTP ${name} ${r.status()} ${r.url()}`); });
}
async function as(page: Page, role: PreviewRole, name: string) {
  await actAs(page.context(), role);
  await page.context().addCookies([{ name: "loadout_preview_role", value: role, url: MAIN }]);
  listen(page, name);
}
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `shots/${name}.jpg`, type: "jpeg", quality: 70, fullPage });
async function rows<T extends object>(sql: string, args: unknown[]): Promise<T[]> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try { return (await db.query<T>(sql, args)).rows; } finally { await db.end(); }
}
const statusOf = async (id: string) => (await rows<{ status: string }>('SELECT "status" FROM "Project" WHERE "id"=$1', [id]))[0].status;
const ready = (page: Page) => page.waitForLoadState("networkidle").catch(() => undefined);

test.describe("default settings", () => {
  test.skip(SECOND);

  test("skip button: owner needs a reason, then it moves the ship and records why", async ({ page }) => {
    await as(page, "owner", "skip-owner");
    await page.goto(`${REVIEW_BASE}/review/${ships.skipOwner.seq}`); await ready(page);
    await expect(page.getByText("An owner can move it on from Actions.")).toBeVisible();
    await page.getByRole("tab", { name: /^Actions/ }).click();
    await page.getByText("Move to Spot check without a fraud score").click();
    const why = page.getByLabel("Why skip the fraud score");
    await expect(why).toBeVisible();
    await shot(page, "skip-open");
    // No reason: the browser stops it. A very short one: the server says so.
    let asked = "";
    page.on("dialog", (d) => { asked = d.message(); void d.accept(); });
    const move = page.getByRole("button", { name: "Move to Spot check", exact: true });
    await move.click(); await page.waitForTimeout(1500);
    expect(await statusOf(ships.skipOwner.id)).toBe("fraud-review");
    await why.fill("no"); await move.click();
    const dialog = page.getByRole("dialog").filter({ hasText: "without a fraud score" });
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button").last().click();
    await page.waitForTimeout(4000); await shot(page, "skip-short-reason");
    console.log("@@NOTE confirm text:", asked, "| short reason status:", await statusOf(ships.skipOwner.id), "|", page.url());
    expect(await statusOf(ships.skipOwner.id)).toBe("fraud-review");
    await expect(page.getByText(/Write the reason in at least/)).toBeVisible();
    await page.goto(`${REVIEW_BASE}/review/${ships.skipOwner.seq}`); await ready(page);
    await page.getByRole("tab", { name: /^Actions/ }).click();
    await page.getByText("Move to Spot check without a fraud score").click();
    await page.getByLabel("Why skip the fraud score").fill("The builder waited a week and the repo checks out.");
    await page.getByRole("button", { name: "Move to Spot check", exact: true }).click();
    await expect.poll(() => statusOf(ships.skipOwner.id), { timeout: 20_000 }).toBe("second-pass");
    await ready(page);
    const audit = await rows<{ action: string; reason: string }>('SELECT "action","reason" FROM "AuditEvent" WHERE "targetId"=$1 ORDER BY "createdAt"', [ships.skipOwner.id]);
    console.log("@@NOTE audit", JSON.stringify(audit));
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["review.fraud_skip", "review.note"]));
    await page.goto(`${REVIEW_BASE}/review/${ships.skipOwner.seq}`); await ready(page);
    await expect(page.getByText("No fraud score was run on this ship.")).toBeVisible();
    await shot(page, "skip-done");
    await page.getByRole("tab", { name: /^Notes/ }).last().click();
    await expect(page.getByText(/Moved to Spot check without a fraud score: The builder waited/)).toBeVisible();
    await shot(page, "skip-note");
  });

  for (const role of ["final-reviewer", "reviewer"] as const) {
    test(`skip button: hidden from a ${role}`, async ({ page }) => {
      await as(page, role, `skip-${role}`);
      await page.goto(`${REVIEW_BASE}/review/${ships.skipFinal.seq}`); await ready(page);
      await page.getByRole("tab", { name: /^Actions/ }).click();
      await expect(page.getByText("Move to Spot check without a fraud score")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Continue without a fraud score" })).toHaveCount(0);
      await shot(page, `skip-hidden-${role}`);
    });
  }

  test("fix 1: a builder whose hours were cut can ship again", async ({ page }) => {
    await as(page, "builder", "update");
    await page.goto(`${MAIN}/dashboard/projects/${ships.updateShort.id}/ship`); await ready(page);
    await expect(page.getByText(/You have 4 hours so far/).first()).toBeVisible();
    await page.goto(`${MAIN}/dashboard/projects/${ships.update.id}/ship`); await ready(page);
    await shot(page, "update-ship", true);
    await expect(page.getByText(/An update needs at least 5 new hours/)).toHaveCount(0);
    await page.getByLabel("Capability Statement").fill("It turns raw logs into a table that a person can read in a minute, with a summary of the errors found.");
    await page.getByRole("checkbox", { name: "No AI" }).check();
    await page.getByLabel(/AI-generated implementation|Estimated AI/).fill("0").catch(() => undefined);
    await page.getByLabel(/What changed/).fill("I added run steps to the README, fixed the demo address so that the page loads, and wrote more tests for the odd cases in the parser.");
    await page.getByLabel(SHIP_ATTESTATION).check();
    const review = page.getByRole("button", { name: "Review submission" });
    await expect(review).toBeEnabled({ timeout: 20_000 });
    await review.click();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect.poll(() => statusOf(ships.update.id), { timeout: 30_000 }).toBe("submitted");
    await ready(page); await shot(page, "update-shipped");
  });

  test("fix 2: the order approved yesterday is still claimed after the hourly job", async ({ page }) => {
    await as(page, "fulfiller", "claims");
    await page.goto(`${REVIEW_BASE}/fulfillment`); await ready(page);
    const table = page.locator(".fd-table table");
    await expect(table.getByRole("row").filter({ hasText: "LO-9201" })).toContainText("You");
    await expect(table.getByRole("row").filter({ hasText: "LO-9202" })).toContainText("Unclaimed");
    await shot(page, "claims");
  });

  test("fix 3: ticked findings reach the builder as separate lines", async ({ page, browser }) => {
    await as(page, "reviewer", "notes");
    await page.goto(`${REVIEW_BASE}/review/${ships.notes.seq}`); await ready(page);
    const note = page.getByLabel("Note to the builder");
    await expect(async () => {
      await page.getByRole("checkbox", { name: "The README has no run steps" }).check({ timeout: 2000 });
      await expect(note).toHaveValue(/README/, { timeout: 2000 });
    }).toPass({ timeout: 40_000 });
    await expect(page.getByRole("button", { name: "Stop reviewing" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("checkbox", { name: "The demo address shows an empty page" }).check();
    console.log("@@NOTE note", JSON.stringify(await note.inputValue()));
    await shot(page, "note-ticked");
    const url = page.url();
    await page.getByRole("button", { name: /Request changes/ }).click();
    await page.getByRole("button", { name: "README missing steps" }).click();
    await page.getByRole("button", { name: /Request changes/ }).click();
    await expect(page).not.toHaveURL(url, { timeout: 40_000 });
    const [saved] = await rows<{ reviewNote: string }>('SELECT "reviewNote" FROM "Project" WHERE "id"=$1', [ships.notes.id]);
    expect(saved.reviewNote).toBe("Before this can be approved, please fix:\n- The README has no run steps\n- The demo address shows an empty page");
    const context = await browser.newContext(); const builder = await context.newPage();
    await as(builder, "builder", "notes-builder");
    await builder.goto(`${MAIN}/dashboard/projects/${ships.notes.id}/ship`); await ready(builder);
    const shown = builder.getByRole("note").filter({ hasText: "README" });
    expect((await shown.innerText()).split("\n").filter((l) => l.startsWith("- ")).length).toBe(2);
    await shot(builder, "note-builder");
    await builder.goto(`${MAIN}/dashboard/notifications`); await ready(builder); await shot(builder, "note-notification");
    await context.close();
  });

  test("fix 5: the export says memory is on by default", async ({ page }) => {
    await as(page, "builder", "export");
    const file = await page.context().request.get(`${MAIN}/dashboard/settings/export`, { headers: { cookie: "loadout_preview_role=builder" } }).catch((e: Error) => { console.log("@@NOTE", e.message); return null; });
    if (file) expect(await file.text()).toMatch(/"memoryConsent": ?true/);
    await page.goto(`${MAIN}/dashboard/settings`); await ready(page); await shot(page, "builder-settings", true);
  });

  test("fix 6: an invited staff member does not see the flag, another project's flag shows", async ({ page }) => {
    await as(page, "owner", "flags");
    await page.goto(`${REVIEW_BASE}/review/fraud-reviews`); await ready(page);
    await expect(page.getByRole("link", { name: "Walk flag shown" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Walk flag hidden" })).toHaveCount(0);
    await shot(page, "flags");
  });

  test("fix 7: the shop categories card has no stray bracket", async ({ page }) => {
    await as(page, "owner", "stats");
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto(`${REVIEW_BASE}/program-stats?tab=shop`); await ready(page);
    const title = page.getByRole("heading", { name: "Categories" });
    await title.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
    await shot(page, "stats-categories");
    const text = await page.locator("main").innerText();
    expect(text.split("\n").filter((l) => l.trim() === ")")).toEqual([]);
  });

  test("food grant window: cancel, Escape, buy once", async ({ page }) => {
    await as(page, "reviewer", "food");
    await page.goto(`${REVIEW_BASE}/review/stats`); await ready(page);
    const open = page.getByRole("button", { name: /Buy a food grant/ });
    const box = page.getByRole("dialog");
    await expect(async () => { await open.click(); await expect(box).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 20_000 });
    await expect(box.getByRole("button", { name: "Cancel" })).toBeFocused();
    await shot(page, "food-window");
    await box.getByRole("button", { name: "Cancel" }).click(); await expect(box).toBeHidden();
    await open.click(); await page.keyboard.press("Escape"); await expect(box).toBeHidden();
    await open.click(); await page.setViewportSize({ width: 390, height: 844 }); await shot(page, "food-window-phone"); await page.setViewportSize({ width: 1280, height: 800 });
    await box.getByRole("button", { name: /^Buy for/ }).click();
    await expect(page.getByText(/Food grant ordered/)).toBeVisible({ timeout: 20_000 });
    await ready(page); await shot(page, "food-bought");
    await expect(open).toHaveCount(0);
    const orders = await rows<{ n: string }>('SELECT count(*)::text n FROM "ShopOrderLine" WHERE "itemId"=$1', ["reviewer-food-grant"]);
    expect(orders[0].n).toBe("1");
  });

  test("shop stock: a stale page is refused", async ({ page, context }) => {
    await as(page, "owner", "stock");
    const stale = await context.newPage(); listen(stale, "stock-stale");
    for (const p of [page, stale]) { await p.goto(`${REVIEW_BASE}/shop`); await ready(p); }
    await shot(page, "shop");
    const field = (p: Page) => p.locator('input[name="stock"]:visible').first();
    if ((await field(page).count()) === 0) { console.log("@@NOTE no visible stock field; opening the first row"); await page.locator("main details, main button[aria-expanded]").first().click().catch(() => undefined); await shot(page, "shop-open"); }
    const names = await page.locator('input[name="stock"]').count(); console.log("@@NOTE stock fields", names);
    if (names === 0) return;
    const before = Number(await page.locator('input[name="stock"]').first().inputValue());
    const save = async (p: Page, value: number) => {
      const input = p.locator('input[name="stock"]').first(); await input.fill(String(value));
      await input.press("Enter"); await p.waitForTimeout(3500);
    };
    await save(page, before + 1); await shot(page, "stock-saved");
    await save(stale, before + 5); await shot(stale, "stock-stale");
    console.log("@@NOTE stale stock says:", (await stale.locator("[role=alert],[role=status]").allInnerTexts()).join(" | ").slice(0, 400));
  });
});

test.describe("deadline passed and main's no-score setting on", () => {
  test.skip(!SECOND);

  test("main's one-click button shows once, and the owner form is not doubled", async ({ page }) => {
    await as(page, "owner", "switch-owner");
    await page.goto(`${REVIEW_BASE}/review/${ships.skipOwner.seq}`); await ready(page);
    await expect(page.getByRole("button", { name: "Continue without a fraud score" })).toBeVisible();
    await shot(page, "switch-owner");
    await page.getByRole("tab", { name: /^Actions/ }).click();
    await expect(page.getByText("Move to Spot check without a fraud score")).toHaveCount(0);
  });

  test("a final reviewer moves a ship on with main's button", async ({ page }) => {
    await as(page, "final-reviewer", "switch-final");
    page.on("dialog", (d) => { console.log("@@NOTE confirm", d.message()); void d.accept(); });
    await page.goto(`${REVIEW_BASE}/review/${ships.skipFinal.seq}`); await ready(page);
    await page.getByRole("button", { name: "Continue without a fraud score" }).click();
    await expect.poll(() => statusOf(ships.skipFinal.id), { timeout: 20_000 }).toBe("second-pass");
    await ready(page); await shot(page, "switch-moved");
  });

  test("fix 4: the note names the extension, and without one says it is the last", async ({ page }) => {
    await as(page, "owner", "deadline");
    for (const [key, words] of [["extended", /your deadline was extended\. You can ship again until/], ["lastOne", /can't be shipped again/]] as const) {
      await page.goto(`${REVIEW_BASE}/review/${ships[key].seq}`); await ready(page);
      const note = page.getByLabel("Note to the builder");
      await expect(async () => { await note.fill(""); await note.fill("Add run steps to the README."); await expect(page.getByRole("button", { name: "Stop reviewing" })).toBeVisible({ timeout: 3000 }); }).toPass({ timeout: 40_000 });
      const url = page.url();
      await page.getByRole("button", { name: /Request changes/ }).click();
      await page.getByRole("button", { name: "README missing steps" }).click();
      await page.getByRole("button", { name: /Request changes/ }).click();
      await expect(page).not.toHaveURL(url, { timeout: 40_000 });
      const [saved] = await rows<{ reviewNote: string }>('SELECT "reviewNote" FROM "Project" WHERE "id"=$1', [ships[key].id]);
      console.log("@@NOTE", key, JSON.stringify(saved.reviewNote));
      expect(saved.reviewNote).toMatch(words);
    }
    const builder = await page.context().browser()!.newContext(); const p = await builder.newPage(); await as(p, "builder", "deadline-builder");
    await p.goto(`${MAIN}/dashboard/projects/${ships.extended.id}/ship`); await ready(p); await shot(p, "extension-builder", true); await builder.close();
  });
});

const PAGES = ["/", "/review", "/review?page=2", "/review/spot-check", "/review/fraud-reviews", "/review/proposed-bans", "/review/reviewed", "/review/log", "/review/audit", "/review/stats", "/review/ending-score", "/review/guidelines", "/review/2043", "/review/2043#hackatime", "/review/age-exceptions", "/review/erasure", "/review/fields", "/review/macros", "/review/pay",
  "/projects", "/projects/2043", "/players", "/reviewers", "/admins", "/bans", "/violations", "/reports", "/tickets", "/events", "/forms", "/news", "/ideas", "/referrals", "/community-goals", "/show-n-tell", "/notify", "/operations", "/budget", "/ore", "/superadmin", "/settings", "/mcp",
  "/fulfillment", "/fulfillment/lo-9201", "/fulfillment/custom", "/fulfillment/grants", "/fulfillers", "/shop", "/shop-detail",
  "/program-stats", "/program-stats?tab=reviews", "/program-stats?tab=shop"];
const VIEWS = [{ name: "dark", scheme: "dark", width: 1440, height: 900 }, { name: "light", scheme: "light", width: 1440, height: 900 }, { name: "phone", scheme: "dark", width: 390, height: 844 }] as const;
const KEEP = new Set(["/", "/review", "/review/2043", "/review/2043#hackatime", "/review/stats", "/admins", "/fulfillment", "/shop", "/program-stats?tab=shop", "/review/pay", "/events", "/forms", "/players", "/projects/2043"]);

for (const view of VIEWS) {
  test(`every desk page, ${view.name}`, async ({ page }) => {
    test.skip(SECOND);
    test.setTimeout(900_000);
    await as(page, "owner", `crawl-${view.name}`);
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), view.scheme);
    await page.emulateMedia({ colorScheme: view.scheme, reducedMotion: "reduce" });
    const pages = [...PAGES, `/review/${ships.skipFinal.seq}`, `/review/${ships.flagShown.seq}`, `/projects/${ships.update.seq}`];
    for (const path of pages) {
      const response = await page.goto(`${REVIEW_BASE}${path}`, { waitUntil: "load", timeout: 60_000 }).catch((e: Error) => { console.log(`@@FAIL ${view.name} ${path} ${e.message.slice(0, 200)}`); return null; });
      await page.waitForTimeout(700);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const status = response?.status() ?? (path.includes("#") ? 200 : 0);
      if (status >= 400) console.log(`@@STATUS ${view.name} ${path} ${status}`);
      if (over > 0) console.log(`@@OVERFLOW ${view.name} ${path} ${over}px`);
      const text = await page.locator("body").innerText();
      const odd = text.split("\n").filter((l) => /^[){}\];]+$/.test(l.trim()) || /undefined|NaN|\[object Object\]|Invalid Date/.test(l));
      if (odd.length) console.log(`@@ODD ${view.name} ${path} ${JSON.stringify(odd.slice(0, 5))}`);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze().catch(() => null);
      for (const v of axe?.violations ?? []) console.log(`@@AXE ${view.name} ${path} ${v.id} ${v.impact} x${v.nodes.length} ${v.nodes[0].html.slice(0, 220)}`);
      if (KEEP.has(path)) await shot(page, `page-${view.name}-${path.replace(/[^a-z0-9]+/gi, "_") || "home"}`, view.name === "phone" ? false : false);
    }
  });
}
