// The records of grants and digital items: every order where nothing is posted. Server only; callers are owner-gated. The sealed link
// or code is never selected here, so it cannot reach the list or the CSV.
import { bannedSendBlocked } from "./banned-buyer";
import { db } from "./db";
import { budgetCents, budgetOreOf } from "./fulfilment-desk";
import { currentEvents, isFlaggedFromEvents } from "./shop-rules";

export const GRANT_ROWS_MAX = 1000;

export type GrantLine = { itemId: string; name: string; quantity: number; faceValueUsd: number | null };

export type GrantRecord = {
  id: string;
  number: string;
  status: string;
  createdAt: Date;
  sentAt: Date | null;
  sentBy: string | null;
  lines: GrantLine[];
  totalOre: number;
  budgetCents: number;
  flagged: boolean;
  buyerName: string;
  buyerHandle: string | null;
  buyerEmail: string;
  buyerId: string;
  // A waiting order of a banned account that no owner has allowed: left out of the file grants are sent from.
  blocked?: boolean;
  // Who holds the order now, if anyone.
  claim?: { personId: string; name: string } | null;
};

// The dollar value a grant states in its own name ("$50 hard drive grant"). Null when the name states none or more than one, so a
// wrong amount is never guessed.
export function faceValueUsd(name: string): number | null {
  const found = name.match(/\$\s?\d{1,5}(?:\.\d{1,2})?/g);
  return found?.length === 1 ? Number(found[0].replace(/[$\s]/g, "")) : null;
}

export type GrantScope = "waiting" | "all";

const DIGITAL = { lines: { some: {}, every: { item: { delivery: "digital" } } } };
const WAITING_STATUSES = ["placed", "packed"];

// How many sent and cancelled orders there are, to say when the page shows only the newest.
export function grantHistoryCount(): Promise<number> {
  return db().shopOrder.count({ where: { ...DIGITAL, status: { notIn: WAITING_STATUSES } } });
}

// historyMax caps the sent and cancelled orders for a page; the CSV passes none, so it holds every record.
export async function grantRecords(scope: GrantScope, historyMax?: number): Promise<GrantRecord[]> {
  // Waiting orders are read in full, so none is ever left unsent. A capped history keeps the newest.

  const query = {
    select: {
      id: true,
      number: true,
      status: true,
      createdAt: true,
      totalOre: true,
      shippedById: true,
      personId: true,
      person: { select: { displayName: true, handle: true, email: true } },
      lines: { select: { itemId: true, quantity: true, baseUnitOre: true, item: { select: { name: true, baseOre: true } } } },
      events: { select: { status: true, at: true } },
      commitments: { where: { doneAt: null }, take: 1, select: { fulfillerId: true, fulfiller: { select: { person: { select: { displayName: true } } } } } },
    },
  } as const;
  const [waiting, history] = await Promise.all([
    db().shopOrder.findMany({ ...query, where: { ...DIGITAL, status: { in: WAITING_STATUSES } } }),
    scope === "all"
      ? db().shopOrder.findMany({ ...query, where: { ...DIGITAL, status: { notIn: WAITING_STATUSES } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: historyMax })
      : [],
  ]);
  const rows = [...waiting, ...history].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const senderIds = [...new Set(rows.flatMap((row) => (row.shippedById ? [row.shippedById] : [])))];
  const senders = new Map(
    (senderIds.length ? await db().person.findMany({ where: { id: { in: senderIds } }, select: { id: true, displayName: true } }) : []).map((person) => [person.id, person.displayName]),
  );
  const blocked = new Set<string>();
  for (const row of waiting) {
    if (await bannedSendBlocked(db(), "shop", row.id, row.personId)) blocked.add(row.id);
  }
  return rows.map((row) => ({
    blocked: blocked.has(row.id),
    id: row.id,
    number: row.number,
    status: row.status,
    createdAt: row.createdAt,
    sentAt: row.status === "delivered" ? (currentEvents(row.events).find((event) => event.status === "delivered")?.at ?? null) : null,
    sentBy: row.status === "delivered" && row.shippedById ? (senders.get(row.shippedById) ?? null) : null,
    lines: row.lines.map((line) => ({ itemId: line.itemId, name: line.item.name, quantity: line.quantity, faceValueUsd: faceValueUsd(line.item.name) })),
    totalOre: row.totalOre,
    budgetCents: budgetCents(budgetOreOf(row.lines, row.totalOre)),
    flagged: isFlaggedFromEvents(row.events),
    buyerName: row.person.displayName,
    buyerHandle: row.person.handle,
    buyerEmail: row.person.email,
    buyerId: row.personId,
    claim: row.commitments[0] ? { personId: row.commitments[0].fulfillerId, name: row.commitments[0].fulfiller.person.displayName } : null,
  }));
}

// A cell that starts like a formula is quoted as text, so a spreadsheet does not run it.
function cell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// One row per order line. The waiting file carries the buyer's email, which is what a grant is sent to; the full record does not.
export function grantCsv(records: readonly GrantRecord[], scope: GrantScope): string {
  const email = scope === "waiting";
  const header = ["Order", "Placed", "Status", "Sent", "Item", "Quantity", "Face value each (USD)", "Order budget (USD)", "Order Ore", "Over budget flag", "Buyer name", "Buyer handle", ...(email ? ["Buyer email"] : [])];
  const lines = [header.map(cell).join(",")];
  for (const record of records) {
    if (email && record.blocked) continue;
    for (const line of record.lines) {
      lines.push(
        [
          record.number,
          record.createdAt.toISOString().slice(0, 10),
          record.status,
          record.sentAt ? record.sentAt.toISOString().slice(0, 10) : "",
          line.name,
          line.quantity,
          line.faceValueUsd ?? "",
          (record.budgetCents / 100).toFixed(2),
          record.totalOre,
          record.flagged ? "yes" : "",
          record.buyerName,
          record.buyerHandle ?? "",
          ...(email ? [record.buyerEmail] : []),
        ]
          .map(cell)
          .join(","),
      );
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}
