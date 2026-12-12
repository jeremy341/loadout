import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const BASE_URL = process.env.LOADOUT_TEST_BASE_URL ?? `http://localhost:${process.env.LOADOUT_TEST_PORT ?? "3001"}`;
const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const formKeys = [`e2e-form-${suffix}`, `e2e-closed-${suffix}`];
const questions = [
  { key: "why", label: "Why do you want to join?" },
  { key: "experience", label: "What have you tried?" },
];
const database = new Client({ connectionString: process.env.DATABASE_URL });
let databaseConnected = false;

async function setRole(page: Page, role: string) {
  await page.context().addCookies([{ name: "loadout_preview_role", value: role, url: BASE_URL }]);
}

async function checkAxe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.length} node(s)`)).toEqual([]);
}

test.beforeAll(async () => {
  test.skip(!process.env.DATABASE_URL, "form flow needs the local Postgres database");
  await database.connect();
  databaseConnected = true;
  await database.query(
    'INSERT INTO "FormConfig" ("id", "name", "fields", "open") VALUES ($1, $2, $3, $4)',
    [formKeys[0], "Build programme form", { description: "Tell the organisers what you want to build.", questions }, true],
  );
  await database.query(
    'INSERT INTO "FormConfig" ("id", "name", "fields", "open") VALUES ($1, $2, $3, $4)',
    [formKeys[1], "Closed form", { description: "", questions }, false],
  );
});

test.afterAll(async () => {
  if (!databaseConnected) return;
  try {
    await database.query('DELETE FROM "FormSubmission" WHERE "formId" = ANY($1::text[])', [formKeys]);
    await database.query('DELETE FROM "FormConfig" WHERE "id" = ANY($1::text[])', [formKeys]);
  } finally {
    await database.end();
  }
});

test.beforeEach(async ({ page }) => setRole(page, "builder"));

test("participants can open, validate, submit, and revisit their response", async ({ page }) => {
  // Next dev can spend most of the first request compiling a newly added dynamic route.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await setRole(page, "signed-out");
  await page.goto(`/form/${formKeys[0]}`);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to continue" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to sign-in" })).toHaveAttribute("href", "/dashboard/sign-in");

  await setRole(page, "builder");
  await page.goto(`/form/${formKeys[0]}`);
  await expect(page).toHaveTitle("Form - LOADOUT");
  await expect(page.getByRole("heading", { level: 1, name: "Build programme form" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Tell the organisers what you want to build.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Why do you want to join\?/ })).toBeVisible();
  await checkAxe(page);

  await page.getByRole("button", { name: "Send response" }).click();
  await expect(page.getByRole("alert", { name: "Fix these to continue" })).toContainText("Enter an answer.");
  await expect(page.getByLabel(/Why do you want to join\?/)).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel(/Why do you want to join\?/).fill("I want to build tools for the community.");
  await page.getByLabel(/What have you tried\?/).fill("I have made a small project with a microcontroller.");
  await page.getByRole("button", { name: "Send response" }).click();
  await expect(page.getByRole("status")).toContainText("Thanks. Your response has been sent.");

  await page.reload();
  await expect(page.getByRole("status")).toContainText("A response from your account is already on file for this form.");

  const closed = await page.goto(`/form/${formKeys[1]}`);
  expect(closed?.status()).toBe(200);
  await expect(page.getByText("The owner closed submissions for this form.")).toBeVisible();

  const unknown = await page.goto("/form/no-such-form-key");
  expect(unknown?.status()).toBe(404);
});
