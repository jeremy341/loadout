// The fulfilment desk's reads. Server only (uses the database). Rules are in fulfilment-desk.ts; transitions in orders-data.ts and
// fulfilment-data.ts. Brief: .ulpi/design/fulfilment-desk.md.
//   listDeskRows(filters, viewer)   -> { rows, hasNext }   shop orders and Custom Orders in one list, sorted as the filters say
//   deskShopOrder(number, viewer)   -> DeskShopOrder | null the order page; the address is opened only for the claimer or an owner
//   rosterRows()                    -> RosterRow[]         people holding the fulfiller role, with what each has in hand and shipped
//
// Caller checks: the pages are guarded (requirePage("fulfiller") or "owner"); the viewer passed in comes from that session.
// Volume: the desk reads up to DESK_SCAN rows of each kind and pages in memory. That is plenty for staging; a live programme with more
// orders would move the flag and search filters into SQL.
import { db } from "./db";
import {
  budgetCents,
  budgetOreOf,
  customOrderOpen,
  CUSTOM_STATUS_LABEL,
  DESK_PAGE_SIZE,
  DESK_STAGE_LABEL,
  type DeskSort,
  deskRefFor,
  deskStage,
  overBudgetApproved,
  stagesForFilter,
  statusesFor,
  type DeskFilters,
  type DeskStage,
} from "./fulfilment-desk";
import { openShipTo, type ShipTo } from "./ship-to";
import { GRANT_CARRIER, isFlaggedFromEvents, itemCountOf } from "./shop-rules";
import { canSeeBuyerDetails } from "../reviewer/access";

const DESK_SCAN = 2000;

export type DeskViewer = { personId: string; isOwner: boolean };

export type DeskRow = {
  ref: string;
  kind: "shop" | "custom";
  label: string;
  item: string;
  stage: DeskStage | null;
  stageLabel: string;
  country: string | null;
  totalOre: number | null;
  budgetCents: number | null;
  claimerName: string | null;
  claimedByViewer: boolean;
  flagged: boolean;
  placedAt: Date;
  // The last time anything happened: placed, claimed or a status step.
  lastAt: Date;
};

const latest = (...times: (Date | null | undefined)[]): Date => new Date(Math.max(...times.map((time) => time?.getTime() ?? 0)));

type PersonLite = { id: string; displayName: string; handle: string | null; slackId: string | null };
const PERSON = { select: { id: true, displayName: true, handle: true, slackId: true } } as const;

function itemLabel(lines: readonly { quantity: number; item: { name: string } }[]): string {
  const first = lines[0];
  if (!first) return "Shop order";
  const rest = lines.length - 1;
  return `${first.item.name}${first.quantity > 1 ? ` × ${first.quantity}` : ""}${rest > 0 ? ` + ${rest} more` : ""}`;
}

const lower = (value: string | null | undefined) => (value ?? "").toLowerCase();

async function shopRows(filters: DeskFilters, viewer: DeskViewer): Promise<DeskRow[]> {
  if (filters.type === "custom") return [];
  const stages = stagesForFilter(filters.stage);
  const statuses = [...new Set(stages.flatMap(statusesFor))];
  const rows = await db().shopOrder.findMany({
    where: {
      status: { in: statuses },
      ...(filters.mine ? { commitments: { some: { doneAt: null, fulfillerId: viewer.personId } } } : {}),
      ...(filters.fulfiller ? { OR: [{ commitments: { some: { fulfillerId: filters.fulfiller } } }, { shippedById: filters.fulfiller }] } : {}),
      ...(filters.flagged ? { events: { some: { status: "flagged" } } } : {}),
    },
    select: {
      id: true,
      number: true,
      status: true,
      totalOre: true,
      region: true,
      createdAt: true,
      lines: { select: { quantity: true, baseUnitOre: true, item: { select: { name: true, baseOre: true } } } },
      events: { select: { status: true, at: true } },
      commitments: { where: { doneAt: null }, take: 1, select: { committedAt: true, fulfillerId: true, fulfiller: { select: { person: { select: { displayName: true } } } } } },
      person: PERSON,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: DESK_SCAN,
  });
  const needle = filters.q.toLowerCase();
  const out: DeskRow[] = [];
  for (const row of rows) {
    const claim = row.commitments[0] ?? null;
    const stage = deskStage(row.status, claim !== null);
    if (!stage || !stages.includes(stage)) continue;
    const flagged = isFlaggedFromEvents(row.events);
    if (filters.flagged && !flagged) continue;
    const item = itemLabel(row.lines);
    if (needle) {
      const seesBuyer = canSeeBuyerDetails({ claimedById: claim?.fulfillerId ?? null }, viewer);
      const fields = [row.number, item, row.person.handle ?? "", ...(seesBuyer ? [row.person.displayName] : [])];
      if (!fields.some((field) => lower(field).includes(needle))) continue;
    }
    out.push({
      ref: deskRefFor({ kind: "shop", number: row.number }),
      kind: "shop",
      label: row.number,
      item,
      stage,
      stageLabel: DESK_STAGE_LABEL[stage],
      country: row.region,
      totalOre: row.totalOre,
      budgetCents: budgetCents(budgetOreOf(row.lines, row.totalOre)),
      claimerName: claim ? claim.fulfiller.person.displayName : null,
      claimedByViewer: claim?.fulfillerId === viewer.personId,
      flagged,
      placedAt: row.createdAt,
      lastAt: latest(row.createdAt, claim?.committedAt, ...row.events.map((event) => event.at)),
    });
  }
  return out;
}

async function customRows(filters: DeskFilters, viewer: DeskViewer): Promise<DeskRow[]> {
  // A request still being decided has its own statuses and shows under Open, All and the Custom type. An accepted one is fulfilled
  // like any order and follows the same stages. Custom Orders are never flagged.
  if (filters.type === "shop" || filters.flagged) return [];
  const stages = stagesForFilter(filters.stage);
  const rows = await db().customOrder.findMany({
    where: {
      ...(filters.mine ? { claimedById: viewer.personId } : {}),
      ...(filters.fulfiller ? { claimedById: filters.fulfiller } : {}),
    },
    select: { id: true, personId: true, itemName: true, country: true, status: true, createdAt: true, updatedAt: true, claimedById: true, orderedAt: true, shippedAt: true, deliveredAt: true, currentQuote: { select: { priceWithoutRequisitionOre: true, baseOre: true } }, acceptance: { select: { totalOre: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: DESK_SCAN,
  });
  const people = await db().person.findMany({
    where: { id: { in: [...new Set(rows.flatMap((row) => [row.personId, row.claimedById ?? row.personId]))] } },
    select: { id: true, handle: true, displayName: true },
  });
  const handles = new Map(people.map((person) => [person.id, person.handle]));
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  const needle = filters.q.toLowerCase();
  const out: DeskRow[] = [];
  for (const row of rows) {
    const stage = customStage(row);
    if (stage) {
      if (!stages.includes(stage)) continue;
    } else if (filters.mine || filters.fulfiller || (filters.stage !== "all" && !(filters.stage === "open" && customOrderOpen(row.status)))) continue;
    const item = row.itemName ?? "Request details removed";
    const short = row.id.slice(-6).toUpperCase();
    if (needle && ![row.id, `CO-${short}`, item, handles.get(row.personId) ?? ""].some((field) => lower(field).includes(needle))) continue;
    const ore = row.acceptance?.totalOre ?? row.currentQuote?.priceWithoutRequisitionOre ?? null;
    // The quote's base price is what the item costs before the builder's discount, so it sets the buy budget.
    const budgetOre = row.currentQuote ? Math.max(row.currentQuote.baseOre, ore ?? 0) : ore;
    out.push({
      ref: deskRefFor({ kind: "custom", id: row.id }),
      kind: "custom",
      label: `Custom ${short}`,
      item,
      stage,
      stageLabel: stage ? DESK_STAGE_LABEL[stage] : (CUSTOM_STATUS_LABEL[row.status] ?? "Unknown status"),
      country: row.country,
      totalOre: ore,
      budgetCents: budgetOre === null ? null : budgetCents(budgetOre),
      claimerName: row.claimedById ? (names.get(row.claimedById) ?? null) : null,
      claimedByViewer: row.claimedById === viewer.personId,
      flagged: false,
      placedAt: row.createdAt,
      lastAt: latest(row.createdAt, row.updatedAt),
    });
  }
  return out;
}

// An accepted Custom Order's stage, from its claim and dates. Null while it is still being decided.
export function customStage(row: { status: string; claimedById: string | null; orderedAt: Date | null; shippedAt: Date | null; deliveredAt: Date | null }): DeskStage | null {
  if (row.status !== "accepted") return null;
  if (row.deliveredAt) return "delivered";
  if (row.shippedAt) return "shipped";
  if (row.orderedAt) return "ordered";
  return row.claimedById ? "sourcing" : "placed";
}

const DESK_ORDER: Record<DeskSort, (a: DeskRow, b: DeskRow) => number> = {
  newest: (a, b) => b.placedAt.getTime() - a.placedAt.getTime(),
  oldest: (a, b) => a.placedAt.getTime() - b.placedAt.getTime(),
  // Longest waiting first; finished orders wait for nobody, so they come last.
  idle: (a, b) => Number(finished(a)) - Number(finished(b)) || a.lastAt.getTime() - b.lastAt.getTime(),
};
const finished = (row: DeskRow): boolean => row.stage === "delivered" || row.stage === "cancelled";

export async function listDeskRows(filters: DeskFilters, viewer: DeskViewer): Promise<{ rows: DeskRow[]; hasNext: boolean }> {
  const [shop, custom] = await Promise.all([shopRows(filters, viewer), customRows(filters, viewer)]);
  const all = [...shop, ...custom].sort((a, b) => DESK_ORDER[filters.sort](a, b) || a.ref.localeCompare(b.ref));
  const start = (filters.page - 1) * DESK_PAGE_SIZE;
  return { rows: all.slice(start, start + DESK_PAGE_SIZE), hasNext: all.length > start + DESK_PAGE_SIZE };
}

// ---- The order page ----

export type DeskEvent = { status: string; at: Date; actor: string | null };

export type DeskShopOrder = {
  id: string;
  number: string;
  status: string;
  stage: DeskStage;
  totalOre: number;
  budgetCents: number;
  paidCents: number | null;
  country: string | null;
  createdAt: Date;
  // priceSourceUrl and altSourceUrl are where the team priced the item (Item details), for buying it.
  lines: { name: string; option: string; quantity: number; unitOre: number; priceSourceUrl: string; altSourceUrl: string }[];
  // The buyer's note to the fulfiller, only for someone who may see the buyer's details.
  note: string | null;
  cancelReason: string | null;
  noParcel: boolean;
  itemCount: number;
  buyer: PersonLite;
  claim: { personId: string; name: string; since: Date } | null;
  // When it was first claimed (the Sourcing step), even after that claim has closed.
  firstClaimAt: Date | null;
  flagged: boolean;
  flagNote: string | null;
  approved: boolean;
  tracking: { number: string; carrier: string | null } | null;
  grant: boolean;
  supplier: string | null;
  events: DeskEvent[];
  canSeeBuyer: boolean;
  // Only set when canSeeBuyer and the order is still open. Never logged, never sent to the client except on this page.
  shipTo: ShipTo | null;
};

const costFrom = (after: unknown): number | null => {
  const value = after && typeof after === "object" ? (after as Record<string, unknown>).costCents : null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export async function deskShopOrder(number: string, viewer: DeskViewer): Promise<DeskShopOrder | null> {
  const row = await db().shopOrder.findUnique({
    where: { number },
    select: {
      id: true,
      number: true,
      status: true,
      totalOre: true,
      region: true,
      createdAt: true,
      trackingNumber: true,
      carrier: true,
      supplier: true,
      shipTo: true,
      note: true,
      cancelReason: true,
      lines: { select: { option: true, quantity: true, unitOre: true, baseUnitOre: true, item: { select: { name: true, baseOre: true, delivery: true, priceSourceUrl: true, altSourceUrl: true } } } },
      events: { orderBy: { at: "asc" }, select: { status: true, at: true, actorId: true } },
      commitments: { orderBy: { committedAt: "asc" }, select: { fulfillerId: true, committedAt: true, doneAt: true, fulfiller: { select: { person: { select: { displayName: true } } } } } },
      person: PERSON,
    },
  });
  if (!row) return null;
  const claim = row.commitments.find((commitment) => commitment.doneAt === null) ?? null;
  const firstClaimAt = row.commitments[0]?.committedAt ?? null;
  const stage = deskStage(row.status, claim !== null);
  if (!stage) return null;

  const actorIds = [...new Set(row.events.map((event) => event.actorId).filter((id): id is string => Boolean(id)))];
  const [actors, audits] = await Promise.all([
    db().person.findMany({ where: { id: { in: actorIds } }, select: { id: true, displayName: true } }),
    db().auditEvent.findMany({
      where: { targetType: "ShopOrder", targetId: row.id, action: { in: ["shop.order.packed", "shop.order.delivery_sent", "shop.order.flagged", "shop.order.info_updated"] } },
      orderBy: { createdAt: "asc" },
      select: { action: true, reason: true, after: true },
    }),
  ]);
  const names = new Map(actors.map((actor) => [actor.id, actor.displayName]));
  const flagged = isFlaggedFromEvents(row.events);
  let paidCents: number | null = null;
  for (const audit of audits) {
    if (audit.action === "shop.order.flagged") continue;
    const cost = costFrom(audit.after);
    if (cost !== null) paidCents = cost;
  }
  const flagNote = [...audits].reverse().find((audit) => audit.action === "shop.order.flagged")?.reason ?? null;
  const canSeeBuyer = canSeeBuyerDetails({ claimedById: claim?.fulfillerId ?? null }, viewer);
  const open = stage !== "delivered" && stage !== "cancelled";

  return {
    id: row.id,
    number: row.number,
    status: row.status,
    stage,
    totalOre: row.totalOre,
    budgetCents: budgetCents(budgetOreOf(row.lines, row.totalOre)),
    paidCents,
    country: row.region,
    createdAt: row.createdAt,
    lines: row.lines.map((line) => ({ name: line.item.name, option: line.option, quantity: line.quantity, unitOre: line.unitOre, priceSourceUrl: line.item.priceSourceUrl, altSourceUrl: line.item.altSourceUrl })),
    note: canSeeBuyer ? row.note : null,
    cancelReason: row.cancelReason,
    noParcel: row.lines.length > 0 && row.lines.every((line) => line.item.delivery === "digital"),
    itemCount: itemCountOf(row.lines),
    buyer: row.person,
    claim: claim ? { personId: claim.fulfillerId, name: claim.fulfiller.person.displayName, since: claim.committedAt } : null,
    firstClaimAt,
    flagged,
    flagNote: flagged ? flagNote : null,
    approved: overBudgetApproved(row.events),
    tracking: row.trackingNumber && row.carrier !== GRANT_CARRIER ? { number: row.trackingNumber, carrier: row.carrier } : null,
    grant: row.carrier === GRANT_CARRIER,
    supplier: row.supplier,
    events: row.events.map((event) => ({ status: event.status, at: event.at, actor: event.actorId ? (names.get(event.actorId) ?? null) : null })),
    canSeeBuyer,
    shipTo: canSeeBuyer && open ? openShipTo(row.shipTo) : null,
  };
}

// ---- The roster ----

export type RosterRow = {
  personId: string;
  name: string;
  handle: string | null;
  slackId: string | null;
  inQueue: number;
  shipped: number;
  lastActive: Date | null;
  alertsOn: boolean;
};

export async function rosterRows(): Promise<RosterRow[]> {
  const grants = await db().roleGrant.findMany({ where: { role: "fulfiller", person: { bannedAt: null } }, select: { personId: true, person: PERSON } });
  const ids = grants.map((grant) => grant.personId);
  if (ids.length === 0) return [];
  const [fulfillers, open, shipped, lastClaim, lastShip, customOpen, customShipped, lastCustom] = await Promise.all([
    db().fulfiller.findMany({ where: { personId: { in: ids } }, select: { personId: true, alertsOn: true } }),
    db().fulfillmentCommitment.groupBy({ by: ["fulfillerId"], where: { fulfillerId: { in: ids }, doneAt: null }, _count: { _all: true } }),
    db().shopOrder.groupBy({ by: ["shippedById"], where: { shippedById: { in: ids } }, _count: { _all: true } }),
    db().fulfillmentCommitment.groupBy({ by: ["fulfillerId"], where: { fulfillerId: { in: ids } }, _max: { committedAt: true } }),
    db().orderStatusEvent.groupBy({ by: ["actorId"], where: { actorId: { in: ids }, status: { in: ["packed", "shipped"] } }, _max: { at: true } }),
    // Custom Orders, counted as the fulfiller's own page lists them (fulfiller-profile.ts). A claim writes only an audit row.
    db().customOrder.groupBy({ by: ["claimedById"], where: { claimedById: { in: ids }, shippedAt: null, status: "accepted" }, _count: { _all: true } }),
    db().customOrder.groupBy({ by: ["claimedById"], where: { claimedById: { in: ids }, shippedAt: { not: null } }, _count: { _all: true } }),
    db().auditEvent.groupBy({ by: ["actorId"], where: { actorId: { in: ids }, action: { in: ["custom-order.claimed", "custom-order.ordered", "custom-order.shipped"] } }, _max: { createdAt: true } }),
  ]);
  const alerts = new Map(fulfillers.map((row) => [row.personId, row.alertsOn]));
  const openBy = new Map(open.map((row) => [row.fulfillerId, row._count._all]));
  const shippedBy = new Map(shipped.map((row) => [row.shippedById ?? "", row._count._all]));
  const claimAt = new Map(lastClaim.map((row) => [row.fulfillerId, row._max.committedAt]));
  const shipAt = new Map(lastShip.map((row) => [row.actorId ?? "", row._max.at]));
  const customOpenBy = new Map(customOpen.map((row) => [row.claimedById ?? "", row._count._all]));
  const customShippedBy = new Map(customShipped.map((row) => [row.claimedById ?? "", row._count._all]));
  const customAt = new Map(lastCustom.map((row) => [row.actorId, row._max.createdAt]));
  return grants
    .map(({ personId, person }) => {
      const times = [claimAt.get(personId), shipAt.get(personId), customAt.get(personId)].filter((value): value is Date => value instanceof Date);
      return {
        personId,
        name: person.displayName,
        handle: person.handle,
        slackId: person.slackId,
        inQueue: (openBy.get(personId) ?? 0) + (customOpenBy.get(personId) ?? 0),
        shipped: (shippedBy.get(personId) ?? 0) + (customShippedBy.get(personId) ?? 0),
        lastActive: times.length ? new Date(Math.max(...times.map((time) => time.getTime()))) : null,
        alertsOn: alerts.get(personId) ?? false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function rosterName(personId: string): Promise<string | null> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { displayName: true } });
  return person?.displayName ?? null;
}
