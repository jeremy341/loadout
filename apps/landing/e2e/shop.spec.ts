import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seedApprovedHours } from "./approved-hours";

// The Shop hub and item page (design spec .ulpi/design/stardance-layout.md, section G). The builder test account opens without
// sign-in locally. Nothing can be ordered yet, so the page must say so and offer no way to buy.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SHOP = "/dashboard/shop";

let removeApprovedHours: (() => Promise<void>) | null = null;
test.beforeAll(async () => {
  removeApprovedHours = await seedApprovedHours();
});
test.afterAll(async () => {
  await removeApprovedHours?.();
});

async function noSideScroll(page: Page, context: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, context).toBeLessThanOrEqual(1);
}

async function oreBalances(page: Page): Promise<{ available: number; pending: number }> {
  await page.goto("/dashboard/ledger");
  const [available, pending] = await Promise.all([
    page.getByTestId("ledger-available").innerText(),
    page.getByTestId("ledger-pending").innerText(),
  ]);
  return { available: parseOre(available), pending: parseOre(pending) };
}

async function displayedShopAmounts(page: Page): Promise<number[]> {
  return page.locator(".pf-shop-grid .pf-shop-amount").evaluateAll((nodes) =>
    nodes.map((node) => Number((node.textContent ?? "").replace(/[^\d]/g, ""))),
  );
}

function parseOre(text: string): number {
  return Number(text.replace(/[^\d]/g, ""));
}

test("the hub starts with one toolbar, inline discounts and category tabs, then strips and a paged list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { available: ore } = await oreBalances(page);
  await page.goto(SHOP);
  await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeAttached({ timeout: 30000 });
  await expect(page.getByLabel("Find", { exact: true })).toBeVisible();
  const sort = page.getByRole("combobox", { name: "Sort", exact: true });
  await expect(sort).toHaveValue("featured");
  await expect(sort.locator("option")).toHaveText(["Featured", "Price low", "Price high"]);
  // The find line is one row: the search box, Search, Sort, Affordable only and the Saved link.
  const toolbarRows = await page.locator(".pf-shop-find input, .pf-shop-find select, .pf-shop-find button, .pf-shop-find .pf-filter-toggle, .pf-shop-find .ui-find-saved").evaluateAll((nodes) => new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))).size);
  expect(toolbarRows).toBe(1);
  const firstCard = await page.locator(".pf-shop-card").first().boundingBox();
  expect(firstCard).not.toBeNull();
  // The Provisional notice sits above the toolbar, so the first card starts a little lower than it would without it.
  expect(firstCard!.y).toBeLessThan(560);
  await expect(page.getByLabel("Your Ore")).toHaveCount(0);

  const discounts = page.getByRole("list", { name: "Your level discount by track" });
  await expect(discounts.getByRole("link")).toHaveCount(4);
  await expect(discounts.getByRole("link", { name: /Tools.*\d(\.\d)?% off/ })).toHaveAttribute("href", "/dashboard/tracks/tools");
  await expect(page.getByText("Ordering opens in a later release.")).toHaveCount(0);

  // Category tabs keep the existing link names and addresses.
  await expect(page.getByRole("navigation", { name: "Shop categories" })).toHaveCount(0);
  const chips = page.getByRole("navigation", { name: "Filter by tag" }).getByRole("link");
  await expect(chips).toHaveText(["All items", "Tools", "Systems", "Compute", "Hardware", "General"]);
  await expect(chips.first()).toHaveAttribute("aria-current", "page");

  // Recently added holds every item flagged new; Within reach uses only confirmed, spendable Ore.
  const recent = page.getByRole("region", { name: "Recently added" });
  await expect(recent.locator(".pf-shop-card")).toHaveCount(17);
  const withinReach = page.getByRole("region", { name: "Within reach" });
  if (ore > 0) {
    await expect(page.getByRole("heading", { level: 2, name: "Within reach" })).toHaveCount(1);
    const count = await withinReach.locator(".pf-shop-card").count();
    expect(count).toBeLessThanOrEqual(8);
    const amounts = await withinReach.locator(".pf-shop-amount").evaluateAll((nodes) => nodes.map((node) => Number((node.textContent ?? "").replace(/[^\d]/g, ""))));
    expect(amounts.every((amount) => amount <= ore)).toBe(true);
  } else {
    await expect(page.getByRole("heading", { level: 2, name: "Within reach" })).toHaveCount(0);
    await expect(withinReach).toHaveCount(0);
  }

  // The long list is 24 at a time, and Show more keeps what is shown.
  const all = page.getByRole("region", { name: "All items" });
  await expect(all.locator(".pf-shop-card")).toHaveCount(24);
  await expect(all.getByRole("status")).toHaveText("86 items.");
  await all.getByRole("link", { name: "Show more" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(all.locator(".pf-shop-card")).toHaveCount(48);
  await page.getByRole("link", { name: "Show more" }).click();
  await expect(all.locator(".pf-shop-card")).toHaveCount(72);
  await page.getByRole("link", { name: "Show more" }).click();
  await expect(all.locator(".pf-shop-card")).toHaveCount(86);
  await expect(page.getByRole("link", { name: "Show more" })).toHaveCount(0);

  // Nothing can be bought. Every card has a wishlist control with words, even though ordering is closed.
  await expect(page.getByRole("button", { name: /buy|order|checkout/i })).toHaveCount(0);
  await expect(all.getByRole("button", { name: /^(Save to|Remove from) wishlist: / }).first()).toBeVisible();
});

test("a category, a search and the affordable filter show the list alone, with the tag as its title", async ({ page }) => {
  const { available: ore } = await oreBalances(page);
  await page.goto(`${SHOP}?tag=systems`);
  const all = page.getByRole("region", { name: "Systems" });
  await expect(all.locator(".pf-shop-card")).toHaveCount(24, { timeout: 30000 });
  await expect(page.getByRole("region", { name: "Recently added" })).toHaveCount(0);
  await expect(all.getByRole("status")).toHaveText("24 items match.");
  const chips = page.getByRole("navigation", { name: "Filter by tag" }).getByRole("link");
  await expect(chips).toHaveText(["All items", "Tools", "Systems", "Compute", "Hardware", "General"]);
  await expect(chips.nth(2)).toHaveAttribute("aria-current", "page");

  // A multi-track item shows under every track it relates to, and the best related track's discount applies.
  const pi = all.locator(".pf-shop-card").filter({ hasText: "Raspberry Pi 5" });
  await expect(pi).toHaveCount(1);
  const piCardPrice = parseOre(await pi.locator(".pf-shop-amount").innerText());
  await page.goto(`${SHOP}/raspberry-pi-5`);
  const piDetailPrice = page.getByRole("region", { name: "Your price" }).locator(".pf-shop-total dd");
  expect(parseOre(await piDetailPrice.innerText())).toBe(piCardPrice);
  await page.goto(`${SHOP}?tag=systems`);
  await expect(all.locator(".pf-shop-card").filter({ hasText: "Framework 16 laptop" })).toHaveCount(1);

  await chips.nth(5).click();
  await expect(page).toHaveURL(/tag=general/);
  const general = page.getByRole("region", { name: "General" });
  await expect(general.locator(".pf-shop-card")).toHaveCount(10);
  await expect(general.locator(".pf-shop-card").first().locator("h3")).toHaveText("$50 technical conference grant");

  await page.goto(`${SHOP}?sort=high`);
  await expect(page.locator(".pf-shop-grid .pf-shop-card").first().locator("h3")).toHaveText("Framework 16 laptop, prebuilt", { timeout: 30000 });
  await page.goto(`${SHOP}?afford=1`);
  const affordableAmounts = await displayedShopAmounts(page);
  expect(affordableAmounts.length).toBeGreaterThan(0);
  expect(affordableAmounts.every((amount) => amount <= ore)).toBe(true);
  // The local seed gives 170 Ore, so the real balance has affordable items and no empty-state message.
  await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/Nothing you can afford yet/)).toHaveCount(0);
  await page.goto(`${SHOP}?q=zzzz`);
  await expect(page.getByText("No items match.")).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("status")).toHaveText("0 items match.");
  await page.getByRole("link", { name: "Clear the filters" }).click();
  await expect(page.locator(".pf-shop-grid .pf-shop-card")).toHaveCount(24);
});

test("the affordable filter never spends pending Ore", async ({ page }) => {
  const { available, pending } = await oreBalances(page);
  test.skip(pending <= 0, "The local wallet needs pending Ore to exercise this distinction.");

  // This Tools item costs 230 Ore before its earned level discount. Only test the boundary when the viewer's
  // confirmed balance is below it but pending Ore would appear to cover it.
  await page.goto(`${SHOP}/ergonomic-mouse`);
  const price = parseOre(await page.getByRole("region", { name: "Your price" }).locator(".pf-shop-total dd").innerText());
  test.skip(price <= available || price > available + pending, "The seeded price is not between confirmed and pending Ore.");

  await page.goto(`${SHOP}?q=ergonomic&afford=1`);
  await expect(page.getByRole("status")).toHaveText("0 items match.");
  await expect(page.getByText("No items match.")).toBeVisible();
});

test("typing and native sorting update the address without losing the search", async ({ page }) => {
  await page.goto(SHOP);
  const input = page.getByLabel("Find", { exact: true });
  await expect(input).toBeVisible({ timeout: 30000 });
  await input.pressSequentially("oscilloscope");
  await expect(page).toHaveURL(/q=oscilloscope/, { timeout: 15000 });
  const grid = page.locator(".pf-shop-grid .pf-shop-card");
  await expect(grid).toHaveCount(1);
  await expect(grid).toContainText("Needs Hardware LV.8");
  await expect(page.getByRole("status")).toHaveText("1 item matches.");
  await expect(input).toHaveValue("oscilloscope");

  const sort = page.getByRole("combobox", { name: "Sort", exact: true });
  await sort.selectOption("high");
  await expect(page).toHaveURL(/q=oscilloscope.*sort=high/);
  await expect(input).toHaveValue("oscilloscope");
  await expect(grid).toHaveCount(1);
  await page.reload();
  await expect(sort).toHaveValue("high");
  await input.fill("pico");
  await sort.selectOption("low");
  await expect(page).toHaveURL(/q=pico.*sort=low/);
  await expect(grid).toHaveCount(3);
  await expect(grid.first()).toContainText("Raspberry Pi Pico W");
});

test("native GET search preserves the category, sort and affordable filter", async ({ page }) => {
  await page.goto(`${SHOP}?tag=hardware&sort=high`);
  const search = page.getByRole("search");
  await expect(search).toHaveAttribute("method", "get");
  await expect(search).toHaveAttribute("action", SHOP);
  await page.getByLabel("Find", { exact: true }).fill("pico");
  const navigation = page.waitForRequest((request) => request.isNavigationRequest() && new URL(request.url()).pathname === SHOP);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const request = await navigation;
  expect(request.method()).toBe("GET");
  const url = new URL(request.url());
  expect(url.searchParams.get("q")).toBe("pico");
  expect(url.searchParams.get("tag")).toBe("hardware");
  expect(url.searchParams.get("sort")).toBe("high");
  await expect(page.locator(".pf-shop-grid .pf-shop-card")).toHaveCount(2);
  await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toContainText("Raspberry Pi Pico W");
  await page.getByRole("link", { name: "Affordable only", exact: true }).click();
  await expect(page).toHaveURL(/afford=1/);
  await expect(page.getByRole("link", { name: "Affordable only", exact: true })).toHaveAttribute("aria-current", "true");
  const affordableNavigation = page.waitForRequest((next) => next.isNavigationRequest() && new URL(next.url()).pathname === SHOP);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const affordableRequest = await affordableNavigation;
  expect(affordableRequest.method()).toBe("GET");
  const affordableUrl = new URL(affordableRequest.url());
  expect(affordableUrl.searchParams.get("q")).toBe("pico");
  expect(affordableUrl.searchParams.get("tag")).toBe("hardware");
  expect(affordableUrl.searchParams.get("sort")).toBe("high");
  expect(affordableUrl.searchParams.get("afford")).toBe("1");
  await expect(page.getByLabel("Find", { exact: true })).toHaveValue("pico");
  await expect(page.getByRole("combobox", { name: "Sort", exact: true })).toHaveValue("high");
});

test("an item page shows the price box, how the price is worked out, the closed order button", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(SHOP);
  await page.locator(".pf-shop-grid .pf-shop-card").filter({ hasText: "Hardware security key" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Hardware security key" })).toBeVisible({ timeout: 30000 });

  await page.goto(`${SHOP}/framework-12`);
  const price = page.getByRole("region", { name: "Your price" });
  await expect(price).toContainText("Base price1,605 Ore");
  await expect(price.locator(".pf-shop-lines dt").filter({ hasText: /level discount/i })).toHaveCount(1);
  await expect(price).toContainText(/You pay[\d,]+ Ore/);
  await expect(price).not.toContainText("With a Field Requisition this would be");
  await expect(price).toContainText("That is about");

  // The one call to action is a closed button with its reason; there is no way to buy.
  const order = page.getByRole("button", { name: "Order opens later" });
  await expect(order).toHaveAttribute("aria-disabled", "true");
  await expect(order).toHaveAccessibleDescription(/How prices are worked out/);
  await expect(page.getByRole("button", { name: /buy|checkout/i })).toHaveCount(0);
  // The wishlist control is there with ordering closed: one button, with its words, under the order button.
  await expect(page.getByRole("button", { name: /^(Save to|Remove from) wishlist: / })).toHaveCount(1);

  // The Related rail was removed on purpose.
  await expect(page.getByRole("region", { name: "Related" })).toHaveCount(0);

  // The price box sits to the right of the photo at desktop width and stays in view as the page scrolls.
  const photo = await page.locator(".pf-shop-item-photo").boundingBox();
  const box = await price.boundingBox();
  expect(photo && box && box.x > photo.x + photo.width).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 400));
  const after = await price.boundingBox();
  expect(after && after.y >= 0 && after.y < 200).toBe(true);

  // A General item has no level discount and no Requisition.
  await page.goto(`${SHOP}/conference-grant`);
  await expect(page.getByRole("heading", { level: 1, name: /technical conference grant/ })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("region", { name: "Your price" })).toContainText("General itemNo discount");
  await expect(page.getByRole("checkbox", { name: /Use a Field Requisition/ })).toHaveCount(0);
  await expect(page.getByText(/General items are open to everyone/)).toBeVisible();

  // A gated item shows what it needs and still shows the price.
  await page.goto(`${SHOP}/oscilloscope`);
  await expect(page.getByRole("note")).toContainText(/Needs Hardware LV\.8\. \d+ more approved hours in Hardware to unlock it\./, { timeout: 30000 });
  await expect(page.getByRole("region", { name: "Your price" })).toContainText("Base price975 Ore");
  await expect(page.getByText("Photo: Draconichiaro, CC BY-SA 4.0, via")).toBeVisible();

  await page.goto(`${SHOP}/flipper-zero`);
  await expect(page.getByRole("heading", { level: 1, name: "Flipper Zero" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/^Photo: /)).toHaveCount(0);

  const response = await page.goto(`${SHOP}/not-an-item`);
  expect(response?.status()).toBe(404);
});

test("category tabs are not sticky and scroll inside one row on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(SHOP);
  const nav = page.getByRole("navigation", { name: "Filter by tag" });
  await expect(nav).toBeVisible({ timeout: 30000 });
  // Not sticky on purpose: after a long scroll the chips have left the screen with the rest of the page head.
  await page.evaluate(() => window.scrollTo(0, 1500));
  await expect(nav).not.toBeInViewport();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(SHOP);
  await expect(nav).toBeVisible();
  await noSideScroll(page, "chips at 320");
  const tabs = await nav.evaluate((node) => {
    const links = [...node.querySelectorAll("a")];
    const strip = node.querySelector(".ui-tabs-list")!;
    return { count: links.length, rows: new Set(links.map((link) => Math.round(link.getBoundingClientRect().top))).size, scrollable: strip.scrollWidth > strip.clientWidth };
  });
  expect(tabs.count).toBe(6);
  expect(tabs.rows, "category tabs stay on one row at 320").toBe(1);
  expect(tabs.scrollable, "only the tab strip scrolls sideways").toBe(true);
  const general = nav.getByRole("link", { name: "General", exact: true });
  await general.focus();
  await expect(general).toBeInViewport();
  await general.press("Enter");
  await expect(page).toHaveURL(/tag=general/);
  await expect(general).toHaveAttribute("aria-current", "page");
  await noSideScroll(page, "selected tab at 320");
});

// The cards in the first row of a grid, counted by their top offsets.
async function cardsInFirstRow(page: Page) {
  const tops = await page.locator(".pf-shop-grid .pf-shop-card").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top + window.scrollY)));
  return tops.filter((top) => Math.abs(top - tops[0]) <= 2).length;
}

test("the grid shows four cards in a row at 1440, three at 900, two on a phone, all the same height", async ({ page }) => {
  test.setTimeout(180000);
  for (const [width, columns] of [
    [1440, 4],
    [1280, 4],
    [1100, 3],
    [900, 3],
    [700, 3],
    [471, 2],
    [390, 2],
    [320, 2],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(SHOP);
    await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
    expect(await cardsInFirstRow(page), `cards per row at ${width}`).toBe(columns);
    if (width === 390) {
      const first = await page.locator(".pf-shop-card").first().boundingBox();
      expect(first).not.toBeNull();
      expect(first!.y, "products stay in the first phone viewport").toBeLessThan(760);
    }
    // The column keeps the normal maximum width: the grid is never wider than 1080px.
    const gridWidth = await page.locator(".pf-shop-grid").evaluate((node) => node.getBoundingClientRect().width);
    expect(gridWidth, `grid width at ${width}`).toBeLessThanOrEqual(1080);
    const heights = await page.locator(".pf-shop-grid .pf-shop-card").evaluateAll((nodes, count) => nodes.slice(0, count).map((node) => Math.round(node.getBoundingClientRect().height)), columns);
    expect(new Set(heights).size, `card heights at ${width}`).toBe(1);
  }
});

test("enlarged phone text keeps names, track labels and prices readable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  // The saved setting, as a person would have it. Setting the attribute after load races the preferences effect, which resets it.
  await page.addInitScript(() => localStorage.setItem("loadout-reading-size", "200"));
  await page.goto(`${SHOP}?q=framework`);
  await expect(page.locator("html")).toHaveAttribute("data-reading-size", "200");
  await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
  expect(await cardsInFirstRow(page)).toBe(1);
  await noSideScroll(page, "200% Shop text at 320");
  const card = page.locator(".pf-shop-grid .pf-shop-card").first();
  await expect(card.locator(".pf-shop-tags .pf-shop-tag")).toHaveText(["Tools", "Systems", "Compute"]);
  const nameFits = await card.locator("h3").evaluate((node) => node.scrollHeight <= node.clientHeight + 1);
  expect(nameFits).toBe(true);
  await expect(card.locator(".pf-shop-currency")).toBeVisible();
});

test("nothing scrolls sideways from 320 to 1440 on the hub, a category, an empty search and an item", async ({ page }) => {
  test.setTimeout(240000);
  for (const width of [320, 390, 471, 700, 900, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of [SHOP, `${SHOP}?tag=hardware`, `${SHOP}?q=zzzz`, `${SHOP}/framework-12`, `${SHOP}/oscilloscope`]) {
      await page.goto(path);
      await expect(page.getByRole("status").or(page.getByRole("link", { name: "Back to Shop" })).first()).toBeVisible({ timeout: 30000 });
      await noSideScroll(page, `${path} at ${width}`);
    }
  }
  // The rail has no arrows on a phone: it scrolls by touch.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SHOP);
  await expect(page.getByRole("button", { name: "Scroll Recently added right" })).toBeHidden();
});

test("a card shows the photo, kind, name, tags, price, discount, hours and lock", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SHOP}?q=oscilloscope`);
  const card = page.locator(".pf-shop-grid .pf-shop-card").first();
  await expect(card).toContainText("Needs Hardware LV.8", { timeout: 30000 });
  await expect(card.locator(".pf-shop-kind")).toBeVisible();
  await expect(card.locator("h3")).toBeVisible();
  await expect(card.locator(".pf-shop-tags")).toBeVisible();
  await expect(card.locator(".pf-shop-currency")).toBeVisible();
  await expect(card.locator(".pf-shop-currency")).toHaveText("Ore");
  await expect(card.locator(".pf-shop-hours")).toContainText("H of work");
  await page.goto(`${SHOP}?q=framework 12`);
  const frameworkCard = page.locator(".pf-shop-grid .pf-shop-card").first();
  await expect(frameworkCard.locator(".pf-shop-amount")).toHaveText(/^[\d,]+$/, { timeout: 30000 });
  expect(await frameworkCard.locator(".pf-shop-off").count()).toBeLessThanOrEqual(1);
});

test("the item page reflects actual Requisition eligibility and the wishlist keeps the same earned price", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SHOP}/framework-12`);
  const box = page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ });
  await expect(box).toBeVisible({ timeout: 30000 });
  const price = page.getByRole("region", { name: "Your price" });
  const before = parseOre(await price.locator(".pf-shop-total dd").innerText());

  if (await box.isDisabled()) {
    await expect(box).not.toBeChecked();
    await page.goto(`${SHOP}/framework-12?requisition=1`);
    const queriedPrice = page.getByRole("region", { name: "Your price" });
    const queriedBox = page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ });
    await expect(queriedBox).toBeDisabled();
    await expect(queriedBox).not.toBeChecked();
    expect(parseOre(await queriedPrice.locator(".pf-shop-total dd").innerText())).toBe(before);
  } else {
    await box.click();
    await expect(page).toHaveURL(/requisition=1/);
    await expect(box).toBeChecked();
    await expect(price).toContainText(/Field Requisition\s*−10%/);
    expect(parseOre(await price.locator(".pf-shop-total dd").innerText())).toBeLessThan(before);
    await page.reload();
    await expect(page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ })).toBeChecked();
  }
  await expect(page.getByRole("button", { name: "Order opens later" })).toHaveAttribute("aria-disabled", "true");

  // The wishlist uses the same current earned price, regardless of which saved item exists in the fixture.
  await page.goto("/dashboard/orders?tab=wishlist");
  const saved = page.locator(".ol-wishlist .ex-row").first();
  await expect(saved).toBeVisible({ timeout: 30000 });
  const savedAmount = parseOre(await saved.locator(".pf-shop-amount").innerText());
  const itemHref = await saved.locator("h3 a").getAttribute("href");
  expect(itemHref).toMatch(/^\/dashboard\/shop\//);
  await page.goto(itemHref!);
  const detailAmount = parseOre(await page.getByRole("region", { name: "Your price" }).locator(".pf-shop-total dd").innerText());
  expect(detailAmount).toBe(savedAmount);

  // Other items give their one reason in plain words.
  await page.goto(`${SHOP}/oscilloscope`);
  await expect(page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ })).toBeVisible({ timeout: 30000 });
  await page.goto(`${SHOP}/usb-c-dock`);
  await expect(page.getByText("Requisitions need an item of 400 Ore or more.")).toBeVisible({ timeout: 30000 });
  await page.goto(`${SHOP}/framework-16?requisition=1`);
  await expect(page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ })).toBeVisible({ timeout: 30000 });
});

// The wishlist on one catalogue item, with ordering closed: save, remove, Undo, and a removal the undo time commits. It leaves the item
// unsaved, as it found it, because the Orders wishlist shows its development rows only while the builder has no real saves. The
// undo time is six seconds, so this test waits for it twice and takes about 25 seconds.
test("a wishlist save, a removal with Undo, and a removal the undo time commits, all with ordering closed", async ({ page }) => {
  test.setTimeout(120000);
  const name = "Raspberry Pi 5, 8GB";
  const save = `Save to wishlist: ${name}`;
  const remove = `Remove from wishlist: ${name}`;
  const undo = `Undo removing ${name}`;
  const button = (label: string) => page.getByRole("button", { name: label, exact: true }).first();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SHOP}?q=raspberry`);
  await expect(button(save)).toBeVisible({ timeout: 30000 });
  try {
    await button(save).click();
    await expect(button(remove)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("link", { name: /^Saved \d+$/ })).not.toHaveText("Saved 0");

    // Remove shows Removed. with Undo. Undo keeps the item saved, and nothing is sent, so it is still saved after the window.
    await button(remove).click();
    await expect(page.locator('.pf-wish[data-state="removed"]').first()).toContainText("Removed.");
    await button(undo).click();
    await expect(button(remove)).toBeVisible();
    await page.waitForTimeout(6500);
    await page.reload();
    await expect(button(remove)).toBeVisible({ timeout: 30000 });

    // Remove again and let the undo time run out: the removal is sent, and the button says Save again.
    await button(remove).click();
    await expect(button(undo)).toBeVisible();
    // The button shows the target words (aria-disabled) while the removal is sent, so wait until the server has answered.
    await expect(button(save)).toBeVisible({ timeout: 15000 });
    await expect(button(save)).not.toHaveAttribute("aria-disabled", "true", { timeout: 15000 });
    await page.reload();
    await expect(button(save)).toBeVisible({ timeout: 30000 });
  } finally {
    // A failed step must not leave the item saved for the next test.
    await page.goto(`${SHOP}?q=raspberry`);
    await expect(button(save).or(button(remove))).toBeVisible({ timeout: 30000 });
    if ((await button(remove).count()) > 0) {
      await button(remove).click();
      await expect(button(save)).toBeVisible({ timeout: 15000 });
      await expect(button(save)).not.toHaveAttribute("aria-disabled", "true", { timeout: 15000 });
    }
  }
});

const SHOTS = "C:/Users/jerem/AppData/Local/Temp/loadout-shots";
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`requisition screenshots at ${width} in dark`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await page.addInitScript(() => localStorage.setItem("loadout-theme", "dark"));
    for (const [name, path] of [
      ["level", `${SHOP}/framework-12`],
      ["unavailable-query", `${SHOP}/framework-12?requisition=1`],
      ["none", `${SHOP}/oscilloscope`],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("region", { name: "Your price" })).toBeVisible({ timeout: 30000 });
      await page.getByRole("region", { name: "Your price" }).scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector(".pf-shop-buy")?.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${SHOTS}/requisition-${name}-${width}.png` });
    }
  });
}
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  for (const scheme of ["dark", "light"] as const) {
    test(`screenshots of the hub and an item at ${width} in ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
      await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
      await page.goto(SHOP);
      await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
      await page.screenshot({ path: `${SHOTS}/shop-hub-${width}-${scheme}.png` });
      await page.goto(`${SHOP}?tag=hardware`);
      await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
      await page.screenshot({ path: `${SHOTS}/shop-list-${width}-${scheme}.png` });
      await page.goto(`${SHOP}/oscilloscope`);
      await expect(page.getByRole("heading", { level: 1, name: /oscilloscope/i })).toBeVisible({ timeout: 30000 });
      await page.screenshot({ path: `${SHOTS}/shop-item-${width}-${scheme}.png` });
    });
  }
}

test("the strip arrows scroll a rail and are disabled at its ends", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(SHOP);
  const left = page.getByRole("button", { name: "Scroll Recently added left" });
  const right = page.getByRole("button", { name: "Scroll Recently added right" });
  const stripId = await right.getAttribute("aria-controls");
  expect(stripId).toBeTruthy();
  const strip = page.locator(`[id="${stripId}"]`);
  await expect(left).toBeDisabled({ timeout: 30000 });
  await expect(right).toBeEnabled();
  await right.click();
  await expect(left).toBeEnabled();
  // One press moves less than a full view, and the rail holds every new item, so allow plenty of presses.
  for (let step = 0; step < 30; step += 1) {
    if (await right.isDisabled()) break;
    const before = await strip.evaluate((element) => element.scrollLeft);
    await right.click();
    await expect.poll(() => strip.evaluate((element) => element.scrollLeft), { timeout: 5000 }).toBeGreaterThan(before);
  }
  await expect(right).toBeDisabled({ timeout: 10000 });
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  for (const scheme of ["dark", "light"] as const) {
    test(`the hub and an item page have no axe violations at ${width} in ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
      await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
      for (const path of [SHOP, `${SHOP}?tag=hardware`, `${SHOP}/oscilloscope`]) {
        await page.goto(path);
        await expect(page.getByRole("link", { name: "Back to Shop" }).or(page.getByLabel("Find", { exact: true }))).toBeVisible({ timeout: 30000 });
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), path).toEqual([]);
      }
    });
  }
}

// Deterministic edge cases. These tests only navigate and read the page: no storage, no screenshots and no
// persistent state, so each one cleans up when Playwright closes its page.
test("a tag with no matches keeps the category heading and clears back to the full list", async ({ page }) => {
  await page.goto(`${SHOP}?tag=hardware&q=zzzz`);
  const list = page.getByRole("region", { name: "Hardware" });
  await expect(list).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("status")).toHaveText("0 items match.");
  await expect(page.getByText("No items match.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Recently added" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Within reach" })).toHaveCount(0);
  const chips = page.getByRole("navigation", { name: "Filter by tag" }).getByRole("link");
  await expect(chips.nth(4)).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: "Clear the filters" }).click();
  await expect(page).toHaveURL(/\/dashboard\/shop$/);
  await expect(page.locator(".pf-shop-grid .pf-shop-card")).toHaveCount(24);
});

test("an unknown tag or page value is ignored rather than breaking the hub", async ({ page }) => {
  await page.goto(`${SHOP}?tag=not-a-category`);
  await expect(page.getByRole("heading", { level: 2, name: "All items" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("status")).toHaveText("86 items.");
  const chips = page.getByRole("navigation", { name: "Filter by tag" }).getByRole("link");
  await expect(chips.first()).toHaveAttribute("aria-current", "page");

  // A page past the end shows the whole catalog once, with no link to a further page.
  await page.goto(`${SHOP}?page=999`);
  await expect(page.getByRole("status")).toHaveText("86 items.", { timeout: 30000 });
  await expect(page.locator(".pf-shop-grid .pf-shop-card")).toHaveCount(86);
  await expect(page.getByRole("link", { name: "Show more" })).toHaveCount(0);
});

test("a requisition link on an ineligible item is ignored and its choice stays blocked", async ({ page }) => {
  // Under-minimum and General items stay ineligible regardless of a builder's earned progress.
  const cases = [
    { id: "usb-c-dock", reason: "Requisitions need an item of 400 Ore or more." },
    { id: "conference-grant", reason: "General items are open to everyone" },
  ] as const;
  for (const { id, reason } of cases) {
    await page.goto(`${SHOP}/${id}`);
    const regularPrice = page.getByRole("region", { name: "Your price" });
    const before = parseOre(await regularPrice.locator(".pf-shop-total dd").innerText());
    const regularBox = regularPrice.getByRole("checkbox");
    await expect(regularBox).toBeDisabled();
    await expect(regularPrice).toContainText(reason);

    await page.goto(`${SHOP}/${id}?requisition=1`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
    const price = page.getByRole("region", { name: "Your price" });
    expect(parseOre(await price.locator(".pf-shop-total dd").innerText())).toBe(before);
    await expect(price.locator(".pf-shop-lines dt").filter({ hasText: "Field Requisition" })).toHaveCount(0);
    // Every item renders the Field Requisition option; ineligible ones show it disabled with the reason.
    const checkbox = price.getByRole("checkbox");
    await expect(checkbox).toBeDisabled();
    await expect(checkbox).not.toBeChecked();
    await expect(price).toContainText(reason);
  }
});

test("prices keep thousands separators and reflect the current earned discount", async ({ page }) => {
  await page.goto(`${SHOP}/framework-16`);
  const price = page.getByRole("region", { name: "Your price" });
  await expect(price).toContainText("Base price4,230 Ore", { timeout: 30000 });
  await expect(price.locator(".pf-shop-lines dt").filter({ hasText: /level discount/i })).toHaveCount(1);
  const final = parseOre(await price.locator(".pf-shop-total dd").innerText());
  expect(final).toBeLessThanOrEqual(4230);
  await expect(price).toContainText(`That is about ${Number((final / 10).toFixed(1))} approved hours of work.`);
  if (final < 4230) {
    await expect(price.locator(".pf-shop-was")).toContainText("4,230");
    await expect(page.getByRole("checkbox", { name: /^Field Requisition \(\d+\)$/ })).toBeVisible();
  } else {
    await expect(price.locator(".pf-shop-was")).toHaveCount(0);
  }

  // A General item is at full price: no struck-through amount and no discount line.
  await page.goto(`${SHOP}/meta-quest-3`);
  const general = page.getByRole("region", { name: "Your price" });
  await expect(general).toContainText("Base price1,150 Ore", { timeout: 30000 });
  await expect(general).toContainText("General itemNo discount");
  await expect(general).toContainText("You pay1,150 Ore");
  await expect(general).toContainText("That is about 115 approved hours of work.");
  await expect(general.locator(".pf-shop-was")).toHaveCount(0);
});

// Every kind of catalog item at the narrowest phones: a sprite grant, a brand logo, a credited photo, a locked item, an Apple price
// and the full list. No sideways scroll, a mono price on every card, and Limited or Locked only as a Status.
for (const width of [320, 390]) {
  test(`every kind of item card and item page fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${SHOP}?sort=high`);
    await expect(page.locator(".pf-shop-grid .pf-shop-card").first()).toBeVisible({ timeout: 30000 });
    await noSideScroll(page, `hub at ${width}`);
    const amount = await page.locator(".pf-shop-grid .pf-shop-amount").first().evaluate((node) => getComputedStyle(node).fontFamily);
    expect(amount.toLowerCase()).toMatch(/mono|courier|monospace/);
    const flat = await page.locator(".pf-shop-card").first().evaluate((node) => getComputedStyle(node).boxShadow);
    expect(flat).toBe("none");
    for (const id of ["pcb-grant", "apple-developer", "thinkpad-refurb", "mac-grant", "oscilloscope", "laptop-grant"]) {
      await page.goto(`${SHOP}/${id}`);
      await expect(page.getByRole("region", { name: "Your price" })).toBeVisible({ timeout: 30000 });
      await noSideScroll(page, `${id} at ${width}`);
    }
    await page.goto(`${SHOP}/oscilloscope`);
    await expect(page.locator(".pf-shop-states .ui-status")).toHaveText("Locked", { timeout: 30000 });
  });
}
