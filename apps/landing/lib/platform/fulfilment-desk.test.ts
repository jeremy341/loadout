import { describe, expect, test } from "bun:test";
import {
  addressState, labelView,
  budgetCents,
  budgetOreOf,
  checkOrderedCost,
  customOrderOpen,
  deskHref,
  deskRefFor,
  deskStage,
  formatUsd,
  nextStep,
  approvedSpendCents,
  supplierFromUrl,
  parseDeskFilters,
  parseDeskRef,
  statusesFor,
  type NextStepInput,
} from "./fulfilment-desk";
import { USD_PER_TEN_ORE } from "./review";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 14, 12, minutes));

describe("stages", () => {
  test("a placed order is Placed until someone claims it, then Sourcing", () => {
    expect(deskStage("placed", false)).toBe("placed");
    expect(deskStage("placed", true)).toBe("sourcing");
  });

  test("the stored status packed reads as Ordered, and the rest keep their names", () => {
    expect(deskStage("packed", true)).toBe("ordered");
    expect(deskStage("packed", false)).toBe("ordered");
    expect(deskStage("shipped", false)).toBe("shipped");
    expect(deskStage("delivered", false)).toBe("delivered");
    expect(deskStage("cancelled", true)).toBe("cancelled");
  });

  test("a status the database should never hold is no stage", () => {
    expect(deskStage("lost", false)).toBeNull();
  });

  test("each stage filters on the stored statuses behind it", () => {
    expect(statusesFor("placed")).toEqual(["placed"]);
    expect(statusesFor("sourcing")).toEqual(["placed"]);
    expect(statusesFor("ordered")).toEqual(["packed"]);
    expect(statusesFor("delivered")).toEqual(["delivered"]);
  });

  test("Open is every stage still waiting on someone; All is every stage", () => {
    expect(parseDeskFilters({ stage: "open" }, false).stages).toEqual(["placed", "sourcing", "ordered", "shipped"]);
    expect(parseDeskFilters({ stage: "all" }, false).stages).toHaveLength(6);
    expect(parseDeskFilters({ stage: "ordered" }, false).stages).toEqual(["ordered"]);
  });
});

describe("budget", () => {
  test("the budget is the order's Ore at the internal rate, rounded down to the cent", () => {
    const centsPerTen = Math.round(USD_PER_TEN_ORE * 100);
    expect(budgetCents(100)).toBe(centsPerTen * 10);
    expect(budgetCents(7)).toBe(Math.floor((7 * centsPerTen) / 10));
    expect(budgetCents(-5)).toBe(0);
  });

  test("money reads as dollars with two decimals", () => {
    expect(formatUsd(4350)).toBe("$43.50");
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(-125)).toBe("-$1.25");
  });

  test("a cost within the budget goes through, and so does the exact budget", () => {
    const budget = budgetCents(100);
    expect(checkOrderedCost({ costCents: budget - 1, budgetOre: 100, flagged: false, approvedCents: null }).ok).toBe(true);
    expect(checkOrderedCost({ costCents: budget, budgetOre: 100, flagged: false, approvedCents: null }).ok).toBe(true);
  });

  test("a cost over the budget is refused with the overage, unless an owner approved it", () => {
    const budget = budgetCents(100);
    const refused = checkOrderedCost({ costCents: budget + 250, budgetOre: 100, flagged: false, approvedCents: null });
    expect(refused).toMatchObject({ ok: false, code: "over_budget" });
    if (!refused.ok) expect(refused.message).toContain("$2.50 over");
    expect(checkOrderedCost({ costCents: budget + 250, budgetOre: 100, flagged: false, approvedCents: budget + 250 }).ok).toBe(true);
  });

  test("an approval covers no more than the amount the approver entered", () => {
    const budget = budgetCents(100);
    const refused = checkOrderedCost({ costCents: budget + 251, budgetOre: 100, flagged: false, approvedCents: budget + 250 });
    expect(refused).toMatchObject({ ok: false, code: "over_budget" });
    if (!refused.ok) expect(refused.message).toContain("$0.01 over");
    // An amount under the budget never lowers it.
    expect(checkOrderedCost({ costCents: budget, budgetOre: 100, flagged: false, approvedCents: 1 }).ok).toBe(true);
  });

  test("the buy budget is the items' price before the builder's discount, and never below what they paid", () => {
    // A 100 Ore item bought at a 40% discount: the builder paid 60 Ore, the supplier still charges for a 100 Ore item.
    expect(budgetOreOf([{ quantity: 2, baseUnitOre: 100, item: { baseOre: 120 } }], 120)).toBe(200);
    // An order from before the base price was stored uses the item's price now.
    expect(budgetOreOf([{ quantity: 1, baseUnitOre: null, item: { baseOre: 90 } }], 54)).toBe(90);
    expect(budgetOreOf([{ quantity: 1, baseUnitOre: 50, item: { baseOre: 50 } }], 70)).toBe(70);
  });

  test("a flagged order cannot be bought at any price", () => {
    expect(checkOrderedCost({ costCents: 1, budgetOre: 100, flagged: true, approvedCents: null })).toMatchObject({ ok: false, code: "flagged" });
  });

  test("the approved amount is the newest flag event's, while that is a clear", () => {
    const flagged = { status: "flagged", at: at(1) };
    const cleared = { status: "flag_cleared", at: at(2), approvedCents: 6000 };
    expect(approvedSpendCents([])).toBeNull();
    expect(approvedSpendCents([flagged])).toBeNull();
    expect(approvedSpendCents([flagged, cleared])).toBe(6000);
    expect(approvedSpendCents([cleared, { status: "flagged", at: at(3) }])).toBeNull();
    expect(approvedSpendCents([{ status: "placed", at: at(9) }, cleared])).toBe(6000);
    // An approval from before the amount was recorded approves nothing over the budget.
    expect(approvedSpendCents([flagged, { status: "flag_cleared", at: at(2), approvedCents: null }])).toBeNull();
  });

  test("an approval given before an undone shipment no longer counts", () => {
    expect(approvedSpendCents([{ status: "flag_cleared", at: at(2), approvedCents: 6000 }, { status: "unfulfilled", at: at(3) }])).toBeNull();
  });

  test("Bought from is suggested from a web link only", () => {
    expect(supplierFromUrl("https://www.example.com/item?id=1")).toBe("example.com");
    for (const url of ["", "not a link", "javascript:alert(1)", null]) expect(supplierFromUrl(url)).toBe("");
  });
});

describe("what the viewer does next", () => {
  const base: NextStepInput = { stage: "placed", viewerIsOwner: false, viewerIsClaimer: false, viewerIsBuyer: false, claimerName: null, flagged: false, budget: "$43.50" };
  const step = (patch: Partial<NextStepInput>) => nextStep({ ...base, ...patch });

  test("anyone may claim a placed order except its buyer", () => {
    expect(step({}).primary).toBe("claim");
    const own = step({ viewerIsBuyer: true });
    expect(own.primary).toBeNull();
    expect(own.sentence).toContain("your own order");
  });

  test("the claimer sources within the budget and may flag; another fulfiller only reads", () => {
    const mine = step({ stage: "sourcing", viewerIsClaimer: true });
    expect(mine).toMatchObject({ primary: "mark_ordered", flag: true, takeOver: false });
    expect(mine.sentence).toContain("$43.50");
    const theirs = step({ stage: "sourcing", claimerName: "Tamsin" });
    expect(theirs).toMatchObject({ primary: null, flag: false });
    expect(theirs.sentence).toBe("Tamsin is sourcing this.");
  });

  test("a flagged order waits for an owner, who approves or cancels", () => {
    const fulfiller = step({ stage: "sourcing", viewerIsClaimer: true, flagged: true });
    expect(fulfiller).toMatchObject({ primary: null, flag: false });
    const owner = step({ stage: "sourcing", viewerIsOwner: true, flagged: true, claimerName: "Tamsin" });
    expect(owner).toMatchObject({ primary: "approve_budget", approve: false, cancel: true, takeOver: true });
  });

  test("an owner who holds a flagged order cannot approve it: another owner does", () => {
    for (const stage of ["sourcing", "ordered"] as const) {
      const own = step({ stage, viewerIsOwner: true, viewerIsClaimer: true, flagged: true });
      expect(own).toMatchObject({ primary: null, approve: false, cancel: true });
      expect(own.sentence).toBe("You flagged this over budget. Another owner has to approve it, or you can cancel and refund.");
    }
  });

  test("a flagged packed order never offers the claimer a ship that the server refuses", () => {
    const claimer = step({ stage: "ordered", viewerIsClaimer: true, flagged: true });
    expect(claimer).toMatchObject({ primary: null, approve: false, flag: false });
    expect(claimer.sentence).toContain("flagged over budget");
    const owner = step({ stage: "ordered", viewerIsOwner: true, flagged: true, claimerName: "Tamsin" });
    expect(owner).toMatchObject({ primary: "approve_budget", approve: false, cancel: true });
    expect(step({ stage: "ordered", viewerIsClaimer: true, flagged: false }).primary).toBe("mark_shipped");
  });

  test("an owner never acts on their own order", () => {
    const own = step({ stage: "sourcing", viewerIsOwner: true, viewerIsBuyer: true, flagged: true });
    expect(own).toMatchObject({ primary: null, approve: false, cancel: false, takeOver: false, correct: false });
  });

  test("the claimer ships what they ordered; an owner marks it delivered", () => {
    expect(step({ stage: "ordered", viewerIsClaimer: true }).primary).toBe("mark_shipped");
    expect(step({ stage: "ordered", viewerIsClaimer: true }).flag).toBe(false);
    expect(step({ stage: "shipped", viewerIsClaimer: true }).primary).toBeNull();
    expect(step({ stage: "shipped", viewerIsOwner: true })).toMatchObject({ primary: "mark_delivered", correct: true, cancel: false });
  });

  test("a fulfilment lead approves someone else's flag, takes over and marks delivered, but never cancels or corrects", () => {
    const lead = (patch: Partial<NextStepInput>) => step({ viewerIsLead: true, ...patch });
    const flagged = lead({ stage: "sourcing", flagged: true, claimerName: "Tamsin" });
    expect(flagged).toMatchObject({ primary: "approve_budget", approve: false, cancel: false, takeOver: true });
    expect(flagged.sentence).toBe("Tamsin flagged this over budget. Approve it, or leave it for an owner.");
    expect(lead({ stage: "ordered", claimerName: "Tamsin" })).toMatchObject({ takeOver: true, cancel: false, correct: false });
    expect(lead({ stage: "shipped" })).toMatchObject({ primary: "mark_delivered", correct: false });
    expect(lead({ stage: "delivered" })).toMatchObject({ primary: null, correct: false });
  });

  test("four eyes holds for a lead: not on a flag they raised or a claim they hold, and not on their own order", () => {
    const own = step({ stage: "sourcing", viewerIsLead: true, viewerIsClaimer: true, flagged: true });
    expect(own).toMatchObject({ primary: null, approve: false, cancel: false });
    expect(own.sentence).toBe("You flagged this over budget. Another lead or an owner has to approve it.");
    const bought = step({ stage: "sourcing", viewerIsLead: true, viewerIsBuyer: true, flagged: true });
    expect(bought).toMatchObject({ primary: null, approve: false, takeOver: false });
    expect(step({ stage: "shipped", viewerIsLead: true, viewerIsBuyer: true }).primary).toBeNull();
  });

  test("a fulfiller who is not a lead still waits for someone else to mark it delivered", () => {
    expect(step({ stage: "shipped" }).sentence).toBe("Shipped. An owner or a fulfilment lead marks it delivered.");
  });

  test("a finished order has nothing left to do except an owner's correction", () => {
    expect(step({ stage: "delivered", viewerIsOwner: true })).toMatchObject({ primary: null, correct: true, cancel: false });
    expect(step({ stage: "cancelled", viewerIsOwner: true })).toMatchObject({ primary: null, correct: false, cancel: false });
  });
});

describe("releasing, sending without a parcel and undoing", () => {
  const base: NextStepInput = { stage: "sourcing", viewerIsOwner: false, viewerIsClaimer: true, viewerIsBuyer: false, claimerName: null, flagged: false, budget: "$10.00", noParcel: true };
  const step = (patch: Partial<NextStepInput>) => nextStep({ ...base, ...patch });

  test("a no-parcel order is sent as a link or code, never shipped", () => {
    expect(step({}).primary).toBe("send_delivery");
    expect(step({ stage: "ordered" }).primary).toBe("send_delivery");
    expect(step({ noParcel: false }).primary).toBe("mark_ordered");
  });

  test("the claim is released only before anything is bought", () => {
    expect(step({}).unclaim).toBe(true);
    expect(step({ stage: "ordered" }).unclaim).toBe(false);
    expect(step({ viewerIsClaimer: false }).unclaim).toBe(false);
    expect(step({ viewerIsClaimer: false, viewerIsLead: true }).unclaim).toBe(true);
  });

  test("only an owner undoes a shipment or replaces a code, and never on their own order", () => {
    expect(step({ stage: "delivered", viewerIsOwner: true })).toMatchObject({ unfulfil: true, replace: true, correct: false });
    expect(step({ stage: "shipped", viewerIsOwner: true, noParcel: false })).toMatchObject({ unfulfil: true, replace: false, correct: true });
    expect(step({ stage: "delivered", viewerIsLead: true })).toMatchObject({ unfulfil: false, replace: false });
    expect(step({ stage: "delivered", viewerIsOwner: true, viewerIsBuyer: true })).toMatchObject({ unfulfil: false, replace: false });
  });
});

describe("the address panel", () => {
  test("only someone allowed to see it gets the address, and only while the order is open", () => {
    expect(addressState({ stage: "sourcing", canSee: false, hasAddress: true })).toBe("hidden");
    expect(addressState({ stage: "sourcing", canSee: true, hasAddress: true })).toBe("available");
    expect(addressState({ stage: "ordered", canSee: true, hasAddress: false })).toBe("unavailable");
    expect(addressState({ stage: "delivered", canSee: true, hasAddress: true })).toBe("removed");
    expect(addressState({ stage: "cancelled", canSee: false, hasAddress: false })).toBe("removed");
  });
});

describe("labelView", () => {
  const order = { stage: "sourcing", canSee: true, hasAddress: true, noParcel: false } as const;

  test("someone who may not see the address gets the same answer as for a missing order, at every stage", () => {
    expect(labelView(null)).toBe("not_found");
    for (const stage of ["placed", "sourcing", "ordered", "shipped", "delivered", "cancelled"] as const) {
      for (const noParcel of [false, true]) expect(labelView({ ...order, stage, noParcel, canSee: false }), stage).toBe("not_found");
    }
  });

  test("an allowed viewer gets the label, or the reason there is none", () => {
    expect(labelView(order)).toBe("available");
    expect(labelView({ ...order, hasAddress: false })).toBe("unavailable");
    expect(labelView({ ...order, stage: "delivered" })).toBe("removed");
    expect(labelView({ ...order, stage: "cancelled" })).toBe("removed");
    expect(labelView({ ...order, noParcel: true })).toBe("no_parcel");
  });
});

describe("order addresses", () => {
  test("lo-<number> is a shop order and co-<id> a Custom Order, in any case", () => {
    expect(parseDeskRef("lo-1101")).toEqual({ kind: "shop", number: "LO-1101" });
    expect(parseDeskRef("LO-1101")).toEqual({ kind: "shop", number: "LO-1101" });
    expect(parseDeskRef("co-cm4abcdef123")).toEqual({ kind: "custom", id: "cm4abcdef123" });
  });

  test("anything else is no order", () => {
    for (const raw of ["1101", "lo-", "lo-12a", "co-short", "co-has space123", "co-../../etc", "label"]) expect(parseDeskRef(raw), raw).toBeNull();
  });

  test("a malformed percent-escape is no order instead of a thrown error", () => {
    for (const raw of ["co-%E0%A4%A", "%", "lo-%ZZ"]) expect(parseDeskRef(raw), raw).toBeNull();
  });

  test("a parsed address writes back the same way", () => {
    expect(deskRefFor({ kind: "shop", number: "LO-1101" })).toBe("lo-1101");
    expect(deskRefFor({ kind: "custom", id: "cm4abcdef123" })).toBe("co-cm4abcdef123");
    expect(parseDeskRef(deskRefFor({ kind: "shop", number: "LO-42" }))).toEqual({ kind: "shop", number: "LO-42" });
  });
});

describe("list filters", () => {
  test("the defaults are open orders of every type, page one", () => {
    expect(parseDeskFilters({}, false)).toEqual({ sort: "newest", stages: ["placed", "sourcing", "ordered", "shipped"], type: "all", mine: false, flagged: false, q: "", fulfiller: null, page: 1 });
    expect(parseDeskFilters({ sort: "idle" }, false).sort).toBe("idle");
    expect(parseDeskFilters({ sort: "price" }, false).sort).toBe("newest");
    expect(deskHref(parseDeskFilters({ sort: "oldest" }, false))).toBe("/fulfillment?sort=oldest");
  });

  test("unknown values fall back, and the search and page are bounded", () => {
    const filters = parseDeskFilters({ stage: "lost", type: "grant", page: "99999999", q: ` ${"x".repeat(150)} ` }, false);
    expect(filters).toMatchObject({ stages: ["placed", "sourcing", "ordered", "shipped"], type: "all", page: 1_000_000 });
    expect(filters.q).toHaveLength(100);
    expect(parseDeskFilters({ page: "-3" }, false).page).toBe(1);
    expect(parseDeskFilters({ page: "2.5" }, false).page).toBe(1);
  });

  test("only an owner may filter by fulfiller", () => {
    expect(parseDeskFilters({ fulfiller: "cm4abcdef123" }, false).fulfiller).toBeNull();
    expect(parseDeskFilters({ fulfiller: "cm4abcdef123" }, true).fulfiller).toBe("cm4abcdef123");
    expect(parseDeskFilters({ fulfiller: "../x" }, true).fulfiller).toBeNull();
  });

  test("a repeated parameter uses its first value", () => {
    expect(parseDeskFilters({ stage: ["shipped", "placed"], mine: ["1", "0"] }, false)).toMatchObject({ stages: ["placed", "shipped"], mine: true });
    expect(deskHref(parseDeskFilters({ stage: ["sourcing", "placed"], type: ["shop", "custom"] }, false))).toBe("/fulfillment?stage=placed&stage=sourcing");
    expect(deskHref(parseDeskFilters({ stage: "all" }, false))).toBe("/fulfillment?stage=all");
  });

  test("links leave the defaults out and go back to page one when a filter changes", () => {
    const filters = parseDeskFilters({ stage: "shipped", page: "3" }, false);
    expect(deskHref(parseDeskFilters({}, false))).toBe("/fulfillment");
    expect(deskHref(filters)).toBe("/fulfillment?stage=shipped");
    expect(deskHref(filters, { page: 3 })).toBe("/fulfillment?stage=shipped&page=3");
    expect(deskHref(filters, { mine: true, q: "lo 11" })).toBe("/fulfillment?stage=shipped&mine=1&q=lo+11");
  });
});

describe("Custom Orders in the list", () => {
  test("a Custom Order is open while someone still has a decision to make", () => {
    for (const status of ["submitted", "changes_requested", "quoted"]) expect(customOrderOpen(status), status).toBe(true);
    for (const status of ["accepted", "declined", "offer_declined"]) expect(customOrderOpen(status), status).toBe(false);
  });
});
