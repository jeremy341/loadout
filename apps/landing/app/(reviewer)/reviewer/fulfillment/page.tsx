import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import HubTabs from "@/reviewer-dash/app/_ui/HubTabs";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Badge, EmptyState, Icon, buttonClass, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import {
  DESK_SORT_LABEL,
  DESK_SORTS,
  DESK_STAGE_LABEL,
  DESK_STAGES,
  deskHref,
  idleDays,
  formatUsd,
  parseDeskFilters,
  type DeskFilters,
  type StageFilter,
  type TypeFilter,
} from "@/lib/platform/fulfilment-desk";
import { listDeskRows, rosterName, type DeskRow } from "@/lib/platform/fulfilment-desk-data";
import { StageBadge } from "./parts";
import "./desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fulfilment" };

const STAGE_CHIPS: { key: StageFilter; label: string }[] = [
  { key: "open", label: "Open" },
  ...DESK_STAGES.map((stage) => ({ key: stage as StageFilter, label: DESK_STAGE_LABEL[stage] })),
  { key: "all", label: "All" },
];
const TYPE_CHIPS: { key: TypeFilter; label: string }[] = [
  { key: "all", label: "Shop and Custom" },
  { key: "shop", label: "Shop" },
  { key: "custom", label: "Custom" },
];

function emptyTitle(filters: DeskFilters): string {
  if (filters.q) return `No orders match "${filters.q}".`;
  if (filters.mine) return "Nothing in your queue.";
  if (filters.flagged) return "Nothing flagged over budget.";
  if (filters.stage === "placed") return "Nothing waiting to be claimed.";
  if (filters.stage === "open") return "No open orders.";
  return "No orders here.";
}

function Money({ row }: { row: DeskRow }) {
  if (row.totalOre === null) return <span className="hc-muted">Not quoted</span>;
  return (
    <span className="fd-money tabular-nums">
      <span>{row.totalOre.toLocaleString("en-GB")} Ore</span>
      {row.budgetCents !== null ? <span className="hc-muted fd-money-sub">{formatUsd(row.budgetCents)}</span> : null}
    </span>
  );
}

function Claimer({ row }: { row: DeskRow }) {
  if (row.kind === "custom" && !row.stage) return <span className="hc-muted">n/a</span>;
  if (row.claimedByViewer) return <strong>You</strong>;
  if (row.claimerName) return <span>{row.claimerName}</span>;
  // A claim closes when the order ships or is cancelled, so only a placed order is waiting for one.
  return <span className="hc-muted">{row.stage === "placed" ? "Unclaimed" : "No open claim"}</span>;
}

// Days since anything happened; a finished order is waiting for nobody.
function Idle({ row }: { row: DeskRow }) {
  if (row.stage === "delivered" || row.stage === "cancelled") return <span className="hc-muted">—</span>;
  const days = idleDays(row.lastAt);
  return <span className="tabular-nums">{days === 0 ? "Today" : `${days} d`}</span>;
}

function StageCell({ row }: { row: DeskRow }) {
  return (
    <span className="fd-stage-cell">
      {row.stage ? <StageBadge stage={row.stage} /> : <Badge tone="info" outline>{row.stageLabel}</Badge>}
      {row.flagged ? <Badge tone="danger" icon="important">Over budget</Badge> : null}
    </span>
  );
}

export default async function FulfilmentListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await requirePage("fulfiller");
  const filters = parseDeskFilters(await searchParams, access.isOwner);
  const viewer = { personId: access.session.personId, isOwner: access.isOwner };

  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        <h1 className="hc-title">Fulfilment</h1>
        <HubTabs />
        <NotAvailableYet>The orders database is not connected here.</NotAvailableYet>
      </div>
    );
  }

  const [{ rows, hasNext }, fulfillerName] = await Promise.all([
    listDeskRows(filters, viewer),
    filters.fulfiller ? rosterName(filters.fulfiller) : Promise.resolve(null),
  ]);
  const title = filters.mine ? "My queue" : "Fulfilment";

  return (
    <div className="fd-page">
      <header className="fd-head hc-page-head">
        <div className="hc-page-head-text">
          <h1 className="hc-title">{title}</h1>
          <p className="hc-page-desc">
            Claim an order, source it within budget, order it, ship it. Staging only: no real orders are sent from here yet.
          </p>
        </div>
        <div className="fd-head-actions hc-page-actions">
          <Link
            href={deskHref(filters, { mine: !filters.mine })}
            className={buttonClass(filters.mine ? "primary" : "outline", "sm")}
            aria-current={filters.mine ? "true" : undefined}
          >
            <Icon glyph="list" size={16} />
            My queue
          </Link>
          <Link href={deskHref(filters, { flagged: !filters.flagged })} className={buttonClass(filters.flagged ? "primary" : "outline", "sm")} aria-current={filters.flagged ? "true" : undefined}>
            <Icon glyph="important" size={16} />
            Over budget
          </Link>
        </div>
      </header>
      <HubTabs />

      <section className="fd-tools" aria-label="Find orders">
        <form action="/fulfillment" method="get" role="search" className="fd-search">
          {filters.stage !== "open" ? <input type="hidden" name="stage" value={filters.stage} /> : null}
          {filters.type !== "all" ? <input type="hidden" name="type" value={filters.type} /> : null}
          {filters.mine ? <input type="hidden" name="mine" value="1" /> : null}
          {filters.flagged ? <input type="hidden" name="flagged" value="1" /> : null}
          {filters.fulfiller ? <input type="hidden" name="fulfiller" value={filters.fulfiller} /> : null}
          {filters.sort !== "newest" ? <input type="hidden" name="sort" value={filters.sort} /> : null}
          <label htmlFor="fd-q" className="sr-only">Search orders</label>
          <input id="fd-q" name="q" type="search" className="hc-input" defaultValue={filters.q} maxLength={100} placeholder="Order number, item or handle" />
          <button type="submit" className={buttonClass("outline", "sm")}>Search</button>
        </form>
        <div className="fd-chip-row">
          <span className="fd-chip-label" aria-hidden="true">Stage</span>
          <nav className="fd-chips" aria-label="Filter by stage">
            {STAGE_CHIPS.map((chip) => (
              <Link key={chip.key} href={deskHref(filters, { stage: chip.key })} className="fd-chip" aria-current={filters.stage === chip.key ? "page" : undefined}>
                {chip.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="fd-chip-row">
          <span className="fd-chip-label" aria-hidden="true">Type</span>
          <nav className="fd-chips" aria-label="Filter by type">
            {TYPE_CHIPS.map((chip) => (
              <Link key={chip.key} href={deskHref(filters, { type: chip.key })} className="fd-chip" aria-current={filters.type === chip.key ? "page" : undefined}>
                {chip.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="fd-chip-row">
          <span className="fd-chip-label" aria-hidden="true">Sort</span>
          <nav className="fd-chips" aria-label="Sort orders">
            {DESK_SORTS.map((sort) => (
              <Link key={sort} href={deskHref(filters, { sort })} className="fd-chip" aria-current={filters.sort === sort ? "page" : undefined}>
                {DESK_SORT_LABEL[sort]}
              </Link>
            ))}
          </nav>
        </div>
        {filters.fulfiller ? (
          <p className="fd-active-filter">
            Orders claimed or shipped by <strong>{fulfillerName ?? "a former fulfiller"}</strong>.{" "}
            <Link href={deskHref(filters, { fulfiller: null })} className="hc-link">Show everyone&apos;s</Link>
          </p>
        ) : null}
      </section>

      {rows.length === 0 ? (
        <EmptyState title={emptyTitle(filters)} icon="package">
          {filters.q || filters.mine || filters.flagged || filters.fulfiller || filters.type !== "all" || filters.stage !== "open" ? (
            <Link href="/fulfillment" className="hc-link">Back to open orders</Link>
          ) : (
            "New orders appear here as builders place them."
          )}
        </EmptyState>
      ) : (
        <>
          <div className="hc-table-wrap fd-table" role="region" aria-label="Orders" tabIndex={0}>
            <table className="hc-table">
              <caption className="sr-only">Orders, sorted: {DESK_SORT_LABEL[filters.sort]}</caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Item</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Country</th>
                  <th scope="col">Ore and budget</th>
                  <th scope="col">Claimed by</th>
                  <th scope="col">Placed</th>
                  <th scope="col">Idle</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.ref}>
                    <th scope="row">
                      <Link href={`/fulfillment/${row.ref}`} className="hc-link fd-ref">{row.label}</Link>
                    </th>
                    <td>{row.item}</td>
                    <td><StageCell row={row} /></td>
                    <td>{row.country ?? <span className="hc-muted">Not given</span>}</td>
                    <td><Money row={row} /></td>
                    <td><Claimer row={row} /></td>
                    <td className="tabular-nums">{formatDate(row.placedAt)}</td>
                    <td><Idle row={row} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ol className="fd-rows" aria-label="Orders">
            {rows.map((row) => (
              <li key={row.ref} className="fd-row">
                <h2 className="fd-row-title">
                  <Link href={`/fulfillment/${row.ref}`} className="hc-link fd-ref">{row.label}</Link>
                  <StageCell row={row} />
                </h2>
                <p className="fd-row-item">{row.item}</p>
                <p className="hc-caption">
                  {row.country ?? "Country not given"} · <Money row={row} /> · <Claimer row={row} /> · <Idle row={row} />
                </p>
              </li>
            ))}
          </ol>
        </>
      )}

      {filters.page > 1 || hasNext ? (
        <nav className="fd-pager" aria-label="Pages">
          <span className="hc-muted">Page {filters.page}</span>
          <span className="fd-pager-links">
            {filters.page > 1 ? <Link href={deskHref(filters, { page: filters.page - 1 })} className={buttonClass("outline", "sm")}>Previous</Link> : null}
            {hasNext ? <Link href={deskHref(filters, { page: filters.page + 1 })} className={buttonClass("outline", "sm")}>Next</Link> : null}
          </span>
        </nav>
      ) : null}
    </div>
  );
}
