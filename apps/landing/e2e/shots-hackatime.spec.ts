import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

// Throwaway: pictures of the Hackatime tab on a sample ship and on a real ship with a made-up Hackatime account.
const DIR = "shots";
const real = readFileSync("/tmp/shot-ship", "utf8").trim();
test.use({ baseURL: REVIEW_BASE });
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => actAs(context, "owner"));

async function open(page: Page, ship: string, scheme: "dark" | "light") {
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await page.goto(`/review/${ship}#hackatime`);
  await expect(page.getByRole("tab", { name: "Hackatime" })).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return page.locator("#evidence-panel-hackatime");
}

for (const scheme of ["dark", "light"] as const) {
  test(`real ship ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    const panel = await open(page, real, scheme);
    await expect(panel.getByRole("region", { name: "Hackatime time breakdown" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/real-${scheme}-screen.jpg`, type: "jpeg", quality: 82 });
    await panel.getByRole("button", { name: "Load time by file" }).click();
    await expect(panel.getByRole("list", { name: "Files by time" })).toBeVisible({ timeout: 60_000 });
    // Tall enough that the panel does not scroll inside itself.
    await page.setViewportSize({ width: 1600, height: 3600 });
    await page.waitForTimeout(1500);
    await panel.screenshot({ path: `${DIR}/real-${scheme}-panel.jpg`, type: "jpeg", quality: 82 });
    const axe = await new AxeBuilder({ page }).include("#evidence-panel-hackatime").analyze();
    console.log(`axe ${scheme}:`, JSON.stringify(axe.violations.map((v) => [v.id, v.impact, v.nodes.map((n) => n.html.slice(0, 200))])));
    await panel.getByRole("button", { name: "Editors" }).click();
    await page.waitForTimeout(500);
    await panel.getByRole("region", { name: "Hackatime time breakdown" }).screenshot({ path: `${DIR}/real-${scheme}-editors.jpg`, type: "jpeg", quality: 82 });
    const chart = panel.getByRole("region", { name: "Coded time by day" });
    const box = await chart.boundingBox();
    if (box) await page.mouse.move(box.x + box.width * 0.5, box.y + 120);
    await page.waitForTimeout(700);
    await chart.screenshot({ path: `${DIR}/real-${scheme}-hover.jpg`, type: "jpeg", quality: 82 });
  });

  test(`sample ship ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await open(page, "2043", scheme);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/sample-${scheme}-screen.jpg`, type: "jpeg", quality: 82 });
  });
}

test("phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = await open(page, real, "dark");
  await expect(panel.getByRole("region", { name: "Hackatime time breakdown" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await panel.screenshot({ path: `${DIR}/real-phone.jpg`, type: "jpeg", quality: 82 });
  console.log("overflow", await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
});
