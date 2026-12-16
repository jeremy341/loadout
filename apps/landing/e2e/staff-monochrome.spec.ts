import { expect, test } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

// The staff area is strict black and white (.ulpi/design/staff-monochrome.md). The stylesheet check (`bun run staff-mono`) reads the CSS;
// this reads what the browser actually paints, so a colour from an inline style or a component shows up too. Images, video and canvas
// are content people judge from and keep their colour; a chart's plot colours are checked by the screens that own them.
test.use({ baseURL: REVIEW_BASE });

const PAGES = ["/", "/fulfillment?stage=all", "/players", "/settings"];

for (const scheme of ["light", "dark"] as const) {
  test(`the staff pages paint no hue in ${scheme}`, async ({ page, context }) => {
    await actAs(context, "owner");
    await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator(".admin-shell")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const hues = await page.evaluate(() => {
        const found = new Set<string>();
        const isGray = (colour: string) => {
          const srgb = colour.match(/color\(srgb ([^)]+)\)/);
          if (srgb) {
            const [r, g, b] = srgb[1].split(/[\s/]+/).slice(0, 3).map(Number);
            return Math.abs(r - g) < 0.004 && Math.abs(g - b) < 0.004;
          }
          const rgb = colour.match(/rgba?\(([^)]+)\)/);
          if (!rgb) return true;
          const [r, g, b] = rgb[1].split(/[\s,/]+/).slice(0, 3).map(Number);
          return Math.abs(r - g) < 1.5 && Math.abs(g - b) < 1.5;
        };
        const props = ["color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "outlineColor", "textDecorationColor", "fill", "stroke", "boxShadow", "accentColor", "caretColor"] as const;
        for (const el of document.querySelectorAll(".admin-shell, .admin-shell *")) {
          if (["IMG", "VIDEO", "CANVAS", "PICTURE", "SCRIPT", "STYLE"].includes(el.tagName) || el.closest("[data-colour-content]")) continue;
          const style = getComputedStyle(el);
          for (const prop of props) {
            const value = style[prop];
            if (!value || value === "none" || value === "auto") continue;
            for (const colour of value.match(/(?:rgba?\([^)]+\)|color\(srgb [^)]+\))/g) ?? []) {
              if (!isGray(colour)) found.add(`${el.tagName.toLowerCase()}.${String(el.getAttribute("class") ?? "").slice(0, 40)} ${prop}=${colour}`);
            }
          }
        }
        return [...found].slice(0, 20);
      });
      expect(hues, `${path} in ${scheme}`).toEqual([]);
    }
  });
}
