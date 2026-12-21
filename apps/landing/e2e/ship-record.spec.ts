import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";
import { addJournalEntryViaPage, createProjectViaWizard, openShipPage, saveProjectSettings, SHIP_ATTESTATION } from "./new-project-helper";

const STAFF_MODE = process.env.LOADOUT_E2E_STAFF === "true";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const DESCRIPTION = "A small compiler that converts event traces into a compact runtime for comparing scheduling strategies.";
const SOURCE = "https://github.com/jeremy341/loadout";
const JOURNAL = {
  title: "Built the trace compiler",
  body: "Read the trace format, wrote a parser for event boundaries, and ran it against three sample traces. The compiler now produces a deterministic runtime and a comparison table with the event counts.",
  hours: 1,
};

async function openReviewerShip(page: Page, name: string) {
  for (let number = 1; number <= 8; number += 1) {
    await page.goto(`/review?page=${number}`);
    await page.getByRole("row").nth(1).waitFor({ timeout: 15000 }).catch(() => undefined);
    const link = page.getByRole("link", { name, exact: true });
    if (await link.count()) {
      await link.first().click();
      return;
    }
  }
  throw new Error(`${name} is not in the reviewer queue`);
}

test("project and ship record fields reach the real reviewer Fit Gate without changing ship status", async ({ page, browser }) => {
  test.skip(STAFF_MODE, "participant pages are checked in builder mode");
  test.setTimeout(180000);

  const name = `Record fields ${Date.now()}`;
  const capability = "Compiles event traces into a deterministic runtime for comparing scheduling strategies.";
  const shippedCapability = "Builds a compact runtime from event traces and exposes scheduling behavior for comparison.";
  const disclosure = "Generated parser tests and a small data-conversion helper.";
  let projectPath = "";
  let reviewerContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;

  await createProjectViaWizard(page, name, { track: "Systems" });
  projectPath = new URL(page.url()).pathname;

  try {
    await saveProjectSettings(page, {
      description: DESCRIPTION,
      capabilityStatement: capability,
      openSourceLicense: "MIT",
      researchMode: true,
      repoUrl: SOURCE,
      track: "Systems",
    });
    await addJournalEntryViaPage(page, JOURNAL);
    await openShipPage(page);

    const checklist = page.locator("#ship-checklist");
    await expect(checklist.locator('[data-code="capability_statement"]')).toHaveCount(0);
    await expect(checklist.locator('[data-code="ai_limit"]')).toHaveCount(0);
    await expect(page.getByLabel("Capability Statement")).toHaveValue(capability);
    await expect(page.getByLabel("Research Mode")).toBeChecked();

    await page.getByLabel("Capability Statement").fill(shippedCapability);
    await page.getByLabel("Research / explanation").check();
    await page.getByLabel("Code generation").check();
    await page.getByLabel("Estimated AI-generated implementation (%)").fill("82");
    await page.getByLabel("Describe what AI generated").fill(disclosure);
    await page.getByLabel(SHIP_ATTESTATION).check();

    await page.setViewportSize({ width: 375, height: 812 });
    const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(axe.violations.map((violation) => `${violation.id}: ${violation.nodes.length} node(s)`)).toEqual([]);

    await page.getByRole("button", { name: "Review submission" }).click();
    const summary = page.locator(".pf-ship-summary");
    await expect(summary).toContainText(shippedCapability);
    await expect(summary).toContainText("Research / explanation, Code generation");
    await expect(summary).toContainText("82% estimated AI-generated implementation");
    await expect(summary).toContainText(disclosure);
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.locator(".pf-column-pill")).toHaveAttribute("data-status", "submitted", { timeout: 15000 });

    await page.goto(`${projectPath}?tab=settings`);
    const settings = page.getByRole("region", { name: "Project details" });
    await expect(settings.getByLabel("Capability Statement")).toHaveValue(shippedCapability);
    await expect(settings.getByLabel("Open-source licence")).toHaveValue("MIT");
    await expect(settings.getByLabel("Research Mode")).toBeChecked();

    reviewerContext = await browser.newContext({ baseURL: REVIEW_BASE, viewport: { width: 1280, height: 1000 } });
    await actAs(reviewerContext, "reviewer");
    const reviewerPage = await reviewerContext.newPage();
    await openReviewerShip(reviewerPage, name);
    await expect(reviewerPage.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30000 });
    await expect(reviewerPage.getByRole("heading", { name: "Project record" })).toBeVisible({ timeout: 30000 });
    await expect(reviewerPage.getByText(shippedCapability, { exact: true })).toBeVisible();
    await expect(reviewerPage.getByText("MIT", { exact: true })).toBeVisible();
    await expect(reviewerPage.getByText("Marked", { exact: true })).toBeVisible();
    await expect(reviewerPage.getByText("Research / explanation, Code generation", { exact: true })).toBeVisible();
    await expect(reviewerPage.getByText("82% estimated AI-generated implementation", { exact: true })).toBeVisible();
    // The record summary shows the disclosure; the AI tab repeats it for its own panel, so match the summary's paragraph.
    await expect(reviewerPage.getByRole("paragraph").filter({ hasText: disclosure }).first()).toBeVisible();

    await reviewerPage.getByLabel("Fit Gate outcome").selectOption("partially-eligible-scope");
    await reviewerPage.getByRole("button", { name: "Save outcome" }).click();
    await expect(reviewerPage.getByText("Fit Gate outcome saved: Partially eligible scope.", { exact: true })).toBeVisible({ timeout: 15000 });
    await reviewerPage.reload();
    await expect(reviewerPage.getByRole("heading", { name: "Stage 0: LOADOUT Fit Gate" }).locator("..")).toContainText("Partially eligible scope");
    await expect(reviewerPage).toHaveURL(/\/review\/\d+$/);
  } finally {
    await reviewerContext?.close();
  }
});
