import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured } from "@/lib/platform/db";
import { formatOre, kindLabel, LEDGER_KINDS, LEDGER_STATUSES, statusLabel } from "@/lib/platform/ledger";
import { manualNotes, oreByKind, oreLog, oreLogHref, oreSeries, oreTotals, parseOreLog } from "@/lib/platform/ore-log";
import { DeskForm } from "../fulfillment/DeskForm";
import { FilterMenu, FilterOptions } from "../fulfillment/FilterPanel";
import { OreForm } from "../review/pay/OreForm";
import { undoOre } from "./actions";
import { OreCharts } from "./OreCharts";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { Button, Card, CardHeader, Details, EmptyState, formatDateTime, Input, PageHeader, TextLink } from "@/reviewer-dash/app/_ui/ui";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "../fulfillment/desk.css";
import "./ore.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ore" };

export default async function OrePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await requirePage("owner");
  if (!databaseConfigured()) return <NotAvailableYet>The Ore log is read from the database, and no database is connected.</NotAvailableYet>;
  const filters = parseOreLog(await searchParams);
  const [totals, log, points, kinds] = await Promise.all([oreTotals(), oreLog(filters), oreSeries(filters), oreByKind(filters)]);
  const notes = await manualNotes(log.rows, access.session.personId);
  const filtered = oreLogHref(filters) !== "/ore";
  const download = `/api/ore/export${oreLogHref(filters).slice("/ore".length)}`;

  const dates = filters.from || filters.to ? `${filters.from || "start"} to ${filters.to || "today"}` : "Any";

  return (
    <div className="ore-page">
      <PageHeader title="Ore" />

      <dl className="ore-figures">
        {(
          [
            ["Given", totals.given],
            ["Spent", totals.spent],
            ["Pending", totals.pending],
            ["Outstanding", totals.outstanding],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="hc-caption">{label}</dt>
            <dd>{formatOre(value)}</dd>
          </div>
        ))}
      </dl>

      <Details summary="Give or take back Ore">
        <OreForm />
      </Details>

      <OreCharts filters={filters} points={points} kinds={kinds} />

      <div id="ore-log">
      <Card>
        <CardHeader
          title="Transactions"
          count={log.total}
          action={
            // A plain link: the file is a download, not a page.
            log.rows.length > 0 ? (
              <a href={download} className="hc-btn hc-btn-secondary" data-size="sm" download>
                Download CSV
              </a>
            ) : null
          }
        />
        {/* Keyed on the address, so the fields follow it after Clear or a link. */}
        <form key={oreLogHref(filters)} className="fd-search ore-filters" action="/ore" role="search" aria-label="Filter the Ore log">
          {filters.personId && <input type="hidden" name="person" value={filters.personId} />}
          <Input name="q" type="search" defaultValue={filters.q} placeholder="Builder name or handle" aria-label="Builder name or handle" />
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
          <div className="fd-menus">
            <FilterMenu label="Kind" summary={filters.kind ? kindLabel(filters.kind) : "All"}>
              <FilterOptions name="kind" options={[{ key: "", label: "All" }, ...LEDGER_KINDS.map((key) => ({ key, label: kindLabel(key) }))]} selected={[filters.kind ?? ""]} />
            </FilterMenu>
            <FilterMenu label="Status" summary={filters.status ? statusLabel(filters.status) : "All"}>
              <FilterOptions name="status" options={[{ key: "", label: "All" }, ...LEDGER_STATUSES.map((key) => ({ key, label: statusLabel(key) }))]} selected={[filters.status ?? ""]} />
            </FilterMenu>
            <FilterMenu label="Dates" summary={dates} multiple>
              <label className="ore-date">
                <span className="hc-caption">From (UTC)</span>
                <Input name="from" type="date" defaultValue={filters.from} />
              </label>
              <label className="ore-date">
                <span className="hc-caption">To (UTC)</span>
                <Input name="to" type="date" defaultValue={filters.to} />
              </label>
            </FilterMenu>
          </div>
          {filtered && (
            <Link href="/ore" className="hc-link">
              Clear
            </Link>
          )}
        </form>

        {log.rows.length === 0 ? (
          <EmptyState title={filtered ? "Nothing matches" : "No Ore yet"} icon="search" />
        ) : (
          <div className="stk ore-scroll">
            <div className="hc-table-wrap" role="region" aria-label="Ore log" tabIndex={0}>
              <table className="hc-table ore-table">
                <caption className="sr-only">Ore log, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Builder</th>
                    <th scope="col">Reason</th>
                    <th scope="col" className="ore-num">
                      Ore
                    </th>
                    <th scope="col">When</th>
                    <th scope="col">
                      <span className="sr-only">Undo</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {log.rows.map((row) => {
                    const note = notes.get(row.id);
                    return (
                      <tr key={row.id}>
                        <td>
                          <TextLink href={`/players/${row.personId}`}>{row.name}</TextLink>
                          {row.handle ? <span className="hc-caption block">@{row.handle}</span> : null}
                        </td>
                        <td data-wide className="ore-reason">
                          {row.reason}
                          <span className="hc-caption block">
                            {[kindLabel(row.kind), row.status === "pending" ? statusLabel(row.status) : null, note ? `by ${note.by}` : null, note?.undone ? "undone" : null].filter(Boolean).join(" · ")}
                          </span>
                        </td>
                        <td className="ore-num" data-label="Ore">
                          {formatOre(row.amountOre, { signed: true })}
                        </td>
                        <td data-label="When" className="hc-muted text-xs whitespace-nowrap">
                          {formatDateTime(row.createdAt)}
                        </td>
                        <td className="ore-undo">
                          {note?.canUndo ? (
                            <DeskForm action={undoOre} submit="Undo" pending="Undoing..." variant="outline" confirm="Undo this change? It adds an opposite entry and tells the builder.">
                              <input type="hidden" name="entry" value={row.id} />
                            </DeskForm>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* The anchor keeps the view on the list when the page changes. */}
        <ListPager slot={log} hrefFor={(page) => `${oreLogHref(filters, page)}#ore-log`} />
      </Card>
      </div>
    </div>
  );
}
