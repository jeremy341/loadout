"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/platform/actions";
import { acceptCustomOrder, declineCustomOrderQuote, resubmitCustomOrder, submitCustomOrder } from "@/lib/platform/custom-orders-data";
import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import { requireWritableViewer, sessionShipTo } from "@/lib/platform/session";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const requestValues = (formData: FormData) => ({
  itemName: formData.get("itemName"),
  supplierUrl: formData.get("supplierUrl"),
  specifications: formData.get("specifications"),
  technicalUse: formData.get("technicalUse"),
  projectUrl: formData.get("projectUrl"),
  country: formData.get("country"),
});

export async function saveCustomOrderRequestAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const orderId = text(formData, "orderId");
  const result = orderId
    ? await resubmitCustomOrder({ orderId, personId: viewer.id, request: requestValues(formData) })
    : await submitCustomOrder(viewer.id, requestValues(formData));
  if (!result.ok) return { status: "error", message: result.message, field: result.field };
  revalidatePath("/dashboard/custom-orders");
  revalidatePath(`/dashboard/custom-orders/${result.id}`);
  return { status: "saved", message: orderId ? "Your updated request is waiting for staff review." : "Your request is waiting for staff review." };
}

export async function acceptCustomOrderAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const orderId = text(formData, "orderId");
  const quoteId = text(formData, "quoteId");
  if (!orderId || !quoteId) return { status: "error", message: "Review the current quote before responding." };
  const result = await acceptCustomOrder({ orderId, personId: viewer.id, quoteId, useRequisition: formData.get("useRequisition") === "on", shipTo: await sessionShipTo(viewer.id) });
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/dashboard/custom-orders");
  revalidatePath(`/dashboard/custom-orders/${orderId}`);
  revalidatePath("/dashboard/ledger");
  revalidatePath("/dashboard/notifications");
  return { status: "saved", message: result.alreadyAccepted ? "This quote was already accepted. No additional Ore was charged." : "Quote accepted and confirmed Ore debited." };
}

export async function declineCustomOrderQuoteAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const orderId = text(formData, "orderId");
  const quoteId = text(formData, "quoteId");
  if (!orderId || !quoteId) return { status: "error", message: "Review the current quote before responding." };
  const result = await declineCustomOrderQuote({ orderId, personId: viewer.id, quoteId });
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/dashboard/custom-orders");
  revalidatePath(`/dashboard/custom-orders/${orderId}`);
  revalidatePath("/dashboard/notifications");
  return { status: "saved", message: "Quote declined. No Ore was charged." };
}
