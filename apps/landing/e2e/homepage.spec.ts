import { devices, expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The homepage after the Dec 2026 redesign (.ulpi/design/homepage-redesign.md): six sections on the dashboard's paper, a short
// FAQ, a footer note, and no scroll effects. Docs, nav, theme and docs-tab behaviour are unchanged and keep their tests.

// These specs read the public docs. Local development is signed in, which shows the docs in the platform, so ask for the public layout.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "loadout_preview_role", value: "visitor", url: baseURL ?? "http://localhost:3001" }]);
});

const rsvpUrl = "https://rsvp.soon.it/loadout";

test("the homepage has six sections in order and working section anchors", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/LOADOUT: Build your own loadout\./);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const ids = await page.locator("main > section").evaluateAll((sections) => sections.map((section) => section.id || section.className));
  expect(ids).toEqual(["zhero", "tracks", "process", "loop", "shop", "faq"]);
  for (const id of ["toolbelt", "progression", "eras", "hack-club", "research"]) await expect(page.locator(`#${id}`)).toHaveCount(0);
  const anchors = await page.locator('a[href^="#"]').evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  for (const anchor of new Set(anchors)) {
    expect(anchor).not.toBe("#");
    await expect(page.locator(anchor!)).toHaveCount(1);
  }
});

test("the hero is one line, its blue accent and two actions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Build your own loadout. Ship projects, earn the gear.");
  const hero = page.locator(".zhero");
  for (const removed of [".zhero-eyebrow", ".zhero-support", ".zhero-status", ".zhero-logo"]) await expect(hero.locator(removed), removed).toHaveCount(0);
  await expect(hero.locator(".zhero-actions .btn")).toHaveCount(2);
  await expect(hero.getByRole("link", { name: "READ THE DOCS" })).toHaveAttribute("href", "/docs/start");
  await expect(hero.locator(".zorbit-list img")).toHaveCount(6);
  await expect(hero.locator(".zhero-accent")).toHaveText("Ship projects, earn the gear.");
  await expect(hero).not.toContainText(/Not open yet|draft/i);
});

test("the headline resolves from glitch glyphs, keeps its full text for screen readers and settles", async ({ page }) => {
  await page.goto("/");
  const title = page.locator(".zhero-title");
  await expect(title).toHaveAttribute("aria-label", "Build your own loadout. Ship projects, earn the gear.");
  await expect(title.locator("[data-line]")).toHaveCount(2);
  await expect(title.locator(".zs-c[data-g]")).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(".zhero-term")).toContainText("40 approved hours earn 400 Ore");
});

test("with reduced motion the headline and the terminal line show their final text at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".zhero-title .zs-c[data-g]")).toHaveCount(0);
  await expect(page.locator(".zhero-term [aria-hidden]")).toHaveText("$ example: 40 h → 400 Ore → Raspberry Pi 5");
});

test("the removed scroll effects stay off, while the grain and footer pieces stay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  for (const selector of [".asc", ".mine-pass", ".reveal", ".frame-corner", ".mg-corner", ".stp.s1", ".pb-track"]) {
    await expect(page.locator(`.home ${selector}`), selector).toHaveCount(0);
  }
  await expect(page.locator(".mole-layer")).toHaveCount(1);
  await expect(page.locator(".home > canvas.grain")).toHaveCount(1);
  for (const selector of [".ft-sheet", ".ft-mark", ".stp.s2"]) await expect(page.locator(`footer.ft ${selector}`), selector).toHaveCount(1);
});

test("the tracks, the flow chart and the levels say the core idea", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#tracks .ztrack h3")).toHaveText(["Tools", "Systems", "Compute", "Hardware"]);
  await expect(page.locator("#tracks")).toContainText("One track per project.");
  await expect(page.locator("#process .fl > .fn .cn")).toHaveText(["Pick something to build", "Ship it", "Spend your Ore"]);
  await expect(page.locator("#process .fc")).toHaveCount(4);
  await expect(page.locator("#process .we-calc")).toHaveAttribute("aria-label", /40 approved hours .* 400 Ore/);
  const loop = page.locator("#loop");
  await expect(loop).not.toContainText("40%");
  await expect(loop.locator(".zlv-card .zlv-lv")).toHaveText(["LV.5", "LV.8", "LV.11", "LV.15", "LV.18", "LV.20"]);
  await expect(loop.locator(".zlv-card .zlv-hrs")).toHaveText(["23 h", "58 h", "104 h", "178 h", "236 h", "275 h"]);
  await expect(loop.locator(".zlv-card .zlv-off b")).toHaveText(["1.9%", "4.8%", "8.7%", "15%", "17.9%", "20%"]);
  await expect(loop.locator(".zlv-card .zlv-stub")).toHaveText(Array(6).fill("Earn a ticket"));
  await expect(loop.locator("#requisitions")).toContainText("30%");
  await expect(loop.locator("#requisitions .zlv-key li")).toHaveText(["20% from your level", "+10% from one ticket"]);
  await expect(loop.locator(".zlv-note")).toContainText("Field Requisition");
  await expect(loop.locator(".zlv-note")).toContainText("400 Ore or more");
  await expect(loop.locator(".zlead")).toContainText("These numbers are a draft.");
  await expect(loop.locator(".zlv-note")).toContainText("Ordering isn't open yet.");
  await expect(loop.locator("a[href=\"/docs/pricing\"]")).toHaveCount(1);
  // The "Coming later" note was removed on 20 Dec 2026, so the section no longer links the Toolbelt, Eras or Research pages.
  for (const slug of ["toolbelt", "eras", "research"]) await expect(loop.locator(`a[href="/docs/${slug}"]`)).toHaveCount(0);
});

test("the process chart shows two outcomes of review, then spending", async ({ page }) => {
  await page.goto("/");
  const outcomes = page.locator("#process .br2");
  await expect(outcomes).toHaveCount(1);
  await expect(outcomes.locator(".cn")).toHaveText(["Ore to spend", "Level up"]);
  await expect(page.locator("#process")).not.toContainText("Digital Loadout");
  // The way back to step 1 is a line beside the chart that reaches from the first card to the last.
  const back = (await page.locator("#process .floop").boundingBox())!;
  const first = (await page.locator("#process .fl > .fn").first().boundingBox())!;
  const last = (await page.locator("#process .fl > .fn").last().boundingBox())!;
  await expect(page.locator("#process .floop")).toContainText("Then build again");
  await expect(page.locator("#process .fl > .fn").last()).toContainText("Physical Loadout");
  expect(back.y).toBeGreaterThan(first.y);
  expect(back.y).toBeLessThan(first.y + first.height);
  expect(back.y + back.height).toBeGreaterThan(last.y);
  expect(back.y + back.height).toBeLessThan(last.y + last.height);
});

test("depth markers sit between the sections, count downward and light under the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator("main > .pit + .zsec")).toHaveCount(5);
  expect((await page.locator("main > .pit b").allTextContents())).toEqual(["−000 M", "−100 M", "−200 M", "−300 M", "−400 M"]);
  const numeral = page.locator(".pit b").nth(1);
  await numeral.scrollIntoViewIfNeeded();
  const box = await numeral.boundingBox();
  await expect.poll(async () => {
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + Math.random());
    return numeral.evaluate((element) => element.style.getPropertyValue("--mx"));
  }).not.toBe("");
});

test("deeper depth markers light more strongly, in the order of their numerals", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  // DepthGlow sets the factor after hydration, so wait for it before reading the markers.
  await expect.poll(() => page.locator(".pit").first().evaluate((el) => (el as HTMLElement).style.getPropertyValue("--depth-light"))).not.toBe("");
  const markers = await page.locator(".pit").evaluateAll((pits) =>
    pits.map((pit) => ({
      depth: Number((pit.querySelector("b")!.textContent ?? "").replace(/\D/g, "")),
      light: Number((pit as HTMLElement).style.getPropertyValue("--depth-light")),
    })),
  );
  expect(markers.length).toBeGreaterThan(1);
  const byDepth = [...markers].sort((a, b) => a.depth - b.depth);
  for (let i = 1; i < byDepth.length; i++) expect(byDepth[i].light).toBeGreaterThanOrEqual(byDepth[i - 1].light);
  expect(Math.min(...markers.map((marker) => marker.light))).toBeGreaterThanOrEqual(0.4);
  expect(Math.max(...markers.map((marker) => marker.light))).toBeCloseTo(1, 5);
});

test("touch screens get no depth glow under the pointer", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ ...devices["iPhone 13"], baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await page.mouse.move(200, 400);
  await page.mouse.move(210, 420);
  await page.waitForTimeout(200);
  expect(await page.locator(".pit").first().evaluate((el) => (el as HTMLElement).style.getPropertyValue("--mx"))).toBe("");
  await context.close();
});

test("on phones the depth numerals stay on one line and the labels fit their strips", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const pits = page.locator(".pit");
  const count = await pits.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const fit = await pits.nth(i).evaluate((el) => {
      const numeral = el.querySelector<HTMLElement>(":scope > b")!;
      const label = el.querySelector<HTMLElement>(":scope > span")!;
      const style = getComputedStyle(label);
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const strip = el.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      return {
        numeralLines: Math.round(numeral.getBoundingClientRect().height / parseFloat(getComputedStyle(numeral).lineHeight)),
        labelLines: Math.round((box.height - padding) / parseFloat(style.lineHeight)),
        inside: box.top >= strip.top && box.bottom <= strip.bottom && box.left >= strip.left && box.right <= strip.right,
      };
    });
    expect(fit.numeralLines, `depth marker ${i + 1} numeral lines`).toBe(1);
    expect(fit.labelLines, `depth marker ${i + 1} label lines`).toBeLessThanOrEqual(2);
    expect(fit.inside, `depth marker ${i + 1} label stays inside its strip`).toBe(true);
  }
});

test("the footer wordmark is decorative and never takes pointer input", async ({ page }) => {
  await page.goto("/");
  const mark = page.locator("footer.ft .ft-mark");
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveAttribute("aria-hidden", "true");
  await expect(mark).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".ft-sheet")).toContainText("Revier edition");
  await expect(page.locator(".ft-sheet")).toContainText("In development");
});

test("the later systems the homepage links to have Docs pages", async ({ request }) => {
  for (const slug of ["toolbelt", "eras", "research", "faq", "pricing", "about"]) {
    expect((await request.get(`/docs/${slug}`)).status(), slug).toBe(200);
  }
});

test("prizes show Ore and approximate hours, and the provisional note is said once", async ({ page }) => {
  await page.goto("/");
  const prizes = page.locator("#shop .zprizes:not([aria-hidden]) .zprize");
  await expect(prizes).toHaveCount(6);
  await expect(prizes.nth(2).locator(".zprize-price")).toHaveText(/400 Ore\s+about 40 h/);
  await expect(page.locator("#shop")).toContainText("working numbers until the shop opens");
  expect(((await page.locator(".home").textContent()) ?? "").match(/working numbers/gi)?.length).toBe(1);
});

test("the FAQ asks six questions and points to the full Docs FAQ", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#faq details summary")).toHaveText(["Who can join?", "Is it open yet?", "What counts as a project?", "Can I use AI?", "Is this a real Hack Club program?", "Where do I ask something else?"]);
  await expect(page.locator('#faq a[href="/docs/faq"]')).toHaveCount(1);
});

test("every section sits on the dashboard's paper sheet, the flow chart included", async ({ page }) => {
  await page.goto("/");
  // The flow chart keeps its layout but, from 20 Dec 2026, its cards and the worked example are paper sheets too.
  for (const id of ["tracks", "process", "loop", "shop", "faq"]) {
    const sheet = page.locator(`#${id} .zsheet`).first();
    await expect(sheet, id).toBeVisible();
    expect(await sheet.evaluate((element) => getComputedStyle(element, "::before").maskImage || getComputedStyle(element, "::before").webkitMaskImage), id).toContain("data:image/svg+xml");
  }
});

test("the footer carries Jerry's note, says the draft status once, and has one GitHub link", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer.ft");
  await expect(footer.locator(".ft-note figcaption")).toContainText("Jerry");
  await expect(footer).toContainText("Hack Club has not accepted it yet.");
  expect(((await page.locator(".home").textContent()) ?? "").match(/not accepted it yet/g)?.length).toBe(1);
  await expect(footer.locator(`a[href*="github.com"]`).filter({ hasText: /GitHub/ })).toHaveCount(1);
});

test("the page has no long dashes", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator(".home").innerText()).not.toMatch(/[—–]/);
});

test("essential content and the FAQ remain available without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const id of ["tracks", "loop", "shop"]) await expect(page.locator(`#${id} .zsheet`).first(), id).toBeVisible();
  await expect(page.locator("#process .fl")).toBeVisible();
  await expect(page.locator("#faq details")).toHaveCount(6);
  await page.locator("#faq summary", { hasText: "Can I use AI?" }).click();
  await expect(page.locator("#faq details[open]")).toContainText("Say where you used it");
  await context.close();
});

test("buttons keep the house style: bordered, rounded 2px, block shadow, capitals", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const button of [page.locator(".nav-actions a.btn"), page.locator(".zhero-actions .btn").first()]) {
    await expect(button).toHaveCSS("border-top-width", "2px");
    await expect(button).toHaveCSS("border-top-left-radius", "2px");
    await expect(button).toHaveCSS("text-transform", "uppercase");
    await expect(button).not.toHaveCSS("box-shadow", "none");
  }
  // The docs button is cut paper, not a bordered block: a paper sheet with the same capitals.
  const docs = page.locator(".zhero-actions .zdocs-btn");
  await expect(docs).toHaveClass(/zsheet/);
  await expect(docs).toHaveCSS("text-transform", "uppercase");
});

test("the footer docs link leaves the homepage for the separate docs route", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".home #docs")).toHaveCount(0);
  await expect(page.locator(".nav").getByRole("link", { name: "DOCS" })).toHaveCount(0);
  await page.locator("footer.ft").getByRole("link", { name: "LOADOUT docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { level: 1, name: "What is LOADOUT?" })).toBeVisible();
});

test("the floating docs tab opens the docs route", async ({ page }) => {
  await page.goto("/");
  const tab = page.getByRole("link", { name: /LOADOUT DOCS.*open documentation/i });
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(page).toHaveURL(/\/docs\/start$/);
});

test("the chosen theme carries from the homepage to the docs", async ({ page }) => {
  await page.goto("/");
  await page.locator("label.tg").click();
  await expect(page.locator("#theme")).toBeChecked();
  await page.goto("/docs/start");
  await expect(page.locator(".docs #theme")).toBeChecked();
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe("rgb(221, 211, 191)");
});

test("the theme switch changes the palette", async ({ page }) => {
  await page.goto("/");
  const background = () => page.evaluate(() => getComputedStyle(document.querySelector(".home") as Element).backgroundColor);
  const dark = await background();
  await page.locator("label.tg").click();
  await expect(page.locator("#theme")).toBeChecked();
  expect(await background()).not.toBe(dark);
});

test("FAQ answers open with the keyboard and expose their state", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const item = page.locator("#faq details", { hasText: "Who can join?" });
  const question = item.locator("summary");
  await expect(item).not.toHaveAttribute("open", "");
  await question.focus();
  await expect(question).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(item).toHaveAttribute("open", "");
  await expect(item).toContainText("Hack Club teen verification");
});

test("the navigation hides on scroll down and returns on scroll up", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const nav = page.locator(".nav");
  await page.mouse.move(700, 400);
  // Retry until hydration has attached the scroll listener.
  await expect(async () => {
    await page.mouse.wheel(0, 1500);
    await expect(nav).toHaveClass(/nav-hidden/, { timeout: 500 });
  }).toPass();
  await page.mouse.wheel(0, -400);
  await expect(nav).not.toHaveClass(/nav-hidden/);
});

test("mobile menu opens, jumps to a section, and closes on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Open navigation" });
  await toggle.click();
  const sheet = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("link", { name: /FAQ/ }).click();
  await expect(page).toHaveURL(/#faq$/);
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toHaveCount(0);
});

test("RSVP buttons link to the configured destination", async ({ page }) => {
  await page.goto("/");
  const rsvp = page.getByRole("link", { name: /RSVP now/i });
  await expect(rsvp).toHaveCount(2);
  for (const link of await rsvp.all()) await expect(link).toHaveAttribute("href", rsvpUrl);
});

for (const width of [320, 390, 768, 1440]) {
  test(`page reflows without horizontal scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.viewport);
    await expect(page.getByRole("heading", { name: "Questions", exact: true })).toBeVisible();
  });
}

test("desktop and mobile have no serious or critical automated accessibility findings", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
  }
});

test("the docs tag is Pixl's bottom tab: pinned to the bottom edge, 2/4/4/2 borders that grow on hover", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const tab = page.getByRole("link", { name: /LOADOUT DOCS.*open documentation/i });
  await expect(tab).toHaveCSS("position", "fixed");
  await expect(tab).toHaveCSS("bottom", "0px");
  await expect(tab).toHaveCSS("border-top-width", "2px");
  await expect(tab).toHaveCSS("border-left-width", "2px");
  await expect(tab).toHaveCSS("border-right-width", "4px");
  await expect(tab).toHaveCSS("border-bottom-width", "4px");
  await tab.hover();
  await expect(tab).toHaveCSS("border-bottom-width", "6px");
});

test("the dark theme is graphite", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".home")).toHaveCSS("background-color", "rgb(34, 38, 39)");
});

test("the docs use the Pixl layout: boxed sidebar, hard rules, block shadows", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/docs/start");
  await expect(page.locator(".docs > canvas.grain")).toHaveCount(1);
  // The sidebar is a sheet of cut paper (its own layer), not a boxed column with a hard rule.
  await expect(page.locator(".docs > .docs-paper")).toHaveCount(1);
  await expect(page.locator(".docs-nav")).toHaveCSS("border-right-width", "0px");
  await expect(page.locator(".doc h1")).toHaveCSS("font-size", "46px");
  await expect(page.locator(".doc-foot a").first()).toHaveCSS("border-top-width", "2px");
  expect(await page.locator(".doc-foot a").first().evaluate((element) => getComputedStyle(element).boxShadow)).toMatch(/4px 4px 0px/);
  await expect(page.locator(".docs-nav .section-link.active")).toHaveText("What is LOADOUT?");
  await expect(page.locator(".docs-toc [aria-current]")).toHaveCount(1);
  expect(await page.locator(".docs").evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
});

test("the docs sidebar groups fold with their chevron and the back button lifts like Pixl's", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/docs/start");
  const group = page.locator(".docs-group").nth(1);
  await expect(group).toHaveJSProperty("open", true);
  await group.locator("summary").click();
  await expect(group).toHaveJSProperty("open", false);
  const back = page.locator(".docs-back-button");
  await expect(back).toHaveCSS("border-bottom-width", "4px");
  await back.hover();
  await expect.poll(() => back.evaluate((element) => getComputedStyle(element).borderBottomWidth)).toBe("8px");
});

test("Project fit, Custom Orders and the Hack Club story are in the Docs, not the homepage", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#project-fit")).toHaveCount(0);
  await expect(page.locator("#custom-orders")).toHaveCount(0);
  await page.goto("/docs/about");
  await expect(page.getByRole("heading", { level: 1, name: "Where LOADOUT comes from" })).toBeVisible();
  await expect(page.locator("blockquote")).toContainText("While being part of Hack Club");
  await expect(page.locator("main")).toContainText("has not accepted it yet");
});

test("the LOADOUT Docs tab opens the field manual and its section links work", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /LOADOUT DOCS.*open documentation/i }).click();
  await expect(page).toHaveURL(/\/docs\/start$/);
  await expect(page.getByRole("heading", { level: 1, name: "What is LOADOUT?" })).toBeVisible();
  const docsNav = page.getByRole("navigation", { name: "Documentation sections" });
  await expect(docsNav).toBeVisible();
  await docsNav.getByRole("link", { name: "Ore, XP & levels" }).click();
  await expect(page).toHaveURL(/\/docs\/progress$/);
  await expect(page.locator("h1", { hasText: "Ore, XP & levels" })).toBeInViewport();
  await page.getByRole("link", { name: "BACK TO LOADOUT" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("the LOADOUT Docs page reflows without horizontal scrolling", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/docs");
    const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.viewport);
  }
});

test("the LOADOUT Docs tab has a direct keyboard and pointer route", async ({ page }) => {
  await page.goto("/");
  const tab = page.getByRole("link", { name: /LOADOUT DOCS.*open documentation/i });
  await expect(tab).toBeVisible();
  await tab.focus();
  await expect(tab).toBeFocused();
  await tab.click();
  await expect(page).toHaveURL(/\/docs\/start$/);
});

test("the logo is the silver L mark with the Jersey 10 name", async ({ page }) => {
  await page.goto("/");
  const logo = page.locator(".nav a.logo");
  await expect(logo.locator(".lg-text")).toHaveText("LOADOUT");
  const mark = await logo.locator(".lg-mark svg").boundingBox();
  expect([mark!.width, mark!.height]).toEqual([24, 24]);
  expect(await logo.locator(".lg-mark svg path").count()).toBeGreaterThan(10);
  const icon = await (await page.request.get("/icon.svg")).text();
  for (const d of await logo.locator(".lg-mark svg path").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")))) expect(icon).toContain(d!);
});

test("the page advertises the share image, the touch icon and the favicon", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://loadout.dino.icu");
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", "https://loadout.dino.icu");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const imageBodies: Buffer[] = [];
  // CI starts a dev server, so the static share images are served from its own origin.
  const expectedImageOrigin = new URL(process.env.LOADOUT_TEST_BASE_URL ?? `http://localhost:${process.env.LOADOUT_TEST_PORT ?? "3001"}`).origin;
  for (const [attribute, name] of [["property", "og:image"], ["name", "twitter:image"]]) {
    const url = await page.locator(`meta[${attribute}="${name}"]`).first().getAttribute("content");
    expect(url, name).toBeTruthy();
    const parsed = new URL(url!);
    expect(parsed.origin, name).toBe(expectedImageOrigin);
    const response = await request.get(parsed.pathname + parsed.search);
    expect(response.status(), name).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/jpeg");
    const body = await response.body();
    expect(body.length, `${name} stays under 300 KB`).toBeLessThan(300_000);
    imageBodies.push(body);
  }
  expect(imageBodies[0]).toEqual(imageBodies[1]);
  await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute("href", /icon\.svg/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});

test("the Docs tab is a plain link: dragging it does nothing, a click opens the Docs", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const tab = page.getByRole("link", { name: /LOADOUT DOCS.*open documentation/i });
  const box = (await tab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 300, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/$/);
  const after = (await tab.boundingBox())!;
  expect(Math.abs(after.y - box.y)).toBeLessThan(2);
  await tab.click();
  await expect(page).toHaveURL(/\/docs/);
});

test("the grain is a full-screen noise canvas that shifts without repainting and never takes input", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const grain = page.locator(".home > canvas.grain");
  await expect(grain).toHaveCount(1);
  await expect(grain).toHaveCSS("pointer-events", "none");
  await expect(grain).toHaveCSS("position", "fixed");
  await expect(grain).toHaveCSS("opacity", "0.33");
  await expect(grain).toHaveAttribute("aria-hidden", "true");
  const sample = () => grain.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, 64, 64).data;
    let covered = 0;
    for (let index = 3; index < data.length; index += 4) if (data[index] > 0) covered++;
    const bounds = canvas.getBoundingClientRect();
    return { covered, transform: canvas.style.transform, bounds: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom } };
  });
  // The first noise frame is drawn after the page hydrates, which can be a moment after load.
  await expect.poll(async () => (await sample()).covered, { timeout: 10000 }).toBeGreaterThan(64 * 64 * 0.9);
  const first = await sample();
  expect(first.covered).toBeGreaterThan(64 * 64 * 0.9);
  expect(first.bounds.left).toBeLessThanOrEqual(0);
  expect(first.bounds.top).toBeLessThanOrEqual(0);
  expect(first.bounds.right).toBeGreaterThanOrEqual(1440);
  expect(first.bounds.bottom).toBeGreaterThanOrEqual(900);
  await expect.poll(async () => (await sample()).transform, { timeout: 3000 }).not.toBe(first.transform);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => grain.evaluate((canvas: HTMLCanvasElement) => {
    const bounds = canvas.getBoundingClientRect();
    return bounds.left <= 0 && bounds.top <= 0 && bounds.right >= 390 && bounds.bottom >= 844;
  })).toBe(true);
});
