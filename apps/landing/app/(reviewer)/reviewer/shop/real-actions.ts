"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkStock, setShopItemPricing, setShopItemShown, setShopItemStock } from "@/lib/platform/shop-admin-data";

// The real catalogue's staff actions (lib/platform/shop-admin-data.ts). Owners only, every change audited there.
function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function back(page: string, result: { ok: true } | { ok: false; message: string }, ok: string): never {
  if (result.ok) {
    revalidatePath(page);
    redirect(`${page}?ok=${ok}`);
  }
  redirect(`${page}?shopError=${encodeURIComponent(result.message)}`);
}

export async function showShopItem(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const shown = text(formData, "shown") === "1";
  back("/shop", await setShopItemShown(text(formData, "id"), shown, access.session.personId), shown ? "shown" : "hidden");
}

export async function setItemStock(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const units = checkStock(text(formData, "stock"));
  if (units === null) back("/shop", { ok: false, message: "Enter the units left as a whole number." }, "");
  back("/shop", await setShopItemStock(text(formData, "id"), text(formData, "option"), units, access.session.personId), "stock");
}

export async function setItemPricing(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const raw = text(formData, "price").trim();
  const baseOre = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  const result = await setShopItemPricing(text(formData, "id"), { baseOre, source: text(formData, "source"), altSource: text(formData, "alt_source") }, access.session.personId);
  back("/shop-detail", result, "priced");
}
