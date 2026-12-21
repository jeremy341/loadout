"use server";
// The fulfilment desk's server actions (brief: .ulpi/design/fulfilment-desk.md). Each one checks the role again (guardedAction, which
// also writes the dashboard audit row), takes the actor from the session and never from the form, and runs one transition in
// lib/platform/orders-data.ts or fulfilment-data.ts. Those lock the order, check the claim and the own-order rule, move the status with
// a compare-and-set and write the audit row in the same transaction. A refusal comes back to the form as a sentence.
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/platform/actions";
import { checkReason } from "@/lib/platform/audit";
import { databaseConfigured } from "@/lib/platform/db";
import { declineCustomOrder, issueCustomOrderQuote, requestCustomOrderChanges } from "@/lib/platform/custom-orders-data";
import * as fulfilment from "@/lib/platform/fulfilment-data";
import { findRosterPerson } from "@/lib/platform/fulfilment-desk-data";
import * as orders from "@/lib/platform/orders-data";
import { parseCostUsd } from "@/reviewer-dash/lib/amounts";
import { guardedAction, type AdminAccess } from "@/reviewer-dash/lib/guard";

type Outcome = { ok: true } | { ok: false; code?: string; message: string };

const refresh = (): void => revalidatePath("/", "layout");
const field = (formData: FormData, name: string): string => String(formData.get(name) ?? "").trim();
const confirmed = (formData: FormData): boolean => field(formData, "confirm") === "yes";
const costCents = (formData: FormData): number | null => {
  const usd = parseCostUsd(formData.get("cost"));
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

export const takeOverDeskOrder = guardedAction("fulfilment.take_over", "owner", async (access, _prev: FormState, formData: FormData) =>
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

export const markDeskDelivered = guardedAction("fulfilment.mark_delivered", "owner", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.advanceOrder(orderId, as(access), "delivered", access.isOwner), "Marked delivered. The address was deleted."),
);

export const flagDeskOrder = guardedAction("fulfilment.flag", "fulfiller", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.flagOrder(orderId, as(access), formData.get("note")), "Flagged over budget. An owner will decide."),
);

export const approveDeskBudget = guardedAction("fulfilment.approve_budget", "owner", async (access, _prev: FormState, formData: FormData) =>
  transition(formData, (orderId) => orders.clearOrderFlag(orderId, as(access), "Owner approved the order over budget."), "Approved over budget. The fulfiller can buy it."),
);

export const cancelDeskOrder = guardedAction("fulfilment.cancel", "owner", async (access, _prev: FormState, formData: FormData) => {
  if (!confirmed(formData)) return { status: "error", message: "Tick the box to confirm the cancellation first." } satisfies FormState;
  return transition(formData, (orderId) => orders.cancelOrderAsStaff(orderId, as(access), field(formData, "expectedStatus")), "Cancelled and refunded. The address was deleted.");
});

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

// ---- The roster (owners) ----

export const addRosterFulfiller = guardedAction("fulfilment.roster_add", "owner", async (access, _prev: FormState, formData: FormData): Promise<FormState> => {
  if (!databaseConfigured()) return { status: "error", message: "The database is not connected here." };
  const person = await findRosterPerson(field(formData, "person"));
  if (!person) return { status: "error", message: "Nobody has that handle or Slack ID. They need to sign in to LOADOUT once first." };
  const result = await fulfilment.addFulfiller(as(access), person.id, `Added ${person.displayName} to the fulfiller roster.`);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "saved", message: `${person.displayName} is a fulfiller now.` };
});

export const removeRosterFulfiller = guardedAction("fulfilment.roster_remove", "owner", async (access, _prev: FormState, formData: FormData): Promise<FormState> => {
  if (!databaseConfigured()) return { status: "error", message: "The database is not connected here." };
  const personId = field(formData, "personId").slice(0, 40);
  const result = await fulfilment.removeFulfiller(as(access), personId, "Removed from the fulfiller roster.");
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "saved", message: "Removed from the roster. Their history is kept." };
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
  return { status: "saved", message: "Changes requested. The participant was notified." };
});

export const declineCustomOrderAction = guardedAction("custom-order.decline", "owner", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await declineCustomOrder(field(formData, "orderId"), as(access), formData.get("reason"));
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  refresh();
  return { status: "saved", message: "Request declined with a reason. The participant was notified." };
});
