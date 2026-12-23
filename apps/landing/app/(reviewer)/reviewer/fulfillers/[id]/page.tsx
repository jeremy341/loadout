import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import HubTabs from "@/reviewer-dash/app/_ui/HubTabs";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Badge, EmptyState, Stat, StatGrid, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import { fulfillerProfile, FULFILLER_HISTORY_MAX, type FulfillerOrder } from "@/lib/platform/fulfiller-profile";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "../../fulfillment/desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fulfiller" };

const STATUS: Record<string, string> = { placed: "To buy", packed: "Ordered", claimed: "To buy", ordered: "Ordered", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };

function Orders({ id, title, at, empty, rows }: { id: string; title: string; at: string; empty: string; rows: FulfillerOrder[] }) {
  return (
    <section className="fd-panel stk" aria-labelledby={id}>
      <h2 id={id} className="hc-heading text-base">{title} ({rows.length})</h2>
      {rows.length === 0 ? (
        <EmptyState title={empty} icon="package" />
      ) : (
        <div className="hc-table-wrap" role="region" aria-label={title} tabIndex={0}>
          <table className="hc-table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Item</th>
                <th scope="col">Status</th>
                <th scope="col">{at}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td><Link href={`/fulfillment/${row.ref}`} className="hc-link fd-ref">{row.number}</Link></td>
                  <td data-wide>{row.item}</td>
                  <td data-label="Status">{STATUS[row.status] ?? row.status}</td>
                  <td data-label={at}>{formatDate(row.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// One fulfiller (owners): what they hold, what they have shipped and their fulfilment payouts. Read only; the role is added and
// removed on Team & roles, so a change is always in the team log (owner decision, 21 Dec 2026).
export default async function FulfillerPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("owner");
  const { id } = await params;
  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        <h1 className="hc-title">Fulfiller</h1>
        <HubTabs />
        <NotAvailableYet>The database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const profile = await fulfillerProfile(decodeURIComponent(id).slice(0, 64));
  if (!profile) notFound();
  const { roster } = profile;

  return (
    <div className="fd-page">
      <Link href="/fulfillers" className="hc-link fd-back">All fulfillers</Link>
      <header className="fd-head hc-page-head">
        <div className="hc-page-head-text">
          <h1 className="hc-title">
            {profile.name} {roster ? null : <Badge outline>No longer a fulfiller</Badge>}
          </h1>
          <p className="hc-page-desc">
            {profile.handle ? `@${profile.handle}. ` : ""}
            <Link href="/admins" className="hc-link">{roster ? "Remove the role on Team & roles" : "Roles are managed on Team & roles"}</Link>
          </p>
        </div>
      </header>
      <HubTabs />

      <StatGrid label="Fulfiller totals">
        <Stat label="In queue" value={roster?.inQueue ?? profile.claims.length} />
        <Stat label="Shipped" value={roster?.shipped ?? profile.shipped.length} />
        <Stat label="Paid for fulfilment" value={`${profile.paidOre.toLocaleString("en-GB")} Ore`} />
        <Stat label="Last active" value={roster?.lastActive ? formatDate(roster.lastActive) : "Not yet"} />
        <Stat label="Order alerts" value={roster?.alertsOn ? "On" : "Off"} />
      </StatGrid>

      <Orders id="fulfiller-claims" title="Open claims" at="Since" empty="Nothing claimed right now." rows={profile.claims} />
      <Orders id="fulfiller-shipped" title={profile.shipped.length >= FULFILLER_HISTORY_MAX ? "Latest shipped" : "Shipped"} at="Shipped" empty="Nothing shipped yet." rows={profile.shipped} />

      <section className="fd-panel stk" aria-labelledby="fulfiller-payouts">
        <h2 id="fulfiller-payouts" className="hc-heading text-base">Payouts ({profile.payouts.length})</h2>
        {profile.payouts.length === 0 ? (
          <EmptyState title="No payouts yet." icon="payment" />
        ) : (
          <div className="hc-table-wrap" role="region" aria-label="Payouts" tabIndex={0}>
            <table className="hc-table">
              <caption className="sr-only">Fulfilment payouts</caption>
              <thead>
                <tr>
                  <th scope="col">What</th>
                  <th scope="col">Ore</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {profile.payouts.map((entry) => (
                  <tr key={entry.id}>
                    <td data-wide>{entry.reason}</td>
                    <td data-label="Ore" className="tabular-nums">{entry.amountOre > 0 ? `+${entry.amountOre}` : entry.amountOre}</td>
                    <td data-label="When">{formatDate(entry.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
