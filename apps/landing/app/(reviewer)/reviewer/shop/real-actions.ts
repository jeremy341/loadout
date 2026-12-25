"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkStock, createShopItem, csvClashes, deleteShopItem, editShopItem, importShopItems, setShopItemPricing, setShopItemShown, setShopItemStock, type ImportResult } from "@/lib/platform/shop-admin-data";
import { parseShopCsv } from "@/lib/platform/shop-item-rules";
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
  back("/shop", await setShopItemShown(text(formData, "id"), shown, access.session.personId, silent(formData)), shown ? "shown" : "hidden");
}

const silent = (formData: FormData): boolean => text(formData, "silent") === "1";

const itemInput = (formData: FormData) => ({
  name: text(formData, "name"),
  kind: text(formData, "kind"),
  blurb: text(formData, "blurb"),
  tracks: formData.getAll("tracks"),
  delivery: text(formData, "delivery"),
  limited: text(formData, "limited") === "1",
  baseOre: text(formData, "price"),
});

export async function addItem(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const units = text(formData, "stock").trim() === "" ? null : checkStock(text(formData, "stock"));
  if (units === null && text(formData, "stock").trim() !== "") back("/shop", { ok: false, message: "Enter the units left as a whole number." }, "");
  const handle = text(formData, "handle").trim();
  const result = await createShopItem(itemInput(formData), access.session.personId, { stock: units, ...(handle ? { forHandle: handle } : {}), hidden: text(formData, "hidden") === "1", silent: silent(formData) });
  back("/shop", result, "added");
}

export async function editItem(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  back("/shop-detail", await editShopItem(text(formData, "id"), itemInput(formData), access.session.personId, silent(formData)), "edited");
}

export async function removeItem(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  back("/shop-detail", await deleteShopItem(text(formData, "id"), access.session.personId, silent(formData)), "deleted");
}

// ---- CSV upload. The file's text is parsed and checked here, both for the preview and for the import. ----

export type CsvPreview =
  | { ok: true; items: { name: string; baseOre: number; currentOre: number | null }[]; ignored: string[] }
  | { ok: false; errors: string[] };

export async function checkShopCsv(source: string): Promise<CsvPreview> {
  await requirePage("owner");
  const parsed = parseShopCsv(String(source));
  if (!parsed.ok) return parsed;
  const clashes = await csvClashes(parsed.items.map((item) => item.name));
  return { ok: true, ignored: parsed.ignored, items: parsed.items.map((item) => ({ name: item.name, baseOre: item.baseOre, currentOre: clashes[item.name.toLowerCase()]?.baseOre ?? null })) };
}

export async function importShopCsv(source: string, replace: string[], quietly: boolean): Promise<ImportResult | { ok: false; errors: string[] }> {
  const access = await requirePage("owner");
  const parsed = parseShopCsv(String(source));
  if (!parsed.ok) return parsed;
  const result = await importShopItems(parsed.items, Array.isArray(replace) ? replace.map(String) : [], access.session.personId, quietly === true);
  revalidatePath("/shop");
  revalidatePath("/dashboard/shop", "layout");
  return result;
}

export async function setItemStock(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const units = checkStock(text(formData, "stock"));
  if (units === null) back("/shop", { ok: false, message: "Enter the units left as a whole number." }, "");
  const seen = checkStock(text(formData, "seen"));
  if (seen === null) back("/shop", { ok: false, message: "Reload the page and set the units again." }, "");
  back("/shop", await setShopItemStock(text(formData, "id"), text(formData, "option"), units, access.session.personId, seen), "stock");
}

export async function setItemPricing(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const raw = text(formData, "price").trim();
  const baseOre = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  const result = await setShopItemPricing(text(formData, "id"), { baseOre, source: text(formData, "source"), altSource: text(formData, "alt_source") }, access.session.personId, new Date(), silent(formData));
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
