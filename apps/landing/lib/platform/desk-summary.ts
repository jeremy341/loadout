// Pure folds behind the reviewer desk's overview, stats and fulfiller pages. The database readers are in desk-summary-data.ts; these
// functions turn their rows into the figures a page shows, so a count never depends on a fixture.
export type DailyPoint = { date: string; total: number; added: number };

const DAY_MS = 86_400_000;
const utcDay = (date: Date): string => date.toISOString().slice(0, 10);
const utcMidnight = (date: Date): number => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

// The first instant a daily series of `days` days covers, so a reader only fetches rows inside the window.
export function seriesStart(days: number, now: Date): Date {
  return new Date(utcMidnight(now) - (days - 1) * DAY_MS);
}

// One point per UTC day, oldest first. `before` is how many rows existed before the window; `total` is the running count.
export function dailySeries(input: { before: number; dates: readonly Date[]; days: number; now: Date }): DailyPoint[] {
  const added = new Map<string, number>();
  for (const date of input.dates) added.set(utcDay(date), (added.get(utcDay(date)) ?? 0) + 1);
  const first = seriesStart(input.days, input.now).getTime();
  let total = input.before;
  return Array.from({ length: input.days }, (_, index) => {
    const date = utcDay(new Date(first + index * DAY_MS));
    const day = added.get(date) ?? 0;
    total += day;
    return { date, total, added: day };
  });
}

export type CommitmentFact = { orderStatus: string; committedAt: Date; doneAt: Date | null; shippedAt: Date | null };
type FulfillerWork = {
  claimed: number;
  shipped: number;
  delivered: number;
  inQueue: number;
  avgShipSeconds: number;
  lastActivity: Date | null;
};

const SHIPPED = new Set(["shipped", "delivered"]);
const OPEN = new Set(["placed", "packed"]);

function claimToShipSeconds(row: CommitmentFact): number | null {
  if (!row.shippedAt || row.shippedAt < row.committedAt) return null;
  return (row.shippedAt.getTime() - row.committedAt.getTime()) / 1000;
}

function latest(rows: readonly CommitmentFact[]): Date | null {
  const stamps = rows.flatMap((row) => [row.committedAt, row.doneAt, row.shippedAt]).filter((stamp): stamp is Date => stamp !== null);
  return stamps.length ? new Date(Math.max(...stamps.map((stamp) => stamp.getTime()))) : null;
}

// What one fulfiller has handled, counted from their real commitments to orders. Nothing is estimated: no commitment, no figure.
export function foldFulfillerWork(rows: readonly CommitmentFact[]): FulfillerWork {
  const live = rows.filter((row) => row.orderStatus !== "cancelled");
  const spans = live.map(claimToShipSeconds).filter((span): span is number => span !== null);
  return {
    claimed: live.length,
    shipped: live.filter((row) => SHIPPED.has(row.orderStatus)).length,
    delivered: live.filter((row) => row.orderStatus === "delivered").length,
    inQueue: live.filter((row) => row.doneAt === null && OPEN.has(row.orderStatus)).length,
    avgShipSeconds: spans.length ? Math.round(spans.reduce((sum, span) => sum + span, 0) / spans.length) : 0,
    lastActivity: latest(rows),
  };
}

type DeskStage = "claimed" | "credited" | "shipped" | "done" | "cancelled";

// The desk's stage word for an order a fulfiller has committed to: a committed order is already claimed.
export function stageOfOrder(status: string): DeskStage {
  if (status === "packed") return "credited";
  if (status === "shipped") return "shipped";
  if (status === "delivered") return "done";
  if (status === "cancelled") return "cancelled";
  return "claimed";
}
