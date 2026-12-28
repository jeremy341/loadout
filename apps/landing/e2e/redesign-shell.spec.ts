import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { join } from "node:path";
import { SHOTS } from "./shots";

// The shell: the grouped rail with Ore, the bell, the account menu and the theme at its foot (900px and up), the slim top bar, the bottom
// bar of five and the More sheet (under 900px), the one modal (the Projects filter) and the old addresses. Local development
// opens without sign-in as the builder test account (see platform.spec.ts).
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = [320, 390, 471, 700, 900, 1440] as const;

async function setup(page: Page, width: number, height: number, scheme: "dark" | "light" = "dark") {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
}

async function openProjects(page: Page) {
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
}

async function openMore(page: Page) {
  const more = page.getByRole("button", { name: "More", exact: true });
  await expect(async () => {
    await more.click();
    await expect(page.getByRole("complementary", { name: "Site" })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
}

// The Edit profile modal is the vehicle for the one-modal checks (the New project dialog became a page in phase 2).
async function openModal(page: Page) {
  await page.goto("/dashboard/profile");
  const trigger = page.getByRole("button", { name: "Edit profile" });
  const dialog = page.getByRole("dialog", { name: "Edit profile" });
  await expect(trigger).toBeVisible({ timeout: 30000 });
  await expect(async () => {
    await trigger.click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  return { trigger, dialog };
}

test("at 1440 the rail holds three groups of links, and Account, the bell, Ore and the theme at its foot, with no top bar", async ({ page }) => {
  await setup(page, 1440, 900);
  await openProjects(page);
  const side = page.getByRole("complementary", { name: "Site" });
  await expect(side).toBeVisible();
  const nav = side.getByRole("navigation", { name: "Participant" });
  await expect(nav.getByRole("list", { name: "Build" }).getByRole("link")).toHaveText(["Projects", "Expeditions", "Docs"]);
  await expect(nav.getByRole("list", { name: "Crew" }).getByRole("link")).toHaveText(["Explore", "Community"]);
  await expect(nav.getByRole("list", { name: "Kit" }).getByRole("link")).toHaveText(["Shop", "Orders", "Custom Orders"]);
  // Eight links, each with one decorative sprite.
  await expect(nav.getByRole("link")).toHaveCount(8);
  await expect(nav.locator('a img[alt=""]')).toHaveCount(8);
  for (const gone of ["Overview", "Ideas", "Profile", "Ledger", "Settings", "Referrals"]) await expect(nav.getByRole("link", { name: gone, exact: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
  await expect(side.getByRole("switch", { name: "Light mode" })).toBeVisible();
  await expect(side.locator("a.pf-ore")).toHaveAttribute("href", "/dashboard/ledger");
  await expect(side.getByRole("link", { name: /^Notifications/ })).toHaveAttribute("href", "/dashboard/notifications");
  await expect(side.getByRole("button", { name: "Account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Display" })).toHaveCount(0);
  // The phone bars are not here.
  await expect(page.locator(".pf-strip")).toBeHidden();
  await expect(page.locator(".pf-tabbar")).toBeHidden();
  // A flush rail, 232px wide, as tall as the window, and nothing reserved beside it.
  const box = await side.boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 232, height: 900 });
  await expect(page.locator(".a11y-tab, .a11y-shortcut")).toHaveCount(0);
  const mainBox = await page.locator("#platform-main").boundingBox();
  expect(mainBox && mainBox.x >= 232 && mainBox.y === 0).toBe(true);
  await expect(page.locator(".ui-page-header-row").first()).toHaveCSS("padding-right", "0px");
  await page.screenshot({ path: join(SHOTS, "shell-fu-1440-dark.png") });
});

for (const size of ["100", "150", "200"]) {
  test(`the foot of the rail holds the Ore line, then the account, the bell and the theme on one line, reading size ${size}`, async ({ page }) => {
    await setup(page, 1280, 800);
    await page.addInitScript((value) => localStorage.setItem("loadout-reading-size", value), size);
    await openProjects(page);
    await page.evaluate(() => document.fonts.ready);
    const foot = page.locator(".pf-side-foot");
    const box = async (locator: Locator) => (await locator.boundingBox())!;
    const [account, ore, bell, theme] = await Promise.all([
      box(foot.getByRole("button", { name: "Account" })),
      box(foot.locator("a.pf-ore")),
      box(foot.getByRole("link", { name: /^Notifications/ })),
      box(foot.getByRole("switch", { name: "Light mode" })),
    ]);
    const middle = (item: typeof bell) => item.y + item.height / 2;
    for (const item of [bell, theme]) {
      expect(item.width).toBe(44);
      expect(item.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(middle(item) - middle(account))).toBeLessThanOrEqual(1);
    }
    expect(account.width).toBeGreaterThanOrEqual(44);
    expect(ore.width).toBeGreaterThanOrEqual(44);
    expect(ore.height).toBeGreaterThanOrEqual(44);
    // The Ore line stands above the account row and lies over none of it.
    expect(ore.y + ore.height).toBeLessThanOrEqual(account.y + 0.5);
    expect(account.y + account.height).toBeLessThanOrEqual(800);
    expect(account.x + account.width).toBeLessThanOrEqual(bell.x + 0.5);
    expect(await foot.locator(".pf-ore-value").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    // The plate has the same edges as the links.
    const link = await box(page.getByRole("navigation", { name: "Participant" }).getByRole("link", { name: "Projects" }));
    expect(Math.abs(account.x - link.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(theme.x + theme.width - link.x - link.width)).toBeLessThanOrEqual(1);
  });
}

for (const [width, height] of [[1440, 900], [1280, 640]] as const) {
  test(`the account menu opens beside the rail inside the window at ${width}x${height} and Escape returns focus to its button`, async ({ page }) => {
    await setup(page, width, height);
    await openProjects(page);
    const button = page.getByRole("button", { name: "Account" });
    await expect(async () => {
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass({ timeout: 15000 });
    const panel = page.getByRole("navigation", { name: "Account" });
    await expect(panel.getByRole("link")).toHaveText(["Profile", "Ledger", "Notifications", "Orders", "Referrals", "Settings"]);
    await expect(panel.getByRole("button", { name: "Sign out" })).toBeInViewport({ ratio: 1 });
    const panelBox = await panel.boundingBox();
    expect(panelBox && panelBox.y >= 0 && panelBox.y + panelBox.height <= height).toBe(true);
    expect(panelBox && panelBox.x >= 232 && panelBox.x + panelBox.width <= width).toBe(true);
    await page.screenshot({ path: join(SHOTS, `shell-fu-account-open-${width}-dark.png`) });
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
  });
}

test("at 390 the top bar holds the wordmark, Ore and the bell, the bottom bar holds five places, and the sheet is closed", async ({ page }) => {
  await setup(page, 390, 800);
  await openProjects(page);
  const strip = page.locator(".pf-strip");
  await expect(strip.getByRole("link", { name: "LOADOUT" })).toBeVisible();
  await expect(strip.locator("a.pf-ore")).toBeVisible();
  await expect(strip.getByRole("link", { name: /^Notifications/ })).toBeVisible();
  await expect(strip.getByRole("button")).toHaveCount(0);
  const bar = page.getByRole("navigation", { name: "Main", exact: true });
  await expect(bar.locator(".pf-tabbar-item")).toHaveText(["Projects", "Explore", "Shop", "Community", "More"]);
  await expect(bar.locator('[aria-current="page"]')).toHaveText(["Projects"]);
  const barBox = await bar.boundingBox();
  expect(barBox && barBox.x === 0 && barBox.width === 390 && Math.round(barBox.y + barBox.height) === 800).toBe(true);
  await expect(page.getByRole("complementary", { name: "Site" })).toBeHidden();
  await expect(page.getByRole("button", { name: "More", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.screenshot({ path: join(SHOTS, "shell-fu-390-closed-dark.png") });
});

test("the bottom bar never covers the end of the page or hides the control in focus", async ({ page }) => {
  await setup(page, 390, 700);
  await page.goto("/dashboard/shop");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
  const top = (await page.locator(".pf-tabbar").boundingBox())!.y;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const end = await page.locator("#platform-main").evaluate((main) => main.lastElementChild!.getBoundingClientRect().bottom);
  expect(end).toBeLessThanOrEqual(top);
  await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById("platform-main")!.focus({ preventScroll: true }); });
  for (let step = 0; step < 15; step += 1) {
    await page.keyboard.press("Tab");
    const bottom = await page.evaluate(() => {
      const element = document.activeElement;
      return element?.closest("#platform-main") ? element.getBoundingClientRect() : null;
    });
    // The browser leaves a half-visible control where it is, so the rule is WCAG 2.4.11: enough of it stays above the bar to see.
    if (bottom) expect(bottom.top).toBeLessThanOrEqual(top - 24);
  }
});

for (const [width, height] of [[1440, 900], [390, 800]] as const) {
  test(`the skip link is the first Tab stop at ${width} and moves focus to the main region`, async ({ page }) => {
    await setup(page, width, height);
    await openProjects(page);
    const skip = page.getByRole("link", { name: "Skip to content" });
    // The skip link comes first in the DOM and in the Tab order, and there is no fixed accessibility tab to precede it.
    const order = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")).filter((element) => element.tabIndex >= 0);
      const skipLink = document.querySelector<HTMLElement>(".pf-skip");
      return { skipIndex: skipLink ? all.indexOf(skipLink) : -1, tabs: document.querySelectorAll(".a11y-tab").length };
    });
    expect(order.skipIndex).toBe(0);
    expect(order.tabs).toBe(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#platform-main$/);
  });
}

for (const readingSize of ["100", "200"]) {
  test(`at 320, reading size ${readingSize}, everything in the two bars fits without overlapping`, async ({ page }) => {
    await setup(page, 320, 700);
    await page.addInitScript((size) => localStorage.setItem("loadout-reading-size", size), readingSize);
    await openProjects(page);
    await page.evaluate(() => document.fonts.ready);
    const strip = page.locator(".pf-strip");
    const rows = [
      [strip.locator(".pf-brand"), strip.locator("a.pf-ore"), strip.getByRole("link", { name: /^Notifications/ })],
      await page.locator(".pf-tabbar-item").all(),
    ];
    for (const row of rows) {
      let edge = 0;
      for (const item of row) {
        const box = (await item.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(edge - 0.5);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(await item.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        edge = box.x + box.width;
      }
      expect(edge).toBeLessThanOrEqual(320);
    }
  });
}

test("the More sheet opens, keeps Tab inside, closes on Escape and gives focus back to More", async ({ page }) => {
  await setup(page, 390, 800);
  await openProjects(page);
  const more = page.getByRole("button", { name: "More", exact: true });
  await openMore(page);
  const side = page.getByRole("complementary", { name: "Site" });
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(side.getByRole("button", { name: "Close" })).toBeFocused();
  for (const behind of ["#platform-main", ".pf-strip", ".pf-tabbar"]) await expect(page.locator(behind)).toHaveAttribute("inert", "");
  // What the bottom bar does not have, then the account links, sign out and the theme.
  await expect(side.getByRole("navigation", { name: "Participant" }).getByRole("link")).toHaveText(["Expeditions", "Docs", "Orders", "Custom Orders"]);
  await expect(side.getByRole("navigation", { name: "Account" }).getByRole("link")).toHaveText(["Profile", "Ledger", "Notifications", "Referrals", "Settings"]);
  await expect(side.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(side.getByRole("switch", { name: "Light mode" })).toBeVisible();
  await expect(side.getByRole("button", { name: "Display" })).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, "shell-fu-390-drawer-dark.png") });
  // Tab never leaves the sheet, in either direction.
  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press("Tab");
    expect(await side.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await side.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();
  await expect(more).toBeFocused();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  for (const behind of ["#platform-main", ".pf-strip", ".pf-tabbar"]) await expect(page.locator(behind)).not.toHaveAttribute("inert", "");
});

test("the More sheet closes on Close, on a press on the scrim and when a section is chosen", async ({ page }) => {
  await setup(page, 390, 800);
  await openProjects(page);
  const side = page.getByRole("complementary", { name: "Site" });
  await openMore(page);
  await side.getByRole("button", { name: "Close" }).click();
  await expect(side).toBeHidden();
  await openMore(page);
  await page.mouse.click(195, 20);
  await expect(side).toBeHidden();
  await openMore(page);
  await side.getByRole("navigation", { name: "Participant" }).getByRole("link", { name: "Expeditions" }).click();
  await expect(page).toHaveURL(/\/dashboard\/shop\/expeditions$/);
  await expect(side).toBeHidden();
});

for (const width of WIDTHS) {
  test(`no horizontal scroll at ${width}px, More sheet closed and open`, async ({ page }) => {
    await setup(page, width, 800);
    await openProjects(page);
    const overflow = () =>
      page.evaluate(() => {
        const extra = (selector: string) => {
          const element = document.querySelector<HTMLElement>(selector);
          return element ? element.scrollWidth - element.clientWidth : 0;
        };
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          body: document.body.scrollWidth - document.documentElement.clientWidth,
          strip: extra(".pf-strip"),
          side: extra(".pf-side"),
          main: extra("#platform-main"),
        };
      });
    const closed = await overflow();
    expect(closed).toEqual({ page: 0, body: 0, strip: 0, side: 0, main: 0 });
    if (width < 900) {
      await openMore(page);
      const open = await overflow();
      expect(open.page).toBeLessThanOrEqual(0);
      expect(open.side).toBeLessThanOrEqual(0);
    }
    await page.screenshot({ path: join(SHOTS, `redesign-p1-width-${width}-dark.png`) });
  });
}

for (const scheme of ["dark", "light"] as const) {
  test(`axe finds no WCAG 2.2 AA violation on the sidebar at 1440, ${scheme}`, async ({ page }) => {
    await setup(page, 1440, 900, scheme);
    await openProjects(page);
    await page.evaluate(() => document.fonts.ready);
    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    if (scheme === "light") await page.screenshot({ path: join(SHOTS, "shell-fu-1440-light.png") });
  });

  test(`axe finds no WCAG 2.2 AA violation on Projects and the open account menu at 1440, ${scheme}`, async ({ page }) => {
    await setup(page, 1440, 900, scheme);
    await page.goto("/dashboard/projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    let result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    const button = page.getByRole("button", { name: "Account" });
    await expect(async () => {
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass({ timeout: 15000 });
    result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    if (scheme === "light") await page.screenshot({ path: join(SHOTS, "shell-fu-account-open-1440-light.png") });
  });

  test(`axe finds no WCAG 2.2 AA violation on the bars and the open More sheet at 390, ${scheme}`, async ({ page }) => {
    await setup(page, 390, 800, scheme);
    await openProjects(page);
    let result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    await openMore(page);
    result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    if (scheme === "light") await page.screenshot({ path: join(SHOTS, "shell-fu-390-drawer-light.png") });
  });
}

test("Escape closes the one modal and focus goes back to the button that opened it", async ({ page }) => {
  await setup(page, 1440, 900);
  const { trigger, dialog } = await openModal(page);
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.screenshot({ path: join(SHOTS, "redesign-p1-modal-1440-dark.png") });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});



test("Projects is the Stasis project grid, with nothing from the home page on it", async ({ page }) => {
  await setup(page, 1440, 900);
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
  await expect(page.getByTestId("overview-ore")).toHaveCount(0);
  await expect(page.getByText("Next up")).toHaveCount(0);
  await expect(page.locator(".pf-track-list")).toHaveCount(0);
  await expect(page.getByTestId("new-project")).toBeVisible();
  await page.screenshot({ path: join(SHOTS, "shell-fu-projects-1440-dark.png"), fullPage: true });
});

test("old Expedition addresses answer a permanent redirect", async ({ request }) => {
  const expeditions = await request.get("/dashboard/expeditions?track=tools&status=locked", { maxRedirects: 0 });
  expect(expeditions.status()).toBe(308);
  expect(expeditions.headers()["location"]).toBe("/dashboard/shop/expeditions?track=tools&status=locked");
  const mission = await request.get("/dashboard/expeditions/bare-metal", { maxRedirects: 0 });
  expect(mission.status()).toBe(308);
  expect(mission.headers()["location"]).toBe("/dashboard/shop/expeditions/bare-metal");
});

test("Expeditions and Orders are sidebar links of their own, and each is the current link on its page", async ({ page }) => {
  await setup(page, 1440, 900);
  await page.goto("/dashboard/shop");
  const nav = page.getByRole("navigation", { name: "Participant" });
  await expect(nav.getByRole("link", { name: "Shop", exact: true })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Expeditions", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/shop\/expeditions$/);
  await expect(page.getByRole("heading", { level: 1, name: "Expeditions" })).toBeAttached({ timeout: 30000 });
  await expect(nav.getByRole("link", { name: "Expeditions", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Shop", exact: true })).not.toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/orders$/);
  await expect(nav.getByRole("link", { name: "Orders", exact: true })).toHaveAttribute("aria-current", "page");
});

// Work screens are static (P0a). The koi are an opt-in display preference, off by default, and "Hide ASCII drawings" always wins.
const WORK_SCREENS = ["/dashboard/projects", "/dashboard/settings", "/dashboard/shop", "/dashboard/projects/new"] as const;

async function koiState(page: Page, path: string) {
  const engineRequests: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/vendor/ascii-koi/")) engineRequests.push(request.url()); });
  await page.goto(path);
  await expect(page.locator("#platform-main")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("html")).toHaveAttribute("data-display-theme", /^(dark|light)$/);
  return engineRequests;
}

for (const path of WORK_SCREENS) {
  test(`${path} mounts no koi canvas and requests no koi engine by default`, async ({ page }) => {
    await setup(page, 1440, 900);
    const engineRequests = await koiState(page, path);
    await expect(page.locator("html")).toHaveAttribute("data-ambient-koi", "false");
    await expect(page.locator(".pf-koi")).toHaveCount(0);
    await expect(page.locator(".pf-koi canvas")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(engineRequests).toEqual([]);
  });

  test(`${path} mounts the koi pond when Ambient koi is on, and Hide ASCII drawings turns it off again`, async ({ page }) => {
    await setup(page, 1440, 900);
    await page.addInitScript(() => localStorage.setItem("loadout-ambient-koi", "true"));
    const engineRequests = await koiState(page, path);
    await expect(page.locator("html")).toHaveAttribute("data-ambient-koi", "true");
    await expect(page.locator(".pf-koi[aria-hidden='true'] canvas")).toHaveCount(1);
    await expect.poll(() => engineRequests.length).toBeGreaterThan(0);
    await page.evaluate(() => localStorage.setItem("loadout-hide-ascii", "true"));
    await page.reload();
    await expect(page.locator("#platform-main")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("html")).toHaveAttribute("data-ambient-koi", "false");
    await expect(page.locator(".pf-koi")).toHaveCount(0);
  });
}

test("Ambient koi is under Effects in the display settings, off by default, and turning it on mounts the pond", async ({ page }) => {
  await setup(page, 1440, 900);
  await koiState(page, "/dashboard/settings?tab=display");
  await page.getByRole("button", { name: "Open display settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Accessibility settings" });
  await expect(dialog).toBeVisible();
  const group = dialog.locator(".a11y-settings-group").nth(2);
  if (await group.getAttribute("open") === null) await group.locator("summary").click();
  const koi = group.getByRole("checkbox", { name: "Ambient koi", exact: true });
  await expect(koi).not.toBeChecked();
  await expect(page.locator(".pf-koi")).toHaveCount(0);
  await koi.check();
  await expect(page.locator("html")).toHaveAttribute("data-ambient-koi", "true");
  await expect(page.locator(".pf-koi canvas")).toHaveCount(1);
  await group.getByRole("checkbox", { name: "Hide ASCII drawings", exact: true }).check();
  await expect(page.locator("html")).toHaveAttribute("data-ambient-koi", "false");
  await expect(page.locator(".pf-koi")).toHaveCount(0);
});

// Workbench P0d, type roles (brief .ulpi/design/platform-shell.md): the UI face for navigation, buttons, forms and body;
// the data face for figures; the pixel and dot faces off everyday text; sentence case instead of letter-spaced capitals.
async function fontOf(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((element) => {
    const style = getComputedStyle(element);
    return { family: style.fontFamily, transform: style.textTransform, spacing: style.letterSpacing, size: Number.parseFloat(style.fontSize) };
  });
}

test("headings, buttons and tabs use the pixel face, reading text and figures use the data face, and nothing is letter-spaced capitals", async ({ page }) => {
  await setup(page, 1440, 900);
  await openProjects(page);
  await page.evaluate(() => document.fonts.ready);
  const faceOf = (variable: string) => page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.className = "pf";
    probe.style.fontFamily = `var(${name})`;
    document.body.append(probe);
    const family = getComputedStyle(probe).fontFamily;
    probe.remove();
    return family;
  }, variable);
  const PIXEL = await faceOf("--pf-font-display");
  const READING = await faceOf("--pf-font-ui");
  expect(PIXEL).not.toBe(READING);
  // Reading text is the data face; headings, buttons, tab and sidebar links are the pixel face.
  expect((await fontOf(page, ".pf")).family).toBe(READING);
  for (const selector of [".pf-tabs a", ".pf-btn", "h1", ".pf-side a"]) {
    const font = await fontOf(page, selector);
    expect(font.family, selector).toBe(PIXEL);
    expect(font.transform, selector).toBe("none");
    expect(["normal", "0px"], selector).toContain(font.spacing);
  }
  expect((await fontOf(page, ".pf-btn")).size).toBeGreaterThanOrEqual(16);
  // The wordmark keeps the logo face.
  expect((await fontOf(page, ".pf .lg-text")).family).not.toBe(PIXEL);
  // Ore and hour figures are data: not the UI face.
  await page.goto("/dashboard/ledger");
  await expect(page.getByRole("heading", { level: 1, name: "Ledger" })).toBeVisible({ timeout: 30000 });
  const figure = await fontOf(page, ".pf-ledger-hero");
  expect(figure.family).not.toBe(PIXEL);
  // No platform text is below the 12px floor.
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main *")]
    .filter((element) => element.childNodes.length > 0 && [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()))
    .filter((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 12)
    .map((element) => element.className || element.tagName));
  expect(small).toEqual([]);
});

test("the optional Phantom Sans preference still replaces the platform faces", async ({ page }) => {
  await setup(page, 1440, 900);
  await page.addInitScript(() => localStorage.setItem("loadout-phantom-sans", "true"));
  await openProjects(page);
  await expect(page.locator("html")).toHaveAttribute("data-phantom-sans", "true");
  for (const selector of [".pf", ".pf-tabs a", ".pf-btn"]) expect((await fontOf(page, selector)).family, selector).toMatch(/Phantom Sans/);
});

for (const path of ["/dashboard/projects", "/dashboard/shop", "/dashboard/settings"]) {
  test(`${path} wraps long labels at 320px and 200% reading size without sideways scroll`, async ({ page }) => {
    await setup(page, 320, 700);
    await page.addInitScript(() => localStorage.setItem("loadout-reading-size", "200"));
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-reading-size", "200");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
