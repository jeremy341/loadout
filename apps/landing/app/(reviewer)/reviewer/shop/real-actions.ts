"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/platform/actions";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkStock, createShopItem, csvClashes, deleteShopItem, editShopItem, importShopItems, setShopItemPricing, setShopItemShown, setShopItemStock, type ImportResult } from "@/lib/platform/shop-admin-data";
import { parseShopCsv } from "@/lib/platform/shop-item-rules";
import { checkSaleInput } from "@/lib/platform/shop-sale";
import { endShopSale, setShopSale } from "@/lib/platform/shop-sale-data";

// The real catalogue's staff actions (lib/platform/shop-admin-data.ts). Owners only, every change audited there. Each answers with
// what happened and never redirects, so the search, filters and page stay as they are and a refused form keeps what was typed.
function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

type Outcome = { ok: true } | { ok: false; message: string };

const refused = (message: string): FormState => ({ status: "error", message });

function done(result: Outcome, message: string): FormState {
  if (!result.ok) return refused(result.message);
  revalidatePath("/shop");
  return { status: "saved", message };
}

export async function showShopItem(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const shown = text(formData, "shown") === "1";
  return done(await setShopItemShown(text(formData, "id"), shown, access.session.personId, silent(formData)), shown ? "Item shown in the shop." : "Item hidden from the shop.");
}

const silent = (formData: FormData): boolean => text(formData, "silent") === "1";

// No price: the add form sends one, and the edit form leaves it to the price form so it cannot put an old one back.
const itemInput = (formData: FormData) => ({
  name: text(formData, "name"),
  kind: text(formData, "kind"),
  blurb: text(formData, "blurb"),
  tracks: formData.getAll("tracks"),
  delivery: text(formData, "delivery"),
  limited: text(formData, "limited") === "1",
});

export async function addItem(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const units = text(formData, "stock").trim() === "" ? null : checkStock(text(formData, "stock"));
  if (units === null && text(formData, "stock").trim() !== "") return refused("Enter the units left as a whole number.");
  const handle = text(formData, "handle").trim();
  const input = { ...itemInput(formData), baseOre: text(formData, "price") };
  const result = await createShopItem(input, access.session.personId, { stock: units, ...(handle ? { forHandle: handle } : {}), hidden: text(formData, "hidden") === "1", silent: silent(formData) });
  return done(result, "Item added.");
}

export async function editItem(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  return done(await editShopItem(text(formData, "id"), itemInput(formData), access.session.personId, silent(formData)), "Item saved.");
}

export async function removeItem(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  return done(await deleteShopItem(text(formData, "id"), access.session.personId, silent(formData)), "Item deleted. Its orders are kept.");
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

const STALE_PAGE = "Reload the page and save again.";

export async function setItemStock(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const units = checkStock(text(formData, "stock"));
  if (units === null) return refused("Enter the units left as a whole number.");
  const was = checkStock(text(formData, "was_stock"));
  if (was === null) return refused(STALE_PAGE);
  return done(await setShopItemStock(text(formData, "id"), text(formData, "option"), units, access.session.personId, was), "Stock saved.");
}

export async function setItemPricing(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const raw = text(formData, "price").trim();
  const baseOre = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  const wasPrice = text(formData, "was_price");
  if (!/^\d+$/.test(wasPrice)) return refused(STALE_PAGE);
  const was = { baseOre: Number(wasPrice), priceSourceUrl: text(formData, "was_source"), altSourceUrl: text(formData, "was_alt") };
  const result = await setShopItemPricing(text(formData, "id"), { baseOre, source: text(formData, "source"), altSource: text(formData, "alt_source") }, access.session.personId, new Date(), silent(formData), was);
  return done(result, "Price saved.");
}

// The shop-wide sale. Every page that prices an item reads it, so the shop, item pages and the wishlist are revalidated too.
function doneWithSale(result: Outcome, message: string): FormState {
  if (result.ok) revalidatePath("/dashboard/shop", "layout");
  return done(result, message);
}

export async function setSale(formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const checked = checkSaleInput({ percent: text(formData, "percent"), endsAt: text(formData, "endsAt") }, new Date());
  if (!checked.ok) return refused(checked.message);
  return doneWithSale(await setShopSale(checked.sale, access.session.personId), "Sale saved.");
}

export async function endSale(): Promise<FormState> {
  const access = await requirePage("owner");
  return doneWithSale(await endShopSale(access.session.personId), "Sale ended.");
}
