import type { Metadata } from "next";
import { CustomOrdersView } from "@/app/_components/platform/custom-orders/CustomOrdersView";
import { canSubmitCustomOrder, customOrdersEnabled } from "@/lib/platform/custom-orders";
import { customOrderEligibilityForPerson, listCustomOrdersForParticipant } from "@/lib/platform/custom-orders-data";
import { customStage } from "@/lib/platform/fulfilment-desk-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Custom Orders - LOADOUT" };

// An accepted request says how far it has got (from its dates); before anything is bought it is still "Accepted".
function statusOf(order: { status: string; orderedAt: Date | null; shippedAt: Date | null; deliveredAt: Date | null }): string {
  const stage = customStage({ ...order, claimedById: null });
  return stage && stage !== "placed" ? stage : order.status;
}

export default async function CustomOrdersPage() {
  const viewer = await requireViewer();
  const [eligibility, orders] = await Promise.all([
    customOrderEligibilityForPerson(viewer.id),
    listCustomOrdersForParticipant(viewer.id),
  ]);
  const enabled = customOrdersEnabled();

  return (
    <CustomOrdersView
      enabled={enabled}
      permission={canSubmitCustomOrder({ enabled, eligibility })}
      requests={orders.map((order) => ({
        id: order.id,
        itemName: order.itemName,
        status: statusOf(order),
        country: order.country,
        quoteOre: order.currentQuote?.priceWithoutRequisitionOre ?? null,
        updatedAt: order.updatedAt,
      }))}
    />
  );
}
