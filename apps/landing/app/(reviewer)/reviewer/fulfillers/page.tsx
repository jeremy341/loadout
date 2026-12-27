import "@/reviewer-dash/app/_ui/stacked-table.css";
import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { EmptyState, formatDate, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import { formatOre } from "@/lib/platform/ledger";
import { fulfillerLeaderboard } from "@/lib/platform/fulfiller-leaderboard";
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
        <PageHeader title="Fulfillers" />
        <NotAvailableYet>The database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const [rows, ranks] = await Promise.all([rosterRows(), fulfillerLeaderboard()]);

  return (
    <div className="fd-page">
      <PageHeader
        title="Fulfillers"
        description={
          <>
            Who can claim and ship orders, what each holds and has shipped.{" "}
            <Link href="/admins" className="hc-link">Add or remove fulfillers on Team &amp; roles</Link>
          </>
        }
      />

      {rows.length === 0 ? (
        <EmptyState title="No fulfillers yet." icon="person" />
      ) : (
        <div className="stk">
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
                    <td className="tabular-nums" data-label="In queue">{row.inQueue}</td>
                    <td className="tabular-nums" data-label="Shipped">{row.shipped}</td>
                    <td data-label="Last active">{row.lastActive ? formatDate(row.lastActive) : <span className="hc-muted">Not yet</span>}</td>
                    <td data-label="Order alerts">{row.alertsOn ? "On" : <span className="hc-muted">Off</span>}</td>
                    <td data-end>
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
        </div>
      )}

      <section className="stk flex flex-col gap-3" aria-labelledby="fulfiller-board">
        <h2 id="fulfiller-board" className="hc-heading text-base">Leaderboard</h2>
        {ranks.length === 0 ? (
          <EmptyState title="No completed orders yet." icon="package" />
        ) : (
          <div className="hc-table-wrap fd-roster-wrap" role="region" aria-label="Leaderboard" tabIndex={0}>
            <table className="hc-table">
              <caption className="sr-only">Fulfillers by orders completed</caption>
              <thead>
                <tr>
                  <th scope="col" className="w-20">Rank</th>
                  <th scope="col">Fulfiller</th>
                  <th scope="col">Completed</th>
                  <th scope="col">Ore paid</th>
                </tr>
              </thead>
              <tbody>
                {ranks.map((row) => (
                  <tr key={row.personId}>
                    <td data-inline className="tabular-nums">{row.rank}</td>
                    <td>
                      <Link href={`/fulfillers/${row.personId}`} className="hc-link">{row.name}</Link>
                      {row.handle ? <span className="hc-caption block">@{row.handle}</span> : null}
                    </td>
                    <td className="tabular-nums" data-label="Completed">{row.completed}</td>
                    <td className="tabular-nums" data-label="Ore paid">{formatOre(row.paidOre)}</td>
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
