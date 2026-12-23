import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import HubTabs from "@/reviewer-dash/app/_ui/HubTabs";
import { EmptyState, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import { rosterRows } from "@/lib/platform/fulfilment-desk-data";
import "../fulfillment/desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fulfillers" };

// The fulfiller roster (owners): who holds orders and what they have shipped. A fulfiller is a person with the fulfiller role. This page
// only reads it: Team & roles is the one place staff are added or removed (owner decision, 21 Dec 2026), so a role change is always
// in the team log.
export default async function FulfillersPage() {
  await requirePage("owner");
  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        <h1 className="hc-title">Fulfillers</h1>
        <HubTabs />
        <NotAvailableYet>The database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const rows = await rosterRows();

  return (
    <div className="fd-page">
      <header className="fd-head hc-page-head">
        <div className="hc-page-head-text">
          <h1 className="hc-title">Fulfillers</h1>
          <p className="hc-page-desc">
            Who can claim and ship orders, what each holds and has shipped.{" "}
            <Link href="/admins" className="hc-link">Add or remove fulfillers on Team &amp; roles</Link>
          </p>
        </div>
      </header>
      <HubTabs />

      {rows.length === 0 ? (
        <EmptyState title="No fulfillers yet." icon="person" />
      ) : (
        <div className="hc-table-wrap fd-roster-wrap" role="region" aria-label="Fulfillers" tabIndex={0}>
          <table className="hc-table fd-roster">
            <caption className="sr-only">Fulfillers</caption>
            <thead>
              <tr>
                <th scope="col">Fulfiller</th>
                <th scope="col">In queue</th>
                <th scope="col">Shipped</th>
                <th scope="col">Last active</th>
                <th scope="col">Order alerts</th>
                <th scope="col"><span className="sr-only">Orders</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.personId}>
                  <th scope="row">
                    <Link href={`/fulfillers/${row.personId}`} className="hc-link">{row.name}</Link>
                    {row.handle ? <span className="hc-caption block">@{row.handle}</span> : null}
                  </th>
                  <td className="tabular-nums">{row.inQueue}</td>
                  <td className="tabular-nums">{row.shipped}</td>
                  <td>{row.lastActive ? formatDate(row.lastActive) : <span className="hc-muted">Not yet</span>}</td>
                  <td>{row.alertsOn ? "On" : <span className="hc-muted">Off</span>}</td>
                  <td>
                    <div className="fd-roster-actions">
                      <Link href={`/fulfillment?stage=all&fulfiller=${row.personId}`} className="hc-link">
                        Orders<span className="sr-only"> of {row.name}</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
