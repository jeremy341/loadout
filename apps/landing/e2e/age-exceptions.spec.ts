import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect, test } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

test.use({ baseURL: REVIEW_BASE });
test.setTimeout(120_000);

test("an owner can grant an age exception after server validation", async ({ context, page }) => {
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const personId = `e2e_age_exception_${suffix}`;
  const handle = `age-exc-${suffix}`;
  const justification = "Verified age exception for a builder with a shipped project.";

  try {
    await database.query(
      'INSERT INTO "Person" ("id", "email", "displayName", "handle") VALUES ($1, $2, $3, $4)',
      [personId, `${handle}@example.test`, "Age exception e2e", handle],
    );

    await actAs(context, "owner");
    await page.goto("/review/age-exceptions");
    await expect(page.getByRole("heading", { name: "Age exceptions" })).toBeVisible();
    // Grants are saved for real, so no data note is drawn. The add form starts folded.
    await expect(page.locator(".rv-data-scope")).toHaveCount(0);
    await page.getByText("Add an exception", { exact: true }).click();
    await expect(page.getByText(/Controls on this page are read-only during staging\./)).toHaveCount(0);

    await page.getByLabel("Builder handle").fill(`missing-${suffix}`);
    await page.getByLabel("Justification").fill(justification);
    await page.getByRole("button", { name: "Add exception" }).click();
    await expect(page.locator('.hc-callout[data-tone="danger"]')).toContainText("No builder has that handle.");
    // A refusal keeps what was typed.
    await expect(page.getByLabel("Justification")).toHaveValue(justification);
    const rejected = await database.query<{ count: string }>(
      'SELECT COUNT(*) AS "count" FROM "AgeException" WHERE "personId" = $1',
      [personId],
    );
    expect(Number(rejected.rows[0]?.count)).toBe(0);

    await page.getByLabel("Builder handle").fill(handle);
    await page.getByLabel("Justification").fill(justification);
    await page.getByRole("button", { name: "Add exception" }).click();
    await expect(page.getByRole("status")).toContainText("Age exception added.");
    const row = page.getByRole("row").filter({ hasText: `@${handle}` });
    await expect(row).toContainText(justification);

    const [exceptionRows, auditRows] = await Promise.all([
      database.query<{ count: string }>('SELECT COUNT(*) AS "count" FROM "AgeException" WHERE "personId" = $1', [personId]),
      database.query<{ count: string }>(
        'SELECT COUNT(*) AS "count" FROM "AuditEvent" WHERE "action" = $1 AND "targetId" = $2',
        ["age_exception.grant", personId],
      ),
    ]);
    expect(Number(exceptionRows.rows[0]?.count)).toBe(1);
    expect(Number(auditRows.rows[0]?.count)).toBe(1);

    // Buttons ease their colours over 100 ms. Right after the redirect axe can read a colour half way between two values (1.15:1 in CI),
    // so the scan runs with transitions off.
    await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; animation: none !important; }" });
    const accessibility = await new AxeBuilder({ page }).include("main").analyze();
    expect(accessibility.violations).toEqual([]);

    page.once("dialog", (dialog) => void dialog.accept());
    await row.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("status")).toContainText("Age exception removed.");
    await expect(row).toHaveCount(0);

    const captureDir = process.env.AGE_EXCEPTIONS_CAPTURE_DIR;
    if (captureDir) {
      mkdirSync(captureDir, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.screenshot({ path: join(captureDir, "age-exceptions-desktop.png"), fullPage: true });
      await page.setViewportSize({ width: 375, height: 812 });
      await page.screenshot({ path: join(captureDir, "age-exceptions-mobile.png"), fullPage: true });
    }

    await page.setViewportSize({ width: 375, height: 812 });
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(375);
  } finally {
    await database.query('DELETE FROM "AgeException" WHERE "personId" = $1', [personId]);
    await database.query(
      'DELETE FROM "AuditEvent" WHERE "action" LIKE $1 AND "targetId" = $2',
      ["age_exception.%", personId],
    );
    await database.query('DELETE FROM "Person" WHERE "id" = $1', [personId]);
    await database.end();
  }
});
