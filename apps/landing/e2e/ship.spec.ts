import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addJournalEntryViaPage, createProjectViaWizard, openProjectTab, openShipPage, saveProjectSettings, SHIP_ATTESTATION } from "./new-project-helper";

// The builder side of shipping (plans/proposals/platform-full-roadmap.md P2) as a focus task (brief .ulpi/design/workbench-flows.md): the
// Ship tab is an entry, the ship page holds the checklist, the two steps (check, then review), the lock that follows, and taking a ship
// back. Nothing here approves anything. The builder test account opens without sign-in locally. Each test makes its own draft project and
// deletes it through the UI at the end.
const STAFF_MODE = process.env.LOADOUT_E2E_STAFF === "true";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function createProject(page: Page, name: string) {
  await createProjectViaWizard(page, name);
}

async function deleteProject(page: Page, name: string) {
  await page.keyboard.press("Escape");
  await openProjectTab(page, "settings");
  await page.getByRole("button", { name: "Delete project..." }).click();
  await page.getByLabel(/to confirm/).fill(name);
  await page.getByRole("button", { name: "Permanently delete project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
}

test("the Ship tab is a thin entry; a draft with gaps shows its blockers on the ship page, ships once complete, locks, and can be taken back", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(150000);
  const name = `Ship check ${Date.now()}`;
  await createProject(page, name);
  // The Ship tab holds no checklist: one line and one way in.
  await openProjectTab(page, "ship");
  const entry = page.locator("#ship");
  await expect(entry.getByTestId("ship-entry-line")).toContainText("ship checks left");
  await expect(page.locator("#ship-checklist")).toHaveCount(0);
  const list = page.locator("#ship-checklist");
  const review = page.getByRole("button", { name: "Review submission" });
  try {
    await entry.getByRole("link", { name: "Review and submit" }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/[^/]+\/ship$/, { timeout: 30000 });
    // A focus page: a way back, no sidebar, the one primary action.
    await expect(page.getByRole("link", { name: `Back to ${name}` })).toHaveAttribute("href", /\?tab=ship$/);
    await expect(page.getByRole("navigation", { name: "Participant" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Review submission|Submit for review)$/ })).toHaveCount(1);
    // A bare draft: the blockers read in plain words and the button is off, with the first blocker as its reason.
    await expect(list.getByText("Write a description of at least 40 characters", { exact: false }).first()).toBeVisible();
    // The wizard always sets a track, so that blocker only belongs to old projects.
    await expect(list.getByText("Pick one of the four tracks", { exact: false })).toHaveCount(0);
    await expect(list.getByText("Add the public https address of your source code.")).toBeVisible();
    await expect(list.getByText("Write at least one journal entry about the work.")).toBeVisible();
    // Uploads off: the image check waits. Uploads on (LOADOUT_UPLOADS): it is a real check and shows its label.
    await expect(list.getByText("Waiting for uploads", { exact: false }).or(list.getByText("Journal entries have photos"))).toBeVisible();
    await expect(list.getByText("Waiting for Hackatime. It does not block you yet.")).toBeVisible();
    await expect(review).toBeDisabled();
    await expect(review).toHaveAccessibleDescription(/Write a description of at least 40 characters/);

    // Fill the gaps in the Settings tab.
    await openProjectTab(page, "journal");
    await saveProjectSettings(page, {
      description: "A small tool that turns a messy log file into a tidy table for quick reading.",
      // A real GitHub source with a README: other hosts fail closed in the README gate and would keep the button off.
      repoUrl: "https://github.com/jeremy341/loadout",
      track: "Tools",
    });
    await openShipPage(page);
    await expect(list.getByText("Write at least one journal entry about the work.")).toBeVisible({ timeout: 15000 });
    await expect(list.getByText("Pick one of the four tracks", { exact: false })).toHaveCount(0);

    // One journal entry with enough text for the hours it logs.
    await page.goto(new URL(page.url()).pathname.replace(/\/ship$/, ""));
    await addJournalEntryViaPage(page, {
      title: "Parsed the first file",
      body: "Read the log format, wrote a parser for the header lines and checked it against three sample files. The table now prints with aligned columns.",
      hours: 1,
    });
    await openShipPage(page);
    await expect(review).toBeEnabled({ timeout: 15000 });

    // Check step: the confirmation is an inline field error, not a dead button.
    await review.click();
    const tick = page.getByLabel(SHIP_ATTESTATION);
    await expect(tick).toBeFocused();
    await expect(tick).toHaveAttribute("aria-invalid", "true");
    await expect(tick).toHaveAccessibleDescription(/Confirm this is not school work/);
    await expect(page.getByRole("heading", { level: 2, name: "Review before you submit" })).toHaveCount(0);
    await tick.check();
    const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);

    // Review step: what will be sent, a way back, and the one primary action.
    await review.click();
    const heading = page.getByRole("heading", { level: 2, name: "Review before you submit" });
    await expect(heading).toBeFocused();
    await expect(page.locator(".pf-ship-summary")).toContainText(name);
    await expect(page.locator(".pf-ship-summary")).toContainText(SHIP_ATTESTATION);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel(SHIP_ATTESTATION)).toBeChecked();
    await review.click();
    await page.getByRole("button", { name: "Submit for review" }).click();

    // Submitted: back on the project's Ship tab, the status shows, and the project is locked.
    await expect(page).toHaveURL(/\?tab=ship$/, { timeout: 15000 });
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "submitted", { timeout: 15000 });
    await expect(page.locator(".pf-column-pill")).toHaveText("Submitted");
    await expect(page.locator("#ship").getByText("Submitted.", { exact: false })).toBeVisible();
    // Submitted: the journal is closed, so there is no New journal entry control at all.
    await expect(page.getByRole("button", { name: "New journal entry" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "New journal entry" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Delete entry/ })).toHaveCount(0);
    await openProjectTab(page, "settings");
    const locked = page.getByRole("region", { name: "Project details" });
    await expect(locked.getByRole("radio", { name: /Tools/ })).toBeDisabled();
    await expect(locked.getByRole("button", { name: "Save changes" })).toBeDisabled();

    // Taking it back works while nobody has picked it up.
    await openShipPage(page);
    await expect(page.getByText("Submitted. Nobody has picked it up yet", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Take it back" }).click();
    await expect(page.getByRole("button", { name: "Review submission" })).toBeEnabled({ timeout: 15000 });
    await openProjectTab(page, "ship");
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "draft");
    await expect(page.getByRole("link", { name: "New journal entry" }).first()).toBeVisible();
  } finally {
    // A failure above stays the reported error: a broken page can't be deleted from, so this gives up quickly.
    page.setDefaultTimeout(10000);
    await deleteProject(page, name).catch(() => undefined);
  }
});

// Edge cases around the same gate. Each makes its own draft, removes it in a finally, and never touches seeded accounts.
const EDGE_DESCRIPTION = "A small tool that turns a messy log file into a tidy table for quick reading.";
// The README gate only reads GitHub sources: any other host fails closed as "no README" and blocks the button. Use a real
// public repo with a README so a draft can be genuinely ready here (the same source project-journal.spec.ts uses).
const EDGE_REPO = "https://github.com/jeremy341/loadout";
const EDGE_ENTRY = {
  title: "Parsed the first file",
  body: "Read the log format, wrote a parser for the header lines and checked it against three sample files. The table now prints with aligned columns.",
  hours: 1,
};

// Gets a fresh draft to the point where the only thing left is the confirmation on the ship page. Returns the project's query-free URL.
async function makeReadyDraft(page: Page, name: string) {
  await createProject(page, name);
  await saveProjectSettings(page, { description: EDGE_DESCRIPTION, repoUrl: EDGE_REPO, track: "Tools" });
  await addJournalEntryViaPage(page, EDGE_ENTRY);
  const url = page.url().split("?")[0];
  await openShipPage(page);
  await expect(page.getByRole("button", { name: "Review submission" })).toBeEnabled({ timeout: 15000 });
  return url;
}

test("a ready draft with no source address stays blocked until one is saved", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(120000);
  const name = `No source ${Date.now()}`;
  await createProject(page, name);
  const list = page.locator("#ship-checklist");
  const review = page.getByRole("button", { name: "Review submission" });
  try {
    // Fill every gate requirement except the source address: no repoUrl is passed to the wizard or saved here.
    await saveProjectSettings(page, { description: EDGE_DESCRIPTION, track: "Tools" });
    await addJournalEntryViaPage(page, EDGE_ENTRY);
    await openShipPage(page);

    // The missing source is the one blocker: its checklist item fails and the button names it as the reason.
    await expect(list.locator('[data-code="source_required"]')).toHaveAttribute("data-state", "fail");
    await expect(list.getByText("Add the public https address of your source code.")).toBeVisible();
    await expect(review).toBeDisabled();
    await expect(review).toHaveAccessibleDescription(/Add the public https address of your source code/);

    // Saving a valid address flips that check to a pass and frees the button; nothing else changed.
    await page.goto(new URL(page.url()).pathname.replace(/\/ship$/, ""));
    await saveProjectSettings(page, { repoUrl: EDGE_REPO });
    await openShipPage(page);
    await expect(list.locator('[data-code="source_required"]')).toHaveCount(0);
    await expect(list.locator('[data-code="source_invalid"]')).toHaveAttribute("data-state", "pass");
    await expect(review).toBeEnabled({ timeout: 15000 });
  } finally {
    page.setDefaultTimeout(10000);
    await deleteProject(page, name).catch(() => undefined);
  }
});

test("submitting locks the journal writer and taking it back reopens it", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(120000);
  const name = `Journal lock ${Date.now()}`;
  let projectUrl = "";
  try {
    projectUrl = await makeReadyDraft(page, name);
    await page.getByLabel(SHIP_ATTESTATION).check();
    await page.getByRole("button", { name: "Review submission" }).click();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "submitted", { timeout: 15000 });

    // The writer refuses even on a direct visit: the lock note replaces the form while the project is submitted.
    await page.goto(`${projectUrl}/journal/new`);
    await expect(page.locator(".pf-journal-locked")).toHaveText(
      "This project is submitted, so its journal is locked. It opens again if a reviewer asks for changes.",
      { timeout: 15000 },
    );
    await expect(page.locator("form.pf-jw-form")).toHaveCount(0);

    // Take it back, then the same direct visit offers the writer again.
    await page.goto(`${projectUrl}/ship`);
    await page.getByRole("button", { name: "Take it back" }).click();
    await expect(page.getByRole("button", { name: "Review submission" })).toBeVisible({ timeout: 15000 });
    await page.goto(`${projectUrl}/journal/new`);
    await expect(page.locator("form.pf-jw-form")).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".pf-journal-locked")).toHaveCount(0);
  } finally {
    page.setDefaultTimeout(10000);
    await page.goto(projectUrl).catch(() => undefined);
    await deleteProject(page, name).catch(() => undefined);
  }
});

test("leaving the review step with Back keeps the confirmation, and leaving the page discards it without submitting", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(120000);
  const name = `Cancel ship ${Date.now()}`;
  let projectUrl = "";
  try {
    projectUrl = await makeReadyDraft(page, name);
    await page.getByLabel(SHIP_ATTESTATION).check();
    await page.getByRole("button", { name: "Review submission" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Review before you submit" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel(SHIP_ATTESTATION)).toBeChecked();

    // The back control returns to the Ship tab with nothing half-submitted.
    await page.getByRole("link", { name: `Back to ${name}` }).click();
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "draft");
    await expect(page.locator("#ship").getByText("Submitted.", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "New journal entry" }).first()).toBeVisible();

    // Opening the page again starts from a fresh, unticked confirmation.
    await openShipPage(page);
    await expect(page.getByLabel(SHIP_ATTESTATION)).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Review submission" })).toBeEnabled();
  } finally {
    page.setDefaultTimeout(10000);
    await page.goto(projectUrl).catch(() => undefined);
    await deleteProject(page, name).catch(() => undefined);
  }
});

test("a keyboard alone ships a ready draft from the ship page", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(120000);
  const name = `Keys ship ${Date.now()}`;
  let projectUrl = "";
  try {
    projectUrl = await makeReadyDraft(page, name);
    const tick = page.getByLabel(SHIP_ATTESTATION);
    await tick.focus();
    await page.keyboard.press("Space");
    await expect(tick).toBeChecked();
    await page.getByRole("button", { name: "Review submission" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Review before you submit" })).toBeFocused();
    await page.getByRole("button", { name: "Submit for review" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "submitted", { timeout: 15000 });
  } finally {
    page.setDefaultTimeout(10000);
    await page.goto(projectUrl).catch(() => undefined);
    await deleteProject(page, name).catch(() => undefined);
  }
});
