"use server";

// Server actions for the Shop item page. Each re-checks the signed-in viewer and the shop-ordering flag on the server.
//   placeOrderAction   form fields: itemId, requestKey (UUID), quantity (1 to 10), requisition ("1" to use a Field Requisition),
//                      expectedTotal (the Ore total the confirmation step showed).
//                      The action sends intent only; checkout re-reads current approved hours and requisitions in its transaction.
//                      Prices come from the catalog, never from the form; an order whose price differs from expectedTotal is refused and the page
//                      is rebuilt with the new price. The shipping address comes from the session (HCA), never the form. On success it
//                      redirects to the new order. A refusal comes back as an error message.
//   toggleSaveAction   form fields: itemId, intent ("save" or "remove"; anything else toggles). Saves the item to, or removes it from,
//                      the viewer's wishlist. A save reserves no stock and locks no price, so this does not wait for the ordering switch.
//                      Both intents are idempotent: saving a saved item, or removing one that is not saved, is not an error.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/platform/actions";
import { db } from "@/lib/platform/db";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { orderForRequest, placeOrder } from "@/lib/platform/orders-data";
import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import { requisitionOffer, requisitionReasonText, requisitionsAvailable, requisitionsEarned } from "@/lib/platform/requisitions";
import type { Track } from "@/lib/platform/progress";
import { requireSandboxViewer, requireWritableViewer, sessionShipTo } from "@/lib/platform/session";
import { openShipTo } from "@/lib/platform/ship-to";
import { availabilityOf, priceFor } from "@/lib/platform/shop";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { shopOrderingOn } from "@/lib/platform/shop-ordering";
import { ORDER_MAX_QUANTITY } from "@/lib/platform/shop-rules";
import { listSaved, saveItem, unsaveItem } from "@/lib/platform/wishlist-data";

const CLOSED: FormState = { status: "error", message: "Ordering opens later." };
const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.trim() : "");
const REQUEST_KEY = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

// The pages an order changes, then the order itself.
function showOrder(number: string): never {
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/shop", "layout");
  revalidatePath("/dashboard/ledger");
  redirect(`/dashboard/orders/${number.toLowerCase()}`);
}

export async function placeOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  if (!(await shopOrderingOn())) return CLOSED;

  const requestKey = text(formData.get("requestKey"));
  if (!REQUEST_KEY.test(requestKey)) return { status: "error", message: "This order form is missing a valid request key. Refresh and try again." };

  // A retry of an order that went through can fail these checks, because that order took the last unit or the last Field
  // Requisition. So a refusal first looks for the order this form already made.
  const refuse = async (message: string): Promise<FormState> => {
    const placed = await orderForRequest(db(), { personId: viewer.id, requestKey });
    if (placed) showOrder(placed.number);
    return { status: "error", message };
  };

  const item = (await buyerCatalogue(viewer.id)).find(text(formData.get("itemId")));
  if (!item || item.offShelf) return refuse("That item is not in the shop.");
  if (availabilityOf(item).soldOut) return refuse(`${item.name} is sold out.`);
  const raw = text(formData.get("quantity"));
  const quantity = /^\d{1,2}$/.test(raw) ? Number(raw) : 0;
  if (quantity < 1 || quantity > ORDER_MAX_QUANTITY) return { status: "error", message: `Quantities are whole numbers from 1 to ${ORDER_MAX_QUANTITY}.` };
  const shown = text(formData.get("expectedTotal"));
  if (!/^\d{1,9}$/.test(shown)) return refuse("This order form is missing its price. Refresh and try again.");

  let useRequisition: Track | undefined;
  if (text(formData.get("requisition")) === "1") {
    const { approved, usedRequisitions, sale } = await getEarnedShopProgress(viewer.id);
    const offer = requisitionOffer(item, priceFor(item, approved, sale), requisitionsAvailable(requisitionsEarned(approved), usedRequisitions));
    if (offer.eligible && offer.track) useRequisition = offer.track;
    else return refuse(requisitionReasonText(offer.reason) ?? "That Field Requisition is no longer available.");
  }

  // The Hack Club Auth address held on this sign-in session, if any (lib/platform/ship-to.ts). Its country is the order's region,
  // which every fulfiller sees; the full address is stored sealed for the claiming fulfiller.
  const shipTo = await sessionShipTo(viewer.id);
  const region = openShipTo(shipTo)?.country ?? null;
  const result = await placeOrder({ personId: viewer.id, requestKey, lines: [{ itemId: item.id, quantity }], useRequisition, expectedTotalOre: Number(shown), shipTo, region, note: text(formData.get("note")) });
  if (!result.ok) {
    if (result.refusal.code === "price_changed") revalidatePath(`/dashboard/shop/${item.id}`);
    return { status: "error", message: result.refusal.message };
  }

  showOrder(result.number);
}

export async function toggleSaveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const itemId = text(formData.get("itemId"));
  // Removing works for anything once saved; saving needs an item on their shelf (wishlist-data.ts checks it again).
  const item = (await buyerCatalogue(viewer.id)).find(itemId);
  if (!item) return { status: "error", message: "That item is not in the shop." };

  const intent = text(formData.get("intent"));
  const saved = (await listSaved(viewer.id)).includes(itemId);
  const wantSaved = intent === "save" ? true : intent === "remove" ? false : !saved;
  let message: string;
  if (!wantSaved) {
    await unsaveItem(viewer.id, itemId);
    message = "Removed from your wishlist.";
  } else {
    if (!saved) {
      const result = await saveItem(viewer.id, itemId);
      if (!result.ok) return { status: "error", message: result.message };
    }
    message = "Saved to your wishlist.";
  }
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/shop", "layout");
  return { status: "saved", message };
}
