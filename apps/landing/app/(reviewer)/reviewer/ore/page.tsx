import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured } from "@/lib/platform/db";
import { formatOre, kindLabel, LEDGER_KINDS, LEDGER_STATUSES, statusLabel } from "@/lib/platform/ledger";
import { oreLog, oreLogHref, oreTotals, parseOreLog } from "@/lib/platform/ore-log";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { Button, EmptyState, formatDateTime, Input, NativeSelect, PageHeader, TextLink } from "@/reviewer-dash/app/_ui/ui";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "./ore.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ore" };

export default async function OrePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage("owner");
  if (!databaseConfigured()) return <NotAvailableYet>The Ore log is read from the database, and no database is connected.</NotAvailableYet>;
  const filters = parseOreLog(await searchParams);
  const [totals, log] = await Promise.all([oreTotals(), oreLog(filters)]);
  const filtered = oreLogHref(filters) !== "/ore";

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

      {/* Keyed on the address, so the fields follow it after Clear or a link. */}
      <form key={oreLogHref(filters)} className="ore-filters" action="/ore" role="search" aria-label="Filter the Ore log">
        {filters.personId && <input type="hidden" name="person" value={filters.personId} />}
        <label>
          <span className="hc-caption">Builder</span>
          <Input name="q" type="search" defaultValue={filters.q} placeholder="Name or handle" />
        </label>
        <label>
          <span className="hc-caption">Kind</span>
          <NativeSelect name="kind" defaultValue={filters.kind ?? ""}>
            <option value="">All</option>
            {LEDGER_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kindLabel(kind)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label>
          <span className="hc-caption">Status</span>
          <NativeSelect name="status" defaultValue={filters.status ?? ""}>
            <option value="">All</option>
            {LEDGER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label>
          <span className="hc-caption">From (UTC)</span>
          <Input name="from" type="date" defaultValue={filters.from} />
        </label>
        <label>
          <span className="hc-caption">To (UTC)</span>
          <Input name="to" type="date" defaultValue={filters.to} />
        </label>
        <Button type="submit" variant="outline" size="sm">
          Filter
        </Button>
        {filtered && (
          <Link href="/ore" className="hc-link ore-clear">
            Clear
          </Link>
        )}
      </form>

      {log.rows.length === 0 ? (
        <EmptyState title={filtered ? "Nothing matches" : "No Ore yet"} icon="search" />
      ) : (
        <div className="stk">
          <div className="hc-table-wrap" role="region" aria-label="Ore log" tabIndex={0}>
            <table className="hc-table">
              <caption className="sr-only">Ore log, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Builder</th>
                  <th scope="col">Ore</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {log.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <TextLink href={`/players/${row.personId}`}>{row.name}</TextLink>
                      {row.handle ? <span className="hc-caption block">@{row.handle}</span> : null}
                    </td>
                    <td className="tabular-nums whitespace-nowrap" data-label="Ore">
                      {formatOre(row.amountOre, { signed: true })}
                    </td>
                    <td data-wide className="break-words">
                      {row.reason}
                    </td>
                    <td data-label="Kind">{kindLabel(row.kind)}</td>
                    <td data-label="Status">{statusLabel(row.status)}</td>
                    <td data-label="When" className="hc-muted text-xs">
                      {formatDateTime(row.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ListPager slot={log} hrefFor={(page) => oreLogHref(filters, page)} />
    </div>
  );
}
