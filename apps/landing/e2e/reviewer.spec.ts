import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";
import { removeTestBanProposals } from "./test-data";

// The reviewer site (review.<host>): a copy of Pixl's internal dashboard over sample data. Access by role is in reviewer-roles.spec.ts.
// The sample store lives in the server's memory and resets only when the server restarts, so nothing here counts rows or depends on a
// clean store: tests that change state either undo it or use text that is unique to the run.
test.use({ baseURL: REVIEW_BASE });
test.beforeEach(async ({ context }) => actAs(context, "owner"));
const testBanReasons: string[] = [];

test.afterEach(async () => {
  const reasons = [...testBanReasons];
  await removeTestBanProposals(reasons);
  testBanReasons.length = 0;
});

// Ship 2043 is a software ship of another builder with a possible undisclosed double dip; the owner (bellwether) may review it.
const DESK = "/review/2043";
const SHIP_LINKS = 'main a[href^="/review/"][aria-label]';

// The form is there as soon as the ship opens; the claim is taken by the first edit (an earlier run's claim may still be held in the
// sample store). So this opens the ship and makes one edit, which is what a reviewer does first.
async function startReviewing(page: Page) {
  await page.goto(DESK);
  await expect(page.getByLabel("Hours to credit")).toBeVisible();
  const hours = page.getByLabel("Hours to credit");
  // Typing before the page has hydrated is lost when React takes over, so edit again until the claim shows.
  await expect(async () => {
    await hours.fill("6");
    await hours.fill("");
    await hours.fill("6");
    await expect(page.getByText("Review claimed by you")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
}

const hrefs = (page: Page) => page.locator(SHIP_LINKS).evaluateAll((links) => links.map((a) => a.getAttribute("href")));

test.describe("the queue", () => {
  test("shows the review tabs and a table of ships", async ({ page }) => {
    await page.goto("/review");
    await expect(page).toHaveTitle(/LOADOUT Dashboard/);
    for (const name of [/^My desk/, /^Needs review/, /^Reviewed/, /^Fraud reviews/, /^Proposed bans/, /^Spot check/]) {
      await expect(page.getByRole("link", { name }).first()).toBeVisible();
    }
    const more = page.getByRole("navigation", { name: "Review sections" }).getByRole("button", { name: "More" });
    // A press before the page has hydrated does nothing, so press again until the list shows.
    await expect(async () => {
      if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
      await expect(page.getByRole("link", { name: "Stats" })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20000 });
    for (const name of ["Stats", "Review log", "Guidelines"]) {
      await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toBeFocused();
    await expect(page.getByRole("link", { name: /^Needs review/ }).first()).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("columnheader", { name: "Maker" })).toBeVisible();
    await expect(page.locator(SHIP_LINKS).first()).toBeVisible();
  });

  test("pages with ?page and ?per", async ({ page }) => {
    await page.goto("/review?page=2&per=20");
    await expect(page.getByText(/Page 2 of \d+/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Previous" })).toBeVisible();
    const second = await hrefs(page);
    expect(second.length).toBeGreaterThan(0);
    await page.goto("/review?page=1&per=20");
    await expect(page.getByText(/Page 1 of \d+/)).toBeVisible();
    const first = await hrefs(page);
    expect(first.length).toBe(20);
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page.getByText(/Page 2 of \d+/)).toBeVisible();
    expect(first.filter((href) => second.includes(href))).toEqual([]);
  });

  test("the owner switches between the software and hardware queues", async ({ page }) => {
    await page.goto("/review");
    const software = await hrefs(page);
    await page.getByRole("link", { name: /^Hardware queue/ }).click();
    await expect(page).toHaveURL(/kind=hardware/);
    await expect(page.getByRole("link", { name: /^Hardware queue/ })).toHaveAttribute("aria-current", "page");
    const hardware = await hrefs(page);
    expect(hardware.length).toBeGreaterThan(0);
    expect(hardware.filter((href) => software.includes(href))).toEqual([]);
    await page.getByRole("link", { name: /^Software queue/ }).click();
    await expect(page).not.toHaveURL(/kind=hardware/);
  });

  test("the type filter narrows the table to the chosen type", async ({ page }) => {
    await page.goto("/review");
    const menu = page.locator("details.fd-menu").filter({ has: page.getByRole("group", { name: "Project type", includeHidden: true }) });
    const type = menu.getByRole("group", { name: "Project type" });
    await menu.locator("> summary").click();
    const expected = Number((await type.locator("label", { hasText: "Games" }).textContent())!.replace(/\D/g, ""));
    // A single choice applies as it is picked.
    await type.getByRole("radio", { name: /^Games/ }).check();
    await expect(page).toHaveURL(/type=games/);
    await expect(page.locator(SHIP_LINKS)).toHaveCount(expected);
    await menu.locator("> summary").click();
    await type.getByRole("radio", { name: /^All types/ }).check();
    await expect(page).toHaveURL(/type=all/);
  });
});

test.describe("the review desk", () => {
  test("opens a ship with its one-track chip and the double-dip banner", async ({ page }) => {
    await page.goto(DESK);
    await expect(page.getByText("Tiny bytecode VM in Rust").first()).toBeVisible();
    await expect(page.getByText("#2043")).toBeVisible();
    await expect(page.getByText("Tools", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Possible undisclosed double dip")).toBeVisible();
    // The form shows with no click and no "Start reviewing" step: viewing claims nothing, the first edit does.
    await expect(page.getByLabel("Hours to credit")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start reviewing" })).toHaveCount(0);
  });

  test("editing the form shows the live credit line and the verdict buttons", async ({ page }) => {
    await startReviewing(page);
    // Hours and Ore are stated once, by the buttons, and follow the hours field without a save.
    const credit = page.locator(".rf-bar-credit");
    await expect(credit).toHaveText("Proposes 6h · 60 Ore for the final pass");
    await page.getByLabel("Hours to credit").fill("5");
    await expect(credit).toContainText("50 Ore");
    await page.getByLabel("Hours to credit").fill("6");
    await expect(credit).toContainText("60 Ore");
    for (const name of ["Approve", "Request changes", "Propose ban"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
  });

  test("the verdict buttons stay in view while the form scrolls, and a shortcut focuses the note", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await startReviewing(page);
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toBeInViewport();
    await page.getByLabel("Additional notes").scrollIntoViewIfNeeded();
    await expect(approve).toBeInViewport();
    // Shortcuts never fire while typing, and N focuses the note from anywhere else.
    const note = page.getByLabel("Note to the builder");
    await page.getByLabel("Additional notes").focus();
    await page.keyboard.type("n");
    await expect(note).not.toBeFocused();
    await page.locator("h1").first().click();
    await page.keyboard.press("n");
    await expect(note).toBeFocused();
  });

  test("T then A, O, R and N switch the right panel, and not while typing", async ({ page }) => {
    await startReviewing(page);
    await page.locator("h1").first().click();
    await page.keyboard.press("t");
    await page.keyboard.press("a");
    await expect(page.getByRole("tab", { name: "Actions", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("t");
    await page.keyboard.press("o");
    await expect(page.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("t");
    await page.keyboard.press("r");
    await expect(page.getByRole("tab", { name: "Review", exact: true })).toHaveAttribute("aria-selected", "true");
    // In a field the same keys are just letters.
    await page.getByLabel("Additional notes").focus();
    await page.keyboard.type("ta");
    await expect(page.getByRole("tab", { name: "Review", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Additional notes")).toHaveValue(/ta$/);
  });

  test("a verdict waits 5 seconds with Undo, Ctrl+Enter starts it and Esc cancels it", async ({ page }) => {
    await startReviewing(page);
    await page.getByLabel("Technical features").fill("A register VM with an assembler, a disassembler and a fuzzer that checks the interpreter never panics.");
    // startReviewing lowers the hours to 6, so the form asks why before it lets a verdict through.
    await page.getByLabel(/Why lower the hours/).fill("Six of the 43 hours show in commits and journals; the rest is not evidenced.");
    await page.getByLabel("Additional notes").fill("Originality, depth, execution and documentation checked on the repo; the hours stand.");
    await page.getByLabel("Note to the builder").fill("Nice work on the assembler. Keep it up!");
    await page.getByLabel("Note to the builder").press("Control+Enter");
    await expect(page.getByText("Sending your verdict in 5s")).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(/Sending your verdict in/)).toHaveCount(0);
    // Nothing was sent: the ship is still in this stage and the notes are still there.
    await expect(page.getByLabel("Note to the builder")).toHaveValue("Nice work on the assembler. Keep it up!");
  });

  test("what Approve still needs is listed, and each item focuses its field", async ({ page }) => {
    await startReviewing(page);
    const needs = page.locator(".rf-needs");
    await needs.getByRole("button", { name: "Technical features" }).click();
    await expect(page.getByLabel("Technical features")).toBeFocused();
    await page.getByLabel("Technical features").fill("A two pass assembler with a symbol table, expression parser, listing output and tests for each opcode form.");
    await needs.getByRole("button", { name: "Why lower the hours?" }).click();
    await page.getByLabel("Why lower the hours?").fill("Two journal entries were cut.");
    await needs.getByRole("button", { name: "Additional notes" }).click();
    await expect(page.getByLabel("Additional notes")).toBeFocused();
    await page.getByLabel("Additional notes").fill("Checked on the repository.");
    await expect(needs.getByRole("button", { name: "Additional notes" })).toHaveCount(0);
  });

  test("Request changes offers the reasons first, Esc backs out and a second press sends", async ({ page }) => {
    await startReviewing(page);
    await page.getByLabel("Note to the builder").fill("Please add run steps to the README.");
    const reasons = page.getByRole("group", { name: "Reason for requesting changes" });
    const send = page.getByRole("button", { name: "Request changes", exact: true });
    await expect(reasons).toHaveCount(0);
    await send.click();
    await expect(reasons.getByRole("button").first()).toBeFocused();
    await expect(page.getByText(/Sending your verdict in/)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(reasons).toHaveCount(0);
    await expect(send).toBeFocused();
    await page.keyboard.press("Control+Shift+Enter");
    await expect(reasons).toBeVisible();
    await page.keyboard.press("Control+Shift+Enter");
    await expect(page.getByText("Sending your verdict in 5s")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(/Sending your verdict in/)).toHaveCount(0);
  });

  test("there is one ban path: the Actions tab points to the verdict bar", async ({ page }) => {
    await startReviewing(page);
    await page.getByRole("tab", { name: "Actions" }).click();
    await expect(page.getByText("use the ban button on the Review tab")).toBeVisible();
    await expect(page.getByText("Ban project (permanent)")).toHaveCount(0);
  });

  test("/track in the note expands to the reason for the ship's track", async ({ page }) => {
    await startReviewing(page);
    const note = page.getByPlaceholder(/restaurant menu/);
    // Typing before the page has hydrated is lost when React takes over, so type again until the shortcut expands.
    await expect(async () => {
      await note.fill("");
      await note.pressSequentially("/track ");
      await expect(note).toHaveValue(/does not fit the Tools track/, { timeout: 1500 });
    }).toPass({ timeout: 15000 });
    await expect(note).not.toHaveValue(/\/track/);
  });

  test("the review panel stays inside the window and its divider resizes with the arrow keys", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startReviewing(page);
    const aside = page.locator("aside").filter({ hasText: "First pass" });
    // The desk fills the window and each column scrolls inside itself, so the panel ends above the bottom edge.
    await expect.poll(async () => { const box = (await aside.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(900);
    const width = async () => (await aside.boundingBox())!.width;
    const divider = page.getByRole("separator", { name: "Resize the review panel" });
    const start = await width();
    await divider.focus();
    // The panel sits on the right, so ArrowLeft pulls the divider left and widens the panel.
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(width).toBeGreaterThan(start);
    const wide = await width();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(width).toBeLessThan(wide);
  });
});

test("the light and dark switch changes the theme and keeps it after a reload", async ({ page }) => {
  await page.goto("/review");
  const html = page.locator("html");
  const toggle = page.getByRole("button", { name: /^(Light|Dark)$/ });
  await expect(html).toHaveAttribute("data-display-theme", /^(light|dark)$/);
  const before = await html.getAttribute("data-display-theme");
  const after = before === "dark" ? "light" : "dark";
  await toggle.click();
  await expect(html).toHaveAttribute("data-display-theme", after);
  await expect(html).toHaveAttribute("data-theme", after);
  await page.reload();
  await expect(html).toHaveAttribute("data-display-theme", after);
  await expect(html).toHaveAttribute("data-theme", after);
});

test("a ban proposed on a builder page waits on Bans > Proposed with Withdraw and no Confirm for its proposer", async ({ page }) => {
  const reason = `E2E proposal ${Date.now()}`;
  testBanReasons.push(reason);
  let proposed = false;
  // A builder who is not banned and has no proposal waiting (an earlier aborted run may have left one).
  for (const id of ["u-tessel", "u-cinderreed", "u-gorsewren", "u-emberreed", "u-larchlark", "u-kelpmoth", "u-birchlark", "u-juniperwren"]) {
    await page.goto(`/players/${id}`);
    const propose = page.getByRole("button", { name: "Propose ban", exact: true });
    if (!(await propose.isEnabled())) continue;
    const form = page.locator("form").filter({ has: propose });
    await form.getByPlaceholder("Reason").fill(reason);
    await propose.click();
    await expect(page.getByRole("button", { name: "Ban proposed", exact: true })).toBeDisabled();
    proposed = true;
    break;
  }
  expect(proposed, "found a builder without a ban or proposal").toBe(true);

  await page.goto("/bans?tab=proposed");
  const row = page.getByRole("row").filter({ hasText: reason });
  await expect(row).toBeVisible();
  await expect(row.getByText("You proposed this")).toBeVisible();
  await expect(row.getByRole("button", { name: "Withdraw" })).toBeVisible();
  await expect(row.getByRole("button", { name: /Confirm/ })).toHaveCount(0);

  // Leave the sample store as it was.
  await row.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByRole("row").filter({ hasText: reason })).toHaveCount(0);
});

test("an address that does not exist stays inside the desk for staff", async ({ page }) => {
  await page.goto("/nothing/here");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to my desk" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "LOADOUT Dashboard" })).toBeVisible();
});

test.describe("shop and fulfilment", () => {
  test("the shop prices items in Ore and has no regions", async ({ page }) => {
    // The browser database is seeded, so this is the real catalogue: one searchable list whose rows open to stock, price and visibility.
    await page.goto("/shop");
    await expect(page.getByRole("heading", { name: "Shop", exact: true })).toBeVisible();
    await expect(page.getByText(/\d+ Ore/).first()).toBeVisible();
    await expect(page.getByText(/Showing 1-25 of \d+ items/)).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/region/i);
    // The shop-wide sale is set here: a whole percent and an optional end in UTC. Nothing is saved, so the shop's prices stay as seeded.
    await expect(page.getByRole("heading", { name: "Shop-wide sale" })).toBeVisible();
    await expect(page.getByLabel("Percent off")).toHaveAttribute("max", "40");
    await expect(page.getByLabel("Ends (UTC), optional")).toHaveAttribute("type", "datetime-local");
    const row = page.locator(".sp-row").first();
    await row.locator("summary").first().click();
    await expect(row.getByLabel(/Units left/).first()).toBeVisible();
    await expect(row.getByText(/Base price \(Ore\)/)).toBeVisible();
    // The old Item details address leads to the same list, keeping its search.
    await page.goto("/shop-detail?q=zzz-no-such-item");
    await expect(page).toHaveURL(/\/shop\?q=zzz-no-such-item$/);
    await expect(page.getByText("No item matches.")).toBeVisible();
  });

  test("the fulfilment desk filters by its six stages", async ({ page }) => {
    await page.goto("/fulfillment");
    const stages = page.getByRole("group", { name: "Stage", includeHidden: true });
    for (const stage of ["Placed", "Sourcing", "Ordered", "Shipped", "Delivered", "Cancelled"]) {
      await expect(stages.getByRole("checkbox", { name: stage, exact: true, includeHidden: true })).toHaveCount(1);
    }
  });
});

test.describe("accessibility", () => {
  const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
  // Rules skipped because of markup copied from Pixl byte for byte (reviewer-dash/ADJUSTMENTS.md). Each entry needs the rule and the
  // reason. Serious and critical issues from any other source stay visible.
  //   aria-required-attr: the resize divider on the desk is Pixl's ReviewSplit (role="separator", focusable) and has no aria-valuenow,
  //     which axe requires for a focusable separator. The copy keeps Pixl's markup; the arrow-key behaviour is covered above.
  const SKIPPED = ["aria-required-attr"];

  for (const scheme of ["dark", "light"] as const) {
    for (const [name, path] of [["queue", "/review"], ["desk", DESK]] as const) {
      test(`the ${name} has no WCAG 2.2 AA violations in ${scheme}`, async ({ page }) => {
        await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-display-theme", scheme);
        await page.evaluate(() => document.fonts.ready);
        const result = await new AxeBuilder({ page }).withTags(TAGS).disableRules(SKIPPED).analyze();
        expect(result.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s)`)).toEqual([]);
      });
    }
  }
});

for (const scheme of ["dark", "light"] as const) {
  test(`the sample note and the light/dark switch, which are LOADOUT's own, keep their contrast in ${scheme}`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
    await page.goto("/review");
    await expect(page.locator("html")).toHaveAttribute("data-display-theme", scheme);
    // The site-wide sentence lives behind the info button in the top bar.
    await page.getByRole("button", { name: "About the data on this site" }).click();
    await expect(page.locator(".reviewer-sample-note")).toBeVisible();
    const result = await new AxeBuilder({ page }).include(".reviewer-sample-note").include('button[title="Switch between light and dark"]').analyze();
    expect(result.violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  });
}

test.describe("a 320 px screen", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const [name, path] of [["queue", "/review"], ["desk", DESK]] as const) {
    test(`the ${name} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("a 390 px screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [name, path] of [["queue", "/review"], ["desk", DESK]] as const) {
    test(`the ${name} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("leaving a ship", () => {
  test("leaving for the queue inside the Undo window still sends the verdict", async ({ page }) => {
    await startReviewing(page);
    await page.getByLabel("Technical features").fill("A register VM with an assembler, a disassembler and a fuzzer that checks the interpreter never panics.");
    await page.getByLabel(/Why lower the hours/).fill("Six of the 43 hours show in commits and journals; the rest is not evidenced.");
    await page.getByLabel("Additional notes").fill("Originality, depth, execution and documentation checked on the repo; the hours stand.");
    await page.getByLabel("Note to the builder").fill("Nice work on the assembler. Keep it up!");
    await page.getByLabel("Note to the builder").press("Control+Enter");
    await expect(page.getByText("Sending your verdict in 5s")).toBeVisible();
    const failed: number[] = [];
    let actions = 0;
    page.on("response", (response) => {
      if (!response.request().headers()["next-action"]) return;
      actions += 1;
      if (response.status() >= 400) failed.push(response.status());
    });
    await page.getByRole("link", { name: "Review queue" }).first().click();
    await expect(page.getByText(/Ship #2043\./)).toBeVisible();
    await expect(page.getByText(/Couldn't send your verdict/)).toHaveCount(0);
    expect(actions).toBeGreaterThan(0);
    expect(failed).toEqual([]);
  });
});
