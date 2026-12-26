// The fulfilment desk's rules, pure (no database, no Next), so each one is unit tested. The design brief is
// .ulpi/design/fulfilment-desk.md. The database side is fulfilment-desk-data.ts; the transitions are in orders-data.ts.
//
// Stages are derived, not stored: Placed -> Sourcing -> Ordered -> Shipped, then Delivered or Cancelled. "Sourcing" is a placed order
// with an open fulfiller claim, and "Ordered" is the stored status "packed", so every existing order renders without a migration.
import { USD_PER_TEN_ORE } from "./review";
import { FLAG_CLEARED_STATUS, FLAG_STATUS, UNFULFILLED_STATUS } from "./shop-rules";

export const DESK_STAGES = ["placed", "sourcing", "ordered", "shipped", "delivered", "cancelled"] as const;
export type DeskStage = (typeof DESK_STAGES)[number];

export const DESK_STAGE_LABEL: Record<DeskStage, string> = {
  placed: "Placed",
  sourcing: "Sourcing",
  ordered: "Ordered",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

// The stages still waiting on someone. The list opens on these.
export const OPEN_STAGES: readonly DeskStage[] = ["placed", "sourcing", "ordered", "shipped"];
// The steps an order walks through, in order, as the order page lists them.
export const DESK_STEPS: readonly DeskStage[] = ["placed", "sourcing", "ordered", "shipped", "delivered"];

export function deskStage(status: string, claimed: boolean): DeskStage | null {
  switch (status) {
    case "placed":
      return claimed ? "sourcing" : "placed";
    case "packed":
      return "ordered";
    case "shipped":
    case "delivered":
    case "cancelled":
      return status;
    default:
      return null;
  }
}

// The stored statuses that make up a stage filter. Placed and Sourcing share "placed"; the claim tells them apart.
export function statusesFor(stage: DeskStage): string[] {
  if (stage === "placed" || stage === "sourcing") return ["placed"];
  if (stage === "ordered") return ["packed"];
  return [stage];
}

// ---- Budget ----

// The budget for an order is its Ore at the one internal rate (10 Ore = USD_PER_TEN_ORE), in whole cents, rounded down so a
// fulfiller never spends a fraction of a cent over.
const CENTS_PER_TEN_ORE = Math.round(USD_PER_TEN_ORE * 100);

export function budgetCents(totalOre: number): number {
  return Math.floor((Math.max(0, totalOre) * CENTS_PER_TEN_ORE) / 10);
}

export type BudgetLine = { quantity: number; baseUnitOre: number | null; item: { baseOre: number } };

// The Ore a fulfiller may spend on: each line at the item's price before the builder's discount and Requisition, since the supplier
// charges for the item, not the discount (owner, 21 Dec 2026). An order placed before the base price was stored uses the item's price
// now. Never below what the builder paid.
export function budgetOreOf(lines: readonly BudgetLine[], paidOre: number): number {
  const base = lines.reduce((sum, line) => sum + Math.max(0, line.quantity) * (line.baseUnitOre ?? line.item.baseOre), 0);
  return Math.max(base, paidOre);
}

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

export type FlagEvent = { status: string; at: Date; approvedCents?: number | null };

// The most an owner or lead approved spending, when the newest flag event is their approval. An approval given before a shipment was
// undone no longer counts (the next attempt is a new purchase), and one with no amount recorded approves nothing over the budget.
export function approvedSpendCents(events: readonly FlagEvent[]): number | null {
  const undone = Math.max(-Infinity, ...events.filter((event) => event.status === UNFULFILLED_STATUS).map((event) => event.at.getTime()));
  const flags = events.filter((event) => (event.status === FLAG_STATUS || event.status === FLAG_CLEARED_STATUS) && event.at.getTime() > undone);
  if (flags.length === 0) return null;
  const newest = flags.reduce((latest, event) => (event.at.getTime() >= latest.at.getTime() ? event : latest));
  return newest.status === FLAG_CLEARED_STATUS ? (newest.approvedCents ?? null) : null;
}

// What may be spent on an order: its budget, or the approved amount when that is higher.
export function spendLimitCents(budgetOre: number, approvedCents: number | null): number {
  return Math.max(budgetCents(budgetOre), approvedCents ?? 0);
}

export type Verdict = { ok: true } | { ok: false; code: string; message: string };

// The over-budget check on Sourcing -> Ordered. A cost within the budget goes through. A cost above it goes through only up to the
// amount an owner or lead approved (cleared a flag with); otherwise the fulfiller flags it with the supplier and price instead of
// buying. budgetOre is the order's Ore before discounts (budgetOreOf).
export function checkOrderedCost(input: { costCents: number; budgetOre: number; flagged: boolean; approvedCents: number | null }): Verdict {
  if (input.flagged) {
    return { ok: false, code: "flagged", message: "This order is flagged over budget. An owner has to approve it before you buy." };
  }
  const budget = budgetCents(input.budgetOre);
  const limit = spendLimitCents(input.budgetOre, input.approvedCents);
  if (input.costCents <= limit) return { ok: true };
  const message =
    limit > budget
      ? `That is ${formatUsd(input.costCents - limit)} over the ${formatUsd(limit)} that was approved. Don't buy it: flag the order over budget again with the new price.`
      : `That is ${formatUsd(input.costCents - budget)} over the ${formatUsd(budget)} budget. Don't buy it: flag the order over budget with the supplier and price, and an owner will decide.`;
  return { ok: false, code: "over_budget", message };
}

// ---- Prefills and suggestions ----

// The shop a link points at, for "Bought from". Empty when it is not a web address.
export function supplierFromUrl(url: string | null | undefined): string {
  try {
    const parsed = new URL(url ?? "");
    return /^https?:$/.test(parsed.protocol) ? parsed.hostname.replace(/^www\./, "").slice(0, 80) : "";
  } catch {
    return "";
  }
}

export const CARRIER_SUGGESTIONS = ["Royal Mail", "DHL", "UPS", "FedEx", "USPS", "DPD", "GLS", "Deutsche Post", "PostNL", "Canada Post", "Australia Post", "India Post"] as const;

// ---- What the viewer does next ----

export type Primary = "claim" | "mark_ordered" | "approve_budget" | "mark_shipped" | "mark_delivered" | "send_delivery" | null;

export type NextStepInput = {
  stage: DeskStage;
  viewerIsOwner: boolean;
  // A fulfilment lead: takes over a claim, marks delivered and approves an over-budget flag like an owner. Cancel and corrections stay
  // with owners. Optional so a caller that predates the role reads as "not a lead".
  viewerIsLead?: boolean;
  viewerIsClaimer: boolean;
  viewerIsBuyer: boolean;
  claimerName: string | null;
  flagged: boolean;
  budget: string;
  // Every line is sent as a link or code: no parcel, no tracking number.
  noParcel?: boolean;
};

export type NextStep = {
  sentence: string;
  primary: Primary;
  flag: boolean;
  approve: boolean;
  takeOver: boolean;
  cancel: boolean;
  correct: boolean;
  // Release the claim (before anything is bought); undo a shipment (owner); replace a sent link or code (owner).
  unclaim: boolean;
  unfulfil: boolean;
  replace: boolean;
};

// A flagged order waits for someone who may approve it: an owner or a fulfilment lead who neither holds the claim nor bought it
// (clearOrderFlag refuses those too). An owner is also offered cancel and refund; a lead is not.
function flaggedStep(base: NextStep, input: NextStepInput, lead: boolean): NextStep {
  const decider = lead && !input.viewerIsBuyer;
  const owner = input.viewerIsOwner;
  if (decider && input.viewerIsClaimer) {
    const sentence = owner
      ? "You flagged this over budget. Another owner has to approve it, or you can cancel and refund."
      : "You flagged this over budget. Another lead or an owner has to approve it.";
    return { ...base, sentence };
  }
  if (decider) {
    const choice = owner ? "Approve it or cancel and refund." : "Approve it, or leave it for an owner.";
    return { ...base, sentence: `${input.claimerName ?? "Another fulfiller"} flagged this over budget. ${choice}`, primary: "approve_budget", approve: false };
  }
  return { ...base, sentence: "Waiting for an owner: this order is flagged over budget." };
}

// One sentence and at most one primary form for each viewer and stage (the table in the brief). The server actions re-check all of it.
export function nextStep(input: NextStepInput): NextStep {
  const { stage, viewerIsOwner: owner, viewerIsClaimer: claimer, flagged } = input;
  const lead = owner || input.viewerIsLead === true;
  const ownOrder = input.viewerIsBuyer && !owner;
  const who = input.claimerName ?? "Another fulfiller";
  const open = stage === "placed" || stage === "sourcing" || stage === "ordered";
  const noParcel = input.noParcel === true;
  const sent = stage === "shipped" || stage === "delivered";
  const base: NextStep = {
    sentence: "",
    primary: null,
    // Only the claim holder flags, and only while sourcing: once it is bought the budget question is settled.
    flag: stage === "sourcing" && claimer && !flagged && !ownOrder,
    // Nobody approves spending on an order they hold (clearOrderFlag refuses it too): another owner or lead does.
    approve: lead && flagged && open && !input.viewerIsBuyer && !claimer,
    takeOver: lead && (stage === "sourcing" || stage === "ordered") && !claimer && !input.viewerIsBuyer,
    cancel: owner && open && !input.viewerIsBuyer,
    // A sent no-parcel order has no shipment to correct; its link or code is replaced instead.
    correct: owner && (stage === "ordered" || (sent && !noParcel)) && !input.viewerIsBuyer,
    unclaim: stage === "sourcing" && (claimer || (lead && !input.viewerIsBuyer)),
    unfulfil: owner && sent && !input.viewerIsBuyer,
    replace: owner && noParcel && stage === "delivered" && !input.viewerIsBuyer,
  };

  switch (stage) {
    case "placed": {
      if (ownOrder) return { ...base, sentence: "This is your own order. Another fulfiller has to take it." };
      // An owner already sees the address, so the sentence does not promise it to them.
      const claim = noParcel ? "Claim it, then send the link or code." : owner ? "Claim it to buy and send it." : "Claim it to see where it ships.";
      return { ...base, sentence: `Nobody has this yet. ${claim}`, primary: "claim" };
    }
    case "sourcing":
      if (flagged) return flaggedStep(base, input, lead);
      if (claimer && noParcel) return { ...base, sentence: `Get it for ${input.budget} or less, then send the link or code. Nothing is posted.`, primary: "send_delivery" };
      if (claimer) return { ...base, sentence: `Find it for ${input.budget} or less, buy it, then record what you paid.`, primary: "mark_ordered" };
      return { ...base, sentence: `${who} is sourcing this.` };
    case "ordered":
      // A packed order can be flagged too (checkFlaggable), and a flagged order is not shipped until an owner clears it.
      if (flagged) return flaggedStep(base, input, lead);
      if (claimer && noParcel) return { ...base, sentence: "Bought. Send the link or code.", primary: "send_delivery" };
      if (claimer) return { ...base, sentence: "Bought. Ship it and add the tracking number.", primary: "mark_shipped" };
      return { ...base, sentence: `${who} has bought this and will ship it.` };
    case "shipped":
      if (lead && !ownOrder) return { ...base, sentence: "Shipped. Mark it delivered when it arrives.", primary: "mark_delivered" };
      return { ...base, sentence: "Shipped. An owner or a fulfilment lead marks it delivered." };
    case "delivered":
      return { ...base, sentence: "Delivered. Nothing left to do." };
    case "cancelled":
      return { ...base, sentence: "Cancelled and refunded. Nothing left to do." };
  }
}

// ---- The address panel ----

export type AddressState = "hidden" | "available" | "unavailable" | "removed";

export function addressState(input: { stage: DeskStage; canSee: boolean; hasAddress: boolean }): AddressState {
  if (input.stage === "delivered" || input.stage === "cancelled") return "removed";
  if (!input.canSee) return "hidden";
  return input.hasAddress ? "available" : "unavailable";
}

// What the label page does for one viewer. The rule is the address rule: whoever may not see the address gets "not_found", the same
// answer as an order that does not exist. Everyone else learns why there is no label, when there is none.
export type LabelView = "not_found" | "no_parcel" | "available" | "unavailable" | "removed";

export function labelView(order: { stage: DeskStage; canSee: boolean; hasAddress: boolean; noParcel: boolean } | null): LabelView {
  if (!order || !order.canSee) return "not_found";
  if (order.noParcel) return "no_parcel";
  const state = addressState(order);
  return state === "hidden" ? "not_found" : state;
}

// ---- Addresses and filters ----

export type DeskRef = { kind: "shop"; number: string } | { kind: "custom"; id: string };

// "lo-1234" is a shop order, "co-<id>" a Custom Order. Anything else is no order.
export function parseDeskRef(raw: string): DeskRef | null {
  let text: string;
  try {
    text = decodeURIComponent(raw).trim();
  } catch {
    // A malformed percent-escape is no order, not a crash.
    return null;
  }
  const shop = /^lo-(\d{1,9})$/i.exec(text);
  if (shop) return { kind: "shop", number: `LO-${shop[1]}` };
  const custom = /^co-([a-z0-9]{8,40})$/i.exec(text);
  return custom ? { kind: "custom", id: custom[1] } : null;
}

export function deskRefFor(ref: DeskRef): string {
  return ref.kind === "shop" ? ref.number.toLowerCase() : `co-${ref.id}`;
}

export const TYPE_FILTERS = ["all", "shop", "custom"] as const;
export type TypeFilter = (typeof TYPE_FILTERS)[number];

export const DESK_SORTS = ["newest", "oldest", "idle"] as const;
export type DeskSort = (typeof DESK_SORTS)[number];
export const DESK_SORT_LABEL: Record<DeskSort, string> = { newest: "Newest", oldest: "Oldest", idle: "Longest waiting" };

// Whole days since something last happened on an order.
export function idleDays(lastAt: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - lastAt.getTime()) / 86_400_000));
}

export type DeskFilters = {
  sort: DeskSort;
  // The stages shown, in their usual order. Never empty.
  stages: readonly DeskStage[];
  type: TypeFilter;
  mine: boolean;
  flagged: boolean;
  q: string;
  fulfiller: string | null;
  page: number;
};

export const DESK_PAGE_SIZE = 25;

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

// Reads the list's address. Unknown values fall back to the defaults; the fulfiller filter is for owners only.
export function parseDeskFilters(params: Record<string, string | string[] | undefined>, viewerIsOwner: boolean): DeskFilters {
  const asked = [params.stage ?? []].flat();
  const types = [params.type ?? []].flat();
  // Ticking both kinds is the same as ticking neither.
  const type = types.includes("shop") === types.includes("custom") ? "all" : types.includes("shop") ? "shop" : "custom";
  const page = Number(one(params.page));
  const fulfiller = one(params.fulfiller).trim();
  const sort = one(params.sort);
  return {
    sort: (DESK_SORTS as readonly string[]).includes(sort) ? (sort as DeskSort) : "newest",
    stages: stagesAsked(asked),
    type,
    mine: one(params.mine) === "1",
    flagged: one(params.flagged) === "1",
    q: one(params.q).trim().slice(0, 100),
    fulfiller: viewerIsOwner && /^[a-z0-9]{8,40}$/i.test(fulfiller) ? fulfiller : null,
    page: Number.isSafeInteger(page) && page > 1 ? Math.min(page, 1_000_000) : 1,
  };
}

// "open" and "all" are shorthands; anything else names one stage. Nothing usable means the open stages.
function stagesAsked(asked: readonly string[]): readonly DeskStage[] {
  const picked = DESK_STAGES.filter((stage) => asked.includes(stage) || asked.includes("all") || (asked.includes("open") && OPEN_STAGES.includes(stage)));
  return picked.length > 0 ? picked : OPEN_STAGES;
}

// What a set of stages is called: "open", "all", or null for any other mix.
export function stagePreset(stages: readonly DeskStage[]): "open" | "all" | null {
  if (stages.length === DESK_STAGES.length) return "all";
  return stages.length === OPEN_STAGES.length && OPEN_STAGES.every((stage) => stages.includes(stage)) ? "open" : null;
}

// The list address for a set of filters, with defaults left out so links stay short.
export function deskHref(filters: DeskFilters, patch: Partial<DeskFilters> = {}): string {
  const next = { ...filters, page: 1, ...patch };
  const params = new URLSearchParams();
  const preset = stagePreset(next.stages);
  if (preset === "all") params.set("stage", "all");
  else if (preset === null) for (const stage of next.stages) params.append("stage", stage);
  if (next.type !== "all") params.set("type", next.type);
  if (next.mine) params.set("mine", "1");
  if (next.flagged) params.set("flagged", "1");
  if (next.q) params.set("q", next.q);
  if (next.fulfiller) params.set("fulfiller", next.fulfiller);
  if (next.sort !== "newest") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `/fulfillment?${query}` : "/fulfillment";
}

// ---- Custom Orders in the same list ----

export const CUSTOM_STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  changes_requested: "Changes requested",
  quoted: "Quoted",
  accepted: "Accepted",
  declined: "Declined",
  offer_declined: "Quote declined",
  cancelled: "Cancelled and refunded",
  ordered: "Ordered from a supplier",
  shipped: "Shipped",
  delivered: "Delivered",
};

// A Custom Order counts as open while staff or the buyer still has a decision to make.
export function customOrderOpen(status: string): boolean {
  return status === "submitted" || status === "changes_requested" || status === "quoted";
}
