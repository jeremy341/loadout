import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Callout, Details, EmptyState, PageHeader, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { db, databaseConfigured } from "@/lib/platform/db";
import { customOrderShortId, customOrdersEnabled } from "@/lib/platform/custom-orders";
import { CUSTOM_STATUS_LABEL, idleDays } from "@/lib/platform/fulfilment-desk";
import "../desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Custom requests" };

// Requests still being decided. Once accepted a Custom Order is fulfilled like any other, on the Orders tab.
const GROUPS = [
  { key: "quote", title: "To quote", statuses: ["submitted"], empty: "No request is waiting for a quote." },
  { key: "builder", title: "Waiting on the builder", statuses: ["changes_requested", "quoted"], empty: "Nothing is with a builder." },
  { key: "closed", title: "Declined", statuses: ["declined", "offer_declined"], empty: "None declined." },
] as const;
const SHOWN = 50;

async function requests(statuses: readonly string[]) {
  const where = { status: { in: [...statuses] } };
  const [total, rows] = await Promise.all([
    db().customOrder.count({ where }),
    // The longest untouched first, so nothing is forgotten at the bottom.
    db().customOrder.findMany({ where, orderBy: { updatedAt: "asc" }, take: SHOWN, select: { id: true, personId: true, itemName: true, country: true, status: true, createdAt: true, updatedAt: true } }),
  ]);
  const people = await db().person.findMany({ where: { id: { in: rows.map((row) => row.personId) } }, select: { id: true, handle: true } });
  const handles = new Map(people.map((person) => [person.id, person.handle]));
  return { total, rows: rows.map((row) => ({ ...row, handle: handles.get(row.personId) ?? null })) };
}

function Requests({ rows, label }: { rows: Awaited<ReturnType<typeof requests>>["rows"]; label: string }) {
  return (
    <div className="hc-table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table className="hc-table">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {["Request", "Item", "Builder", "Country", "Status", "Asked", "Waiting"].map((head) => <th key={head} scope="col">{head}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const days = idleDays(row.updatedAt);
            return (
              <tr key={row.id}>
                <th scope="row"><Link href={`/fulfillment/co-${row.id}`} className="hc-link fd-ref">CO-{customOrderShortId(row.id)}</Link></th>
                <td>{row.itemName ?? <span className="hc-muted">Details removed</span>}</td>
                <td>{row.handle ?? <span className="hc-muted">No handle</span>}</td>
                <td>{row.country ?? <span className="hc-muted">Not given</span>}</td>
                <td>{CUSTOM_STATUS_LABEL[row.status] ?? row.status}</td>
                <td className="tabular-nums">{formatDate(row.createdAt)}</td>
                <td className="tabular-nums">{days === 0 ? "Today" : `${days} d`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function CustomRequestsPage() {
  await requirePage("owner");
  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        <PageHeader title="Custom requests" />
        <NotAvailableYet>The orders database is not connected here.</NotAvailableYet>
      </div>
    );
  }
  const groups = await Promise.all(GROUPS.map(async (group) => ({ ...group, ...(await requests(group.statuses)) })));

  return (
    <div className="fd-page">
      <PageHeader title="Custom requests" description="Open a request to quote it, ask for changes or decline it. Only builders with an approved Flagship can send one." />
      {customOrdersEnabled() ? null : <Callout tone="info">Custom Orders are closed, so builders cannot send requests.</Callout>}
      {groups.map((group) => {
        const title = `${group.title} (${group.total})`;
        const body = group.rows.length === 0 ? <EmptyState title={group.empty} icon="package" /> : (
          <>
            <Requests rows={group.rows} label={group.title} />
            {group.total > group.rows.length ? <p className="hc-caption">Showing the {group.rows.length} waiting longest.</p> : null}
          </>
        );
        return group.key === "closed" ? (
          <Details key={group.key} summary={title}>{body}</Details>
        ) : (
          <section key={group.key} aria-label={group.title} className="flex flex-col gap-2">
            <h2 className="hc-heading">{title}</h2>
            {body}
          </section>
        );
      })}
    </div>
  );
}
