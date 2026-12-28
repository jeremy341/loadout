import { expect, test, type Page } from "@playwright/test";

// The navigation (eight grouped links, the foot of the rail, an Explore tab row) and the Display settings that replaced the fixed
// accessibility tab on the participant pages. Local development opens without sign-in as the builder test account (see platform.spec.ts).
// Brief: .ulpi/design/platform-shell.md.

async function setup(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
}

async function openProjects(page: Page) {
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
}

// Clicks that must work from the Projects page at 1440. Every step is one interaction; a path of two is the most any fixed address takes.
// Addresses with an id (a project, a shop item, an idea) are reached from their list page and are covered by their own specs.
type Step = { region: "sidebar" | "foot" | "account" | "explore" | "community" | "main"; name: string | RegExp };
const SIDEBAR = (name: string): Step => ({ region: "sidebar", name });
const PATHS: [string, RegExp, Step[]][] = [
  ["Projects", /\/dashboard\/projects$/, [SIDEBAR("Projects")]],
  ["Explore", /\/dashboard\/explore$/, [SIDEBAR("Explore")]],
  ["Ideas", /\/dashboard\/ideas$/, [SIDEBAR("Explore"), { region: "explore", name: "Ideas" }]],
  ["Community", /\/dashboard\/community$/, [SIDEBAR("Community")]],
  ["Community Events", /\/dashboard\/community\/events$/, [SIDEBAR("Community"), { region: "community", name: "Events" }]],
  ["Community's Ideas link", /\/dashboard\/ideas$/, [SIDEBAR("Community"), { region: "main", name: /^Ideas$/ }]],
  ["Community Leaderboard", /\/dashboard\/community\/leaderboard$/, [SIDEBAR("Community"), { region: "community", name: "Leaderboard" }]],
  ["Community News", /\/dashboard\/community\/news$/, [SIDEBAR("Community"), { region: "main", name: "All news" }]],
  ["Shop", /\/dashboard\/shop$/, [SIDEBAR("Shop")]],
  ["Expeditions", /\/dashboard\/shop\/expeditions$/, [SIDEBAR("Expeditions")]],
  ["Orders", /\/dashboard\/orders$/, [SIDEBAR("Orders")]],
  ["Docs", /\/docs\/start$/, [SIDEBAR("Docs")]],
  ["Ledger (Ore link)", /\/dashboard\/ledger$/, [{ region: "foot", name: /Ore/ }]],
  ["Notifications (bell)", /\/dashboard\/notifications$/, [{ region: "foot", name: /^Notifications/ }]],
  ["Profile", /\/dashboard\/profile$/, [{ region: "account", name: "Account" }, { region: "account", name: "Profile" }]],
  ["Referrals", /\/dashboard\/referrals$/, [{ region: "account", name: "Account" }, { region: "account", name: "Referrals" }]],
  ["Settings", /\/dashboard\/settings$/, [{ region: "account", name: "Account" }, { region: "account", name: "Settings" }]],
  ["Orders (account menu)", /\/dashboard\/orders$/, [{ region: "account", name: "Account" }, { region: "account", name: "Orders" }]],
  ["Ledger (account menu)", /\/dashboard\/ledger$/, [{ region: "account", name: "Account" }, { region: "account", name: "Ledger" }]],
  ["New project", /\/dashboard\/projects\/new$/, [{ region: "main", name: /New project/ }]],
];

function target(page: Page, step: Step) {
  switch (step.region) {
    case "sidebar": return page.getByRole("navigation", { name: "Participant" }).getByRole("link", { name: step.name, exact: typeof step.name === "string" });
    case "foot": return page.locator(".pf-side-foot").getByRole("link", { name: step.name });
    case "account": return step.name === "Account"
      ? page.locator(".pf-side-foot").getByRole("button", { name: "Account" })
      : page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: step.name, exact: true });
    case "explore": return page.getByRole("navigation", { name: "Explore sections" }).getByRole("link", { name: step.name, exact: true });
    // The row of Community tabs (This Era, Events, Leaderboard).
    case "community": return page.getByRole("navigation", { name: "Community", exact: true }).getByRole("link", { name: step.name, exact: typeof step.name === "string" });
    case "main": return page.locator("#platform-main").getByRole("link", { name: step.name }).first();
  }
}

for (const [label, url, steps] of PATHS) {
  test(`${label} is within ${steps.length} interaction${steps.length === 1 ? "" : "s"} of Projects`, async ({ page }) => {
    expect(steps.length).toBeLessThanOrEqual(2);
    await setup(page, 1440, 900);
    await openProjects(page);
    for (const step of steps) {
      const control = target(page, step);
      await expect(async () => {
        await control.click();
        if (step.region === "account" && step.name === "Account") await expect(control).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
      }).toPass({ timeout: 15000 });
    }
    await expect(page).toHaveURL(url, { timeout: 30000 });
  });
}

test("the Expeditions legacy address and the project routes that left the sidebar still answer", async ({ page, request }) => {
  const moved = await request.get("/dashboard/expeditions", { maxRedirects: 0 });
  expect(moved.status()).toBe(308);
  for (const path of ["/dashboard/shop/expeditions", "/dashboard/orders", "/dashboard/ideas", "/dashboard/community/ideas", "/dashboard/ledger"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
  }
});

test("Explore has a Builders and Ideas control, and Ideas keeps Explore current in the sidebar", async ({ page }) => {
  await setup(page, 1440, 900);
  await page.goto("/dashboard/explore");
  const tabs = page.getByRole("navigation", { name: "Explore sections" });
  await expect(tabs.getByRole("link")).toHaveText(["Builders", "Ideas"]);
  await expect(tabs.getByRole("link", { name: "Builders" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Ideas" }).click();
  await expect(page).toHaveURL(/\/dashboard\/ideas$/);
  await expect(page.getByRole("navigation", { name: "Explore sections" }).getByRole("link", { name: "Ideas" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Participant" }).getByRole("link", { name: "Explore" })).toHaveAttribute("aria-current", "page");
});

test("the current link has one signal, an ink fill, in the rail and in the bottom bar", async ({ page }) => {
  await setup(page, 1440, 900);
  await openProjects(page);
  const [ink, plate] = await page.locator(".pf-side").evaluate((side) => [getComputedStyle(side).color, getComputedStyle(side).backgroundColor]);
  const nav = page.getByRole("navigation", { name: "Participant" });
  const current = nav.getByRole("link", { name: "Projects" });
  const other = nav.getByRole("link", { name: "Explore" });
  await expect(current).toHaveCSS("background-color", ink);
  await expect(current).toHaveCSS("color", plate);
  await expect(other).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // Hovering the current link must not take its fill away.
  await current.hover();
  await expect(current).toHaveCSS("background-color", ink);
  for (const link of [current, other]) {
    await expect(link).toHaveCSS("text-transform", "none");
    await expect(link).toHaveCSS("letter-spacing", "normal");
    await expect(link).toHaveCSS("min-height", "44px");
    expect(await link.evaluate((element) => getComputedStyle(element, "::before").content)).toBe("none");
  }
  await page.setViewportSize({ width: 390, height: 800 });
  const bar = page.getByRole("navigation", { name: "Main", exact: true });
  await expect(bar.getByRole("link", { name: "Projects" })).toHaveCSS("background-color", ink);
  await expect(bar.getByRole("link", { name: "Explore" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // A page that only the sheet leads to fills More.
  await page.goto("/dashboard/orders");
  await expect(bar.getByRole("button", { name: "More" })).toHaveCSS("background-color", ink, { timeout: 30000 });
});

// ---- Display lives under Settings: the same dialog, the same focus return, no fixed tab, no button in the top bar ----

for (const width of [1440, 700, 390]) {
  test(`at ${width}: the shell has no Display button; Settings opens the dialog and focus returns`, async ({ page }) => {
    await setup(page, width, 900);
    await openProjects(page);
    await expect(page.locator(".a11y-tab, .a11y-shortcut")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Display", exact: true })).toHaveCount(0);
    // The bell is a full 44px target.
    const bell = await page.getByRole("link", { name: /^Notifications/ }).boundingBox();
    expect(bell && bell.width >= 44 && bell.height >= 44).toBe(true);
    await page.goto("/dashboard/settings?tab=display");
    const open = page.getByRole("button", { name: "Open display settings" });
    // The button is server-rendered disabled until the client has mounted the dialog, so a key press before then does nothing.
    await expect(open).toBeEnabled({ timeout: 30000 });
    await open.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Accessibility settings" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Accessibility settings" })).toBeFocused();
    // Tab stays inside the dialog.
    for (let step = 0; step < 10; step += 1) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });
}

test("the settings opened from Display persist across a reload", async ({ page }) => {
  await setup(page, 1440, 900);
  await page.goto("/dashboard/settings?tab=display");
  const display = page.getByRole("button", { name: "Open display settings" });
  await expect(display).toBeVisible({ timeout: 30000 });
  await display.click();
  const dialog = page.getByRole("dialog", { name: "Accessibility settings" });
  await expect(dialog).toBeVisible();
  // Appearance is open first.
  await dialog.getByRole("checkbox", { name: "Larger controls", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Stronger contrast", exact: true }).check();
  await dialog.getByRole("combobox", { name: "Color vision palette" }).selectOption("protanopia");
  await dialog.locator("summary").filter({ hasText: "Reading" }).click();
  await dialog.getByRole("checkbox", { name: "Underline links", exact: true }).check();
  await dialog.getByRole("radio", { name: "125%", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-larger-controls", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Open display settings" })).toBeVisible({ timeout: 30000 });
  await expect(html).toHaveAttribute("data-larger-controls", "true");
  await expect(html).toHaveAttribute("data-strong-contrast", "true");
  await expect(html).toHaveAttribute("data-color-vision", "protanopia");
  await expect(html).toHaveAttribute("data-underline-links", "true");
  await expect(html).toHaveAttribute("data-reading-size", "125");
  // The dialog shows the saved values, and Reset puts them back.
  await page.getByRole("button", { name: "Open display settings" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Reset display settings" }).click();
  await expect(html).toHaveAttribute("data-larger-controls", "false");
  await expect(html).toHaveAttribute("data-reading-size", "100");
});

for (const path of ["/dashboard/projects", "/dashboard/shop", "/dashboard/settings", "/docs/start", "/dashboard/projects/new"]) {
  test(`${path} has no horizontal scroll at 320`, async ({ page }) => {
    await setup(page, 320, 700);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30000 });
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(scroll).toBeLessThanOrEqual(0);
    // The shell keeps its More sheet. The new-project room has no Display button, only its own Close, and it scrolls inside itself.
    await expect(page.getByRole("button", { name: "Display" })).toHaveCount(0);
    if (path !== "/dashboard/projects/new") {
      await expect(page.getByRole("button", { name: "More", exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole("link", { name: "Close" })).toBeVisible();
      expect(await page.locator(".pf-wiz-scroll").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}

test("the wizard has a Close X a keyboard reaches first, no Display button and no gutter for an edge tab", async ({ page }) => {
  await setup(page, 390, 800);
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".a11y-tab, .a11y-shortcut")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Display" })).toHaveCount(0);
  const column = await page.locator(".pf-focus-card").boundingBox();
  expect(column && Math.round(column.width)).toBe(390);
  const close = page.getByRole("link", { name: "Close" });
  const box = await close.boundingBox();
  expect(box && box.width >= 44 && box.height >= 44).toBe(true);
  // The skip link, then the X. Nothing is typed yet, so Enter leaves at once.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
});
