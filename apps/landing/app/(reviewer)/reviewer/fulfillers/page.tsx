import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { EmptyState, Field, Input, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import { rosterRows } from "@/lib/platform/fulfilment-desk-data";
import { addRosterFulfiller, removeRosterFulfiller } from "../fulfillment/actions";
import { DeskForm } from "../fulfillment/DeskForm";
import "../fulfillment/desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fulfillers" };

// The fulfiller roster (owners). A fulfiller is a person with the fulfiller role; this page adds and removes them as data.
export default async function FulfillersPage() {
  await requirePage("owner");
  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        <h1 className="hc-title">Fulfillers</h1>
        <NotAvailableYet>The database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const rows = await rosterRows();

  return (
    <div className="fd-page">
      <Link href="/fulfillment" className="hc-link fd-back">← All orders</Link>
      <header className="fd-head hc-page-head">
        <div className="hc-page-head-text">
          <h1 className="hc-title">Fulfillers</h1>
          <p className="hc-page-desc">Who can claim and ship orders. Removing someone keeps their history.</p>
        </div>
      </header>

      <section className="fd-panel fd-roster-add" aria-labelledby="fd-add-title">
        <h2 id="fd-add-title" className="hc-heading text-base">Add a fulfiller</h2>
        <DeskForm action={addRosterFulfiller} submit="Add fulfiller" pending="Adding…" className="fd-inline-form">
          <Field label="Handle or Slack ID" hint="They need to have signed in to LOADOUT once.">
            <Input name="person" required maxLength={60} autoComplete="off" />
          </Field>
        </DeskForm>
      </section>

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
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.personId}>
                  <th scope="row">
                    {row.name}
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
                      <DeskForm action={removeRosterFulfiller} submit="Remove" pending="Removing…" variant="outline" className="fd-inline-form">
                        <input type="hidden" name="personId" value={row.personId} />
                      </DeskForm>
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
