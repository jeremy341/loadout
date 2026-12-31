import { LedgerView } from "@/app/_components/platform/LedgerView";
import { balances, earnedAndSpent, runningBalance, type LedgerKind } from "@/lib/platform/ledger";
import type { LedgerRow } from "@/lib/platform/ledger-data";
import { ledgerKindOptions } from "@/lib/platform/ledger-view";
import { PreviewShell } from "./shell";

const row = (at: string, amountOre: number, kind: LedgerKind, reason: string, project?: [string, string], pending = false): LedgerRow => ({
  id: at,
  amountOre,
  status: pending ? "pending" : "confirmed",
  kind,
  reason,
  projectId: project?.[0] ?? null,
  projectTitle: project?.[1] ?? null,
  createdAt: new Date(`${at}:00Z`),
  confirmedAt: pending ? null : new Date(`${at}:00Z`),
});

// A made-up history that adds up to the balance in the sidebar: 385 to spend and 90 waiting.
const ROWS: LedgerRow[] = [
  row("2026-12-27T18:40", 90, "approved_hours", "9 hours waiting for review", ["lamp-cli", "Lamp CLI"], true),
  row("2026-12-26T11:05", -165, "shop_purchase", "Order LO-1118"),
  row("2026-12-26T09:30", 100, "approved_hours", "10 hours approved", ["drill-bot", "Drill Bot"]),
  row("2026-12-09T16:12", -85, "shop_purchase", "Order LO-1097"),
  row("2026-11-24T14:20", 285, "approved_hours", "28.5 hours approved", ["shaftfs", "shaftfs"]),
  row("2026-11-09T10:02", -90, "shop_purchase", "Order LO-1063"),
  row("2026-11-02T08:15", 340, "approved_hours", "34 hours approved", ["shaftfs", "shaftfs"]),
];

export default function LedgerScreen() {
  return (
    <PreviewShell current="/dashboard/ledger">
      <LedgerView
        balances={{ ...balances(ROWS), shown: balances(ROWS).confirmed }}
        totals={earnedAndSpent(ROWS.filter((entry) => entry.status === "confirmed"))}
        rows={ROWS}
        balanceAfter={new Map(runningBalance(ROWS).map((entry) => [entry.id, entry.balanceAfter]))}
        kind={null}
        kinds={ledgerKindOptions({ development: false })}
        total={ROWS.length}
        everything={ROWS.length}
        paging={{ page: 1, pages: 1 }}
      />
    </PreviewShell>
  );
}
