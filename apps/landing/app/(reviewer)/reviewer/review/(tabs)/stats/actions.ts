"use server";

import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import type { FormState } from "@/lib/platform/actions";
import { db } from "@/lib/platform/db";
import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import { REVIEWER_GRANT } from "@/lib/platform/food-grant";
import { placeOrder } from "@/lib/platform/orders-data";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { shopOrderingOn } from "@/lib/platform/shop-ordering";

const refuse = (message: string): FormState => ({ status: "error", message });
const REQUEST_KEY = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

// Buys one reviewer food grant for the signed-in staff member, never for anyone else. The same checks as the Shop's Order
// button; the order transaction re-checks that a grant is earned and unused, the stock and the Ore.
export async function claimFoodGrant(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("reviewer");
  const person = await db().person.findUnique({ where: { id: access.session.personId }, select: { id: true, email: true } });
  if (!person) return refuse("Sign in with your own account to buy a grant.");
  const notAdmitted = await admissionRefusal(person);
  if (notAdmitted) return refuse(notAdmitted);
  if (!(await shopOrderingOn())) return refuse("Ordering opens later.");
  const requestKey = String(formData.get("requestKey") ?? "");
  if (!REQUEST_KEY.test(requestKey)) return refuse("Reload the page and try again.");
  const item = (await buyerCatalogue(person.id)).find(REVIEWER_GRANT.id);
  if (!item || item.offShelf) return refuse("The grant is not on sale.");

  const result = await placeOrder({ personId: person.id, requestKey, lines: [{ itemId: item.id, quantity: 1 }], expectedTotalOre: Number(formData.get("expectedTotal")) });
  if (!result.ok) return refuse(result.refusal.message);
  revalidatePath("/", "layout");
  return { status: "saved", message: `Food grant ordered (${result.number}). The link or code arrives on your order page.` };
}
