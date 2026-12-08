"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/platform/actions";
import { declineCustomOrder, issueCustomOrderQuote, requestCustomOrderChanges } from "@/lib/platform/custom-orders-data";
import { guardedAction } from "@/reviewer-dash/lib/guard";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

export const issueCustomOrderQuoteAction = guardedAction("custom-order.quote", "reviewer", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await issueCustomOrderQuote(text(formData, "orderId"), access.session.personId, {
    exactItem: formData.get("exactItem"),
    baseOre: formData.get("baseOre"),
    tracks: formData.getAll("tracks"),
    discountNote: formData.get("discountNote"),
    requisitionEligible: formData.get("requisitionEligible") === "on",
    requisitionNote: formData.get("requisitionNote"),
    deliveryTerms: formData.get("deliveryTerms"),
  });
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  revalidatePath("/reviewer/custom-orders");
  revalidatePath(`/reviewer/custom-orders/${result.id}`);
  return { status: "saved", message: `Quote version ${result.quoteVersion} is ready for the participant.` };
});

export const requestCustomOrderChangesAction = guardedAction("custom-order.changes-requested", "reviewer", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await requestCustomOrderChanges(text(formData, "orderId"), access.session.personId, formData.get("reason"));
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  revalidatePath("/reviewer/custom-orders");
  revalidatePath(`/reviewer/custom-orders/${result.id}`);
  return { status: "saved", message: "Changes requested. The participant was notified." };
});

export const declineCustomOrderAction = guardedAction("custom-order.decline", "reviewer", async (access, _previous: FormState, formData: FormData): Promise<FormState> => {
  const result = await declineCustomOrder(text(formData, "orderId"), access.session.personId, formData.get("reason"));
  if (!result.ok) return { status: "error", field: result.field, message: result.message };
  revalidatePath("/reviewer/custom-orders");
  revalidatePath(`/reviewer/custom-orders/${result.id}`);
  return { status: "saved", message: "Request declined with a reason. The participant was notified." };
});
