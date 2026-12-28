import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { ShopItemView } from "@/app/_components/platform/ShopItemView";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { requisitionsAvailable, requisitionsEarned } from "@/lib/platform/requisitions";
import { requireViewer, sessionShipTo } from "@/lib/platform/session";
import { openShipTo, shipToLines } from "@/lib/platform/ship-to";
import { availabilityOf, lockFor } from "@/lib/platform/shop";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { ORDER_MAX_QUANTITY } from "@/lib/platform/shop-rules";
import { shopOrderingOn } from "@/lib/platform/shop-ordering";
import { listSaved } from "@/lib/platform/wishlist-data";
import { placeOrderAction } from "./actions";

export const metadata: Metadata = { title: "Item - LOADOUT" };

export default async function ShopItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  const raw = await searchParams;
  const item = (await buyerCatalogue(viewer.id)).find(id);
  if (!item || item.offShelf) notFound();

  const [ordering, savedIds, { approved, usedRequisitions, sale }] = await Promise.all([
    shopOrderingOn(),
    listSaved(viewer.id),
    getEarnedShopProgress(viewer.id),
  ]);
  // The buyer's own address, shown back to them before they spend anything. Only read when there is something to order and post.
  const posts = item.delivery !== "digital" && !availabilityOf(item).soldOut && !lockFor(item, approved);
  const address = ordering && posts ? openShipTo(await sessionShipTo(viewer.id)) : null;

  return (
    <ShopItemView
      item={item}
      approved={approved}
      sale={sale}
      requisitions={requisitionsAvailable(requisitionsEarned(approved), usedRequisitions)}
      wanted={(Array.isArray(raw.requisition) ? raw.requisition[0] : raw.requisition) === "1"}
      saved={savedIds.includes(item.id)}
      order={
        ordering
          ? {
              requestKey: randomUUID(),
              action: placeOrderAction,
              maxQuantity: item.personal ? 1 : Math.max(1, Math.min(ORDER_MAX_QUANTITY, item.grantsLeft ?? item.stock ?? ORDER_MAX_QUANTITY)),
              address: address ? shipToLines(address) : null,
            }
          : null
      }
    />
  );
}
