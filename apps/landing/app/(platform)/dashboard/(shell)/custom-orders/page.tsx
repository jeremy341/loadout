import type { Metadata } from "next";
import Link from "next/link";
import { OrePrice } from "@/app/_components/platform/ShopCard";
import { CustomOrderRequestForm } from "@/app/_components/platform/custom-orders/RequestForm";
import "@/app/_components/platform/custom-orders/custom-orders.css";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { canSubmitCustomOrder, CUSTOM_ORDERS_CLOSED_NOTICE, customOrdersEnabled } from "@/lib/platform/custom-orders";
import { customOrderEligibilityForPerson, listCustomOrdersForParticipant } from "@/lib/platform/custom-orders-data";
import { customStage } from "@/lib/platform/fulfilment-desk-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Custom Orders - LOADOUT" };

const labels: Record<string, string> = {
  submitted: "Submitted",
  changes_requested: "Changes requested",
  quoted: "Quote ready",
  accepted: "Accepted",
  declined: "Declined by staff",
  offer_declined: "Quote declined",
  cancelled: "Cancelled and refunded",
  ordered: "Ordered from a supplier",
  shipped: "Shipped",
  delivered: "Delivered",
};

// An accepted request says how far it has got (from its dates); before anything is bought it is still "Accepted".
function statusLabel(order: { status: string; orderedAt: Date | null; shippedAt: Date | null; deliveredAt: Date | null }): string {
  const stage = customStage({ ...order, claimedById: null });
  return labels[stage && stage !== "placed" ? stage : order.status] ?? "Request status";
}

export default async function CustomOrdersPage() {
  const viewer = await requireViewer();
  const [eligibility, orders] = await Promise.all([
    customOrderEligibilityForPerson(viewer.id),
    listCustomOrdersForParticipant(viewer.id),
  ]);
  const enabled = customOrdersEnabled();
  const permission = canSubmitCustomOrder({ enabled, eligibility });

  return (
    <div className="pf-co-page">
      <PageHeader title="Custom Orders" lead="Request a technical item that is not in the Shop." />
      {!enabled ? (
        <Callout title="Deferred until after the first run">{CUSTOM_ORDERS_CLOSED_NOTICE}</Callout>
      ) : (
        <Callout title="Staging workflow">Accepting a quote records an Ore debit here. It does not place an external supplier order or guarantee delivery.</Callout>
      )}

      {enabled && permission.ok && permission.provisional ? (
        <Callout title="Provisional eligibility">The level or tier requirement is still being decided. It is not enforced right now.</Callout>
      ) : null}
      {enabled && !permission.ok ? <Callout tone="warning" title="You cannot request an item yet">{permission.message}</Callout> : null}
      {enabled && permission.ok ? <CustomOrderRequestForm /> : null}

      <section aria-labelledby="my-custom-orders">
        <h2 id="my-custom-orders" className="pf-z-heading">Your requests</h2>
        {orders.length === 0 ? (
          <EmptyState icon="parcel">No Custom Orders yet.</EmptyState>
        ) : (
          <ul className="pf-co-list">
            {orders.map((order) => (
              <li key={order.id}>
                <Link className="pf-paper pf-z-sheet pf-co-record" href={`/dashboard/custom-orders/${order.id}`}>
                  <span className="pf-co-record-head">
                    <strong className="pf-co-record-title">{order.itemName ?? "Request details removed"}</strong>
                    <span className="pf-co-status">{statusLabel(order)}</span>
                  </span>
                  <span className="pf-co-muted">Country: {order.country ?? "Removed"}</span>
                  {order.currentQuote ? (
                    <span className="pf-co-record-quote">
                      Current quote <OrePrice base={order.currentQuote.priceWithoutRequisitionOre} final={order.currentQuote.priceWithoutRequisitionOre} />
                    </span>
                  ) : null}
                  <span className="pf-co-muted pf-co-num">Updated {order.updatedAt.toISOString().slice(0, 10)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="pf-co-empty-link"><Button variant="text" href="/dashboard/shop">Back to the Shop</Button></p>
    </div>
  );
}
