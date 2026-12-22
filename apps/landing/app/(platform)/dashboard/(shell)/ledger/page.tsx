import type { Metadata } from "next";
import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { LedgerKindSelect } from "@/app/_components/platform/LedgerKindSelect";
import { confirmedNewerThan, ledgerEarnedSpent } from "@/lib/platform/ledger-totals-data";
import { ledgerBalances, ledgerCount, listLedger } from "@/lib/platform/ledger-data";
import { formatOre, groupByDay, kindLabel, runningBalance } from "@/lib/platform/ledger";
import { clampPage, LEDGER_PAGE_SIZE, ledgerHref, ledgerKindOptions, ledgerRowView, pageCount, parseLedgerQuery } from "@/lib/platform/ledger-view";
import { requireViewer } from "@/lib/platform/session";
import "@/app/_components/platform/ledger.css";

export const metadata: Metadata = { title: "Ledger - LOADOUT" };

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

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Not signed in, or banned: requireViewer gives the platform's plain 404.
  const viewer = await requireViewer();
  const query = parseLedgerQuery(await searchParams);

  const [balances, totals, everything, filteredTotal] = await Promise.all([
    ledgerBalances(viewer.id),
    ledgerEarnedSpent(viewer.id),
    ledgerCount(viewer.id),
    query.kind ? ledgerCount(viewer.id, query.kind) : null,
  ]);
  const total = filteredTotal ?? everything;
  const page = clampPage(query.page, total);
  const pages = pageCount(total);
  const rows = await listLedger(viewer.id, { limit: LEDGER_PAGE_SIZE, offset: (page - 1) * LEDGER_PAGE_SIZE, kind: query.kind ?? undefined });

  // The balance after each row only means something against the whole history, so it is shown when no kind filter is on.
  const showBalance = !query.kind;
  const balanceAfter = new Map<string, number>();
  if (showBalance && rows.length > 0) {
    const newer = await confirmedNewerThan(viewer.id, rows[0]);
    const pageConfirmed = rows.reduce((sum, row) => sum + (row.status === "confirmed" ? row.amountOre : 0), 0);
    const opening = balances.confirmed - newer - pageConfirmed;
    for (const row of runningBalance([...rows].reverse())) balanceAfter.set(row.id, opening + row.balanceAfter);
  }
  const days = groupByDay(rows);
  const options = ledgerKindOptions({ development: process.env.NODE_ENV === "development", current: query.kind }).map((kind) => ({ value: kind, label: kindLabel(kind) }));

  return (
    <>
      <PageHeader title="Ledger" lead="Every Ore you have earned or spent, newest first." />

      <section className="pf-ledger-balance pf-paper" aria-label="Balance">
        <div className="pf-ledger-spend">
          <Image className="pf-ore-icon pf-ledger-gem" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
          <div className="pf-ledger-spend-text">
            <p className="pf-z-label">You can spend</p>
            <p className="pf-ledger-hero pf-z-figure">
              <span data-testid="ledger-available">{formatOre(balances.available)}</span>
            </p>
          </div>
        </div>
        <dl className="pf-ledger-totals">
          <div className="pf-ledger-line" data-line="earned">
            <dt>Earned</dt>
            <dd>
              {totals.earned > 0 ? <span aria-hidden="true">+</span> : null}
              <span data-testid="ledger-earned">{formatOre(totals.earned)}</span>
            </dd>
          </div>
          <div className="pf-ledger-line" data-line="spent">
            <dt>Spent</dt>
            <dd>
              {totals.spent > 0 ? <span aria-hidden="true">−</span> : null}
              <span data-testid="ledger-spent">{formatOre(totals.spent)}</span>
            </dd>
          </div>
          <div className="pf-ledger-claim">
            <dt>
              <Stamp mark="pending" />
              Pending
            </dt>
            <dd className="pf-ledger-claim-amount" data-testid="ledger-pending">{formatOre(balances.pending)}</dd>
            <dd className="pf-ledger-pending-note pf-z-note">Pending Ore is waiting for a reviewer to approve your hours. It becomes spendable when they do.</dd>
          </div>
        </dl>
      </section>

      <section className="pf-ledger-entries pf-paper" aria-labelledby="ledger-entries-heading">
        <div className="pf-ledger-bar">
          <h2 id="ledger-entries-heading" className="pf-z-heading">Entries</h2>
          {everything > 0 || query.kind ? <LedgerKindSelect value={query.kind ?? ""} options={options} /> : null}
        </div>
        {!showBalance && total > 0 ? <p className="pf-ledger-note pf-z-note">Balances show when you view all entries.</p> : null}

        {total === 0 ? (
          query.kind ? (
            <EmptyState icon="equipment-box" title="No entries of this kind" action={<Link href={ledgerHref({})}>Show all entries</Link>}>
              You have no {kindLabel(query.kind)} entries yet.
            </EmptyState>
          ) : (
            <EmptyState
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
          )
        ) : (
          <div className="pf-ledger-list" data-testid="ledger-list">
            {days.map((group, index) => {
              const date = new Date(`${group.day}T00:00:00Z`);
              const heading = dayFormat.format(date);
              const newMonth = group.day.slice(0, 7) !== days[index - 1]?.day.slice(0, 7);
              return (
                <Fragment key={group.day}>
                  {/* A tear line on the roll. Visual only: every day heading already names its month and year. */}
                  {newMonth ? <p className="pf-ledger-month" aria-hidden="true">{monthFormat.format(date)}</p> : null}
                  <section className="pf-ledger-day" aria-label={heading}>
                    <h3>{heading}</h3>
                    <ul>
                      {group.entries.map((row) => {
                        const view = ledgerRowView(row, showBalance ? (balanceAfter.get(row.id) ?? 0) : null);
                        return (
                          <li key={row.id} className="pf-ledger-row" data-status={view.status} data-sign={view.sign} data-kind={row.kind}>
                            <Stamp mark={view.status === "pending" ? "pending" : view.sign} />
                            <div className="pf-ledger-what">
                              <p className="pf-ledger-kind">{view.kind}</p>
                              <p className="pf-ledger-reason">{view.reason}</p>
                              <p className="pf-ledger-meta">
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
                      })}
                    </ul>
                  </section>
                </Fragment>
              );
            })}
          </div>
        )}

        {pages > 1 ? (
          <nav className="pf-ledger-pager" aria-label="Ledger pages">
            {page > 1 ? <Button href={ledgerHref({ kind: query.kind, page: page - 1 })} rel="prev">Previous</Button> : <span className="pf-ledger-pager-off" aria-hidden="true" />}
            <span className="pf-ledger-pager-pos">Page {page} of {pages}</span>
            {page < pages ? <Button href={ledgerHref({ kind: query.kind, page: page + 1 })} rel="next">Next</Button> : <span className="pf-ledger-pager-off" aria-hidden="true" />}
          </nav>
        ) : null}
      </section>
    </>
  );
}
