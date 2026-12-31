import type { Metadata } from "next";
import { LedgerView } from "@/app/_components/platform/LedgerView";
import { confirmedNewerThan, ledgerEarnedSpent } from "@/lib/platform/ledger-totals-data";
import { ledgerBalances, ledgerCount, listLedger } from "@/lib/platform/ledger-data";
import { addOre, runningBalance } from "@/lib/platform/ledger";
import { clampPage, LEDGER_PAGE_SIZE, ledgerKindOptions, pageCount, parseLedgerQuery } from "@/lib/platform/ledger-view";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Ledger - LOADOUT" };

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
  const rows = await listLedger(viewer.id, { limit: LEDGER_PAGE_SIZE, offset: (page - 1) * LEDGER_PAGE_SIZE, kind: query.kind ?? undefined });

  // The balance after each row only means something against the whole history, so it is worked out when no kind filter is on.
  const balanceAfter = query.kind ? null : new Map<string, number>();
  if (balanceAfter && rows.length > 0) {
    const newer = await confirmedNewerThan(viewer.id, rows[0]);
    const pageConfirmed = rows.reduce((sum, row) => (row.status === "confirmed" ? addOre(sum, row.amountOre) : sum), 0);
    const opening = addOre(addOre(balances.shown, -newer), -pageConfirmed);
    for (const row of runningBalance([...rows].reverse())) balanceAfter.set(row.id, addOre(opening, row.balanceAfter));
  }

  return (
    <LedgerView
      balances={balances}
      totals={totals}
      rows={rows}
      balanceAfter={balanceAfter}
      kind={query.kind}
      kinds={ledgerKindOptions({ development: process.env.NODE_ENV === "development", current: query.kind })}
      total={total}
      everything={everything}
      paging={{ page, pages: pageCount(total) }}
    />
  );
}
