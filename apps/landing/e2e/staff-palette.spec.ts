import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

// The staff area wears LOADOUT's colours on Orchard UI's layout (.ulpi/design/reviewer-orchard-layout.md). The stylesheet check
// (`bun run staff-palette`) reads the CSS; this reads what the browser paints: the frame is LOADOUT's canvas, the cards and the
// sidebar are its plate or paper, and no text or control falls below the contrast the brief asks for, in either theme.
test.use({ baseURL: REVIEW_BASE });

const PAGES = ["/", "/fulfillment?stage=all", "/players", "/settings"];
const CANVAS = { dark: "rgb(34, 38, 39)", light: "rgb(221, 211, 191)" };
const SHEET = { dark: "rgb(44, 49, 50)", light: "rgb(251, 243, 228)" };

for (const scheme of ["light", "dark"] as const) {
  test(`the staff pages wear LOADOUT's ${scheme} colours and pass contrast`, async ({ page, context }) => {
    await actAs(context, "owner");
    await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator(".admin-shell")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      await expect(page.locator(".admin-shell")).toHaveCSS("background-color", CANVAS[scheme]);
      await expect(page.locator("#rv-rail")).toHaveCSS("background-color", SHEET[scheme]);
      const result = await new AxeBuilder({ page }).include(".admin-shell").withRules(["color-contrast"]).analyze();
      expect(result.violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`), `${path} in ${scheme}`).toEqual([]);
    }
  });
}
