import { expect, test, type Page } from "@playwright/test";

// The core box at the foot of the sidebar: the builder's depth, linking to the profile. It gives way to the nav and the foot of
// the rail on short windows and at large reading sizes. It only reads the shared database, so no totals are asserted.
async function openProjects(page: Page, width: number, height: number, readingSize = "100") {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((size) => localStorage.setItem("loadout-reading-size", size), readingSize);
  await page.goto("/dashboard/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible({ timeout: 30000 });
}

for (const [width, height, readingSize] of [[1440, 900, "100"], [1280, 640, "100"], [1280, 800, "200"]] as const) {
  test(`the core box sits between the nav and the theme switch at ${width}x${height}, reading size ${readingSize}`, async ({ page }) => {
    await openProjects(page, width, height, readingSize);
    const side = page.getByRole("complementary", { name: "Site" });
    const core = side.getByRole("link", { name: /^Depth \d+ M\. .*Open your profile\.$/ });
    await expect(core).toBeVisible();
    await expect(core).toHaveAttribute("href", "/dashboard/profile");
    const [nav, box, theme] = await Promise.all([
      side.getByRole("navigation", { name: "Participant" }).boundingBox(),
      core.boundingBox(),
      side.getByRole("switch", { name: "Light mode" }).boundingBox(),
    ]);
    expect(box!.y).toBeGreaterThanOrEqual(nav!.y + nav!.height - 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(theme!.y + 1);
    expect(theme!.y + theme!.height).toBeLessThanOrEqual(height);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
}

test("on a phone the core box is in the More sheet, and choosing it closes the sheet on the profile", async ({ page }) => {
  await openProjects(page, 375, 812);
  const side = page.getByRole("complementary", { name: "Site" });
  await expect(async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(side).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  const core = side.getByRole("link", { name: /^Depth \d+ M\./ });
  await expect(core).toBeVisible();
  await core.click();
  await expect(page).toHaveURL(/\/dashboard\/profile$/);
  await expect(side).toBeHidden();
});
