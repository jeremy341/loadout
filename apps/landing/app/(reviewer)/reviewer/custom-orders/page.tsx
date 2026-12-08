import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { Badge, Card, CardHeader, EmptyState, Mono, PageHeader, Table } from "@/reviewer-dash/app/_ui/ui";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { listCustomOrdersForStaff } from "@/lib/platform/custom-orders-data";
import { formatOre } from "@/lib/platform/ledger";
import { CustomOrderStatusBadge } from "./CustomOrderStatusBadge";

export const dynamic = "force-dynamic";

export default async function CustomOrdersPage() {
  const access = await requirePage("reviewer");
  if (!access) notFound();
  const [orders, enabled] = await Promise.all([listCustomOrdersForStaff(), Promise.resolve(customOrdersEnabled())]);

  return (
    <div className="space-y-5">
      <PageHeader title="Custom Orders" count={orders.length} description="Review requests for technical items outside the Shop." />
      {!enabled ? <div className="hc-callout" role="status"><strong>Custom Orders are paused.</strong> Existing requests are visible; decisions are unavailable while the feature flag is off.</div> : null}
      <Card padding="flush">
        <CardHeader title="Request queue" count={orders.length} />
        {orders.length === 0 ? (
          <EmptyState title="No Custom Orders">New participant requests will appear here when the feature is enabled.</EmptyState>
        ) : (
          <Table headers={["Item", "Participant", "Country", "Status", "Current quote", "Updated"]}>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <th scope="row">
                    <Link href={`/custom-orders/${order.id}`} className="hc-link">{order.itemName ?? "Request details removed"}</Link>
                    <span className="hc-caption block"><Mono>{order.id}</Mono></span>
                  </th>
                  <td>
                    {order.participant?.displayName ?? "Unknown participant"}
                    {order.participant?.handle ? <span className="hc-caption block">@{order.participant.handle}</span> : null}
                  </td>
                  <td>{order.country ?? "Removed"}</td>
                  <td><CustomOrderStatusBadge status={order.status} /></td>
                  <td>{order.currentQuote ? <>{formatOre(order.currentQuote.priceWithoutRequisitionOre)} <Badge tone="warning">Provisional</Badge></> : "—"}</td>
                  <td>{order.updatedAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
