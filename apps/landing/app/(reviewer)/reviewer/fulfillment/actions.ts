"use server";
// The fulfilment desk's server actions (brief: .ulpi/design/fulfilment-desk.md). Each one checks the role again (guardedAction, which
// also writes the dashboard audit row), takes the actor from the session and never from the form, and runs one transition in
// lib/platform/orders-data.ts or fulfilment-data.ts. Those lock the order, check the claim and the own-order rule, move the status with
// a compare-and-set and write the audit row in the same transaction. A refusal comes back to the form as a sentence.
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/platform/actions";
import { checkReason } from "@/lib/platform/audit";
import { allowBannedSend } from "@/lib/platform/banned-buyer";
import { databaseConfigured } from "@/lib/platform/db";
import { declineCustomOrder, issueCustomOrderQuote, requestCustomOrderChanges } from "@/lib/platform/custom-orders-data";
import * as custom from "@/lib/platform/custom-fulfilment-data";
import * as fulfilment from "@/lib/platform/fulfilment-data";
import { formatUsd } from "@/lib/platform/fulfilment-desk";
import * as orders from "@/lib/platform/orders-data";
import { parseCostUsd } from "@/reviewer-dash/lib/amounts";
import { guardedAction, type AdminAccess } from "@/reviewer-dash/lib/guard";

type Outcome = { ok: true } | { ok: false; code?: string; message: string };

const refresh = (): void => revalidatePath("/", "layout");
const field = (formData: FormData, name: string): string => String(formData.get(name) ?? "").trim();
const confirmed = (formData: FormData): boolean => field(formData, "confirm") === "yes";
const costCents = (formData: FormData, name = "cost"): number | null => {
  const usd = parseCostUsd(formData.get(name));
  return usd === null ? null : Math.round(usd * 100);
};

// Finds the order from the form's reference ("LO-1101" or the row id) and runs one transition for the signed-in person.
async function transition(
  formData: FormData,
  run: (orderId: string) => Promise<Outcome>,
  saved: string,
): Promise<FormState> {
  if (!databaseConfigured()) return { status: "error", message: "The orders database is not connected here." };
  const found = await orders.resolveOrderId(field(formData, "order").slice(0, 40));
  if (!found) return { status: "error", message: "That order does not exist." };
  const outcome = await run(found.id);
  if (!outcome.ok) return { status: "error", message: outcome.message };
  refresh();
  return { status: "saved", message: saved };
}

const as = (access: AdminAccess) => access.session.personId;

export const claimDeskOrder = guardedAction("fulfilment.claim", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => fulfilment.commitOrder(orderId, as(access), access.isOwner, access.isFulfiller), "Claimed. It is in your queue now."),
);

// The lead steps (take over, delivered, approve over budget) are a fulfilment lead's as well as an owner's. Cancel, corrections, the
// roster and Custom Order decisions below stay owner-only.
export const takeOverDeskOrder = guardedAction("fulfilment.take_over", "fulfilment_lead", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => fulfilment.reassignCommitment(orderId, as(access), access.isOwner, access.isFulfiller), "You hold the claim now."),
);

// Sourcing -> Ordered. The cost is required and goes through the over-budget check inside packOrder.
export const markDeskOrdered = guardedAction("fulfilment.mark_ordered", "fulfiller", async (access, _prev: FormState, formData: FormData) => {
  const cost = costCents(formData);
  if (cost === null) return { status: "error", message: "Enter what you paid in US dollars, for example 12.50." } satisfies FormState;
  return transition(formData, (orderId) => orders.packOrder(orderId, as(access), { supplier: formData.get("supplier"), costCents: cost }, access.isOwner), "Marked ordered.");
});

export const markDeskShipped = guardedAction("fulfilment.mark_shipped", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  transition(
    formData,
    (orderId) => orders.shipOrder(orderId, as(access), { trackingNumber: formData.get("tracking"), carrier: formData.get("carrier") }, access.isOwner),
    "Marked shipped. The buyer can see the tracking number now.",
  ),
);

export const markDeskDelivered = guardedAction("fulfilment.mark_delivered", "fulfilment_lead", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.advanceOrder(orderId, as(access), "delivered", access.isOwner), "Marked delivered. The address was deleted."),
);

export const flagDeskOrder = guardedAction("fulfilment.flag", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.flagOrder(orderId, as(access), formData.get("note")), "Flagged over budget. An owner will decide."),
);

const approvalReason = (access: AdminAccess): string =>
  access.isOwner ? "Owner approved the order over budget." : "Fulfilment lead approved the order over budget.";

// Four eyes: clearOrderFlag refuses whoever raised the flag or holds the claim, owner or lead.
export const approveDeskBudget = guardedAction("fulfilment.approve_budget", "fulfilment_lead", async (access, _prev: FormState, formData: FormData) => {
  const amount = costCents(formData, "amount");
  if (amount === null) return { status: "error", message: "Enter the most that may be spent in US dollars, for example 60." } satisfies FormState;
  return transition(formData, (orderId) => orders.clearOrderFlag(orderId, as(access), approvalReason(access), amount), `Approved up to ${formatUsd(amount)}. The fulfiller can buy it.`);
});

export const cancelDeskOrder = guardedAction("fulfilment.cancel", "owner", async (access, _prev: FormState, formData: FormData) => {
  if (!confirmed(formData)) return { status: "error", message: "Tick the box to confirm the cancellation first." } satisfies FormState;
  return transition(formData, (orderId) => orders.cancelOrderAsStaff(orderId, as(access), field(formData, "expectedStatus"), formData.get("reason")), "Cancelled and refunded. The buyer can read your reason. The address was deleted.");
});

// A banned buyer's order stays blocked until an owner allows that one order (lib/platform/banned-buyer.ts).
export const allowDeskBannedSend = guardedAction("fulfilment.allow_banned_send", "owner", async (access, _prev: FormState, formData: FormData) => {
  if (!confirmed(formData)) return { status: "error", message: "Tick the box to confirm first." } satisfies FormState;
  if (field(formData, "kind") === "custom") {
    return customStep(formData, (id) => allowBannedSend("custom", id, as(access), formData.get("reason")), "Allowed. This order can be bought and sent.");
  }
  return transition(formData, (orderId) => allowBannedSend("shop", orderId, as(access), formData.get("reason")), "Allowed. This order can be bought and sent.");
});

// ---- Releasing, undoing and sending without a parcel ----

export const unclaimDeskOrder = guardedAction("fulfilment.unclaim", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => fulfilment.unclaimOrder(orderId, as(access), access.isOwner || access.isFulfilmentLead), "Released. Anyone can claim it now."),
);

export const unfulfilDeskOrder = guardedAction("fulfilment.unfulfil", "owner", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.unfulfilOrder(orderId, as(access), formData.get("reason")), "Undone. The order is placed again. The fulfiller keeps the Ore already paid and the buyer is not refunded."),
);

// The link or code is a secret. It goes straight to the data layer, which seals it; it is never echoed back in a message.
const delivery = (formData: FormData) => ({ value: formData.get("value"), note: formData.get("note") });

export const sendDeskDelivery = guardedAction("fulfilment.send_delivery", "fulfiller", async (access, _prev: FormState, formData: FormData) => {
  const cost = field(formData, "cost") ? costCents(formData) : undefined;
  if (cost === null) return { status: "error", message: "Enter what you paid in US dollars, for example 12.50." } satisfies FormState;
  return transition(formData, (orderId) => orders.sendDelivery(orderId, as(access), { ...delivery(formData), costCents: cost }, access.isOwner), "Sent. The buyer can see it on their order page.");
});

export const replaceDeskDelivery = guardedAction("fulfilment.replace_delivery", "owner", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.replaceDelivery(orderId, as(access), { ...delivery(formData), reason: formData.get("reason") }), "Replaced."),
);

// ---- Accepted Custom Orders: claimed, bought, shipped and delivered like any order ----

async function customStep(formData: FormData, run: (id: string) => Promise<Outcome>, saved: string): Promise<FormState> {
  if (!databaseConfigured()) return { status: "error", message: "The orders database is not connected here." };
  const outcome = await run(field(formData, "order").slice(0, 40));
  if (!outcome.ok) return { status: "error", message: outcome.message };
  refresh();
  return { status: "saved", message: saved };
}

export const claimCustomDeskOrder = guardedAction("custom-order.claim", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  customStep(formData, (id) => custom.claimCustomOrder(id, as(access), access.isOwner), "Claimed."),
);

export const releaseCustomDeskOrder = guardedAction("custom-order.release", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  customStep(formData, (id) => custom.releaseCustomOrder(id, as(access), access.isOwner || access.isFulfilmentLead), "Released."),
);

export const buyCustomDeskOrder = guardedAction("custom-order.buy", "fulfiller", async (access, _prev: FormState, formData: FormData) => {
  const cost = costCents(formData);
  if (cost === null) return { status: "error", message: "Enter what you paid in US dollars, for example 12.50." } satisfies FormState;
  return customStep(formData, (id) => custom.buyCustomOrder(id, as(access), { supplier: formData.get("supplier"), costCents: cost }, access.isOwner), "Marked ordered.");
});

export const shipCustomDeskOrder = guardedAction("custom-order.ship", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  customStep(formData, (id) => custom.shipCustomOrder(id, as(access), { trackingNumber: formData.get("tracking"), carrier: formData.get("carrier") }), "Marked shipped."),
);

export const cancelCustomDeskOrder = guardedAction("custom-order.cancel", "owner", async (access, _prev: FormState, formData: FormData) =>
  customStep(formData, (id) => custom.cancelCustomOrder(id, as(access), formData.get("reason")), "Cancelled and refunded. The buyer can read your reason."),
);

export const deliverCustomDeskOrder = guardedAction("custom-order.deliver", "fulfilment_lead", async (access, _prev: FormState, formData: FormData) =>
  customStep(formData, (id) => custom.deliverCustomOrder(id, as(access), access.isOwner), "Marked delivered. The address was deleted."),
);

export const correctDeskShipment = guardedAction("fulfilment.correct", "owner", async (access, _prev: FormState, formData: FormData) => {
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return { status: "error", message: reason.message } satisfies FormState;
  const cost = formData.get("cost") ? costCents(formData) : undefined;
  if (cost === null) return { status: "error", message: "Enter the cost in US dollars, for example 12.50, or leave it blank." } satisfies FormState;
  return transition(
    formData,
    (orderId) =>
      orders.updateShipmentInfo(orderId, as(access), {
        expectedStatus: field(formData, "expectedStatus"),
        trackingNumber: formData.get("tracking"),
        carrier: formData.get("carrier"),
        supplier: formData.get("supplier"),
        costCents: cost,
        reason: reason.reason,
      }),
    "Shipment details corrected.",
  );
});

// ---- Custom Orders: a quote prices what LOADOUT spends, so owners decide (owner decision, 21 Dec 2026). Reviewers no longer do. ----

export const issueCustomOrderQuoteAction = guardedAction("custom-order.quote", "owner", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await issueCustomOrderQuote(field(formData, "orderId"), as(access), {
    exactItem: formData.get("exactItem"),
    baseOre: formData.get("baseOre"),
    tracks: formData.getAll("tracks"),
    discountNote: formData.get("discountNote"),
    requisitionEligible: formData.get("requisitionEligible") === "on",
    requisitionNote: formData.get("requisitionNote"),
    deliveryTerms: formData.get("deliveryTerms"),
  });
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  refresh();
  return { status: "saved", message: `Quote version ${result.quoteVersion} is ready for the participant.` };
});

export const requestCustomOrderChangesAction = guardedAction("custom-order.changes-requested", "owner", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await requestCustomOrderChanges(field(formData, "orderId"), as(access), formData.get("reason"));
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  refresh();
  return { status: "saved", message: "Changes requested." };
});

export const declineCustomOrderAction = guardedAction("custom-order.decline", "owner", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await declineCustomOrder(field(formData, "orderId"), as(access), formData.get("reason"));
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  refresh();
  return { status: "saved", message: "Request declined with a reason." };
});

// ---- Grants and digital items sent outside LOADOUT ----

export const markGrantsSent = guardedAction("fulfilment.mark_grants_sent", "owner", async (access, _prev: FormState, formData: FormData): Promise<FormState> => {
  if (!databaseConfigured()) return { status: "error", message: "The orders database is not connected here." };
  if (!confirmed(formData)) return { status: "error", message: "Tick the box to confirm these have been sent." };
  const ids = formData.getAll("order").filter((value): value is string => typeof value === "string" && value.length <= 40);
  const result = await orders.markSentElsewhere(ids, as(access), formData.get("note"));
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  const shown = result.reasons.slice(0, 20);
  const more = result.reasons.length - shown.length;
  const skipped = result.skipped ? ` ${result.skipped} skipped: ${shown.join("; ")}${more > 0 ? `; and ${more} more` : ""}.` : "";
  return { status: "saved", message: `Marked ${result.sent} as sent.${skipped}` };
});

// ---- Claiming several from the list ----

// Each ticked order goes through the single claim above, so the role check, the own-order rule and the audit rows are the same.
export const claimDeskOrders = guardedAction("fulfilment.claim_many", "fulfiller", async (_access, _prev: FormState, formData: FormData): Promise<FormState> => {
  const picked = [...new Set(formData.getAll("pick").map(String))].slice(0, 100);
  if (picked.length === 0) return { status: "error", message: "Tick the orders to claim first." };
  let claimed = 0;
  const refused: string[] = [];
  for (const pick of picked) {
    const [kind, order = ""] = pick.split(":");
    const one = new FormData();
    one.set("order", order);
    const outcome = await (kind === "custom" ? claimCustomDeskOrder : claimDeskOrder)({ status: "idle" }, one);
    if (outcome.status === "saved") claimed += 1;
    else if (outcome.status === "error") refused.push(`${kind === "custom" ? "Custom order" : order}: ${outcome.message}`);
  }
  const done = `Claimed ${claimed} ${claimed === 1 ? "order" : "orders"}.`;
  return refused.length === 0 ? { status: "saved", message: done } : { status: "error", message: `${done} Not claimed: ${refused.join(" ")}` };
});
