import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The Marker pass (.ulpi/design/mine-marker-pass.md): one depth-marker band sweeps down the homepage on the first load in
// a tab. The pre-paint script sets html[data-entering="1"]; MineEntrance removes it when the sweep ends. An init script
// records every value the attribute takes, because the whole sweep lasts about half a second.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "loadout_preview_role", value: "visitor", url: baseURL ?? "http://localhost:3001" }]);
  await context.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __entering: string[] }).__entering = seen;
    new MutationObserver(() => {
      seen.push(document.documentElement.dataset.entering ?? "");
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-entering"] });
    if (document.documentElement?.dataset.entering) seen.push(document.documentElement.dataset.entering);
  });
});

const played = (page: Page) => page.evaluate(() => (window as unknown as { __entering: string[] }).__entering.includes("1"));

async function expectNoPass(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(400);
  expect(await played(page)).toBe(false);
  await expect(page.locator("html")).not.toHaveAttribute("data-entering", /.*/);
}

test("plays once on the first homepage load, then never again in the tab", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect.poll(() => played(page)).toBe(true);
  await expect(page.locator("html")).not.toHaveAttribute("data-entering", /.*/, { timeout: 1500 });
  expect(await page.evaluate(() => sessionStorage.getItem("loadout-mine-entered"))).toBe("1");

  await page.goto("/");
  await expectNoPass(page);
  await page.reload();
  await expectNoPass(page);
});

test("a reload never plays it, even with the session key gone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expectNoPass(page);
});

test("never plays for reduced motion or the stored Reduce motion choice", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expectNoPass(page);

  const other = await context.newPage();
  await other.emulateMedia({ reducedMotion: "no-preference" });
  await other.addInitScript(() => localStorage.setItem("loadout-reduce-motion", "true"));
  await other.goto("/");
  await expectNoPass(other);
});

test("never plays with a hash, on the Docs, on the 404 or on platform routes", async ({ page }) => {
  // The first visit to each route compiles it on the development server.
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const path of ["/#faq", "/docs", "/definitely-not-a-page", "/dashboard/sign-in"]) {
    await page.evaluate(() => { try { sessionStorage.clear(); } catch { /* about:blank */ } }).catch(() => {});
    await page.goto(path);
    await expectNoPass(page);
    await expect(page.locator(".mine-pass")).not.toBeVisible();
  }
});

test("without JavaScript the band never shows", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: "no-preference" });
  await context.addCookies([{ name: "loadout_preview_role", value: "visitor", url: baseURL ?? "http://localhost:3001" }]);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".mine-pass")).toHaveCount(1);
  await expect(page.locator(".mine-pass")).not.toBeVisible();
  await context.close();
});

// Holds the band mid-sweep: sets the attribute again after the real sweep, the hero entrance and the first reveals have
// ended (so axe measures the band, not a card halfway through its fade), and pauses its animation at `at` ms.
async function holdBand(page: Page, at: number) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(3000);
  await page.evaluate((time) => {
    document.documentElement.dataset.entering = "1";
    const animation = document.querySelector(".mine-pass-band")!.getAnimations()[0];
    animation.pause();
    animation.currentTime = time;
  }, at);
  await expect(page.locator(".mine-pass")).toBeVisible();
}

test("the page takes clicks and keys while the band is mid-sweep", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await holdBand(page, 300);
  await expect(page.locator(".mine-pass")).toHaveCSS("pointer-events", "none");
  await page.locator(".nav-links").getByRole("link", { name: "TRACKS" }).click();
  await expect(page).toHaveURL(/#tracks$/);
  await page.locator(".a11y-shortcut").first().click();
  await expect(page.locator(".a11y-dialog[open]")).toBeVisible();
});

for (const [width, height] of [[375, 812], [1440, 900]] as const) {
  for (const theme of ["dark", "light"] as const) {
    test(`no serious accessibility problems with the band mid-sweep at ${width}px, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.setViewportSize({ width, height });
      await page.addInitScript((value) => localStorage.setItem("loadout-theme", value), theme);
      await page.goto("/");
      await holdBand(page, 300);
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
    });
  }
}
