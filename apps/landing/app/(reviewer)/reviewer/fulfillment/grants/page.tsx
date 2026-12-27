import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Badge, Checkbox, EmptyState, Field, Input, buttonClass, formatDate, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import { DELIVERY_NOTE_MAX } from "@/lib/platform/delivery-code";
import { deskRefFor, formatUsd } from "@/lib/platform/fulfilment-desk";
import { GRANT_ROWS_MAX, grantHistoryCount, grantRecords, type GrantRecord } from "@/lib/platform/grant-records";
import { markGrantsSent } from "../actions";
import { DeskForm } from "../DeskForm";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "../desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Grants and digital items" };

const items = (record: GrantRecord): string => record.lines.map((line) => `${line.name}${line.quantity > 1 ? ` ×${line.quantity}` : ""}`).join(", ");

function OrderLink({ record }: { record: GrantRecord }) {
  return (
    <Link href={`/fulfillment/${deskRefFor({ kind: "shop", number: record.number })}`} className="hc-link fd-ref">
      {record.number}
    </Link>
  );
}

function Buyer({ record }: { record: GrantRecord }) {
  return (
    <>
      {record.buyerName}
      {record.buyerHandle ? <span className="hc-caption block">@{record.buyerHandle}</span> : null}
    </>
  );
}

// Grants and digital items (owners): what is waiting to be sent, what was sent, and the CSV records. Sending a link or code is done on
// the order's own page. Nothing on this page moves money or calls HCB.
export default async function GrantsPage() {
  const access = await requirePage("owner");
  const head = (
    <PageHeader
      title="Grants and digital items"
      description="Orders where nothing is posted. Send a link or code from the order's page, or send several some other way and mark them here. No money moves from this page."
    />
  );
  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        {head}
        <NotAvailableYet>The orders database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const [records, historyCount] = await Promise.all([grantRecords("all", GRANT_ROWS_MAX), grantHistoryCount()]);
  const waiting = records.filter((record) => record.status === "placed" || record.status === "packed");
  const done = records.filter((record) => !waiting.includes(record)).reverse();

  return (
    <div className="fd-page">
      {head}

      <section className="fd-panel stk" aria-labelledby="grants-waiting">
        <h2 id="grants-waiting" className="hc-heading text-base">Waiting to be sent ({waiting.length})</h2>
        {waiting.length === 0 ? (
          <EmptyState title="Nothing is waiting." icon="checkmark" />
        ) : (
          <DeskForm action={markGrantsSent} submit="Mark ticked as sent" pending="Marking">
            <div className="hc-table-wrap" role="region" aria-label="Waiting grants" tabIndex={0}>
              <table className="hc-table fd-grant-table">
                <caption className="sr-only">Grants and digital items waiting to be sent</caption>
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Tick</span></th>
                    <th scope="col">Order</th>
                    <th scope="col">Item</th>
                    <th scope="col">Buyer</th>
                    <th scope="col">Budget</th>
                    <th scope="col">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((record) => {
                    const own = record.buyerId === access.session.personId;
                    const held = record.claim && record.claim.personId !== access.session.personId ? record.claim.name : null;
                    return (
                      <tr key={record.id}>
                        <td>
                          <label className="fd-tick">
                            <input type="checkbox" name="order" value={record.id} disabled={own || record.flagged || held !== null} />
                            <span className="sr-only">Tick order {record.number}</span>
                          </label>
                        </td>
                        <td>
                          <OrderLink record={record} />
                          {record.flagged ? <> <Badge tone="danger" icon="important">Over budget</Badge></> : null}
                          {own ? <span className="hc-caption block">Your own order</span> : null}
                          {held ? <span className="hc-caption block">Claimed by {held}</span> : null}
                        </td>
                        <td data-wide>{items(record)}</td>
                        <td data-label="Buyer"><Buyer record={record} /></td>
                        <td data-label="Budget" className="tabular-nums">{formatUsd(record.budgetCents)}</td>
                        <td data-label="Placed">{formatDate(record.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Field label="How they were sent" hint="The buyer reads this. Do not paste a code here." className="fd-grant-send">
              <Input name="note" required minLength={10} maxLength={DELIVERY_NOTE_MAX} autoComplete="off" />
            </Field>
            <Checkbox name="confirm" value="yes" required label="These have been sent to their buyers." />
          </DeskForm>
        )}
        {waiting.length > 0 ? (
          <p>
            <a href="/api/grants/export?scope=waiting" className={buttonClass("outline", "sm")} download>
              Download waiting, with emails (CSV)
            </a>
          </p>
        ) : null}
      </section>

      <section className="fd-panel stk" aria-labelledby="grants-done">
        <h2 id="grants-done" className="hc-heading text-base">Sent and cancelled ({historyCount > done.length ? `latest ${done.length} of ${historyCount}` : done.length})</h2>
        {done.length === 0 ? (
          <EmptyState title="Nothing sent yet." icon="package" />
        ) : (
          <div className="hc-table-wrap" role="region" aria-label="Sent and cancelled grants" tabIndex={0}>
            <table className="hc-table">
              <caption className="sr-only">Grants and digital items already sent or cancelled</caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Item</th>
                  <th scope="col">Buyer</th>
                  <th scope="col">Status</th>
                  <th scope="col">Sent by</th>
                  <th scope="col">Sent</th>
                </tr>
              </thead>
              <tbody>
                {done.map((record) => (
                  <tr key={record.id}>
                    <td><OrderLink record={record} /></td>
                    <td data-wide>{items(record)}</td>
                    <td data-label="Buyer"><Buyer record={record} /></td>
                    <td data-label="Status">{record.status === "cancelled" ? "Cancelled" : "Sent"}</td>
                    <td data-label="Sent by">{record.sentBy ?? "—"}</td>
                    <td data-label="Sent">{record.sentAt ? formatDate(record.sentAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {records.length > 0 ? (
          <p>
            <a href="/api/grants/export?scope=all" className={buttonClass("outline", "sm")} download>
              Download all records (CSV)
            </a>
          </p>
        ) : null}
      </section>
    </div>
  );
}
