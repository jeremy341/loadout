import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Badge, EmptyState, Icon, buttonClass, formatDate, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { databaseConfigured } from "@/lib/platform/db";
import {
  DESK_SORT_LABEL,
  DESK_SORTS,
  DESK_STAGE_LABEL,
  DESK_STAGES,
  OPEN_STAGES,
  stagePreset,
  deskHref,
  idleDays,
  formatUsd,
  parseDeskFilters,
  type DeskFilters,
} from "@/lib/platform/fulfilment-desk";
import { listDeskRows, rosterName, type DeskRow } from "@/lib/platform/fulfilment-desk-data";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { FilterFold, FilterMenu, FilterOptions } from "./FilterPanel";
import { StageBadge } from "./parts";
import { claimCustomDeskOrder, claimDeskOrder } from "./actions";
import { DeskForm } from "./DeskForm";
import { ClaimMany } from "./ClaimMany";
import { RememberDesk } from "./DeskMemory";
import "./desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fulfilment" };

const STAGE_OPTIONS = DESK_STAGES.map((stage) => ({ key: stage, label: DESK_STAGE_LABEL[stage] }));
const TYPE_OPTIONS = [
  { key: "shop", label: "Shop" },
  { key: "custom", label: "Custom" },
];

// The closed panel names one or two stages and counts more.
function stageSummary(stages: DeskFilters["stages"]): string {
  const preset = stagePreset(stages);
  if (preset) return preset === "all" ? "All" : "Open";
  return stages.length > 2 ? `${stages.length} stages` : stages.map((stage) => DESK_STAGE_LABEL[stage]).join(", ");
}

function emptyTitle(filters: DeskFilters): string {
  if (filters.q) return `No orders match "${filters.q}".`;
  if (filters.mine) return "Nothing in your queue.";
  if (filters.flagged) return "Nothing flagged over budget.";
  if (filters.stages.join() === "placed") return "Nothing waiting to be claimed.";
  if (stagePreset(filters.stages) === "open") return "No open orders.";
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
  if (row.handledByName && (row.stage === "shipped" || row.stage === "delivered")) return <span className="hc-muted">{row.handledByName}</span>;
  // A claim closes when the order ships or is cancelled, so only a placed order is waiting for one.
  return <span className="hc-muted">{row.stage === "placed" ? "Unclaimed" : "No open claim"}</span>;
}

// Claims from the list. The server still refuses one's own order and a claim someone else got first.
const claimable = (row: DeskRow) => row.stage === "placed" && !row.claimerName;

function ClaimButton({ row }: { row: DeskRow }) {
  if (!claimable(row)) return null;
  const shop = row.kind === "shop";
  return (
    <DeskForm action={shop ? claimDeskOrder : claimCustomDeskOrder} submit="Claim" pending="Claiming…" variant="outline" className="fd-claim">
      <input type="hidden" name="order" value={shop ? row.label : row.ref.slice(3)} />
    </DeskForm>
  );
}

const CLAIM_MANY_FORM = "fd-claim-many";

// The tick box that puts a row into "Claim ticked orders".
function ClaimTick({ row, offer }: { row: DeskRow; offer: boolean }) {
  if (!offer || !claimable(row)) return null;
  const value = row.kind === "shop" ? `shop:${row.label}` : `custom:${row.ref.slice(3)}`;
  return (
    <label className="fd-tick fd-pick">
      <input type="checkbox" name="pick" value={value} form={CLAIM_MANY_FORM} aria-label={`Tick ${row.label} to claim`} />
    </label>
  );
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
        <PageHeader title="Fulfilment" />
        <NotAvailableYet>The orders database is not connected here.</NotAvailableYet>
      </div>
    );
  }

  const [found, fulfillerName] = await Promise.all([
    listDeskRows(filters, viewer),
    filters.fulfiller ? rosterName(filters.fulfiller) : Promise.resolve(null),
  ]);
  const { rows } = found;
  // Ticking is offered once there is more than one order to take.
  const offerMany = rows.filter(claimable).length > 1;
  const title = filters.mine ? "My queue" : "Fulfilment";

  return (
    <div className="fd-page">
      <RememberDesk />
      <PageHeader
        title={title}
        description="Staging only: no real orders are sent from here."
        actions={
          <>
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
          </>
        }
      />

      <section className="fd-tools" aria-label="Find orders">
        <form action="/fulfillment" method="get" role="search" className="fd-search">
          {filters.mine ? <input type="hidden" name="mine" value="1" /> : null}
          {filters.flagged ? <input type="hidden" name="flagged" value="1" /> : null}
          {filters.fulfiller ? <input type="hidden" name="fulfiller" value={filters.fulfiller} /> : null}
          <label htmlFor="fd-q" className="sr-only">Search orders</label>
          <input id="fd-q" name="q" type="search" className="hc-input" defaultValue={filters.q} maxLength={100} placeholder="Order number, item or handle" />
          <button type="submit" className={buttonClass("outline", "sm")}>Search</button>
          {/* The key remounts the menus after a navigation, so they close and their ticks follow the address. */}
          <div className="fd-menus" key={deskHref(filters)}>
            <FilterMenu label="Stage" summary={stageSummary(filters.stages)} multiple>
              <FilterFold name="stage" label="Open orders" options={STAGE_OPTIONS.filter((option) => OPEN_STAGES.includes(option.key))} selected={filters.stages} />
              <FilterFold name="stage" label="Finished" options={STAGE_OPTIONS.filter((option) => !OPEN_STAGES.includes(option.key))} selected={filters.stages} />
            </FilterMenu>
            <FilterMenu label="Type" summary={filters.type === "all" ? "Shop and Custom" : filters.type === "shop" ? "Shop" : "Custom"} multiple>
              <FilterOptions name="type" options={TYPE_OPTIONS} selected={filters.type === "all" ? ["shop", "custom"] : [filters.type]} multiple />
            </FilterMenu>
            <FilterMenu label="Sort" summary={DESK_SORT_LABEL[filters.sort]}>
              <FilterOptions name="sort" options={DESK_SORTS.map((sort) => ({ key: sort, label: DESK_SORT_LABEL[sort] }))} selected={[filters.sort]} />
            </FilterMenu>
          </div>
        </form>
        {filters.fulfiller ? (
          <p className="fd-active-filter">
            Orders claimed or shipped by <strong>{fulfillerName ?? "a former fulfiller"}</strong>.{" "}
            <Link href={deskHref(filters, { fulfiller: null })} className="hc-link">Show everyone&apos;s</Link>
          </p>
        ) : null}
      </section>

      <ClaimMany id={CLAIM_MANY_FORM} offer={offerMany} />

      {rows.length === 0 ? (
        <EmptyState title={emptyTitle(filters)} icon="package">
          {filters.q || filters.mine || filters.flagged || filters.fulfiller || filters.type !== "all" || stagePreset(filters.stages) !== "open" ? (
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
                  <th scope="col">Cost</th>
                  <th scope="col">Claimed by</th>
                  <th scope="col">Placed</th>
                  <th scope="col">Waiting</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.ref}>
                    <th scope="row">
                      <Link data-list-row href={`/fulfillment/${row.ref}`} className="hc-link fd-ref">{row.label}</Link>
                    </th>
                    <td>{row.item}</td>
                    <td><StageCell row={row} /></td>
                    <td>{row.country ?? <span className="hc-muted">Not given</span>}</td>
                    <td><Money row={row} /></td>
                    <td>
                      {claimable(row) ? (
                        <span className="fd-claim-cell">
                          <ClaimTick row={row} offer={offerMany} />
                          <ClaimButton row={row} />
                        </span>
                      ) : (
                        <Claimer row={row} />
                      )}
                    </td>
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
                  <Link data-list-row href={`/fulfillment/${row.ref}`} className="hc-link fd-ref">{row.label}</Link>
                  <StageCell row={row} />
                </h2>
                <p className="fd-row-item">{row.item}</p>
                <p className="hc-caption">
                  {row.country ?? "Country not given"} · <Money row={row} /> · <Claimer row={row} /> · <Idle row={row} />
                </p>
                <span className="fd-claim-cell">
                  <ClaimTick row={row} offer={offerMany} />
                  <ClaimButton row={row} />
                </span>
              </li>
            ))}
          </ol>
        </>
      )}

      <ListPager slot={found} hrefFor={(n) => deskHref(filters, { page: n })} />
      <p>
        <Link href="/fulfillment/airbridge-preview" className="hc-link hc-caption">Airbridge preview</Link>
      </p>
    </div>
  );
}
