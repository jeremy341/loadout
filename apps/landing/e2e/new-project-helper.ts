import { expect, type Page } from "@playwright/test";

export type WizardTrack = "Tools" | "Systems" | "Compute" | "Hardware";

type ProjectLinks = { repoUrl?: string; demoUrl?: string };
type NewProject = ProjectLinks & { name: string; idea: string; track: WizardTrack };

async function fillLinks(page: Page, links: ProjectLinks, repoLabel: string | RegExp, demoLabel: string | RegExp) {
  if (links.repoUrl) await page.getByLabel(repoLabel).fill(links.repoUrl);
  if (links.demoUrl) await page.getByLabel(demoLabel).fill(links.demoUrl);
}

async function chooseOnCompactPage(page: Page, track: WizardTrack) {
  if (track === "Hardware") {
    await page.getByRole("radio", { name: "Hardware", exact: true }).click();
    return;
  }
  await page.getByRole("radio", { name: "Software", exact: true }).click();
  await page.getByRole("radio", { name: track, exact: true }).click();
}

// The one-page form a returning browser gets. The first click is retried until the page has loaded its script.
async function fillCompactPage(page: Page, project: NewProject) {
  await expect(page.getByTestId("wizard-compact")).toBeVisible({ timeout: 30000 });
  await expect(async () => {
    await chooseOnCompactPage(page, project.track);
    await expect(page.getByRole("radio", { name: project.track, exact: true })).toHaveAttribute("aria-checked", "true", { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.getByLabel("Your idea").fill(project.idea);
  await page.getByLabel("Project name").fill(project.name);
  await fillLinks(page, project, /^Source address/, /^Demo address/);
}

async function chooseInSteps(page: Page, track: WizardTrack) {
  if (track === "Hardware") {
    await page.getByRole("radio", { name: /^Hardware/ }).check();
    return;
  }
  // Software has its own Track step after the kind step.
  const software = page.getByRole("radio", { name: /^Software/ });
  if (await software.isVisible()) {
    await software.check();
    await page.getByRole("button", { name: /^(Next|Skip)$/ }).click();
  }
  await page.getByRole("radio", { name: new RegExp(`^${track}`) }).check();
}

// The six steps a fresh browser gets, up to the review step.
async function walkSteps(page: Page, project: NewProject) {
  const next = page.getByRole("button", { name: /^(Next|Skip)$/ });
  await expect(page.getByRole("heading", { level: 1, name: "What kind of project is it?" })).toBeVisible({ timeout: 30000 });
  await expect(async () => {
    await chooseInSteps(page, project.track);
    await expect(next).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await next.click();
  await page.getByLabel("Your idea").fill(project.idea);
  await next.click();
  await page.getByLabel("Project name").fill(project.name);
  await next.click();
  await fillLinks(page, project, "Source address", "Demo address");
  await next.click();
}

// Makes a project through the creation wizard and ends on the new project's page. Used by every spec that needs a project.
// The default idea is under 40 characters on purpose, so the ship gate still asks for a longer description. The first click is retried until the page has loaded its script, because a click before that does nothing.
export async function createProjectViaWizard(
  page: Page,
  name: string,
  options: { track?: WizardTrack; idea?: string; repoUrl?: string; demoUrl?: string } = {},
) {
  const project: NewProject = { ...options, name, track: options.track ?? "Systems", idea: options.idea ?? "A small test project." };
  await page.goto("/dashboard/projects/new");
  // A browser that has made a project before remembers its kind and track and opens the compact page; a fresh one gets the steps.
  const remembered = await page.evaluate(() => window.localStorage.getItem("loadout-new-project-last")).catch(() => null);
  await (remembered ? fillCompactPage(page, project) : walkSteps(page, project));
  // The click starts a navigation to the new page; do not wait for it here, the heading below does.
  await page.getByRole("button", { name: "Create project" }).click({ noWaitAfter: true });
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
}

export type ProjectTab = "journal" | "ship" | "toolbelt" | "settings";
const TAB_LABEL: Record<ProjectTab, string> = { journal: "Journal", ship: "Ship", toolbelt: "Toolbelt", settings: "Settings" };

// Opens a tab of the project page you are on by its address (?tab=), so it works before the page has loaded its script.
export async function openProjectTab(page: Page, tab: ProjectTab) {
  const url = new URL(page.url());
  url.pathname = url.pathname.replace(/\/ship$/, "");
  url.searchParams.delete("created");
  if (tab === "journal") url.searchParams.delete("tab");
  else url.searchParams.set("tab", tab);
  await page.goto(url.pathname + url.search);
  await expect(page.getByRole("tab", { name: TAB_LABEL[tab], exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 30000 });
}

// Fills the Settings tab form. Only the fields given are changed. Does not press Save.
export async function fillProjectSettings(page: Page, fields: { name?: string; description?: string; repoUrl?: string; demoUrl?: string; track?: WizardTrack }) {
  const form = page.getByRole("region", { name: "Project details" });
  if (fields.name !== undefined) await form.getByLabel("Project name").fill(fields.name);
  if (fields.description !== undefined) await form.getByLabel(/^Description/).fill(fields.description);
  if (fields.repoUrl !== undefined) await form.getByLabel(/^Source code address/).fill(fields.repoUrl);
  if (fields.demoUrl !== undefined) await form.getByLabel(/^Demo address/).fill(fields.demoUrl);
  if (fields.track) await form.getByRole("radio", { name: new RegExp(`^${fields.track}`) }).check();
}

// Opens Settings, fills the form and saves it, then waits for the saved line.
export async function saveProjectSettings(page: Page, fields: Parameters<typeof fillProjectSettings>[1]) {
  await openProjectTab(page, "settings");
  await fillProjectSettings(page, fields);
  await page.getByRole("region", { name: "Project details" }).getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("region", { name: "Project details" }).getByRole("status")).toHaveText("Saved.", { timeout: 15000 });
}

// Writes one journal entry on the full page writer (/dashboard/projects/[id]/journal/new) and ends back on the project page.
// hours may be a decimal in quarter hours, such as 2.5. Starts on the project page, where the New journal entry link lives.
export async function addJournalEntryViaPage(page: Page, entry: { title: string; body: string; hours: number }) {
  await page.getByRole("link", { name: "New journal entry" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "New journal entry" })).toBeVisible({ timeout: 30000 });
  const whole = Math.floor(entry.hours);
  const minutes = Math.round((entry.hours - whole) * 60);
  await page.getByLabel("Title").fill(entry.title);
  await page.getByLabel("What did you work on?").fill(entry.body);
  await page.getByLabel("Hours", { exact: true }).fill(String(whole));
  await page.getByLabel("Minutes", { exact: true }).selectOption(String(minutes));
  await page.getByRole("button", { name: "Save journal entry" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects\/[^/]+(\?.*)?$/, { timeout: 15000 });
  await expect(page.getByRole("heading", { level: 1 }).first()).not.toHaveText("New journal entry");
}

export const SHIP_ATTESTATION = "I confirm this is not school work and not paid Hack Club work.";

// Opens the ship page (/dashboard/projects/[id]/ship) of the project whose page you are on.
export async function openShipPage(page: Page) {
  const path = new URL(page.url()).pathname.replace(/\/ship$/, "");
  await page.goto(`${path}/ship`);
  await expect(page.getByRole("heading", { level: 1, name: /^(Submit for review|Ship status)$/ })).toBeVisible({ timeout: 30000 });
}

// Ships a ready project through the two steps on the ship page (check, then review) and waits for the project's Ship tab.
export async function submitFromShipPage(page: Page) {
  await openShipPage(page);
  const review = page.getByRole("button", { name: "Review submission" });
  await expect(review).toBeEnabled({ timeout: 15000 });
  await page.getByLabel(SHIP_ATTESTATION).check();
  await review.click();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects\/[^/]+\?tab=ship$/, { timeout: 15000 });
}
