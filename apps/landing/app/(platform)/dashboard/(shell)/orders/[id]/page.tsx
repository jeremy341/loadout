import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderView } from "@/app/_components/platform/OrderView";
import { isDeliveryLink } from "@/lib/platform/delivery-code";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { ORDERS } from "@/lib/platform/orders";
import { requireViewer } from "@/lib/platform/session";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { orderForViewer, shopOrderingOn } from "@/lib/platform/shop-ordering";
import { cancelOrderAction } from "../actions";

export const metadata: Metadata = { title: "Order - LOADOUT" };

// One order of the signed-in person (the address is the order number in lower case, as in /dashboard/orders/lo-1101): where it
// is on its rail (Placed, Packed, Shipped, Delivered), what happens next, and its lines as paid. A cancelled order shows a
// Cancelled status, where its rail stopped and that the Ore went back. The facts show only what is stored: the day it was placed, the
// items, the total and, once it has shipped, the tracking or grant reference. An order with nothing to post shows its link
// or code once it is sent (only to its buyer), and one staff cancelled shows their reason. Cancel order is offered only while it is
// placed, nobody has claimed it and the shop-ordering flag is on. An unknown id,
// or someone else's order, is a plain 404. Local development shows fixture orders for a person with no real ones.
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const [order, { approved }, catalogue, ordering] = await Promise.all([
    orderForViewer(viewer.id, id),
    getEarnedShopProgress(viewer.id),
    buyerCatalogue(viewer.id),
    shopOrderingOn(),
  ]);
  if (!order) notFound();
  const sent = order.delivery?.value;

  return (
    <OrderView
      order={order}
      approved={approved}
      find={catalogue.find}
      sample={ORDERS.some((fixture) => fixture === order)}
      deliveryIsLink={Boolean(sent && isDeliveryLink(sent))}
      cancelAction={ordering ? cancelOrderAction : undefined}
    />
  );
}
