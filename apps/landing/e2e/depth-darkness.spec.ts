import { expect, test } from "@playwright/test";

// The scroll-driven depth darkness left the homepage in the Dec 2026 redesign (.ulpi/design/homepage-redesign.md). The 404
// keeps its own darkness through its own page, and the Docs never had the shade.
test("no page draws the depth shade layer", async ({ page }) => {
  for (const route of ["/", "/definitely-not-a-page", "/docs"]) {
    await page.goto(route);
    await expect(page.locator(".depth-dark"), route).toHaveCount(0);
  }
});
