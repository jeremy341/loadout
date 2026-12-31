// Shop and fulfilment additions against the real database: staff items (add, edit, delete, CSV, personal), what buyers see, links and
// codes, undoing a shipment, and Custom Order fulfilment. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `gaps-${Date.now().toString(36)}`;
const SEALED = "enc:v1:sealed-address-for-test";
const SECRET = `SECRET-${RUN}`;
process.env.LOADOUT_PII_KEY = randomBytes(32).toString("hex");

mock.module("next/cache", () => ({ revalidatePath: () => {} }));

const { db } = await import("./db");
const orders = await import("./orders-data");
const admin = await import("./shop-admin-data");
const { addFulfiller, commitOrder } = await import("./fulfilment-data");
const { deskShopOrder } = await import("./fulfilment-desk-data");
const custom = await import("./custom-fulfilment-data");
const { buyerCatalogue } = await import("./shop-catalogue");
const { grantCsv, grantRecords } = await import("./grant-records");
const { fulfillerProfile } = await import("./fulfiller-profile");
const { parseShopCsv } = await import("./shop-item-rules");

const people: string[] = [];
const items: string[] = [];
const customOrders: string[] = [];

async function person(name: string, options: { balance?: number; handle?: string } = {}): Promise<string> {
  const row = await db().person.create({
    data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}`, handle: options.handle ?? null },
    select: { id: true },
  });
  people.push(row.id);
  // A claim re-reads the grant, so the people these tests treat as fulfillers need one.
  if (name === "fulfiller" || name === "other") await db().roleGrant.create({ data: { personId: row.id, role: "fulfiller" } });
  if (options.balance) await db().ledgerEntry.create({ data: { personId: row.id, amountOre: options.balance, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
  return row.id;
}

async function item(actor: string, name: string, extra: Record<string, unknown> = {}, options: Parameters<typeof admin.createShopItem>[2] = {}): Promise<string> {
  const made = await admin.createShopItem({ name: `${name} ${RUN}`, kind: "Test", blurb: "", tracks: [], delivery: "parcel", limited: false, baseOre: 20, ...extra }, actor, { silent: true, ...options });
  if (!made.ok) throw new Error(made.message);
  items.push(made.id);
  return made.id;
}

async function buy(buyer: string, itemId: string, shipTo: string | null = SEALED) {
  return orders.placeOrder({ personId: buyer, lines: [{ itemId, quantity: 1 }], shipTo });
}

async function bought(buyer: string, itemId: string): Promise<string> {
  const placed = await buy(buyer, itemId);
  if (!placed.ok) throw new Error(placed.refusal.message);
  return placed.orderId;
}

const { creditStaffPay } = await import("./staff-pay");
const { ledgerBalances } = await import("./ledger-data");
// The part of an Ore paid but not yet spendable.
const staffCarryTenths = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId }, _sum: { partTenths: true } }))._sum.partTenths ?? 0;
const ledger = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId }, _sum: { amountOre: true } }))._sum.amountOre ?? 0;
const stored = async (id: string) => db().shopOrder.findUniqueOrThrow({ where: { id }, select: { status: true, shipTo: true, deliveryCode: true, shippedById: true } });

describe.skipIf(!HAS_DB)("shop and fulfilment additions against the database", () => {
  afterAll(async () => {
    const orderIds = (await db().shopOrder.findMany({ where: { personId: { in: people } }, select: { id: true } })).map((row) => row.id);
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { id: { in: orderIds } } });
    await db().customOrder.deleteMany({ where: { id: { in: customOrders } } });
    await db().shopItem.deleteMany({ where: { OR: [{ id: { in: items } }, { name: { contains: RUN } }] } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: [...people, ...items, ...orderIds, ...customOrders] } }] } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().staffPay.deleteMany({ where: { personId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a balance of 360.2 checks out a 360 item and keeps the 0.2, and is refused a 361 item", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 360 });
    await db().$transaction((tx) => creditStaffPay(tx, { personId: buyer, tenths: 2, source: "review", reason: `${RUN} part Ore` }, new Date()));
    const dearer = await item(owner, "Dearer", { baseOre: 361 });
    const exact = await item(owner, "Exact", { baseOre: 360 });
    expect(await buy(buyer, dearer)).toMatchObject({ ok: false, refusal: { code: "insufficient_ore", message: "This order costs 361 Ore and you have 360.2 Ore." } });
    await bought(buyer, exact);
    expect(await ledger(buyer)).toBe(0);
    expect(await ledgerBalances(buyer)).toMatchObject({ available: 0, shown: 0.2 });
  });

  test("buyers see the price, hidden and sold-out state that checkout uses", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 1000 });
    const shown = await item(owner, "Shown", { baseOre: 30 });
    const hidden = await item(owner, "Hidden", {}, { hidden: true });
    const gone = await item(owner, "Sold", {}, { stock: 0 });

    let catalogue = await buyerCatalogue(buyer);
    expect(catalogue.find(shown)?.baseOre).toBe(30);
    expect(catalogue.items.some((entry) => entry.id === hidden)).toBe(false);
    expect(catalogue.find(hidden)?.offShelf).toBe(true);
    expect(catalogue.find(gone)?.stock).toBe(0);
    expect((await buy(buyer, hidden)).ok).toBe(false);
    expect((await buy(buyer, gone)).ok).toBe(false);

    const edited = await admin.editShopItem(shown, { name: `Shown ${RUN}`, kind: "Test", blurb: "New words", tracks: [], delivery: "parcel", limited: false, baseOre: 45 }, owner, true);
    expect(edited.ok).toBe(true);
    catalogue = await buyerCatalogue(buyer);
    expect(catalogue.find(shown)).toMatchObject({ baseOre: 45, blurb: "New words" });

    expect((await admin.deleteShopItem(shown, owner, true)).ok).toBe(true);
    catalogue = await buyerCatalogue(buyer);
    expect(catalogue.items.some((entry) => entry.id === shown)).toBe(false);
    expect((await buy(buyer, shown)).ok).toBe(false);
  });

  test("a personal item is seen and bought by its builder only, once", async () => {
    const owner = await person("owner");
    const handle = `h${Date.now().toString(36)}`;
    const mine = await person("mine", { balance: 1000, handle });
    const other = await person("other", { balance: 1000 });
    const special = await item(owner, "Personal", {}, { forHandle: `@${handle}` });

    expect((await buyerCatalogue(mine)).items[0]).toMatchObject({ id: special, personal: true });
    expect((await buyerCatalogue(other)).find(special)).toBeNull();
    expect((await buy(other, special)).ok).toBe(false);
    expect((await buy(mine, special)).ok).toBe(true);
    expect((await buyerCatalogue(mine)).items.some((entry) => entry.id === special)).toBe(false);
    expect((await buy(mine, special)).ok).toBe(false);
  });

  test("an upload adds new names and replaces only the clashes chosen", async () => {
    const owner = await person("owner");
    const old = await item(owner, "Clash", { baseOre: 10 });
    const parsed = parseShopCsv(`name,price\nClash ${RUN},99\nFresh ${RUN},15\n`);
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));

    expect(await admin.importShopItems(parsed.items, [], owner, true)).toMatchObject({ added: 1, replaced: 0, skipped: 1 });
    expect((await db().shopItem.findUniqueOrThrow({ where: { id: old }, select: { baseOre: true } })).baseOre).toBe(10);
    expect(await admin.importShopItems(parsed.items.slice(0, 1), [`Clash ${RUN}`], owner, true)).toMatchObject({ added: 0, replaced: 1 });
    expect((await db().shopItem.findUniqueOrThrow({ where: { id: old }, select: { baseOre: true } })).baseOre).toBe(99);
  });

  test("a link or code is sealed, shown to its buyer only, and left out of history, audit and records", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 1000 });
    const fulfiller = await person("fulfiller");
    const grant = await item(owner, "$10 grant", { delivery: "digital" });
    const id = await bought(buyer, grant);
    expect((await stored(id)).shipTo).toBeNull();

    expect((await commitOrder(id, fulfiller, false)).ok).toBe(true);
    expect((await orders.shipOrder(id, fulfiller, { trackingNumber: "X1" }, false))).toMatchObject({ ok: false });
    expect((await orders.sendDelivery(id, fulfiller, { value: SECRET, costCents: 1 }, false)).ok).toBe(true);

    const row = await stored(id);
    expect(row.status).toBe("delivered");
    expect(row.deliveryCode).toStartWith("enc:v1:");
    const number = (await db().shopOrder.findUniqueOrThrow({ where: { id }, select: { number: true } })).number;
    expect((await orders.orderForPerson(buyer, number.toLowerCase()))?.delivery?.value).toBe(SECRET);
    // The cost entered at send shows as paid on the desk's order page.
    expect((await deskShopOrder(number, { personId: owner, isOwner: true }))?.paidCents).toBe(1);
    expect(await orders.orderForPerson(fulfiller, number.toLowerCase())).toBeNull();

    const audit = await db().auditEvent.findMany({ where: { targetId: id } });
    const notices = await db().notification.findMany({ where: { personId: buyer } });
    const records = await grantRecords("all");
    for (const text of [JSON.stringify(audit), JSON.stringify(notices), grantCsv(records, "all"), grantCsv(records, "waiting")]) expect(text).not.toContain(SECRET);
    // A link or code pays 0.5 Ore: nothing whole for the ledger yet.
    expect(await ledger(fulfiller)).toBe(0);
    expect(await staffCarryTenths(fulfiller)).toBe(5);
  });

  test("each replaced link or code tells the buyer once", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 1000 });
    const fulfiller = await person("fulfiller");
    const slackId = `U${Date.now().toString(36).toUpperCase().padStart(10, "0").slice(-10)}`;
    await db().person.update({ where: { id: buyer }, data: { slackId } });
    const id = await bought(buyer, await item(owner, "Replaced grant", { delivery: "digital" }));
    expect((await commitOrder(id, fulfiller, false)).ok).toBe(true);
    expect((await orders.sendDelivery(id, fulfiller, { value: `${SECRET}-1`, costCents: 1 }, false)).ok).toBe(true);
    const told = async () => (await db().botOutbox.findMany({ where: { slackId } })).filter((row) => row.text.includes("delivery details updated")).length;

    expect((await orders.replaceDelivery(id, owner, { value: `${SECRET}-2`, reason: "The first code was already used." })).ok).toBe(true);
    expect(await told()).toBe(1);
    expect((await orders.replaceDelivery(id, owner, { value: `${SECRET}-3`, reason: "The second code did not work either." })).ok).toBe(true);
    expect(await told()).toBe(2);
    expect(JSON.stringify(await db().botOutbox.findMany({ where: { slackId } }))).not.toContain(SECRET);
    await db().botOutbox.deleteMany({ where: { slackId } });
  });

  test("grants sent outside LOADOUT are marked in one go, skipping what cannot be", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 1000 });
    const grant = await item(owner, "$25 grant", { delivery: "digital" });
    const parcel = await item(owner, "Parcel");
    const sent = await bought(buyer, grant);
    const posted = await bought(buyer, parcel);
    expect((await grantRecords("waiting")).filter((record) => record.buyerId === buyer).map((record) => record.id)).toEqual([sent]);
    expect(grantCsv(await grantRecords("waiting"), "waiting")).toContain(`${RUN}-buyer`);

    expect(await orders.markSentElsewhere([sent, posted], owner, "short")).toMatchObject({ ok: false });
    expect(await orders.markSentElsewhere([sent, posted], owner, "Sent by email from the provider.")).toEqual({ ok: true, sent: 1, skipped: 1, reasons: [expect.stringContaining("has something to post")] });
    expect((await stored(sent)).status).toBe("delivered");
    expect((await stored(posted)).status).toBe("placed");
  });

  test("undoing a shipment keeps the payout and sending it again pays again", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer", { balance: 1000 });
    const fulfiller = await person("shipper");
    const parcel = await item(owner, "Undo");
    // The claim goes back to the shipper only while they are still a fulfiller.
    expect((await addFulfiller(owner, fulfiller, "Joining the fulfilment team for the test.")).ok).toBe(true);
    const id = await bought(buyer, parcel);
    expect((await commitOrder(id, fulfiller, false)).ok).toBe(true);
    expect((await orders.packOrder(id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await orders.shipOrder(id, fulfiller, { trackingNumber: "EX9" }, false)).ok).toBe(true);
    // 1.5 Ore for the order: one on the balance, half carried.
    expect(await ledger(fulfiller)).toBe(1);

    // They have already spent the pay: undoing must not put them below zero.
    await db().ledgerEntry.create({ data: { personId: fulfiller, amountOre: -1, status: "confirmed", kind: "shop_purchase", reason: "Spent the pay", confirmedAt: new Date() } });
    expect((await orders.unfulfilOrder(id, owner, "The parcel never left the shop.")).ok).toBe(true);
    expect(await ledger(fulfiller)).toBe(0);
    expect((await stored(id)).status).toBe("placed");
    const profile = await fulfillerProfile(fulfiller);
    expect(profile?.paidOre).toBe(1.5);
    expect(profile?.payouts).toHaveLength(1);
    expect(profile?.claims.map((claim) => claim.key)).toContain(id);
    expect((await orders.unfulfilOrder(id, owner, "The parcel never left the shop.")).ok).toBe(false);

    expect((await orders.packOrder(id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await orders.shipOrder(id, fulfiller, { trackingNumber: "EX10" }, false)).ok).toBe(true);
    expect(await ledger(fulfiller)).toBe(2);
    expect(await staffCarryTenths(fulfiller)).toBe(0);
    expect((await fulfillerProfile(fulfiller))?.paidOre).toBe(3);
  });

  test("an accepted Custom Order is claimed, bought, shipped and delivered, paying once", async () => {
    const owner = await person("owner");
    const buyer = await person("buyer");
    const fulfiller = await person("fulfiller");
    const request = await db().customOrder.create({ data: { personId: buyer, status: "accepted", itemName: "Special part", shipTo: SEALED }, select: { id: true } });
    customOrders.push(request.id);
    const quote = await db().customOrderQuote.create({
      data: { orderId: request.id, version: 1, exactItem: "Special part", baseOre: 100, tracks: [], discountPercent: 0, priceWithoutRequisitionOre: 100, requisitionEligible: false, priceWithRequisitionOre: 100, discountNote: "", requisitionNote: "", deliveryTerms: "Posted", createdById: owner },
      select: { id: true },
    });
    await db().customOrder.update({ where: { id: request.id }, data: { currentQuoteId: quote.id } });
    await db().customOrderAcceptance.create({ data: { customOrderId: request.id, quoteId: quote.id, personId: buyer, totalOre: 100 } });

    expect((await custom.claimCustomOrder(request.id, buyer, false)).ok).toBe(false);
    expect((await custom.claimCustomOrder(request.id, fulfiller, false)).ok).toBe(true);
    expect((await custom.shipCustomOrder(request.id, fulfiller, { trackingNumber: "C1" })).ok).toBe(false);
    expect(await custom.buyCustomOrder(request.id, fulfiller, { costCents: 1_000_000 }, false)).toMatchObject({ ok: false, code: "over_budget" });
    expect((await custom.buyCustomOrder(request.id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await custom.releaseCustomOrder(request.id, fulfiller, false)).ok).toBe(false);
    // A lead frees a bought order and someone else picks it up, so a lost holder cannot strand it.
    expect((await custom.releaseCustomOrder(request.id, fulfiller, true)).ok).toBe(true);
    expect((await custom.claimCustomOrder(request.id, fulfiller, false)).ok).toBe(true);
    expect((await custom.shipCustomOrder(request.id, fulfiller, { trackingNumber: "C1" })).ok).toBe(true);
    expect((await custom.shipCustomOrder(request.id, fulfiller, { trackingNumber: "C2" })).ok).toBe(false);
    expect(await ledger(fulfiller)).toBe(1);
    expect(await staffCarryTenths(fulfiller)).toBe(5);
    expect((await custom.deliverCustomOrder(request.id, owner, true)).ok).toBe(true);
    expect((await db().customOrder.findUniqueOrThrow({ where: { id: request.id }, select: { shipTo: true } })).shipTo).toBeNull();
  });
});
