// A repeated submit of the order form against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, mock, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `order-retry-${Date.now().toString(36)}`;

let viewerId = "";
const revalidated: string[] = [];
mock.module("next/cache", () => ({ revalidatePath: (path: string) => { revalidated.push(path); } }));
mock.module("@/lib/platform/session", () => ({ requireViewer: async () => ({ id: viewerId }), requireWritableViewer: async () => ({ id: viewerId }), requireSandboxViewer: async () => ({ id: viewerId }), sessionShipTo: async () => null }));
mock.module("@/lib/platform/shop-ordering", () => ({ shopOrderingOn: async () => true }));
mock.module("@/lib/platform/eligibility-gate", () => ({ admissionRefusal: async () => null }));

const { db } = await import("@/lib/platform/db");
const { placeOrderAction } = await import("./actions");

const people: string[] = [];
const items: string[] = [];

async function fixture(name: string, options: { stock: number; approvedHours?: number }): Promise<string> {
  const person = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(person.id);
  viewerId = person.id;
  await db().ledgerEntry.create({ data: { personId: person.id, amountOre: 5_000, status: "confirmed", kind: "dev_seed", reason: "Retry test balance", confirmedAt: new Date() } });
  if (options.approvedHours) {
    await db().project.create({ data: { ownerId: person.id, title: `${name} ${RUN}`, track: "Tools", status: "approved", approvedMinutes: options.approvedHours * 60 } });
  }
  const itemId = `${RUN}-${name}`;
  items.push(itemId);
  await db().shopItem.create({ data: { id: itemId, name: `Retry ${name}`, kind: "Bench and lab", baseOre: 400, tracks: ["Tools"], active: true } });
  await db().shopOptionStock.create({ data: { itemId, option: "", stock: options.stock } });
  return itemId;
}

// What the item page showed for one of these items: 400 Ore, or less with the discount and Requisition that 23 Tools hours give.
const SHOWN = 400;
const SHOWN_WITH_REQUISITION = 352;

// Where the action sent the browser, or the message it answered with.
async function submit(itemId: string, requestKey: string, requisition = false, shown = requisition ? SHOWN_WITH_REQUISITION : SHOWN): Promise<string> {
  const form = new FormData();
  form.set("expectedTotal", String(shown));
  form.set("itemId", itemId);
  form.set("quantity", "1");
  form.set("requestKey", requestKey);
  if (requisition) form.set("requisition", "1");
  try {
    const state = await placeOrderAction({ status: "idle" }, form);
    return state.status === "idle" ? "" : state.message;
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
    return digest.split(";")[2];
  }
}

const orders = () => db().shopOrder.count({ where: { personId: viewerId } });

describe.skipIf(!HAS_DB)("a retried order against the database", () => {
  afterAll(async () => {
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { actorId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
  });

  test("the retry of an order for the last unit goes to that order", async () => {
    const itemId = await fixture("last-unit", { stock: 1 });
    const requestKey = "11111111-1111-4111-8111-111111111111";

    const first = await submit(itemId, requestKey);
    expect(first).toStartWith("/dashboard/orders/lo-");
    expect(await submit(itemId, requestKey)).toBe(first);
    expect(await orders()).toBe(1);
    // A new order for it is still refused.
    expect(await submit(itemId, "22222222-2222-4222-8222-222222222222")).toContain("sold out");
  });

  test("the retry of an order that spent the last Requisition goes to that order", async () => {
    const itemId = await fixture("last-ticket", { stock: 5, approvedHours: 23 });
    const requestKey = "33333333-3333-4333-8333-333333333333";

    const first = await submit(itemId, requestKey, true);
    expect(first).toStartWith("/dashboard/orders/lo-");
    expect(await submit(itemId, requestKey, true)).toBe(first);
    expect(await orders()).toBe(1);
    expect(await db().requisitionUse.count({ where: { personId: viewerId } })).toBe(1);
    // A new order cannot spend it again.
    expect(await submit(itemId, "44444444-4444-4444-8444-444444444444", true)).toContain("no Field Requisition");
  });
  test("a price that went up after the page was shown is refused with the new price", async () => {
    const itemId = await fixture("repriced", { stock: 5 });
    await db().shopItem.update({ where: { id: itemId }, data: { baseOre: 650 } });
    const requestKey = "55555555-5555-4555-8555-555555555555";
    revalidated.length = 0;

    expect(await submit(itemId, requestKey)).toBe("The price changed while you were on this page. This order now costs 650 Ore. Check it and place it again.");
    expect(await orders()).toBe(0);
    // The page is rebuilt, so the confirmation shows the new price.
    expect(revalidated).toContain(`/dashboard/shop/${itemId}`);
    expect(await submit(itemId, requestKey, false, 650)).toStartWith("/dashboard/orders/lo-");
  });

  test("a sale that ended after the page was shown is refused with the full price", async () => {
    const itemId = await fixture("sale-ended", { stock: 5 });
    const requestKey = "66666666-6666-4666-8666-666666666666";

    // The page showed the sale price; no sale is running by the time the form arrives.
    expect(await submit(itemId, requestKey, false, 360)).toContain("now costs 400 Ore");
    expect(await orders()).toBe(0);
  });

  test("a form that names no price is not placed", async () => {
    const itemId = await fixture("no-price", { stock: 5 });

    expect(await submit(itemId, "77777777-7777-4777-8777-777777777777", false, Number.NaN)).toContain("Refresh and try again");
    expect(await orders()).toBe(0);
  });
});
