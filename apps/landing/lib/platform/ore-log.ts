// The owner's Ore log: every ledger row, program totals and the filters. Server only, read only; the pages are owner-gated.
// Only a display name and a handle are read about a person. Brief: .ulpi/design/staff-ore-log.md.
import type { Prisma } from "@/lib/generated/prisma/client";
import { pageSlot, type Paged } from "@/reviewer-dash/lib/paging";
import { db } from "./db";
import { balances, earnedAndSpent, isLedgerKind, kindLabel, LEDGER_STATUSES, shownAmount, statusLabel, type LedgerKind, type LedgerStatus } from "./ledger";

export type OreLogFilters = { q: string; personId: string; kind: LedgerKind | null; status: LedgerStatus | null; from: string; to: string; page: number };

type Params = Record<string, string | string[] | undefined>;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ORE_PER = 10;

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
  const groups = await db().ledgerEntry.groupBy({ by: ["kind", "status"], _sum: { amountOre: true, partTenths: true } });
  const rows = groups.map((group) => ({ kind: group.kind, status: group.status, amountOre: shownAmount(group._sum) }));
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
  const slot = pageSlot(filters.page, await db().ledgerEntry.count({ where }), ORE_PER);
  const rows = await db().ledgerEntry.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: slot.skip,
    take: slot.per,
    select: { id: true, createdAt: true, amountOre: true, partTenths: true, status: true, kind: true, reason: true, personId: true, person: { select: { displayName: true, handle: true } } },
  });
  return { ...slot, rows: rows.map(({ person, partTenths, ...row }) => ({ ...row, amountOre: shownAmount({ amountOre: row.amountOre, partTenths }), name: person.displayName, handle: person.handle })) };
}

export type ManualNote = { by: string; canUndo: boolean; undone: boolean };

// Who made each manual change on the page, and whether it can still be undone. Changes made before entry ids were recorded,
// and entries the site writes itself, get no note.
export async function manualNotes(rows: readonly { id: string; personId: string }[], viewerId: string): Promise<Map<string, ManualNote>> {
  const out = new Map<string, ManualNote>();
  if (rows.length === 0) return out;
  const events = await db().auditEvent.findMany({
    where: { targetType: "person", targetId: { in: [...new Set(rows.map((row) => row.personId))] }, action: { in: ["ore.grant", "ore.deduct", "ore.undo"] } },
    select: { actorId: true, action: true, after: true },
  });
  const notes = events.map((event) => ({ ...event, after: (event.after ?? {}) as { entryId?: string; undoes?: string } }));
  const staff = await db().person.findMany({ where: { id: { in: notes.flatMap((note) => (note.actorId ? [note.actorId] : [])) } }, select: { id: true, displayName: true } });
  const names = new Map(staff.map((person) => [person.id, person.displayName]));
  const undone = new Set(notes.flatMap((note) => (note.after.undoes ? [note.after.undoes] : [])));
  for (const row of rows) {
    const note = notes.find((event) => event.after.entryId === row.id);
    if (!note) continue;
    const isUndone = undone.has(row.id);
    out.set(row.id, { by: (note.actorId && names.get(note.actorId)) || "Staff", undone: isUndone, canUndo: note.action !== "ore.undo" && !isUndone && row.personId !== viewerId });
  }
  return out;
}

// Confirmed Ore by kind for the filtered rows, largest first. Pending Ore is not counted, so a status filter of pending is empty.
export async function oreByKind(filters: OreLogFilters): Promise<{ kind: string; amountOre: number }[]> {
  const groups = await db().ledgerEntry.groupBy({ by: ["kind"], where: { AND: [whereFor(filters), { status: "confirmed" }] }, _sum: { amountOre: true, partTenths: true } });
  return groups.map((group) => ({ kind: group.kind, amountOre: shownAmount(group._sum) })).filter((row) => row.amountOre !== 0).sort((a, b) => Math.abs(b.amountOre) - Math.abs(a.amountOre));
}

export const ORE_CHART_DAYS = 90;
export type OrePoint = { from: string; to: string; given: number; spent: number };

// Given and spent over the filtered range, by day up to 31 days and by week beyond. With no start date, the last 90 days.
export async function oreSeries(filters: OreLogFilters, now: Date = new Date()): Promise<OrePoint[]> {
  const to = filters.to || now.toISOString().slice(0, 10);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS;
  const start = filters.from ? Date.parse(`${filters.from}T00:00:00Z`) : end - ORE_CHART_DAYS * DAY_MS;
  if (start >= end) return [];
  // A very long range typed by hand is cut to two years, so the chart stays readable.
  const first = Math.max(start, end - 730 * DAY_MS);
  const rows = await db().ledgerEntry.findMany({
    where: { AND: [whereFor(filters), { status: "confirmed", createdAt: { gte: new Date(first), lt: new Date(end) } }] },
    select: { createdAt: true, amountOre: true, partTenths: true, kind: true },
  });
  const step = (end - first) / DAY_MS > 31 ? 7 * DAY_MS : DAY_MS;
  const day = (at: number) => new Date(at).toISOString().slice(0, 10);
  const points: OrePoint[] = [];
  for (let at = first; at < end; at += step) {
    const until = Math.min(end, at + step);
    const { earned, spent } = earnedAndSpent(rows.filter((row) => row.createdAt.getTime() >= at && row.createdAt.getTime() < until).map((row) => ({ kind: row.kind, amountOre: shownAmount(row) })));
    points.push({ from: day(at), to: day(until - DAY_MS), given: earned, spent });
  }
  return points;
}

export const ORE_CSV_MAX = 10_000;

// A cell that cannot run as a formula when the file is opened in a spreadsheet.
const cell = (value: unknown): string => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

// The filtered log as CSV, newest first. A file cut at `max` rows says so on its last line.
export async function oreCsv(filters: OreLogFilters, max = ORE_CSV_MAX): Promise<{ csv: string; rows: number }> {
  const found = await db().ledgerEntry.findMany({
    where: whereFor(filters),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: max + 1,
    select: { createdAt: true, amountOre: true, partTenths: true, status: true, kind: true, reason: true, person: { select: { displayName: true, handle: true } } },
  });
  const lines = [["When (UTC)", "Builder", "Handle", "Ore", "Kind", "Status", "Reason"].map(cell).join(",")];
  const rows = found.slice(0, max);
  for (const row of rows) {
    // The amount is our own number, so a minus stays a number.
    lines.push([cell(row.createdAt.toISOString()), cell(row.person.displayName), cell(row.person.handle), String(shownAmount(row)), cell(kindLabel(row.kind)), cell(statusLabel(row.status)), cell(row.reason)].join(","));
  }
  if (found.length > max) lines.push(cell(`Cut off: only the newest ${max} rows are in this file. Narrow the filters to get the rest.`));
  return { csv: `${lines.join("\n")}\n`, rows: rows.length };
}
