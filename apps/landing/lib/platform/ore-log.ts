// The owner's Ore log: every ledger row, program totals and the filters. Server only, read only; the pages are owner-gated.
// Only a display name and a handle are read about a person. Brief: .ulpi/design/staff-ore-log.md.
import type { Prisma } from "@/lib/generated/prisma/client";
import { pageSlot, type Paged } from "@/reviewer-dash/lib/paging";
import { db } from "./db";
import { balances, earnedAndSpent, isLedgerKind, LEDGER_STATUSES, type LedgerKind, type LedgerStatus } from "./ledger";

export type OreLogFilters = { q: string; personId: string; kind: LedgerKind | null; status: LedgerStatus | null; from: string; to: string; page: number };

type Params = Record<string, string | string[] | undefined>;
const DAY_MS = 24 * 60 * 60 * 1000;

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

// A real calendar day as "YYYY-MM-DD", or "".
function day(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : "";
}

// Anything unreadable is ignored, so a typed address never errors.
export function parseOreLog(params: Params): OreLogFilters {
  const kind = one(params.kind);
  const status = one(params.status);
  return {
    q: one(params.q).slice(0, 80),
    personId: one(params.person).slice(0, 64),
    kind: isLedgerKind(kind) ? kind : null,
    status: (LEDGER_STATUSES as readonly string[]).includes(status) ? (status as LedgerStatus) : null,
    from: day(one(params.from)),
    to: day(one(params.to)),
    page: Math.max(1, Math.trunc(Number(one(params.page))) || 1),
  };
}

export function oreLogHref(filters: OreLogFilters, page = 1): string {
  const search = new URLSearchParams();
  const entries = { q: filters.q, person: filters.personId, kind: filters.kind, status: filters.status, from: filters.from, to: filters.to, page: page > 1 ? String(page) : "" };
  for (const [key, value] of Object.entries(entries)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `/ore?${text}` : "/ore";
}

// Both days of the window are included, as UTC days.
function whereFor({ q, personId, kind, status, from, to }: OreLogFilters): Prisma.LedgerEntryWhereInput {
  const needle = q.replace(/^@/, "");
  return {
    ...(personId ? { personId } : {}),
    ...(needle ? { person: { OR: [{ displayName: { contains: needle, mode: "insensitive" } }, { handle: { contains: needle, mode: "insensitive" } }] } } : {}),
    ...(kind ? { kind } : {}),
    ...(status ? { status } : {}),
    ...(from || to
      ? { createdAt: { ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}), ...(to ? { lt: new Date(Date.parse(`${to}T00:00:00Z`) + DAY_MS) } : {}) } }
      : {}),
  };
}

export type OreTotals = { given: number; spent: number; pending: number; outstanding: number };

// Program-wide, whatever the filters say. given less spent is outstanding (ledger.ts earnedAndSpent); pending is apart.
export async function oreTotals(): Promise<OreTotals> {
  const groups = await db().ledgerEntry.groupBy({ by: ["kind", "status"], _sum: { amountOre: true } });
  const rows = groups.map((group) => ({ kind: group.kind, status: group.status, amountOre: group._sum.amountOre ?? 0 }));
  const { earned, spent } = earnedAndSpent(rows.filter((row) => row.status === "confirmed"));
  const sums = balances(rows);
  return { given: earned, spent, pending: sums.pending, outstanding: sums.confirmed };
}

export type OreLogRow = {
  id: string;
  createdAt: Date;
  amountOre: number;
  status: string;
  kind: string;
  reason: string;
  personId: string;
  name: string;
  handle: string | null;
};

export async function oreLog(filters: OreLogFilters): Promise<Paged<OreLogRow>> {
  const where = whereFor(filters);
  const slot = pageSlot(filters.page, await db().ledgerEntry.count({ where }));
  const rows = await db().ledgerEntry.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: slot.skip,
    take: slot.per,
    select: { id: true, createdAt: true, amountOre: true, status: true, kind: true, reason: true, personId: true, person: { select: { displayName: true, handle: true } } },
  });
  return { ...slot, rows: rows.map(({ person, ...row }) => ({ ...row, name: person.displayName, handle: person.handle })) };
}
