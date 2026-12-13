import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The shift stamp (.ulpi/design/mine-marker-pass.md): the Konami code, or five taps on the header logo, presses a
// "Glück auf" stamp onto the homepage. Reduced motion here keeps the Marker pass out of the way of these checks.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "loadout_preview_role", value: "visitor", url: baseURL ?? "http://localhost:3001" }]);
});

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const stamp = (page: Page) => page.locator(".shift-stamp");
const status = (page: Page) => page.getByRole("status").filter({ hasText: "Glück auf!" });

async function konami(page: Page) {
  for (const key of KONAMI) await page.keyboard.press(key);
}

async function open(page: Page, width = 1440, height = 900) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.waitForLoadState("load");
  await expect(page.locator(".nav a.logo")).toBeVisible();
  // The display preferences write their attributes in the hydration commit, so the key and click listeners are attached too.
  await expect(page.locator("html")).toHaveAttribute("data-display-theme", /dark|light/);
}

test("the Konami code shows the stamp and announces it, and Escape ends it", async ({ page }) => {
  await open(page);
  await konami(page);
  await expect(stamp(page)).toBeVisible();
  await expect(stamp(page)).toHaveText(/Glück auf/);
  await expect(stamp(page)).toHaveAttribute("aria-hidden", "true");
  await expect(status(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(stamp(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
});

test("a click anywhere ends it, and the click still reaches the page", async ({ page }) => {
  await open(page);
  await konami(page);
  await expect(stamp(page)).toBeVisible();
  await expect(stamp(page)).toHaveCSS("pointer-events", "none");
  const box = (await stamp(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(stamp(page)).toHaveCount(0);
});

test("it ends by itself and never takes focus", async ({ page }) => {
  await open(page);
  await konami(page);
  await expect(stamp(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
  await expect(stamp(page)).toHaveCount(0, { timeout: 6000 });
});

test("typing the code into a text field does nothing", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const field = document.createElement("input");
    field.id = "probe";
    document.body.append(field);
  });
  await page.locator("#probe").focus();
  await konami(page);
  await page.waitForTimeout(300);
  await expect(stamp(page)).toHaveCount(0);
});

test("with reduced motion it appears without the press", async ({ page }) => {
  await open(page);
  await konami(page);
  await expect(stamp(page)).toHaveCSS("animation-name", "none");
});

test("Hide extra markings turns it off", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loadout-hide-markings", "true"));
  await open(page);
  await konami(page);
  await page.waitForTimeout(300);
  await expect(stamp(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("five taps on the logo show the stamp", async ({ page }) => {
    await open(page, 390, 844);
    const logo = page.locator(".nav a.logo");
    for (let tap = 0; tap < 5; tap += 1) await logo.tap();
    await expect(stamp(page)).toBeVisible();
    await expect(status(page)).toHaveCount(1);
    const box = (await stamp(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });

  test("four taps do not", async ({ page }) => {
    await open(page, 390, 844);
    const logo = page.locator(".nav a.logo");
    for (let tap = 0; tap < 4; tap += 1) await logo.tap();
    await page.waitForTimeout(300);
    await expect(stamp(page)).toHaveCount(0);
  });
});

for (const [width, height] of [[375, 812], [1440, 900]] as const) {
  for (const theme of ["dark", "light"] as const) {
    test(`no serious accessibility problems with the stamp up at ${width}px, ${theme}`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("loadout-theme", value), theme);
      await open(page, width, height);
      await konami(page);
      await expect(stamp(page)).toBeVisible();
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
    });
  }
}
