import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { encryptPII } from "../reviewer-dash/lib/crypto";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

// The fulfilment desk (.ulpi/design/fulfilment-desk.md) against real rows: seven orders across the stages, bought by the local builder
// and held by the local fulfiller. The rows are written straight into the test database and removed afterwards. A sealed address needs
// LOADOUT_PII_KEY in the server's environment as well as here; without it the address tests are skipped.
test.use({ baseURL: REVIEW_BASE });
test.describe.configure({ mode: "serial" });

const NUMBERS = ["LO-9101", "LO-9102", "LO-9103", "LO-9104", "LO-9105", "LO-9106", "LO-9107"] as const;
const ADDRESS = { name: "Sample Recipient", line1: "1 Example Street", line2: null, city: "Exampleton", region: null, postcode: "EX1 1AA", country: "United Kingdom" };
const HAS_KEY = Boolean(process.env.LOADOUT_PII_KEY);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function withDb<T>(run: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

async function removeOrders(db: Client): Promise<void> {
  await db.query('DELETE FROM "ShopOrder" WHERE "number" = ANY($1::text[])', [[...NUMBERS]]);
}

type Seed = { number: string; status: string; claimed: "open" | "done" | null; shipTo: boolean; events: string[]; tracking?: string };

const SEEDS: Seed[] = [
  { number: "LO-9101", status: "placed", claimed: null, shipTo: true, events: ["placed"] },
  { number: "LO-9102", status: "placed", claimed: "open", shipTo: true, events: ["placed"] },
  { number: "LO-9103", status: "placed", claimed: "open", shipTo: true, events: ["placed", "flagged"] },
  { number: "LO-9104", status: "packed", claimed: "open", shipTo: false, events: ["placed", "packed"] },
  { number: "LO-9105", status: "shipped", claimed: "done", shipTo: true, events: ["placed", "packed", "shipped"], tracking: "EX123456789GB" },
  { number: "LO-9106", status: "delivered", claimed: "done", shipTo: false, events: ["placed", "packed", "shipped", "delivered"], tracking: "EX987654321GB" },
  { number: "LO-9107", status: "placed", claimed: "open", shipTo: true, events: ["placed"] },
];

test.beforeAll(async () => {
  await withDb(async (db) => {
    const people = await db.query<{ id: string; email: string }>('SELECT "id", "email" FROM "Person" WHERE "email" = ANY($1::text[])', [["builder@loadout.test", "fulfiller@loadout.test"]]);
    const buyer = people.rows.find((row) => row.email === "builder@loadout.test")?.id;
    const fulfiller = people.rows.find((row) => row.email === "fulfiller@loadout.test")?.id;
    if (!buyer || !fulfiller) throw new Error("Seed the local test accounts first (bun run db:seed:local).");
    const item = (await db.query<{ id: string }>('SELECT "id" FROM "ShopItem" WHERE "active" ORDER BY "id" LIMIT 1')).rows[0]?.id;
    if (!item) throw new Error("Seed the shop first (bun run scripts/seed-shop.ts).");

    await removeOrders(db);
    await db.query('INSERT INTO "Fulfiller" ("personId", "addedById") VALUES ($1, $1) ON CONFLICT DO NOTHING', [fulfiller]);
    const sealed = HAS_KEY ? encryptPII(JSON.stringify(ADDRESS)) : null;
    const base = Date.now() - 6 * 3_600_000;
    for (const [index, seed] of SEEDS.entries()) {
      const id = `fdtest${seed.number.slice(3)}`;
      const placedAt = new Date(base + index * 60_000);
      await db.query(
        `INSERT INTO "ShopOrder" ("id", "number", "personId", "status", "totalOre", "region", "trackingNumber", "carrier", "shippedById", "shipTo", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, 100, 'United Kingdom', $5, $6, $7, $8, $9, $9)`,
        [id, seed.number, buyer, seed.status, seed.tracking ?? null, seed.tracking ? "Royal Mail" : null, seed.tracking ? fulfiller : null, seed.shipTo ? sealed : null, placedAt],
      );
      await db.query('INSERT INTO "ShopOrderLine" ("id", "orderId", "itemId", "quantity", "unitOre", "baseUnitOre") VALUES ($1, $2, $3, 1, 100, 100)', [`${id}line`, id, item]);
      for (const [step, status] of seed.events.entries()) {
        await db.query('INSERT INTO "OrderStatusEvent" ("id", "orderId", "status", "at", "actorId") VALUES ($1, $2, $3, $4, $5)', [
          `${id}ev${step}`,
          id,
          status,
          new Date(placedAt.getTime() + step * 600_000),
          status === "placed" ? buyer : fulfiller,
        ]);
      }
      if (seed.claimed) {
        await db.query('INSERT INTO "FulfillmentCommitment" ("id", "orderId", "fulfillerId", "committedAt", "doneAt") VALUES ($1, $2, $3, $4, $5)', [
          `${id}claim`,
          id,
          fulfiller,
          new Date(placedAt.getTime() + 300_000),
          seed.claimed === "done" ? new Date(placedAt.getTime() + 1_800_000) : null,
        ]);
      }
    }
  });
});

test.afterAll(async () => {
  await withDb(removeOrders);
});

const table = (page: Page) => page.locator(".fd-table table");

test.describe("as a fulfiller", () => {
  test.beforeEach(async ({ context }) => {
    await actAs(context, "fulfiller");
  });

  test("the top bar search finds an order by number and opens it", async ({ page }) => {
    await page.goto("/fulfillment");
    // The button is on the page before its script is, so the press is repeated until the dialog opens.
    const input = page.getByRole("textbox", { name: "Search" });
    await expect(async () => {
      await page.getByRole("button", { name: /^Search order numbers or items/ }).click();
      await expect(input).toBeVisible({ timeout: 1000 });
    }).toPass();
    await input.fill("LO-9106");
    const hit = page.locator(".hc-search-item", { hasText: "LO-9106" });
    await expect(hit).toContainText("Delivered");
    await hit.click();
    await expect(page).toHaveURL(/\/fulfillment\/lo-9106/);
  });

  test("the list opens on open orders, filters by stage, and finds an order by number", async ({ page }) => {
    await page.goto("/fulfillment");
    await expect(page.getByRole("heading", { level: 1, name: "Fulfilment" })).toBeVisible();
    for (const number of ["LO-9101", "LO-9102", "LO-9103", "LO-9104", "LO-9105", "LO-9107"]) await expect(table(page)).toContainText(number);
    await expect(table(page)).not.toContainText("LO-9106");

    const menu = page.locator("details.fd-menu").filter({ has: page.getByRole("group", { name: "Stage", includeHidden: true }) });
    const stages = menu.getByRole("group", { name: "Stage" });
    const tick = (name: string) => stages.getByRole("checkbox", { name, exact: true });
    const apply = () => stages.getByRole("button", { name: "Apply" }).click();
    await menu.locator("> summary").click();
    await expect(tick("Placed")).toBeChecked();
    // Finished stages are folded away until one of them is ticked.
    await expect(tick("Delivered")).toBeHidden();

    // Several stages at once.
    await stages.getByRole("button", { name: "Clear" }).click();
    await tick("Placed").check();
    await stages.locator("summary", { hasText: "Finished" }).click();
    await tick("Delivered").check();
    await apply();
    await expect(page).toHaveURL(/stage=placed&stage=delivered/);
    await expect(table(page)).toContainText("LO-9101");
    await expect(table(page)).toContainText("LO-9106");
    await expect(table(page)).not.toContainText("LO-9104");

    await menu.locator("> summary").click();
    for (const name of ["Sourcing", "Ordered", "Shipped", "Cancelled"]) await tick(name).check();
    await apply();
    // The search form carries the current filters, so wait for the All page before searching from it.
    await expect(table(page)).toContainText("LO-9104");
    await page.getByRole("searchbox", { name: "Search orders" }).fill("LO-9105");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=LO-9105&stage=/);
    await expect(table(page).locator("tbody tr")).toHaveCount(1);
    await expect(table(page)).toContainText("LO-9105");
  });

  test("My queue holds only the orders this fulfiller has claimed, and Over budget only the flagged one", async ({ page }) => {
    await page.goto("/fulfillment");
    await page.getByRole("link", { name: "My queue" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My queue" })).toBeVisible();
    await expect(page.getByRole("link", { name: "My queue" })).toHaveAttribute("aria-current", "true");
    for (const number of ["LO-9102", "LO-9103", "LO-9104", "LO-9107"]) await expect(table(page)).toContainText(number);
    await expect(table(page)).not.toContainText("LO-9101");

    await page.goto("/fulfillment?flagged=1");
    await expect(table(page).locator("tbody tr")).toHaveCount(1);
    await expect(table(page)).toContainText("LO-9103");
    await expect(table(page)).toContainText("Over budget");
  });

  test("a placed order hides where it ships until the fulfiller claims it", async ({ page }) => {
    test.skip(!HAS_KEY, "Needs LOADOUT_PII_KEY to seal the sample address.");
    await page.goto("/fulfillment/lo-9101");
    await expect(page.getByRole("heading", { level: 1, name: "LO-9101" })).toBeVisible();
    const shipTo = page.getByRole("region", { name: "Ship to" });
    await expect(shipTo).toContainText("Claim this order to see where it ships.");
    await expect(shipTo).not.toContainText(ADDRESS.line1);

    await page.getByRole("button", { name: "Claim order" }).click();
    await expect(page.getByRole("complementary", { name: "Next step" }).getByRole("status")).toBeVisible();
    await expect(shipTo).toContainText(ADDRESS.line1);
    await expect(page.locator(".fd-next-sentence")).toContainText("Find it for $43.50 or less");
  });

  test("the claimer sees the address and prints it as one A6 label", async ({ page }) => {
    test.skip(!HAS_KEY, "Needs LOADOUT_PII_KEY to seal the sample address.");
    await page.goto("/fulfillment/lo-9102");
    const shipTo = page.getByRole("region", { name: "Ship to" });
    await expect(shipTo).toContainText(ADDRESS.name);
    await expect(shipTo).toContainText("EX1 1AA");
    await page.getByRole("link", { name: "Shipping label (A6)" }).click();
    // The first visit compiles the route under next dev, which can outlast the default wait.
    await expect(page).toHaveURL(/\/fulfillment\/label\/lo-9102$/, { timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Shipping label" })).toContainText(ADDRESS.line1);
    await expect(page.getByRole("button", { name: /print label/i })).toBeVisible();

    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".fd-label")).toBeVisible();
    await expect(page.locator(".fd-label")).toContainText("LO-9102");
    await expect(page.locator(".fd-next")).toBeHidden();
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page(?!s)/g)?.length, "pages in the printed label").toBe(1);
    await page.emulateMedia({ media: "screen" });
  });

  test("without an address the fulfiller is told to ask the buyer in Slack", async ({ page }) => {
    await page.goto("/fulfillment/lo-9104");
    const shipTo = page.getByRole("region", { name: "Ship to" });
    await expect(shipTo).toContainText("Address not available.");
    await expect(shipTo).toContainText("Ask the buyer in Slack");
    await expect(page.getByRole("link", { name: "Shipping label (A6)" })).toHaveCount(0);
    await expect(page.locator(".fd-label")).toHaveCount(0);
  });

  test("the label of an order this fulfiller may not see is the same 404 as a missing one, and both are recorded", async ({ page }) => {
    for (const ref of ["lo-9105", "lo-999999"]) {
      const response = await page.goto(`/fulfillment/label/${ref}`);
      expect(response?.status(), ref).toBe(404);
      await expect(page.locator(".fd-label")).toHaveCount(0);
      await expect
        .poll(() => withDb(async (db) => (await db.query(`SELECT 1 FROM "AuditEvent" WHERE "action" = 'guard.fulfillment.label_view' AND "targetId" = $1 AND "reason" = 'result=denied'`, [`order:${ref.toUpperCase()}`])).rowCount))
        .toBeGreaterThan(0);
    }
  });

  test("the list links to the Airbridge preview, which says it is not connected", async ({ page }) => {
    await page.goto("/fulfillment");
    await page.getByRole("link", { name: "Airbridge preview" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Airbridge preview" })).toBeVisible();
    await expect(page.getByText("Airbridge is not connected in this staging build", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: /sync|refresh|approve/i })).toHaveCount(0);
  });

  test("a delivered order holds no address any more", async ({ page }) => {
    await page.goto("/fulfillment/lo-9106");
    await expect(page.getByRole("region", { name: "Ship to" })).toContainText("The address was deleted when this order was delivered.");
    await expect(page.locator(".fd-next-sentence")).toHaveText("Delivered. Nothing left to do.");
  });

  test("marking an order Ordered above its budget is refused; within it the order moves on", async ({ page }) => {
    await page.goto("/fulfillment/lo-9107");
    await page.getByLabel("Bought from").fill("Example parts shop");
    await page.getByLabel("What you paid, in US dollars").fill("99.00");
    await page.getByRole("button", { name: "Mark ordered" }).click();
    await expect(page.getByRole("complementary", { name: "Next step" }).getByRole("alert")).toContainText("over the $43.50 budget");
    await expect(page.locator(".fd-steps [aria-current=step]")).toContainText("Sourcing");
    // A refusal keeps what was typed.
    await expect(page.getByLabel("Bought from")).toHaveValue("Example parts shop");
    await expect(page.getByLabel("What you paid, in US dollars")).toHaveValue("99.00");

    await page.getByLabel("What you paid, in US dollars").fill("20.00");
    await page.getByRole("button", { name: "Mark ordered" }).click();
    await expect(page.locator(".fd-steps [aria-current=step]")).toContainText("Ordered");
    await expect(page.locator(".fd-next-sentence")).toHaveText("Bought. Ship it and add the tracking number.");
  });
});

test.describe("other roles", () => {
  test("a reviewer cannot open the desk or an order", async ({ context, page }) => {
    await actAs(context, "reviewer");
    for (const path of ["/fulfillment", "/fulfillment/lo-9102", "/fulfillers"]) {
      await page.goto(path);
      await expect(page, path).not.toHaveURL(/\/fulfil/);
    }
  });

  test("an owner sees the fulfiller roster with each person's queue, and changes it on Team & roles", async ({ context, page }) => {
    await actAs(context, "owner");
    await page.goto("/fulfillers");
    await expect(page.getByRole("heading", { level: 1, name: "Fulfillers" })).toBeVisible();
    // The leaderboard below lists the same names, so the roster is the first table.
    const row = page.getByRole("table").first().getByRole("row").filter({ hasText: "Test fulfiller" });
    await expect(row).toBeVisible();
    // The roster is read-only: Team & roles is the one place that adds or removes staff.
    await expect(page.getByRole("heading", { name: "Add a fulfiller" })).toHaveCount(0);
    await expect(row.getByRole("button", { name: "Remove" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add or remove fulfillers on Team & roles" })).toHaveAttribute("href", "/admins");
  });
});

test.describe("accessibility and screenshots", () => {
  test.beforeEach(async ({ context }) => {
    await actAs(context, "fulfiller");
  });

  for (const [width, height] of [[375, 812], [1440, 900]] as const) {
    test(`the list, an order page, a label and the Airbridge preview have no WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const path of ["/fulfillment", "/fulfillment/lo-9102", "/fulfillment/lo-9104", "/fulfillment/label/lo-9102", "/fulfillment/airbridge-preview"]) {
        await page.goto(path);
        await expect(page.locator(".fd-page")).toBeVisible();
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), path).toEqual([]);
      }
    });
  }

  // Review captures stay out of the repository: they are written only when LOADOUT_DESK_SHOTS names a folder outside it.
  test("screenshots of the list and an order page, desktop and mobile", async ({ page }) => {
    const folder = process.env.LOADOUT_DESK_SHOTS;
    test.skip(!folder, "Set LOADOUT_DESK_SHOTS to a folder to write the captures.");
    mkdirSync(folder!, { recursive: true });
    for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/fulfillment");
      await expect(page.locator(".fd-page")).toBeVisible();
      await page.screenshot({ path: join(folder!, `fulfilment-list-${name}.png`), fullPage: true });
      await page.goto("/fulfillment/lo-9102");
      await expect(page.getByRole("heading", { level: 1, name: "LO-9102" })).toBeVisible();
      await page.screenshot({ path: join(folder!, `fulfilment-order-${name}.png`), fullPage: true });
      for (const [slug, path] of [["label", "/fulfillment/label/lo-9102"], ["airbridge", "/fulfillment/airbridge-preview"]]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.screenshot({ path: join(folder!, `fulfilment-${slug}-${name}.png`), fullPage: true });
      }
    }
  });
});
