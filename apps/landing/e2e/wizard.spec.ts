import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createProjectViaWizard, openProjectTab } from "./new-project-helper";

// The project creation wizard at /dashboard/projects/new (briefs .ulpi/design/redesign-phase-2-wizard.md and project-create.md): one
// flow of five steps for every builder.
// Local development opens without sign-in as the builder test account. Every project made here is deleted through the project
// page at the end, so no rows are left behind. Screenshots go to the scratch folder, never into the repository.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SHOTS = process.env.LOADOUT_SHOT_DIR ?? "C:\\Users\\jerem\\AppData\\Local\\Temp\\loadout-shots";
mkdirSync(SHOTS, { recursive: true });
const STAFF_MODE = process.env.LOADOUT_E2E_STAFF === "true";

const IDEA = "A small packet router for my home network.";
const NAMES = ["track", "idea", "name", "links", "check"] as const;

async function setup(page: Page, width: number, height: number, scheme: "dark" | "light" = "dark", reduced = true) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference", colorScheme: scheme });
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
}

async function openWizard(page: Page) {
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
}

// Picks a track on the first step and stays on that step. Retried until the page has its script, because an early click does nothing.
async function pickTrack(page: Page, track = "Systems") {
  await expect(async () => {
    await page.getByRole("radio", { name: track, exact: true }).check();
    await expect(page.getByRole("radio", { name: track, exact: true })).toBeChecked({ timeout: 1000 });
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
}

const next = (page: Page) => page.getByRole("button", { name: /^(Next|Skip)$/ });

async function toStep(page: Page, step: number, options: { track?: string; title?: string } = {}) {
  await openWizard(page);
  if (step === 0) return;
  await pickTrack(page, options.track);
  await next(page).click();
  if (step === 1) return;
  await page.getByLabel("Your idea").fill(IDEA);
  await next(page).click();
  if (step === 2) return;
  await page.getByLabel("Project name").fill(options.title ?? "Mini router");
  await next(page).click();
  if (step === 3) return;
  await next(page).click();
}

async function deleteProject(page: Page, name: string) {
  await page.goto("/dashboard/projects");
  await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  await openProjectTab(page, "settings");
  await page.getByRole("button", { name: "Delete project..." }).click();
  await page.getByLabel(/to confirm/).fill(name);
  await page.getByRole("button", { name: "Permanently delete project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
}

// Sideways overflow of the page and of the room's own scroller: the room scrolls inside itself, so the page alone would hide a problem.
const overflow = (page: Page) =>
  page.evaluate(() => {
    const scroller = document.querySelector(".pf-wiz-scroll");
    const inner = scroller ? scroller.scrollWidth - scroller.clientWidth : 0;
    return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, inner);
  });

test.describe.configure({ mode: "default" });

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [320, 568],
] as const) {
  test(`each step shows at ${width}px with no sideways scroll`, async ({ page }) => {
    test.skip(STAFF_MODE, "participant pages are checked in builder mode");
    test.setTimeout(90000);
    await setup(page, width, height);
    const steps = page.getByRole("list", { name: "Steps" });
    await openWizard(page);
    // Five steps for everyone, with Track first (decision 1 of the create-flow spec).
    await expect(steps.getByRole("listitem")).toHaveCount(5);
    await expect(steps.getByRole("button", { name: /^Track/ })).toHaveAttribute("aria-current", "step");
    // The room is the whole screen: it is as wide as the viewport, its footer sits on the bottom edge and says where we are in words.
    const room = await page.locator(".pf-wiz").boundingBox();
    expect(room && Math.round(room.width)).toBe(width);
    const footer = await page.locator(".pf-wiz-footer").boundingBox();
    expect(footer && Math.round(footer.y + footer.height)).toBe(height);
    await expect(page.locator(".pf-wiz-bar-wrap > .pf-sr")).toHaveText("Step 1 of 5: Track");
    // A new draft starts with nothing chosen, so Next waits for a pick.
    for (const track of ["Tools", "Systems", "Compute", "Hardware"]) await expect(page.getByRole("radio", { name: track, exact: true })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    // The live project card belongs to the name step only.
    await expect(page.getByTestId("project-preview")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step1-track-${width}.png`) });

    await pickTrack(page);
    await expect(page.getByRole("radio", { name: "Systems", exact: true })).toBeChecked();
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step1-picked-${width}.png`) });
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeFocused();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => document.fonts.ready);
    const actionY = () => page.locator(".pf-wiz-footer").evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    const beforeTyping = await actionY();
    await page.getByLabel("Your idea").fill("Short");
    expect(Math.abs((await actionY()) - beforeTyping)).toBeLessThan(1);
    await page.getByLabel("Your idea").fill(IDEA);
    expect(Math.abs((await actionY()) - beforeTyping)).toBeLessThan(1);
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step2-idea-${width}.png`) });
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "What's it called?" })).toBeFocused();
    await page.getByLabel("Project name").fill("Mini router");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step3-name-${width}.png`) });
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "Link it up" })).toBeFocused();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step4-links-${width}.png`) });
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeFocused();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: join(SHOTS, `redesign-p2-step5-check-${width}.png`) });
    // Nothing was created, so there is nothing to clean up. Leaving drops the saved draft.
    await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
  });
}

test("all four parts sit on the first step, and picking Hardware only renames step four", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  const steps = page.getByRole("list", { name: "Steps" });
  for (const track of ["Tools", "Systems", "Compute", "Hardware"]) await expect(page.getByRole("radio", { name: track, exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Software" })).toHaveCount(0);
  await expect(page.getByText("Decide later")).toHaveCount(0);
  // The requisition ladder is draft copy and is not printed on the track step.
  await expect(page.getByText(/Requisition levels at/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(async () => {
    await page.getByRole("radio", { name: "Compute", exact: true }).check();
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(steps.getByRole("listitem")).toHaveCount(5);
  await expect(steps.getByRole("button", { name: /^Links/ })).toBeVisible();
  // Hardware is a part on the same step: still five steps, and the fourth reads Build.
  await page.getByRole("radio", { name: "Hardware", exact: true }).check();
  await expect(steps.getByRole("listitem")).toHaveCount(5);
  await expect(steps.getByRole("button", { name: /^Build/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the room has its own Close (an X), no Display button, hides the platform frame's Display row and keeps one filled button", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  await expect(page.getByRole("button", { name: "Display" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Close" })).toBeVisible();
  await expect(page.locator(".pf-focus-tools")).toBeHidden();
  // Footer: Back is absent on the first step, Next is the only visible filled button (the closed leave sheet keeps its own in the page).
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await expect(page.locator('.pf-wiz [data-variant="primary"]:visible')).toHaveCount(1);
  await pickTrack(page);
  await next(page).click();
  await expect(page.locator(".pf-wiz-bar-wrap > .pf-sr")).toHaveText("Step 2 of 5: Idea");
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(page.locator('.pf-wiz [data-variant="primary"]:visible')).toHaveCount(1);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the labelled progress reopens each finished step and the check step comes back with the answers", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 4, { title: "Edit me" });
  await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeVisible();
  await expect(page.locator(".pf-wiz-bar-wrap > .pf-sr")).toHaveText("Step 5 of 5: Check");
  await expect(page.getByRole("button", { name: "Create project" })).toBeVisible();
  for (const [step, heading] of [
    [/^Name/, "What's it called?"],
    [/^Idea/, "What's your idea?"],
    [/^Track/, "Which track is it?"],
    [/^Links/, "Link it up"],
  ] as const) {
    await page.getByRole("list", { name: "Steps" }).getByRole("button", { name: step }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.getByRole("button", { name: /^Check/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeVisible();
  }
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("Next with no track says one thing and puts focus on the first part", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  await expect(page.getByText("Pick a track to continue.")).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "Next" }).click({ force: true });
    await expect(page.locator(".ui-inline-error", { hasText: "Pick a track to continue." })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).toBeFocused();
  // The old wordings are gone from the screen.
  await expect(page.getByText(/Pick a kind|Pick a track to go on|Pick a track\./)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("each part is named by its track and described by its build line", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  const tools = page.getByRole("radio", { name: "Tools", exact: true });
  await expect(tools).toHaveAccessibleDescription(/Build a command-line tool that removes a step you keep repeating\./);
  await expect(page.getByRole("radio", { name: "Hardware", exact: true })).toHaveAccessibleDescription(/Build a custom circuit board or a robot\./);
  await expect(page.getByRole("group", { name: "Track" })).toBeVisible();
});

test("a spark fills the idea, More ideas rotates, and Undo brings back what was there", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 1);
  const idea = page.getByLabel("Your idea");
  const sparks = page.locator(".pf-wiz-spark");
  await expect(sparks).toHaveCount(3);
  const first = await sparks.allTextContents();
  await sparks.first().click();
  const wrote = await idea.inputValue();
  expect(wrote.toLowerCase()).toBe(first[0].toLowerCase());
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  await expect(page.getByText(`${wrote.length} / 500`)).toBeVisible();

  // Rotation: the next three are different from these three.
  await page.getByRole("button", { name: "More ideas" }).click();
  const second = await sparks.allTextContents();
  expect(second.filter((line) => first.includes(line))).toHaveLength(0);

  // A second spark over typed text offers Undo.
  await idea.fill("My own words for this one.");
  await sparks.first().click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(idea).toHaveValue("My own words for this one.");
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the idea needs 10 characters and says so, and short text under 40 gets the ship hint", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 1);
  const idea = page.getByLabel("Your idea");
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await idea.fill("Too short");
  // Next is aria-disabled while the idea is short. A press is still accepted: it says what is missing and keeps the builder here.
  await page.getByRole("button", { name: "Next" }).click({ force: true });
  await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeVisible();
  await expect(page.getByText("Write at least 10 characters.")).toBeVisible();
  await expect(idea).toHaveAttribute("aria-invalid", "true");
  await expect(idea).toHaveAccessibleDescription(/Write at least 10 characters/);
  await idea.fill("A slightly longer idea");
  await expect(page.getByText("Reviewers read at least 40 characters before you submit.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the preview card follows the name, the idea and the track", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 2, { track: "Compute" });
  const card = page.getByTestId("project-preview");
  await expect(card).toContainText("untitled");
  await expect(card).toContainText("Compute");
  await expect(card).toContainText(IDEA);
  await page.getByLabel("Project name").fill("Neural scratchpad");
  await expect(card).toContainText("Neural scratchpad");
  await expect(card).not.toContainText("untitled");
  await expect(page.getByText("17 / 80")).toBeVisible();
  await expect(page.getByText(/is public|personal details/i)).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the links step is optional, checks the addresses and shows a neutral coding-hours row with no invented projects", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 3);
  // Coding hours wait to connect: a plain row that never blocks, shows no number, and lists no invented projects.
  const hours = page.getByRole("region", { name: "Coding hours" });
  await expect(hours).toContainText("Waiting to connect. Optional.");
  await expect(hours).toContainText("They do not stop you creating or submitting.");
  await expect(hours).not.toContainText(/\d/);
  await expect(hours.getByRole("link", { name: "Try again" })).toHaveCount(0);
  await expect(hours.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Your Hackatime projects" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
  const repo = page.getByLabel("Source address");
  await repo.fill("http://github.com/example/router");
  await repo.blur();
  await expect(page.getByText("The source link must start with https://.")).toBeVisible();
  await expect(repo).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
  await repo.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Link it up" })).toBeVisible();
  await repo.fill("https://github.com/example/router");
  await repo.blur();
  await expect(page.getByText("The source link must start with https://.")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the hardware path shows the build-file checklist, with Not yet in words and no Lapse", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  await pickTrack(page, "Hardware");
  await next(page).click();
  await page.getByLabel("Your idea").fill("A line following robot.");
  await next(page).click();
  await page.getByLabel("Project name").fill("Line bot");
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Build files" })).toBeFocused();
  await expect(page.getByText("None of them are needed to create the project.", { exact: false })).toBeVisible();
  const list = page.getByRole("list", { name: "Build files" });
  await expect(list.getByRole("listitem")).toHaveText([
    /Bill of materials.*Not yet/,
    /STEP file of the parts.*Not yet/,
    /CAD source, or an Onshape link.*Not yet/,
    /README with an image.*Not yet/,
  ]);
  // Nothing is met while the project is being created, so there is no tick and no cross.
  await expect(list.locator("img")).toHaveCount(0);
  // No Lapse button or Lapse text anywhere on the creation screen, and no coding-hours row for hardware.
  await expect(page.getByText(/Lapse/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Lapse/i })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Coding hours" })).toBeHidden();
  // The step is optional: Skip goes on, and Create is never held up by the build files.
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Create project" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the check step shows the track and the build check, Create lands on the new project's page, and the next project opens with that track picked", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(90000);
  await setup(page, 1440, 900);
  const name = `Wizard check ${Date.now()}`;
  await toStep(page, 2);
  await page.getByLabel("Project name").fill(name);
  await next(page).click();
  await page.getByLabel("Source address").fill("https://github.com/example/router");
  await next(page).click();
  const review = page.getByRole("heading", { level: 1, name: "Ready to start?" });
  await expect(review).toBeVisible();
  // Clicking Skip or Next on the links step must never create the project: only Create project does.
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/\/dashboard\/projects\/new$/);
  const summary = page.locator(".pf-wiz-summary");
  // The card says the track, name and idea; the rows under it say the two addresses.
  const card = page.getByTestId("project-preview");
  await expect(card).toContainText("Systems");
  await expect(card).toContainText(name);
  await expect(card).toContainText(IDEA);
  await expect(summary).toContainText("https://github.com/example/router");
  await page.getByRole("button", { name: "Create project" }).click({ noWaitAfter: true });
  try {
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("Project created. Write your first journal entry when you start work.")).toBeVisible();
    await expect(page.locator(".pf-column-pill")).toHaveText("Draft");
    await expect(page.locator(".pf-column-tag")).toHaveText("Systems");
    await expect(page.locator(".pf-op-desc")).toHaveText(IDEA);
    await page.screenshot({ path: join(SHOTS, "redesign-p2-created-1440.png") });
    // The saved draft is gone and the browser now remembers the track, so the grid tile opens the same steps with it picked and labelled.
    await page.goto("/dashboard/projects");
    await page.getByTestId("new-project").click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/new$/);
    await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("radio", { name: "Systems", exact: true })).toBeChecked();
    await expect(page.getByText("Your last track")).toHaveCount(1);
    await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem")).toHaveCount(5);
  } finally {
    await deleteProject(page, name);
  }
});

test("a refresh keeps the draft and Close asks before it throws it away", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 2, { title: "Half done" });
  await page.getByLabel("Project name").fill("Half done");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "What's it called?" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByLabel("Project name")).toHaveValue("Half done");
  await page.getByRole("link", { name: /Close/ }).click();
  const dialog = page.getByRole("dialog", { name: "Leave without creating?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Leaving clears what you typed here. No project is made.")).toBeVisible();
  // Stay is the one filled button; Leave is plain text.
  await expect(dialog.getByRole("button", { name: "Stay" })).toHaveAttribute("data-variant", "primary");
  await expect(dialog.getByRole("button", { name: "Leave" })).toHaveAttribute("data-variant", "text");
  await dialog.getByRole("button", { name: "Stay" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: /Close/ })).toBeFocused();
  await expect(page.getByLabel("Project name")).toHaveValue("Half done");
  await page.getByRole("link", { name: /Close/ }).click();
  await dialog.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
});

test("a keyboard alone finishes every step and focus follows the heading", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(90000);
  await setup(page, 1440, 900);
  const name = `Keys check ${Date.now()}`;
  await openWizard(page);
  // Wait for the script before typing keys.
  await expect(async () => {
    await page.getByRole("radio", { name: "Hardware", exact: true }).check();
    await expect(next(page)).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  // Arrow keys move through the four parts as one radio group and select as they go; Enter then moves to the Idea step.
  await page.getByRole("radio", { name: "Hardware", exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: "Compute", exact: true })).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Your idea")).toBeFocused();
  await page.keyboard.type("A tool that tidies my notes.");
  // Enter is a new line in the idea box (owner, 22 Nov 2026); the builder moves on with Next.
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's it called?" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Project name")).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Link it up" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Source address")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeFocused();
  const create = page.getByRole("button", { name: "Create project" });
  await create.focus();
  await page.keyboard.press("Enter");
  try {
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  } finally {
    await deleteProject(page, name);
  }
});

test("step buttons go back to a finished step and never forward past an invalid one", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await toStep(page, 2);
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(steps.getByRole("button", { name: /^Check/ })).toBeDisabled();
  await steps.getByRole("button", { name: /^Track/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Systems", exact: true })).toBeChecked();
  // The Idea step is finished too, and it kept what was typed.
  await steps.getByRole("button", { name: /^Idea/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeFocused();
  await expect(page.getByLabel("Your idea")).toHaveValue(IDEA);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

for (const scheme of ["dark", "light"] as const) {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`axe finds nothing on any of the five steps at ${width}px in ${scheme}`, async ({ page }) => {
      test.skip(STAFF_MODE, "participant pages are checked in builder mode");
      test.setTimeout(120000);
      await setup(page, width, height, scheme);
      for (let step = 0; step < NAMES.length; step += 1) {
        if (step === 0) await openWizard(page);
        else if (step === 1) {
          await pickTrack(page);
          await next(page).click();
        } else if (step === 2) {
          await page.getByLabel("Your idea").fill(IDEA);
          await next(page).click();
        } else if (step === 3) {
          await page.getByLabel("Project name").fill("Axe router");
          await next(page).click();
        } else {
          await next(page).click();
        }
        await expect(page.getByRole("heading", { level: 1, name: /^(Which track is it\?|What's your idea\?|What's it called\?|Link it up|Ready to start\?)$/ })).toBeVisible();
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `step ${NAMES[step]}: ${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        if (scheme === "light") await page.screenshot({ path: join(SHOTS, `redesign-p2-step${step + 1}-${NAMES[step]}-${width}-light.png`) });
      }
      await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
    });

    test(`axe finds nothing on the hardware build step and its check step at ${width}px in ${scheme}`, async ({ page }) => {
      test.skip(STAFF_MODE, "participant pages are checked in builder mode");
      test.setTimeout(90000);
      await setup(page, width, height, scheme);
      await toStep(page, 3, { track: "Hardware" });
      await expect(page.getByRole("heading", { level: 1, name: "Build files" })).toBeVisible();
      const build = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(build.violations.map((v) => `hardware build: ${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await next(page).click();
      await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeVisible();
      const check = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(check.violations.map((v) => `hardware check: ${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
    });
  }
}

test("with motion allowed the step change still lands on the heading, and the page does not scroll sideways at 320", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 320, 568, "dark", false);
  await openWizard(page);
  await pickTrack(page);
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's your idea?" })).toBeFocused();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("a saved draft with no track stays on the track step", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  // A draft with a name and an idea but no track.
  await page.goto("/dashboard/projects");
  await page.evaluate(() => sessionStorage.setItem("loadout-new-project", JSON.stringify({ track: "", description: "A valid idea that is long enough.", title: "No track", repoUrl: "", demoUrl: "" })));
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
  await expect(next(page)).toBeDisabled();
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("the first run has no lock-in decoration: picking a part adds nothing but its own selected state", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900, "dark", false);
  await openWizard(page);
  await expect(async () => {
    await page.getByRole("radio", { name: "Systems", exact: true }).check();
    await expect(page.getByRole("radio", { name: "Systems", exact: true })).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(page.locator(".pf-wiz-burst, [data-burst]")).toHaveCount(0);
  // Choosing a part never animates its position.
  const tile = page.locator(".pf-wiz-kind", { has: page.getByRole("radio", { name: "Systems", exact: true }) });
  expect(await tile.evaluate((element) => element.getAnimations().length)).toBe(0);
  // Only the chosen part says "Selected"; the other three carry no state word.
  await expect(tile.locator(".pf-wiz-tstate")).toHaveText("Selected");
  await expect(page.locator(".pf-wiz-tstate")).toHaveText(["", "Selected", "", ""]);
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

const remember = (page: Page, track: string) => page.addInitScript((value) => localStorage.setItem("loadout-new-project-last", JSON.stringify({ track: value })), track);

test("a returning builder gets the same five steps with the last track picked and labelled, and nothing is silent", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await remember(page, "Compute");
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
  // The same flow as a first run: the progress and the same fields. There is no compact page.
  await expect(page.getByTestId("wizard-compact")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem")).toHaveCount(5);
  // The remembered track is picked after mount, labelled under that part only, and described to a screen reader.
  const compute = page.getByRole("radio", { name: "Compute", exact: true });
  await expect(compute).toBeChecked({ timeout: 15000 });
  await expect(page.getByText("Your last track")).toHaveCount(1);
  await expect(compute).toHaveAccessibleDescription(/Your last track/);
  for (const track of ["Tools", "Systems", "Hardware"]) await expect(page.getByRole("radio", { name: track, exact: true })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // It is a pick the builder can see and change, not something typed: no draft is saved and no notice appears after a refresh.
  expect(await page.evaluate(() => sessionStorage.getItem("loadout-new-project"))).toBeNull();
  await page.reload();
  await expect(compute).toBeChecked({ timeout: 15000 });
  await expect(page.getByText("Draft restored")).toHaveCount(0);
  // Close leaves at once: there is nothing typed to lose.
  await page.getByRole("link", { name: /Close/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
});

test("applying the remembered track moves nothing on the page", async ({ page, browser }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await openWizard(page);
  const fresh = await page.locator(".pf-wiz-tracks").evaluate((element) => element.getBoundingClientRect().height);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: "test-results/storage.json" });
  try {
    const returning = await context.newPage();
    await returning.addInitScript(() => localStorage.setItem("loadout-new-project-last", JSON.stringify({ track: "Tools" })));
    await returning.goto("/dashboard/projects/new");
    await expect(returning.getByRole("radio", { name: "Tools", exact: true })).toBeChecked({ timeout: 30000 });
    const remembered = await returning.locator(".pf-wiz-tracks").evaluate((element) => element.getBoundingClientRect().height);
    expect(Math.abs(remembered - fresh)).toBeLessThan(1);
  } finally {
    await context.close();
  }
});

test("a returning builder who picks another track makes it their own, and Close then asks", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await remember(page, "Compute");
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("radio", { name: "Compute", exact: true })).toBeChecked({ timeout: 30000 });
  await expect(async () => {
    await page.getByRole("radio", { name: "Tools", exact: true }).check();
    await expect(page.getByRole("radio", { name: "Tools", exact: true })).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  // The label stays with the last track, not the new pick.
  await expect(page.getByText("Your last track")).toHaveCount(1);
  await expect(page.getByRole("radio", { name: "Compute", exact: true })).toHaveAccessibleDescription(/Your last track/);
  await page.getByRole("link", { name: /Close/ }).click();
  await expect(page.getByRole("dialog", { name: "Leave without creating?" })).toBeVisible();
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/, { timeout: 15000 });
});

test("a remembered Hardware builder sees Build as the fourth step, and switching to a software part renames it", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await remember(page, "Hardware");
  await page.goto("/dashboard/projects/new");
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(page.getByRole("radio", { name: "Hardware", exact: true })).toBeChecked({ timeout: 30000 });
  await expect(steps.getByRole("button", { name: /^Build/ })).toBeVisible();
  await expect(async () => {
    await page.getByRole("radio", { name: "Tools", exact: true }).check();
    await expect(steps.getByRole("button", { name: /^Links/ })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(steps.getByRole("listitem")).toHaveCount(5);
});

test("a nothing or invalid memory picks nothing, and a restored draft wins over the memory", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await page.addInitScript(() => localStorage.setItem("loadout-new-project-last", JSON.stringify({ track: "Poetry" })));
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(page.getByText("Your last track")).toHaveCount(0);
  for (const track of ["Tools", "Systems", "Compute", "Hardware"]) await expect(page.getByRole("radio", { name: track, exact: true })).not.toBeChecked();

  // A draft from this session wins: its track is picked, the remembered one is only labelled.
  await page.addInitScript(() => localStorage.setItem("loadout-new-project-last", JSON.stringify({ track: "Compute" })));
  await page.goto("/dashboard/projects");
  await page.evaluate(() => sessionStorage.setItem("loadout-new-project", JSON.stringify({ track: "Tools", description: "A valid idea that is long enough.", title: "Draft wins", repoUrl: "", demoUrl: "", step: 0 })));
  await page.goto("/dashboard/projects/new");
  await expect(page.getByText("Draft restored")).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Compute", exact: true })).not.toBeChecked();
  await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
});

test("Start over after a restored draft clears the answers and returns to the first step", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await page.goto("/dashboard/projects");
  await page.evaluate(() => sessionStorage.setItem("loadout-new-project", JSON.stringify({ track: "Tools", description: "A valid idea that is long enough.", title: "Start over", repoUrl: "", demoUrl: "", step: 2 })));
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "What's it called?" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Draft restored")).toBeVisible();
  // A restored draft does not pull focus to the heading.
  await expect(page.getByRole("heading", { level: 1, name: "What's it called?" })).not.toBeFocused();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Tools", exact: true })).not.toBeChecked();
  expect(await page.evaluate(() => sessionStorage.getItem("loadout-new-project"))).toBeNull();
});

for (const scheme of ["dark", "light"] as const) {
  for (const returning of [false, true]) {
    test(`${returning ? "returning builder" : "first run"} keeps typing steady at 320px with 200% text in ${scheme}`, async ({ page }) => {
      test.skip(STAFF_MODE, "participant pages are checked in builder mode");
      test.setTimeout(90000);
      await setup(page, 320, 844, scheme);
      await page.addInitScript((remembered) => {
        localStorage.setItem("loadout-reading-size", "200");
        localStorage.setItem("loadout-larger-controls", "true");
        if (remembered) localStorage.setItem("loadout-new-project-last", JSON.stringify({ track: "Compute" }));
      }, returning);
      await toStep(page, 1);
      await page.evaluate(() => document.fonts.ready);
      const actionY = () => page.locator(".pf-wiz-footer").evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
      const beforeIdea = await actionY();
      for (const idea of ["Short", IDEA, "A".repeat(500)]) {
        await page.getByLabel("Your idea").fill(idea);
        expect(Math.abs((await actionY()) - beforeIdea)).toBeLessThan(1);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
      await next(page).click();
      const beforeName = await actionY();
      await page.getByLabel("Project name").fill("A".repeat(80));
      expect(Math.abs((await actionY()) - beforeName)).toBeLessThan(1);
      await expect(page.getByTestId("project-preview")).toBeVisible();
      await expect(page.getByTestId("project-preview")).toContainText("A".repeat(80));
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations.map((violation) => violation.id)).toEqual([]);
      await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
    });
  }
}

test("a request that fails shows the failed-request alert, keeps the answers and sends again on the next press", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(90000);
  await setup(page, 1440, 900);
  const name = `Retry check ${Date.now()}`;
  await toStep(page, 4, { title: name });
  await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeVisible();
  // The action posts to the page itself. Refuse the post once, as a dropped connection would.
  let refused = 0;
  await page.route("**/dashboard/projects/new", async (route) => {
    if (route.request().method() === "POST" && refused === 0) {
      refused += 1;
      await route.abort("connectionfailed");
      return;
    }
    await route.continue();
  });
  const create = page.getByRole("button", { name: "Create project" });
  await create.click({ noWaitAfter: true });
  const alert = page.getByRole("alert").filter({ hasText: "Could not create the project." });
  await expect(alert).toContainText("Nothing was saved, and what you typed is still here.");
  await expect(page.getByRole("heading", { level: 1, name: "Ready to start?" })).toBeVisible();
  await expect(create).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("loadout-new-project"))).toContain(name);
  await create.click({ noWaitAfter: true });
  try {
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
  } finally {
    await deleteProject(page, name);
  }
});

test("with storage blocked the wizard opens on the first step with nothing picked and still works", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  await setup(page, 1440, 900);
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
    Storage.prototype.removeItem = blocked;
  });
  await page.goto("/dashboard/projects/new");
  await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Your last track")).toHaveCount(0);
  await expect(async () => {
    await page.getByRole("radio", { name: "Systems", exact: true }).check();
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
});

test("a project made once opens the same steps next time with its track picked, and the second project can be made from them", async ({ page }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(150000);
  await setup(page, 1440, 900);
  const first = `Wizard first ${Date.now()}`;
  const second = `Wizard second ${Date.now()}`;
  await createProjectViaWizard(page, first);
  try {
    await page.goto("/dashboard/projects/new");
    await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("radio", { name: "Systems", exact: true })).toBeChecked({ timeout: 15000 });
    await expect(page.getByText("Your last track")).toHaveCount(1);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await page.getByLabel("Your idea").fill(IDEA);
    await next(page).click();
    await page.getByLabel("Project name").fill(second);
    await next(page).click();
    await next(page).click();
    await page.getByRole("button", { name: "Create project" }).click({ noWaitAfter: true });
    await expect(page.getByRole("heading", { level: 1, name: second })).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".pf-column-tag")).toHaveText("Systems");
    await deleteProject(page, second);
  } finally {
    await deleteProject(page, first).catch(() => undefined);
  }
});

// The steps run on a mine rail (brief .ulpi/design/project-create.md): a drawing screen readers skip, the step names in words under it.
const railParts = (page: Page) =>
  page.locator(".pf-wiz-rail-art").evaluate((art) => {
    const box = (selector: string) => art.querySelector(selector)!.getBoundingClientRect();
    const cart = art.querySelector<HTMLImageElement>('img[data-sprite="ore-cart"]')!;
    const current = document.querySelector('.pf-wiz-rail-steps [aria-current="step"]')!.getBoundingClientRect();
    return {
      hidden: art.getAttribute("aria-hidden"),
      cart: cart.getBoundingClientRect().toJSON() as DOMRect,
      natural: cart.naturalWidth,
      gold: box('[data-part="done"]').right,
      end: box(".pf-wiz-rail-end").right,
      railRight: art.getBoundingClientRect().right,
      currentMiddle: current.left + current.width / 2,
    };
  });

for (const [width, height, artPixel] of [
  [1440, 900, 3],
  [390, 844, 2],
] as const) {
  test(`the cart stands over the current step at ${width}px, on gold track as far as the builder has come`, async ({ page }) => {
    test.skip(STAFF_MODE, "participant pages are checked in builder mode");
    await setup(page, width, height, "light");
    await openWizard(page);
    await expect(page.getByRole("heading", { level: 1, name: "Which track is it?" })).toHaveCSS("text-align", "center");
    for (const [step, label] of [
      [0, "Track"],
      [1, "Idea"],
      [2, "Name"],
    ] as const) {
      if (step === 1) await pickTrack(page);
      if (step > 0) {
        if (step === 2) await page.getByLabel("Your idea").fill(IDEA);
        await next(page).click();
        await expect(page.locator(".pf-wiz-bar-wrap > .pf-sr")).toHaveText(`Step ${step + 1} of 5: ${label}`);
      }
      const parts = await railParts(page);
      expect(parts.hidden).toBe("true");
      // Whole art pixels: the 16-pixel cart (a 32px file) is drawn at a whole multiple, never smoothed in between.
      expect(parts.natural).toBe(32);
      expect(parts.cart.width).toBe(16 * artPixel);
      // The cart stands over the middle of the step it names, and the laid track reaches under both of its wheels.
      expect(Math.abs(parts.cart.x + parts.cart.width / 2 - parts.currentMiddle)).toBeLessThanOrEqual(1);
      expect(parts.gold).toBeGreaterThanOrEqual(parts.cart.x + parts.cart.width - 1);
      expect(parts.gold).toBeLessThan(parts.end);
      // The line always runs on to the buffer at its end, so the track ahead never reads as cut off.
      expect(Math.round(parts.end)).toBe(Math.round(parts.railRight));
    }
    // The name step's project preview sits on the same middle line as its question.
    const middle = (target: Locator) => target.evaluate((element) => element.getBoundingClientRect().left + element.getBoundingClientRect().width / 2);
    expect(Math.abs((await middle(page.locator(".pf-wiz-draft"))) - (await middle(page.getByRole("heading", { level: 1 }))))).toBeLessThanOrEqual(1);
    // A passed step says so in words, not only with its tick.
    await expect(page.getByRole("list", { name: "Steps" }).getByRole("button", { name: "Track, done" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Steps" }).getByRole("button", { name: "Name, current step" })).toHaveAttribute("aria-current", "step");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => sessionStorage.removeItem("loadout-new-project"));
  });
}
