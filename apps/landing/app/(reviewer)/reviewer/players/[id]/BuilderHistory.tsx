import type { BuilderHistory } from "@/lib/platform/builder-history";
import { formatOre, statusLabel } from "@/lib/platform/ledger";
import { Details, formatDate, Table, TextLink } from "@/reviewer-dash/app/_ui/ui";

// A folded section's title: the count, and how many of them are listed when not all are.
const heading = (title: string, shown: number, total: number) => `${title} (${total > shown ? `latest ${shown} of ${total}` : total})`;

// A builder's Ore history and shop orders, folded so the page stays short.
export function BuilderHistorySections({ history, personId, mayOpenOrders }: { history: BuilderHistory; personId: string; mayOpenOrders: boolean }) {
  const { ore, oreCount, orders, orderCount } = history;
  return (
    <div className="flex flex-col gap-2">
      <Details summary={heading("Ore history", ore.length, oreCount)}>
        {ore.length === 0 ? (
          <p className="hc-muted text-sm">No Ore yet.</p>
        ) : (
          <>
            <Table headers={["Ore", "Reason", "Status", "Date"]}>
              {ore.map((row) => (
                <tr key={row.id}>
                  <td className="tabular-nums whitespace-nowrap">{formatOre(row.amountOre, { signed: true })}</td>
                  <td className="break-words">{row.reason}</td>
                  <td>{statusLabel(row.status)}</td>
                  <td className="whitespace-nowrap">{formatDate(row.createdAt)}</td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-sm">
              <TextLink href={`/ore?person=${encodeURIComponent(personId)}`}>Open in the Ore log</TextLink>
            </p>
          </>
        )}
      </Details>
      <Details summary={heading("Shop orders", orders.length, orderCount)}>
        {orders.length === 0 ? (
          <p className="hc-muted text-sm">No shop orders yet.</p>
        ) : (
          <Table headers={["Order", "Items", "Status", "Ore"]}>
            {orders.map((order) => (
              <tr key={order.id}>
                <td className="whitespace-nowrap">{mayOpenOrders ? <TextLink href={`/fulfillment/${order.ref}`}>{order.number}</TextLink> : order.number}</td>
                <td className="break-words">{order.items}</td>
                <td>{order.status}</td>
                <td className="tabular-nums whitespace-nowrap">{formatOre(order.totalOre)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Details>
    </div>
  );
}
