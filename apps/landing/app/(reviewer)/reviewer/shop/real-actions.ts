"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkStock, setShopItemPricing, setShopItemShown, setShopItemStock } from "@/lib/platform/shop-admin-data";
import { checkSaleInput } from "@/lib/platform/shop-sale";
import { endShopSale, setShopSale } from "@/lib/platform/shop-sale-data";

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

// The shop-wide sale. Every page that prices an item reads it, so the shop, item pages and the wishlist are revalidated too.
function backFromSale(result: { ok: true } | { ok: false; message: string }, ok: string): never {
  if (result.ok) revalidatePath("/dashboard/shop", "layout");
  back("/shop", result, ok);
}

export async function setSale(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const checked = checkSaleInput({ percent: text(formData, "percent"), endsAt: text(formData, "endsAt") }, new Date());
  if (!checked.ok) back("/shop", checked, "");
  backFromSale(await setShopSale(checked.sale, access.session.personId), "sale");
}

export async function endSale(): Promise<void> {
  const access = await requirePage("owner");
  backFromSale(await endShopSale(access.session.personId), "sale-ended");
}
