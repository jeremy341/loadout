import { expect, test } from "@playwright/test";

// Public UI audit pass: the Docs tables on phones, the Accessibility tab and the one-track copy.
// Local development opens as a signed-in test account, so the "visitor" preview cookie asks for the public frame.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "loadout_preview_role", value: "visitor", url: baseURL ?? "http://localhost:3001" }]);
});

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test("Docs tables show a labelled block per row on a phone and break no words", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/tracks");
  const table = page.locator(".doc-content table").first();
  await expect(table).toHaveAttribute("role", "table");
  const labels = await table.locator("tbody td:not(:first-child)").evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-label")));
  expect(labels.length).toBeGreaterThan(0);
  expect(labels.every(Boolean)).toBe(true);
  const broken = await table.locator("td").evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).length);
  expect(broken).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  // Words stay whole: no cell is narrower than its longest word.
  const tooNarrow = await table.locator("td").evaluateAll((cells) => cells.filter((cell) => {
    const longest = Math.max(...(cell.textContent ?? "").split(/\s+/).map((word) => word.length));
    return cell.getBoundingClientRect().width < longest * 6;
  }).length);
  expect(tooNarrow).toBe(0);
});

test("Docs keep the Accessibility tab clear of the guide links on wide screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/docs/tracks");
  const tab = await page.locator(".a11y-tab").boundingBox();
  expect(tab).toBeTruthy();
  const links = await page.locator(".docs-nav .section-link, .docs-nav .docs-guides-link").evaluateAll((items) =>
    items.map((item) => { const r = item.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  expect(links.some((link) => link.height > 0 && overlaps(tab!, link))).toBe(false);
});

test("the homepage hero clears the Accessibility tab on phones", async ({ page }) => {
  for (const width of [390, 700]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const tab = await page.locator(".a11y-tab").boundingBox();
    const title = await page.locator(".zhero-title").boundingBox();
    expect(tab && title).toBeTruthy();
    expect(overlaps(tab!, title!)).toBe(false);
  }
});

test("the public pages describe one track per project", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#tracks .znote")).toContainText("One track per project");
  await expect(page.locator("#tracks")).not.toContainText("more than one");
  await page.goto("/docs/tracks");
  const body = page.locator(".doc-content");
  await expect(page.locator(".doc-content > p").first()).toContainText("two projects, each with its own track");
  await expect(body).not.toContainText("Tell us about both");
});
