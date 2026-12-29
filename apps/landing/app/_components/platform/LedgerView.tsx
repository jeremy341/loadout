import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatOre, groupByDay, kindLabel, type Balances, type LedgerKind } from "@/lib/platform/ledger";
import type { LedgerRow } from "@/lib/platform/ledger-data";
import { ledgerHref, ledgerRowView } from "@/lib/platform/ledger-view";
import { LedgerKindSelect } from "./LedgerKindSelect";
import "./ledger.css";
import "./records.css";

type Props = {
  balances: Balances;
  // Confirmed Ore in and out.
  totals: { earned: number; spent: number };
  // One page of entries, newest first, and the confirmed balance after each one. Null while a kind filter is on, because a balance only
  // means something against the whole history.
  rows: readonly LedgerRow[];
  balanceAfter: ReadonlyMap<string, number> | null;
  kind: LedgerKind | null;
  kinds: readonly LedgerKind[];
  // Entries of this kind, and of every kind.
  total: number;
  everything: number;
  paging: { page: number; pages: number };
};

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
const fullTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

// Pixel sprites: a pickaxe (earned), a torn receipt (spent) and an hourglass (pending). Decoration only: the words beside every
// sprite say the same thing, so Hide extra markings can remove it.
const STAMPS = { in: "ledger-earned", out: "ledger-spent", pending: "ledger-pending" };

function Stamp({ mark }: Readonly<{ mark: keyof typeof STAMPS }>) {
  return <Image className="pf-z-icon pf-z-ornament pf-ledger-stamp" src={`/loadout/sprites/${STAMPS[mark]}.png`} alt="" width={32} height={32} unoptimized />;
}

// The same split as the Earned and Spent totals. A pending entry has not moved the balance yet, so it is worded apart.
function directionWord(status: "pending" | "confirmed", sign: "in" | "out"): string {
  if (status === "pending") return sign === "in" ? "Coming in" : "Going out";
  return sign === "in" ? "Earned" : "Spent";
}

function Balance({ balances, totals }: Readonly<Pick<Props, "balances" | "totals">>) {
  return (
    <section className="pf-ledger-balance pf-paper" aria-label="Balance">
      <div className="pf-ledger-tally">
        <div className="pf-ledger-spend">
          <Image className="pf-ore-icon pf-ledger-gem" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
          <div>
            <p className="pf-z-label">You can spend</p>
            <p className="pf-ledger-hero pf-z-figure">
              <span data-testid="ledger-available">{formatOre(balances.available)}</span>
            </p>
          </div>
        </div>
        <dl className="pf-ledger-totals">
          <div>
            <dt>Earned</dt>
            <dd>
              {totals.earned > 0 ? <span aria-hidden="true">+</span> : null}
              <span data-testid="ledger-earned">{formatOre(totals.earned)}</span>
            </dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>
              {totals.spent > 0 ? <span aria-hidden="true">−</span> : null}
              <span data-testid="ledger-spent">{formatOre(totals.spent)}</span>
            </dd>
          </div>
          <div data-line="pending">
            <dt>Pending</dt>
            <dd data-testid="ledger-pending">{formatOre(balances.pending)}</dd>
            <dd className="pf-ledger-pending-note">Pending Ore is waiting for a reviewer to approve your hours. It becomes spendable when they do.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function NoEntries({ kind }: Readonly<{ kind: LedgerKind | null }>) {
  if (kind) {
    return (
      <EmptyState className="pf-rec-empty" icon="equipment-box" title="No entries of this kind" action={<Link href={ledgerHref({})}>Show all entries</Link>}>
        You have no {kindLabel(kind)} entries yet.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      className="pf-rec-empty"
      icon="equipment-box"
      title="No Ore yet"
      action={
        <>
          <Link href="/dashboard/projects">Go to Projects</Link> or <Link href="/dashboard/explore">explore what others build</Link>
        </>
      }
    >
      Log hours on a project. Ore arrives once a reviewer approves them.
    </EmptyState>
  );
}

function Entry({ row, balanceAfter }: Readonly<{ row: LedgerRow; balanceAfter: number | null }>) {
  const view = ledgerRowView(row, balanceAfter);
  return (
    <li className="pf-ledger-row" data-status={view.status} data-sign={view.sign} data-kind={row.kind}>
      <Stamp mark={view.status === "pending" ? "pending" : view.sign} />
      <div className="pf-ledger-what">
        <p className="pf-ledger-reason">{view.reason}</p>
        <p className="pf-ledger-meta">
          <span className="pf-ledger-kind">{view.kind}</span>
          <time dateTime={row.createdAt.toISOString()} title={`${fullTime.format(row.createdAt)} UTC`}>{timeFormat.format(row.createdAt)}</time>
          <span className="pf-ledger-status" data-status={view.status}>{view.statusText}</span>
          {row.projectId && row.projectTitle ? <Link href={`/dashboard/projects/${row.projectId}`}>{row.projectTitle}</Link> : null}
        </p>
      </div>
      <p className="pf-ledger-sum">
        <span className="pf-ledger-direction">{directionWord(view.status, view.sign)}</span>
        <span className="pf-ledger-amount" data-sign={view.sign}>{view.amountText}</span>
      </p>
      {view.balanceText ? (
        <p className="pf-ledger-after">
          <span>Balance</span> <span>{view.balanceText}</span>
        </p>
      ) : null}
      {view.status === "pending" ? <p className="pf-ledger-uncounted"><span>Not in</span> <span>balance yet</span></p> : null}
    </li>
  );
}

function Entries({ rows, balanceAfter }: Readonly<Pick<Props, "rows" | "balanceAfter">>) {
  const days = groupByDay(rows).map((group) => ({ ...group, date: new Date(`${group.day}T00:00:00Z`) }));
  const months = [...new Set(days.map((group) => monthFormat.format(group.date)))];
  return (
    <div className="pf-ledger-list" data-testid="ledger-list">
      {months.map((month) => (
        <Fragment key={month}>
          {/* Visual only: every day heading already names its month and year. */}
          <p className="pf-ledger-month" aria-hidden="true">{month}</p>
          <div className="pf-ledger-days pf-plate">
            {days.filter((group) => monthFormat.format(group.date) === month).map((group) => (
              <section className="pf-ledger-day" key={group.day} aria-label={dayFormat.format(group.date)}>
                <h3>{dayFormat.format(group.date)}</h3>
                <ul className="pf-rec-list">
                  {group.entries.map((row) => <Entry key={row.id} row={row} balanceAfter={balanceAfter ? (balanceAfter.get(row.id) ?? 0) : null} />)}
                </ul>
              </section>
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

// The Ledger as plain props: the balance (the one torn sheet), then the entries by day.
export function LedgerView({ balances, totals, rows, balanceAfter, kind, kinds, total, everything, paging }: Readonly<Props>) {
  const { page, pages } = paging;
  return (
    <>
      <PageHeader art="progression" title="Ledger" lead="Every Ore you have earned or spent, newest first." />
      <Balance balances={balances} totals={totals} />

      <section className="pf-ledger-entries" aria-labelledby="ledger-entries-heading">
        <div className="pf-ledger-bar">
          <h2 id="ledger-entries-heading" className="pf-z-heading">Entries</h2>
          {everything > 0 || kind ? <LedgerKindSelect value={kind ?? ""} options={kinds.map((value) => ({ value, label: kindLabel(value) }))} /> : null}
        </div>
        {!balanceAfter && total > 0 ? <p className="pf-ledger-note">Balances show when you view all entries.</p> : null}
        {total === 0 ? <NoEntries kind={kind} /> : <Entries rows={rows} balanceAfter={balanceAfter} />}

        {pages > 1 ? (
          <nav className="pf-ledger-pager" aria-label="Ledger pages">
            {page > 1 ? <Button href={ledgerHref({ kind, page: page - 1 })} rel="prev">Previous</Button> : <span className="pf-ledger-pager-off" aria-hidden="true" />}
            <span className="pf-ledger-pager-pos">Page {page} of {pages}</span>
            {page < pages ? <Button href={ledgerHref({ kind, page: page + 1 })} rel="next">Next</Button> : <span className="pf-ledger-pager-off" aria-hidden="true" />}
          </nav>
        ) : null}
      </section>
    </>
  );
}
