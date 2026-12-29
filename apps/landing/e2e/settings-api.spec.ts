import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// The builder test account and its API keys live in one shared local database. Run this file serially so the five-key
// quota test cannot overlap another test's create, and revoke every key a test creates before it finishes.
test.describe.configure({ mode: "serial" });

// Settings has five tabs; the keys are on the API tab and the account deletion is on Privacy and data.
const API = "/dashboard/settings?tab=api";
const PRIVACY = "/dashboard/settings?tab=privacy";

async function createKey(page: Page, name: string): Promise<void> {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel(/^Profile/).check();
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.locator("#sa-reveal-key")).toHaveValue(/^ldk_[A-Za-z0-9_-]{43}$/);
  // revalidatePath refreshes the server-rendered list, so wait for the new row before reading the active-count state.
  await expect(page.locator('.sa-key[data-state="active"]', { hasText: name })).toBeVisible();
}

async function revokeKey(page: Page, name: string): Promise<void> {
  // Reload and scope to the active row: the reveal panel and earlier revokes can leave stale rows in the client tree.
  await page.goto(API);
  const row = page.locator('.sa-key[data-state="active"]').filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `Revoke the key ${name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke key" }).click();
  await expect(page.locator('.sa-key[data-state="revoked"]').filter({ hasText: name })).toBeVisible({ timeout: 15000 });
}

// A run killed before its cleanup leaves its keys behind, and the quota test needs to start from none of them.
async function removeLeftoverQuotaKeys(): Promise<void> {
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query(`DELETE FROM "ApiKey" WHERE "name" LIKE 'E2E quota %'`);
  } finally {
    await database.end();
  }
}

async function removeTestKeys(names: string[]): Promise<void> {
  if (!names.length) return;
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query('DELETE FROM "ApiKey" WHERE "name" = ANY($1::text[])', [names]);
  } finally {
    await database.end();
  }
}

test("settings: create a key, see it once, revoke it, and cancel an erasure request", async ({ page }) => {
  const name = `E2E key ${Date.now()}`;
  try {
    await page.goto(API);
    await expect(page.getByText("Keys can only read. They can never change anything.")).toBeVisible();

    await createKey(page, name);
    await expect(page.locator("#sa-reveal-key")).toHaveValue(/^ldk_[A-Za-z0-9_-]{43}$/);
    await expect(page.getByText("This is the only time the key is shown.")).toBeVisible();

    await revokeKey(page, name);

    await page.goto(PRIVACY);
    await page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill("not my handle");
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
  } finally {
    // A failure between create and revoke must not leave a live key for the quota tests below or a later run.
    try {
      await page.goto(API);
      const active = page.locator('.sa-key[data-state="active"]', { hasText: name });
      if (await active.count()) await revokeKey(page, name);
    } finally {
      await removeTestKeys([name]);
    }
  }
});

test("settings: a key with no scope is refused with a visible error", async ({ page }) => {
  await page.goto(API);
  await page.getByLabel("Name", { exact: true }).fill("E2E scope-less key");
  // No permission is checked: the server rejects the empty selection and the form shows why. No key is made, so nothing to clean up.
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.locator(".sa-form").getByRole("alert")).toHaveText("Choose at least one permission.");
  await expect(page.locator("#sa-reveal-key")).toHaveCount(0);
  await expect(page.locator(".sa-key", { hasText: "E2E scope-less key" })).toHaveCount(0);
});

test("settings: cancelling a revoke confirmation leaves the key active", async ({ page }) => {
  await page.goto(API);
  const name = `E2E cancel revoke ${Date.now()}`;
  try {
    await createKey(page, name);
    await page.getByRole("button", { name: `Revoke the key ${name}` }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Revoke this key?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.sa-key[data-state="active"]', { hasText: name })).toBeVisible();
  } finally {
    try {
      await page.goto(API);
      const active = page.locator('.sa-key[data-state="active"]', { hasText: name });
      if (await active.count()) await revokeKey(page, name);
    } finally {
      await removeTestKeys([name]);
    }
  }
});

test("settings: five active keys reach the quota and disable creation", async ({ page, baseURL }) => {
  // Creating and revoking up to five keys through the UI takes longer than the default 30 s on a loaded runner.
  test.setTimeout(120000);
  await page.context().addCookies([{ name: "loadout_preview_role", value: "none", url: baseURL ?? "http://localhost:3001" }]);
  await removeLeftoverQuotaKeys();
  await page.goto(API);
  const create = page.getByRole("button", { name: "Create key" });
  const active = page.locator('.sa-key[data-state="active"]');
  await expect(active).toHaveCount(0);
  const prefix = `E2E quota ${Date.now()}`;
  const created: string[] = [];
  try {
    for (let i = 0; i < 5; i++) {
      const name = `${prefix} ${i + 1}`;
      created.push(name);
      await createKey(page, name);
    }
    await expect(active).toHaveCount(5);
    await expect(create).toBeDisabled();
    await expect(page.getByText("You have five active keys. Revoke one to make another.")).toBeVisible();
  } finally {
    try {
      for (const name of created) {
        await page.goto(API);
        const row = page.locator('.sa-key[data-state="active"]').filter({ hasText: name });
        if (await row.count()) await revokeKey(page, name);
      }
    } finally {
      await removeTestKeys(created);
    }
  }
});

test("settings: the four tabs are links, only the open one is shown, and Display opens the accessibility dialog", async ({ page }) => {
  await page.goto("/dashboard/settings");
  const tabs = page.getByRole("navigation", { name: "Settings sections" });
  await expect(tabs.getByRole("link")).toHaveText(["Account", "Notifications", "Display", "Privacy and data", "API"]);
  await expect(tabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 2, name: "Account" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "API keys" })).toHaveCount(0);
  await tabs.getByRole("link", { name: "Display" }).click();
  await expect(page).toHaveURL(/\?tab=display$/);
  const open = page.getByRole("button", { name: "Open display settings" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Accessibility settings" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await page.goto("/dashboard/settings?tab=nonsense");
  await expect(tabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
});

test("settings: a key with no name says so at the name field", async ({ page }) => {
  await page.goto(API);
  await page.getByLabel(/^Profile/).check();
  await page.getByRole("button", { name: "Create key" }).click();
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".sa-form").getByRole("alert")).toHaveText("Give the key a name, for example Laptop script.");
});
