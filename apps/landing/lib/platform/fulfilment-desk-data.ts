// The fulfilment desk's reads. Server only (uses the database). Rules are in fulfilment-desk.ts; transitions in orders-data.ts and
// fulfilment-data.ts. Brief: .ulpi/design/fulfilment-desk.md.
//   listDeskRows(filters, viewer)   -> Paged<DeskRow>   shop orders and Custom Orders in one list, sorted as the filters say
//   deskShopOrder(number, viewer)   -> DeskShopOrder | null the order page; the address is opened only for the claimer or an owner
//   rosterRows()                    -> RosterRow[]         people holding the fulfiller role, with what each has in hand and shipped
//
// Caller checks: the pages are guarded (requirePage("fulfiller") or "owner"); the viewer passed in comes from that session.
// Volume: the filters, the order and the page are worked out in the database, so no order is out of reach; only the rows of one page
// are read in full.
import { Prisma } from "@/lib/generated/prisma/client";
import { pageSlot, type Paged } from "@/reviewer-dash/lib/paging";
import { db } from "./db";
import {
  budgetCents,
  budgetOreOf,
  approvedSpendCents,
  CUSTOM_STATUS_LABEL,
  DESK_PAGE_SIZE,
  DESK_STAGE_LABEL,
  type DeskSort,
  deskRefFor,
  deskStage,
  statusesFor,
  type DeskFilters,
  type DeskStage,
  DESK_STAGES,
  OPEN_STAGES,
} from "./fulfilment-desk";
import { openShipTo, type ShipTo } from "./ship-to";
import { GRANT_CARRIER, isFlaggedFromEvents, itemCountOf, UNFULFILLED_STATUS } from "./shop-rules";
import { canSeeBuyerDetails } from "../reviewer/access";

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
  claimerId: string | null;
  claimedByViewer: boolean;
  // Who sent a shipped or delivered shop order: its claim closed when it left.
  handledByName?: string | null;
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

// ---- The list's query ----
// One row per order that passes the filters: what it is, its id and what the sorts read. Stages follow deskStage and customStage.

const list = (values: readonly string[]) => Prisma.join([...values]);
// Whether `column` contains the typed words, ignoring case (no wildcards).
const has = (column: Prisma.Sql, needle: string) => Prisma.sql`position(lower(${needle}) in lower(${column})) > 0`;

function shopKeys(filters: DeskFilters, viewer: DeskViewer): Prisma.Sql | null {
  if (filters.type === "custom") return null;
  const claimedBy = (personId: string, open: boolean) =>
    Prisma.sql`EXISTS (SELECT 1 FROM "FulfillmentCommitment" f WHERE f."orderId" = o."id" AND f."fulfillerId" = ${personId}${open ? Prisma.sql` AND f."doneAt" IS NULL` : Prisma.empty})`;
  const { stages } = filters;
  // The stored statuses narrow the scan; the derived stage tells Placed from Sourcing.
  const where = [Prisma.sql`o."status" IN (${list(stages.flatMap(statusesFor))})`, Prisma.sql`s."stage" IN (${list(stages)})`];
  if (filters.mine) where.push(claimedBy(viewer.personId, true));
  if (filters.fulfiller) where.push(Prisma.sql`(${claimedBy(filters.fulfiller, false)} OR o."shippedById" = ${filters.fulfiller})`);
  // The newest flag event decides (isFlaggedFromEvents).
  if (filters.flagged) {
    where.push(Prisma.sql`(SELECT e."status" FROM "OrderStatusEvent" e WHERE e."orderId" = o."id" AND e."status" IN ('flagged', 'flag_cleared') ORDER BY e."at" DESC LIMIT 1) = 'flagged'`);
  }
  if (filters.q) {
    // The buyer's name is searched only for someone who may see it (canSeeBuyerDetails).
    const seesBuyer = viewer.isOwner ? Prisma.sql`TRUE` : Prisma.sql`c."fulfillerId" = ${viewer.personId}`;
    where.push(Prisma.sql`(${has(Prisma.sql`o."number"`, filters.q)}
      OR ${has(Prisma.sql`COALESCE(p."handle", '')`, filters.q)}
      OR (${seesBuyer} AND ${has(Prisma.sql`p."displayName"`, filters.q)})
      OR EXISTS (SELECT 1 FROM "ShopOrderLine" l JOIN "ShopItem" i ON i."id" = l."itemId" WHERE l."orderId" = o."id" AND ${has(Prisma.sql`i."name"`, filters.q)}))`);
  }
  return Prisma.sql`
    SELECT 'shop' AS "kind", o."id", lower(o."number") AS "ref", o."createdAt" AS "placedAt",
      GREATEST(o."createdAt", c."committedAt", (SELECT max(e."at") FROM "OrderStatusEvent" e WHERE e."orderId" = o."id")) AS "lastAt",
      s."stage" IN ('delivered', 'cancelled') AS "finished"
    FROM "ShopOrder" o
    JOIN "Person" p ON p."id" = o."personId"
    LEFT JOIN LATERAL (SELECT f."fulfillerId", f."committedAt" FROM "FulfillmentCommitment" f WHERE f."orderId" = o."id" AND f."doneAt" IS NULL LIMIT 1) c ON TRUE
    CROSS JOIN LATERAL (SELECT CASE o."status"
      WHEN 'placed' THEN CASE WHEN c."fulfillerId" IS NULL THEN 'placed' ELSE 'sourcing' END
      WHEN 'packed' THEN 'ordered'
      ELSE o."status" END AS "stage") s
    WHERE ${Prisma.join(where, " AND ")}`;
}

function customKeys(filters: DeskFilters, viewer: DeskViewer): Prisma.Sql | null {
  // A request still being decided has its own statuses and shows when every stage, or every open one, is ticked. An accepted one is fulfilled
  // like any order and follows the same stages. Custom Orders are never flagged.
  if (filters.type === "shop" || filters.flagged) return null;
  const all = filters.stages.length === DESK_STAGES.length;
  const open = OPEN_STAGES.every((stage) => filters.stages.includes(stage));
  const undecided =
    filters.mine || filters.fulfiller || !open
      ? Prisma.sql`FALSE`
      : all
        ? Prisma.sql`TRUE`
        : Prisma.sql`o."status" IN ('submitted', 'changes_requested', 'quoted')`;
  const where = [Prisma.sql`(s."stage" IN (${list(filters.stages)}) OR (s."stage" IS NULL AND ${undecided}))`];
  if (filters.mine) where.push(Prisma.sql`o."claimedById" = ${viewer.personId}`);
  if (filters.fulfiller) where.push(Prisma.sql`o."claimedById" = ${filters.fulfiller}`);
  if (filters.q) {
    // The desk and the buyer's notices name a Custom Order by the last six of its id, as CO-XXXXXX.
    where.push(Prisma.sql`(${has(Prisma.sql`o."id"`, filters.q)}
      OR ${has(Prisma.sql`'CO-' || right(o."id", 6)`, filters.q)}
      OR ${has(Prisma.sql`COALESCE(o."itemName", 'Request details removed')`, filters.q)}
      OR EXISTS (SELECT 1 FROM "Person" p WHERE p."id" = o."personId" AND ${has(Prisma.sql`COALESCE(p."handle", '')`, filters.q)}))`);
  }
  return Prisma.sql`
    SELECT 'custom' AS "kind", o."id", 'co-' || o."id" AS "ref", o."createdAt" AS "placedAt",
      GREATEST(o."createdAt", o."updatedAt") AS "lastAt",
      COALESCE(s."stage" IN ('delivered', 'cancelled'), FALSE) AS "finished"
    FROM "CustomOrder" o
    CROSS JOIN LATERAL (SELECT CASE
      WHEN o."status" = 'cancelled' THEN 'cancelled'
      WHEN o."status" <> 'accepted' THEN NULL
      WHEN o."deliveredAt" IS NOT NULL THEN 'delivered'
      WHEN o."shippedAt" IS NOT NULL THEN 'shipped'
      WHEN o."orderedAt" IS NOT NULL THEN 'ordered'
      WHEN o."claimedById" IS NOT NULL THEN 'sourcing'
      ELSE 'placed' END AS "stage") s
    WHERE ${Prisma.join(where, " AND ")}`;
}

const DESK_ORDER: Record<DeskSort, Prisma.Sql> = {
  newest: Prisma.sql`"placedAt" DESC`,
  oldest: Prisma.sql`"placedAt" ASC`,
  // Longest waiting first; finished orders wait for nobody, so they come last.
  idle: Prisma.sql`"finished" ASC, "lastAt" ASC`,
};

type Key = { kind: "shop" | "custom"; id: string };

async function namesOf(ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people = wanted.length ? await db().person.findMany({ where: { id: { in: wanted } }, select: { id: true, displayName: true } }) : [];
  return new Map(people.map((person) => [person.id, person.displayName]));
}

async function shopRows(ids: string[], viewer: DeskViewer): Promise<Map<string, DeskRow>> {
  const out = new Map<string, DeskRow>();
  if (ids.length === 0) return out;
  const rows = await db().shopOrder.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      number: true,
      status: true,
      totalOre: true,
      region: true,
      createdAt: true,
      shippedById: true,
      lines: { select: { quantity: true, baseUnitOre: true, item: { select: { name: true, baseOre: true } } } },
      events: { select: { status: true, at: true } },
      commitments: { where: { doneAt: null }, take: 1, select: { committedAt: true, fulfillerId: true, fulfiller: { select: { person: { select: { displayName: true } } } } } },
    },
  });
  const senders = await namesOf(rows.map((row) => row.shippedById));
  for (const row of rows) {
    const claim = row.commitments[0] ?? null;
    const stage = deskStage(row.status, claim !== null);
    if (!stage) continue;
    out.set(row.id, {
      ref: deskRefFor({ kind: "shop", number: row.number }),
      kind: "shop",
      label: row.number,
      item: itemLabel(row.lines),
      stage,
      stageLabel: DESK_STAGE_LABEL[stage],
      country: row.region,
      totalOre: row.totalOre,
      budgetCents: budgetCents(budgetOreOf(row.lines, row.totalOre)),
      claimerName: claim ? claim.fulfiller.person.displayName : null,
      claimerId: claim?.fulfillerId ?? null,
      claimedByViewer: claim?.fulfillerId === viewer.personId,
      handledByName: row.shippedById ? (senders.get(row.shippedById) ?? null) : null,
      flagged: isFlaggedFromEvents(row.events),
      placedAt: row.createdAt,
      lastAt: latest(row.createdAt, claim?.committedAt, ...row.events.map((event) => event.at)),
    });
  }
  return out;
}

async function customRows(ids: string[], viewer: DeskViewer): Promise<Map<string, DeskRow>> {
  const out = new Map<string, DeskRow>();
  if (ids.length === 0) return out;
  const rows = await db().customOrder.findMany({
    where: { id: { in: ids } },
    select: { id: true, itemName: true, country: true, status: true, createdAt: true, updatedAt: true, claimedById: true, orderedAt: true, shippedAt: true, deliveredAt: true, currentQuote: { select: { priceWithoutRequisitionOre: true, baseOre: true } }, acceptance: { select: { totalOre: true } } },
  });
  const people = await db().person.findMany({
    where: { id: { in: rows.flatMap((row) => (row.claimedById ? [row.claimedById] : [])) } },
    select: { id: true, displayName: true },
  });
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  for (const row of rows) {
    const stage = customStage(row);
    const ore = row.acceptance?.totalOre ?? row.currentQuote?.priceWithoutRequisitionOre ?? null;
    // The quote's base price is what the item costs before the builder's discount, so it sets the buy budget.
    const budgetOre = row.currentQuote ? Math.max(row.currentQuote.baseOre, ore ?? 0) : ore;
    out.set(row.id, {
      ref: deskRefFor({ kind: "custom", id: row.id }),
      kind: "custom",
      label: `Custom ${row.id.slice(-6).toUpperCase()}`,
      item: row.itemName ?? "Request details removed",
      stage,
      stageLabel: stage ? DESK_STAGE_LABEL[stage] : (CUSTOM_STATUS_LABEL[row.status] ?? "Unknown status"),
      country: row.country,
      totalOre: ore,
      budgetCents: budgetOre === null ? null : budgetCents(budgetOre),
      claimerName: row.claimedById ? (names.get(row.claimedById) ?? null) : null,
      claimerId: row.claimedById ?? null,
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
  if (row.status === "cancelled") return "cancelled";
  if (row.status !== "accepted") return null;
  if (row.deliveredAt) return "delivered";
  if (row.shippedAt) return "shipped";
  if (row.orderedAt) return "ordered";
  return row.claimedById ? "sourcing" : "placed";
}

export async function listDeskRows(filters: DeskFilters, viewer: DeskViewer): Promise<Paged<DeskRow>> {
  const parts = [shopKeys(filters, viewer), customKeys(filters, viewer)].filter((part): part is Prisma.Sql => part !== null);
  if (parts.length === 0) return { ...pageSlot(1, 0, DESK_PAGE_SIZE), rows: [] };
  const keys = Prisma.join(parts, " UNION ALL ");
  const [count] = await db().$queryRaw<{ total: number }[]>`SELECT count(*)::int AS "total" FROM (${keys}) k`;
  const slot = pageSlot(filters.page, count?.total ?? 0, DESK_PAGE_SIZE);
  const found = await db().$queryRaw<Key[]>`SELECT "kind", "id" FROM (${keys}) k ORDER BY ${DESK_ORDER[filters.sort]}, "ref" COLLATE "C" LIMIT ${slot.per} OFFSET ${slot.skip}`;
  const idsOf = (kind: Key["kind"]) => found.filter((key) => key.kind === kind).map((key) => key.id);
  const [shop, custom] = await Promise.all([shopRows(idsOf("shop"), viewer), customRows(idsOf("custom"), viewer)]);
  return { ...slot, rows: found.flatMap((key) => (key.kind === "shop" ? shop : custom).get(key.id) ?? []) };
}

// ---- The order page ----

export type DeskEvent = { status: string; at: Date; actor: string | null; approvedCents: number | null };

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
  // The most that may be spent over the budget, when an owner or lead approved it.
  approvedCents: number | null;
  // Who sent it, once the claim has closed.
  handledByName: string | null;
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
      shippedById: true,
      shipTo: true,
      note: true,
      cancelReason: true,
      lines: { select: { option: true, quantity: true, unitOre: true, baseUnitOre: true, item: { select: { name: true, baseOre: true, delivery: true, priceSourceUrl: true, altSourceUrl: true } } } },
      events: { orderBy: { at: "asc" }, select: { status: true, at: true, actorId: true, approvedCents: true } },
      commitments: { orderBy: { committedAt: "asc" }, select: { fulfillerId: true, committedAt: true, doneAt: true, fulfiller: { select: { person: { select: { displayName: true } } } } } },
      person: PERSON,
    },
  });
  if (!row) return null;
  const claim = row.commitments.find((commitment) => commitment.doneAt === null) ?? null;
  const firstClaimAt = row.commitments[0]?.committedAt ?? null;
  const stage = deskStage(row.status, claim !== null);
  if (!stage) return null;

  const actorIds = [...new Set([...row.events.map((event) => event.actorId), row.shippedById].filter((id): id is string => Boolean(id)))];
  const [actors, audits] = await Promise.all([
    db().person.findMany({ where: { id: { in: actorIds } }, select: { id: true, displayName: true } }),
    db().auditEvent.findMany({
      where: { targetType: "ShopOrder", targetId: row.id, action: { in: ["shop.order.packed", "shop.order.delivery_sent", "shop.order.flagged", "shop.order.info_updated"] } },
      orderBy: { createdAt: "asc" },
      select: { action: true, reason: true, after: true, createdAt: true },
    }),
  ]);
  const names = new Map(actors.map((actor) => [actor.id, actor.displayName]));
  const flagged = isFlaggedFromEvents(row.events);
  let paidCents: number | null = null;
  // A cost recorded before a shipment was undone belongs to that attempt, not to this one.
  const undoneAt = Math.max(-Infinity, ...row.events.filter((event) => event.status === UNFULFILLED_STATUS).map((event) => event.at.getTime()));
  for (const audit of audits) {
    if (audit.action === "shop.order.flagged" || audit.createdAt.getTime() <= undoneAt) continue;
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
    approvedCents: approvedSpendCents(row.events),
    handledByName: row.shippedById ? (names.get(row.shippedById) ?? null) : null,
    tracking: row.trackingNumber && row.carrier !== GRANT_CARRIER ? { number: row.trackingNumber, carrier: row.carrier } : null,
    grant: row.carrier === GRANT_CARRIER,
    supplier: row.supplier,
    events: row.events.map((event) => ({ status: event.status, at: event.at, actor: event.actorId ? (names.get(event.actorId) ?? null) : null, approvedCents: event.approvedCents })),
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
