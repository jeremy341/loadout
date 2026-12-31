import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createProjectViaWizard, openProjectTab } from "./new-project-helper";
import { removeOwnedTestProjects } from "./test-data";
import { join } from "node:path";
import { SHOTS } from "./shots";

// Expeditions (list and detail), Referrals and Orders (Events lives in community.spec.ts, under the Community tabs). These pages are read-only fixtures, so no database state is needed beyond the
// local builder test account that opens the dashboard without sign-in (see platform.spec.ts).
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const createdTestProjects: string[] = [];

test.afterEach(async () => {
  const titles = [...createdTestProjects];
  await removeOwnedTestProjects(titles);
  createdTestProjects.length = 0;
});

async function createTestProject(page: Page, name: string) {
  createdTestProjects.push(name);
  await createProjectViaWizard(page, name, { track: "Tools" });
}
const VIEWPORTS = [
  [375, 812],
  [1440, 900],
] as const;
const SCHEMES = ["dark", "light"] as const;
const EXPEDITION_PAGES = [
  "/dashboard/shop/expeditions",
  "/dashboard/shop/expeditions/profile-it",
  "/dashboard/shop/expeditions/bare-metal",
  "/dashboard/shop/expeditions/first-tool",
];
const EXPEDITION_VIEWPORTS = [
  [320, 700],
  [390, 844],
  [720, 900],
  [1440, 900],
] as const;
const PAGES = [
  "/dashboard/referrals",
  "/dashboard/orders",
  "/dashboard/orders?tab=wishlist",
  "/dashboard/orders/lo-1057",
];
const CLOSED = "Nothing here is saved.";

async function setTheme(page: Page, width: number, height: number, scheme: (typeof SCHEMES)[number]) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
}

const LIST = "/dashboard/shop/expeditions";

test("Expeditions is four rows of cards, one per track, in the order they open", async ({ page }) => {
  await page.goto(LIST);
  await expect(page.getByRole("heading", { level: 1, name: "Expeditions" })).toBeAttached({ timeout: 30000 });
  // Ten missions need no search, filter or pages.
  await expect(page.locator("main").getByRole("search")).toHaveCount(0);
  await expect(page.locator("main").getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Expedition pages" })).toHaveCount(0);
  await expect(page.locator(".ex-track[data-track] h2")).toHaveText(["Tools", "Systems", "Compute", "Hardware"]);
  await expect(page.locator(".ex-card")).toHaveCount(10);
  await expect(page.getByRole("region", { name: "Tools" }).getByRole("heading", { level: 3 })).toHaveText(["Build your first tool", "Profile before you optimise", "Ship a tool someone else uses"]);
  const card = page.locator(".ex-card").filter({ hasText: "Profile before you optimise" });
  await expect(card).toHaveAttribute("data-state", "in-progress");
  await expect(card).toContainText("2 of 4 steps");
  await expect(card).toContainText("About 8 H, 4 steps");
  await expect(card).not.toContainText("reward");
});

test("a card is one link, and a locked card names what it comes after", async ({ page }) => {
  await page.goto(LIST);
  await expect(page.locator(".ex-card").first()).toBeVisible({ timeout: 30000 });
  for (const card of await page.locator(".ex-card").all()) await expect(card.getByRole("link")).toHaveCount(1);
  const locked = page.locator(".ex-card").filter({ hasText: "Bare metal boot" });
  await expect(locked).toHaveAttribute("data-state", "locked");
  await expect(locked).toContainText("After Speak a protocol");
  await expect(page.locator("main").getByText(/restoration|npc|region/i)).toHaveCount(0);
});

test("the old search, filter and page addresses go to the list, at the track they asked for", async ({ request }) => {
  for (const [query, hash] of [["?status=locked", ""], ["?page=2", ""], ["?q=hot+spot", ""], ["?track=art", ""], ["?track=Hardware&q=tool", "#hardware"], ["?track=tools&track=art", "#tools"]] as const) {
    const response = await request.get(LIST + query, { maxRedirects: 0 });
    expect([307, 308], query).toContain(response.status());
    expect(response.headers()["location"], query).toBe(LIST + hash);
  }
});

test("an expedition is its picture and name, one next move, then the steps and sending it in", async ({ page }) => {
  await page.goto(LIST);
  await page.getByRole("link", { name: "Profile before you optimise" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile before you optimise" })).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".ex-step")).toHaveCount(4);
  await expect(page.locator('.ex-step[data-state="done"]')).toHaveCount(2);
  await expect(page.locator('.ex-step[data-state="current"]')).toHaveCount(1);
  await expect(page.locator(".ex-step[data-state=current]")).toContainText("Find the hot spot");
  await expect(page.locator(".ex-step").last()).toContainText("at 8 approved H");
  await expect(page.getByText("2 of 4 steps")).toHaveCount(1);
  await expect(page.locator(".ex-reward")).toContainText("Draft reward: 40 Ore and CLOCKED.");
  await expect(page.locator(".ex-send")).toContainText("The before and after measurements");
  await expect(page.locator(".ex-send")).toContainText("Submitting opens with the Expeditions release.");
  await expect(page.getByRole("heading", { name: /Next step|Prerequisites|Needs first|Reward|Keep going/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit for review" })).toHaveCount(0);
});

test("a locked expedition has no Equip button and leads to what to finish first", async ({ page }) => {
  await page.goto(`${LIST}/bare-metal`);
  await expect(page.getByRole("heading", { level: 1, name: "Bare metal boot" })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.ex-step[data-state="current"]')).toHaveCount(0);
  const now = page.locator(".ex-now");
  await expect(now).toContainText("This one opens after you finish Speak a protocol.");
  await expect(now.getByRole("link", { name: "Open Speak a protocol" })).toHaveAttribute("href", `${LIST}/packet-pusher`);
  await expect(page.getByRole("button", { name: /^Equip/ })).toHaveCount(0);
});

test("a finished expedition has every step done and cannot be equipped again, and an untouched one starts at step 1", async ({ page }) => {
  await page.goto(`${LIST}/first-tool`);
  await expect(page.locator(".ex-now")).toContainText("can't be equipped again", { timeout: 30000 });
  await expect(page.locator('.ex-step[data-state="done"]')).toHaveCount(5);
  await expect(page.getByRole("button", { name: /^Equip/ })).toHaveCount(0);
  await page.goto(`${LIST}/toolmaker`);
  await expect(page.locator(".ex-step[data-state=current]")).toContainText("Name who it is for", { timeout: 30000 });
});

async function deleteProject(page: Page, name: string) {
  await page.keyboard.press("Escape");
  // A failed step may leave the browser anywhere; return to the list and find the project before opening its settings.
  await page.goto("/dashboard/projects");
  const link = page.getByRole("link", { name, exact: true }).first();
  if ((await link.count()) === 0) return;
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  await openProjectTab(page, "settings");
  await page.getByRole("button", { name: "Delete project..." }).click();
  await page.getByLabel(/to confirm/).fill(name);
  await page.getByRole("button", { name: "Permanently delete project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
}

// A failed earlier run can leave an expedition equipped on a leftover project. Free it, otherwise the choice of projects never
// appears and the "one expedition at a time" reason is replaced by the equipped line.
async function freeExpedition(page: Page, slug: string, title: string) {
  const url = `/dashboard/shop/expeditions/${slug}`;
  await page.goto(url);
  try {
    for (let guard = 0; guard < 5; guard += 1) {
      const equipped = page.locator(".ex-now p").filter({ hasText: "Equipped on" }).getByRole("link");
      if ((await equipped.count()) === 0) break;
      await page.goto((await equipped.getAttribute("href"))!);
      const takeOff = page.getByRole("button", { name: `Take ${title} off this project` });
      try {
        await expect(takeOff).toBeVisible({ timeout: 15000 });
      } catch {
        break;
      }
      await takeOff.click();
      await expect(takeOff).toBeHidden({ timeout: 15000 });
      await page.goto(url);
    }
  } finally {
    // Leave the browser on the expedition page even when a leftover project could not be freed.
    await page.goto(url);
  }
}

test("a builder equips an expedition on a project, sees it there, and a second equip is refused", async ({ page }) => {
  test.setTimeout(120000);
  const name = `Trial run ${Date.now()}`;
  await createTestProject(page, name);
  try {
    await freeExpedition(page, "toolmaker", "Ship a tool someone else uses");
    await expect(page.getByRole("heading", { level: 1, name: "Ship a tool someone else uses" })).toBeVisible({ timeout: 30000 });
    // The choice of projects is on the page: one press, no sheet.
    await page.getByRole("button", { name: `Equip Ship a tool someone else uses on ${name}` }).click();
    const now = page.locator(".ex-now");
    await expect(now).toContainText("Equipped on", { timeout: 15000 });
    await expect(now.getByRole("link", { name })).toBeVisible();
    await expect(now).toContainText("0 of 10 approved H counted");
    await expect(now.getByRole("link", { name: "Write a journal entry" })).toHaveAttribute("href", /\/journal\/new$/);
    await expect(page.getByRole("button", { name: /^Equip/ })).toHaveCount(0);

    // A second expedition cannot join the same project: its row says why and has no button.
    await freeExpedition(page, "profile-it", "Profile before you optimise");
    await expect(page.getByRole("heading", { level: 1, name: "Profile before you optimise" })).toBeVisible({ timeout: 30000 });
    const row = page.locator(".ex-item").filter({ hasText: name });
    await expect(row).toContainText("A project carries one expedition at a time");
    await expect(row.getByRole("button")).toHaveCount(0);

    // The list leads with what is on the builder's projects, and the card says where it is equipped.
    await page.goto("/dashboard/shop/expeditions");
    await expect(page.getByRole("region", { name: "On your projects" })).toContainText(`On ${name}.`, { timeout: 30000 });
    const card = page.locator(".ex-card").filter({ hasText: "Ship a tool someone else uses" });
    await expect(card).toContainText("Equipped");
    await expect(card).toContainText(`On ${name}`);

    // The project's Toolbelt tab shows the one equipped and nothing else.
    await page.goto("/dashboard/projects");
    await page.getByRole("link", { name }).first().click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
    await openProjectTab(page, "toolbelt");
    const section = page.getByRole("region", { name: "Expedition" });
    await expect(section.getByRole("link", { name: "Ship a tool someone else uses" })).toBeVisible({ timeout: 15000 });
    await expect(section).toContainText("0 of 4 steps");
    await expect(section.getByRole("button", { name: /^Equip / })).toHaveCount(0);

    // Taking it off frees the project: what can be equipped now comes back. Finished and locked ones are not listed.
    await section.getByRole("button", { name: "Take Ship a tool someone else uses off this project" }).click();
    await expect(section.getByRole("button", { name: "Equip Profile before you optimise" })).toBeEnabled({ timeout: 15000 });
    await expect(section.getByRole("button", { name: "Equip Build your first tool" })).toHaveCount(0);
    await section.getByRole("button", { name: "Equip Profile before you optimise" }).click();
    await expect(section.getByRole("button", { name: "Take Profile before you optimise off this project" })).toBeVisible({ timeout: 15000 });
    await expect(section.getByRole("button", { name: /^Equip / })).toHaveCount(0);
  } finally {
    await deleteProject(page, name);
  }
});

// Review captures for the owner (list, detail, project tab). Off unless LOADOUT_TRIALS_SHOTS is set.
test("captures the trials screens", async ({ page }) => {
  test.skip(!process.env.LOADOUT_TRIALS_SHOTS, "captures only on request");
  test.setTimeout(240000);
  const name = `Shots run ${Date.now()}`;
  await createTestProject(page, name);
  try {
    const out = SHOTS;
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      for (const scheme of SCHEMES) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
        await page.evaluate((theme) => localStorage.setItem("loadout-theme", theme), scheme);
        const tag = `${width}-${scheme}`;
        await page.goto("/dashboard/shop/expeditions");
        await expect(page.locator(".ex-card").first()).toBeVisible({ timeout: 30000 });
        await page.screenshot({ path: `${out}/trials-list-${tag}.png`, fullPage: true });
        await page.goto("/dashboard/shop/expeditions/toolmaker");
        await expect(page.getByRole("heading", { level: 1, name: "Ship a tool someone else uses" })).toBeVisible({ timeout: 30000 });
        await page.screenshot({ path: `${out}/trials-detail-${tag}.png`, fullPage: true });
        await page.goto("/dashboard/shop/expeditions/bare-metal");
        await expect(page.getByRole("heading", { level: 1, name: "Bare metal boot" })).toBeVisible({ timeout: 30000 });
        await page.screenshot({ path: `${out}/trials-locked-${tag}.png`, fullPage: true });
        await page.goto("/dashboard/projects");
        await page.getByRole("link", { name }).first().click();
        await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
        await openProjectTab(page, "toolbelt");
        await expect(page.getByRole("region", { name: "Expedition" }).getByRole("button", { name: "Equip Ship a tool someone else uses" })).toBeVisible({ timeout: 15000 });
        await page.screenshot({ path: `${out}/trials-project-${tag}.png`, fullPage: true });
      }
    }
  } finally {
    await deleteProject(page, name);
  }
});

test("an unknown expedition is a 404", async ({ page }) => {
  const response = await page.goto("/dashboard/shop/expeditions/no-such-mission");
  expect(response?.status()).toBe(404);
});

test("Referrals shows the qualification steps, a disabled link and an honest empty list", async ({ page }) => {
  await page.goto("/dashboard/referrals");
  await expect(page.getByRole("heading", { level: 1, name: "Referrals" })).toBeAttached({ timeout: 30000 });
  const steps = page.getByRole("list", { name: "Steps before a referral counts" }).getByRole("listitem");
  await expect(steps).toHaveCount(5);
  await expect(steps.last()).toContainText("First approved ship");
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeDisabled();
  await expect(page.getByText("Referral links open with the platform release.")).toBeVisible();
  await expect(page.getByText("No referred builders yet")).toBeVisible();
  const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  expect(text).not.toMatch(/[€$£]/);
  expect(text).not.toMatch(/\d+\s*Ore/);
});

test("Referrals has no tab; the account menu links to it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("navigation", { name: "Participant" }).getByRole("link", { name: "Referrals" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open Referrals" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Account/ }).click();
  await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Referrals" }).click();
  await expect(page).toHaveURL(/\/dashboard\/referrals$/);
});

test("Orders lists three sample orders and opens one", async ({ page }) => {
  await page.goto("/dashboard/orders");
  await expect(page.getByRole("heading", { level: 1, name: "Orders" })).toBeAttached({ timeout: 30000 });
  const tabs = page.getByRole("navigation", { name: "Orders and wishlist" });
  await expect(tabs.getByRole("link", { name: /^Orders/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".ex-order")).toHaveCount(3);
  await expect(page.locator(".ex-order").filter({ hasText: "LO-1057" })).toContainText("Shipped");
  await page.getByRole("link", { name: "Order LO-1057" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Order LO-1057" })).toBeVisible({ timeout: 30000 });
  const strip = page.getByRole("list", { name: "Order progress" }).getByRole("listitem");
  await expect(strip).toHaveText([/Placed/, /Packed/, /Shipped/, /Delivered/]);
  await expect(page.locator('.ol-rail-stage[data-state="done"]')).toHaveCount(2);
  await expect(page.locator('.ol-rail-stage[aria-current="step"]')).toContainText("Shipped");
  await expect(page.getByRole("link", { name: "Hot-swap mechanical keyboard" })).toHaveAttribute("href", "/dashboard/shop/mechanical-keyboard");
});

test("a delivered order has every step done", async ({ page }) => {
  await page.goto("/dashboard/orders/lo-1042");
  await expect(page.getByRole("heading", { level: 1, name: "Order LO-1042" })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.ol-rail-stage[data-state="done"]')).toHaveCount(4);
});

test("the order rail stands a loaded cart at the current stage, and sets the parcel down on a delivered order", async ({ page, request }) => {
  for (const name of ["ore-cart-loaded", "ore-cart", "parcel", "barrier", "rail-laid", "rail-ahead", "rail-ahead-dim", "rail-end"]) {
    expect((await request.get(`/loadout/sprites/${name}.png`)).status(), name).toBe(200);
  }

  await page.goto("/dashboard/orders");
  const shipped = page.locator(".ex-order").filter({ hasText: "LO-1057" });
  await expect(shipped.locator('[data-sprite="ore-cart-loaded"]')).toBeVisible({ timeout: 30000 });
  await expect(shipped.locator('[data-sprite="parcel"]')).toHaveCount(0);
  // The default theme is dark, where the steel piece ahead has no contrast.
  await expect(shipped.locator('.ol-rail-track[data-part="ahead"]')).toHaveCSS("background-image", /rail-ahead-dim\.png/);
  // The cart stands over the stage the words name.
  const cart = await shipped.locator('[data-sprite="ore-cart-loaded"]').boundingBox();
  // Two screen pixels to one art pixel, never a fraction.
  expect([cart!.width, cart!.height]).toEqual([32, 32]);
  const stage = await shipped.locator('.ol-rail-stage[aria-current="step"]').boundingBox();
  expect(Math.abs(cart!.x + cart!.width / 2 - (stage!.x + stage!.width / 2))).toBeLessThanOrEqual(2);

  // A delivered order is history: a ruled row with no rail. Its own page draws the parcel.
  await expect(page.locator(".ex-order").filter({ hasText: "LO-1042" }).locator(".ol-rail")).toHaveCount(0);
  await page.goto("/dashboard/orders/lo-1042");
  const delivered = page.locator("main");
  await expect(delivered.locator('[data-sprite="ore-cart"]')).toBeVisible();
  await expect(delivered.locator('[data-sprite="parcel"]')).toBeVisible();
  // The picture is hidden from screen readers; the list says it all.
  await expect(delivered.getByRole("list", { name: "Order progress" }).getByRole("listitem")).toHaveText([
    /Placed, done/,
    /Packed, done/,
    /Shipped, done/,
    /Delivered, done/,
  ]);
});

// A narrow plate gives the item name the whole line, with the quantity and price under it: at 320 wide, and at 200% text.
for (const [width, readingSize] of [[320, "100"], [390, "200"]] as const) {
  test(`an order line stacks at ${width} wide, reading size ${readingSize}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript((size) => localStorage.setItem("loadout-reading-size", size), readingSize);
    await page.goto("/dashboard/orders/lo-1057");
    const line = page.locator(".ol-lines tbody tr").first();
    await expect(line).toBeVisible({ timeout: 30000 });
    // The reading size is applied after the page loads; measure once it is.
    await expect(page.locator("html")).toHaveAttribute("data-reading-size", readingSize);
    const [row, name, price] = await Promise.all([line.boundingBox(), line.locator("th").boundingBox(), line.locator("td").last().boundingBox()]);
    expect(name!.width).toBeGreaterThanOrEqual(row!.width - 2);
    expect(price!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
  });
}

test("an unknown order is a 404", async ({ page }) => {
  const response = await page.goto("/dashboard/orders/lo-0000");
  expect(response?.status()).toBe(404);
});

test("the wishlist shows five shop items with prices, a lock note and disabled buttons", async ({ page }) => {
  await page.goto("/dashboard/orders?tab=wishlist");
  await expect(page.getByRole("navigation", { name: "Orders and wishlist" }).getByRole("link", { name: /^Wishlist/ })).toHaveAttribute("aria-current", "page", { timeout: 30000 });
  await expect(page.locator(".ex-wish")).toHaveCount(5);
  await expect(page.locator(".ex-wish").filter({ hasText: "Digital oscilloscope" })).toContainText("Needs Hardware LV.8");
  const remove = page.getByRole("button", { name: /^Remove / });
  await expect(remove).toHaveCount(5);
  for (const button of await remove.all()) await expect(button).toBeDisabled();
  // Nothing can be added here while ordering is closed; the sentence says so instead of a button that does nothing.
  await expect(page.getByRole("button", { name: "Add an item" })).toHaveCount(0);
  await expect(page.getByText(`Ordering and wishlists open with the Shop release. ${CLOSED}`)).toBeVisible();
});

test("an unknown tab shows the orders", async ({ page }) => {
  await page.goto("/dashboard/orders?tab=cart");
  await expect(page.locator(".ex-order")).toHaveCount(3, { timeout: 30000 });
});

test("an uppercase order number and uppercase tab names are still read", async ({ page }) => {
  await page.goto("/dashboard/orders/LO-1057");
  await expect(page.getByRole("heading", { level: 1, name: "Order LO-1057" })).toBeVisible({ timeout: 30000 });
  await page.goto("/dashboard/orders?tab=ORDERS");
  await expect(page.locator(".ex-order")).toHaveCount(3, { timeout: 30000 });
  await page.goto("/dashboard/orders?tab=WISHLIST");
  await expect(page.locator(".ex-wish")).toHaveCount(5, { timeout: 30000 });
});

for (const path of EXPEDITION_PAGES) {
  for (const [width, height] of EXPEDITION_VIEWPORTS) {
    for (const scheme of SCHEMES) {
      test(`${path} has no WCAG 2.2 AA violations or sideways scroll at ${width}px, ${scheme}`, async ({ page }) => {
        await setTheme(page, width, height, scheme);
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeAttached({ timeout: 30000 });
        await expect(page).toHaveTitle(/- LOADOUT$/);
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        if (width === 1440 || width === 390) {
          const name = path.replace(/^\/dashboard\/shop\/expeditions\/?/, "").replace(/[^a-z0-9]+/gi, "-") || "list";
          await page.screenshot({ path: join(SHOTS, `expeditions-e2e-${name}-${width}-${scheme}.png`), fullPage: true });
        }
      });
    }
  }
}

for (const path of PAGES) {
  for (const [width, height] of VIEWPORTS) {
    for (const scheme of SCHEMES) {
      test(`${path} has no WCAG 2.2 AA violations or sideways scroll at ${width}px, ${scheme}`, async ({ page }) => {
        await setTheme(page, width, height, scheme);
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeAttached({ timeout: 30000 });
        // The title arrives with the page's metadata, a moment after the content; axe flags a missing title if it runs first.
        await expect(page).toHaveTitle(/- LOADOUT$/);
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
}
