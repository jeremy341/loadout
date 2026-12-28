import type { Metadata } from "next";
import { ShopView } from "@/app/_components/platform/ShopView";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { readShopSale } from "@/lib/platform/shop-sale-data";
import { requireViewer } from "@/lib/platform/session";
import { ledgerBalances } from "@/lib/platform/ledger-data";
import { listSaved } from "@/lib/platform/wishlist-data";
import { savedGoal } from "@/lib/platform/shop-goal";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { parseShopPage, parseShopQuery } from "@/lib/platform/shop";

export const metadata: Metadata = { title: "Shop - LOADOUT" };

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const raw = await searchParams;
  const query = parseShopQuery(raw);
  const page = parseShopPage(raw);
  const [{ approved, sale }, balance, saved, storedSale, catalogue] = await Promise.all([
    getEarnedShopProgress(viewer.id),
    ledgerBalances(viewer.id),
    listSaved(viewer.id),
    readShopSale(),
    buyerCatalogue(viewer.id),
  ]);
  // The goal shows only on the unfiltered first page, so it is only looked up there.
  const hub = query.q === "" && query.tag === null && !query.afford && page === 1;
  const goal = hub ? await savedGoal(saved, approved, sale, balance.available) : null;

  return (
    <ShopView
      items={catalogue.items}
      query={query}
      page={page}
      approved={approved}
      available={balance.available}
      pending={balance.pending}
      saved={saved}
      sale={sale}
      saleEnds={storedSale?.endsAt ?? null}
      goal={goal}
    />
  );
}
