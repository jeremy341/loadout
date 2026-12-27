// What is waiting for a person on the staff desk: the one list behind the sidebar counts and the Overview's "Waiting for you" card.
// Each line is read only for a role that can open the page it links to (the same gates as lib/reviewer/route-matrix.ts), and a count
// that cannot be read is left out, never shown as zero.
import { cache } from "react";
import type { AdminAccess } from "./roles";

export type WaitingKey = "ships" | "spot" | "orders" | "mine" | "quotes" | "reports" | "bans" | "tickets" | "forms";

export type WaitingItem = {
  key: WaitingKey;
  href: string;
  // The rail entry the count sits on: a hub's own address, so a tab's count shows on its hub.
  navHref: string;
  count: number;
  // "3 open reports", with the age of the oldest where it is known
  text: string;
};

type Counted = number | { count: number; oldest: Date | null };

export type WaitingReaders = Record<WaitingKey, (access: AdminAccess) => Promise<Counted>>;

const queueOf = (access: AdminAccess) => (access.reviewQueues === "both" ? undefined : access.reviewQueues);

function oldestOf(ships: readonly { shipped_at?: string | null }[]): Counted {
  const times = ships.flatMap((ship) => (ship.shipped_at ? [new Date(ship.shipped_at).getTime()] : []));
  return { count: ships.length, oldest: times.length ? new Date(Math.min(...times)) : null };
}

// Orders from the fulfilment list itself (parseDeskFilters), so a count matches the page it links to.
async function orders(access: AdminAccess, params: Record<string, string>): Promise<Counted> {
  const [{ parseDeskFilters }, { listDeskRows }] = await Promise.all([import("@/lib/platform/fulfilment-desk"), import("@/lib/platform/fulfilment-desk-data")]);
  const list = await listDeskRows(parseDeskFilters({ ...params, sort: "oldest" }, access.isOwner), { personId: access.session.personId, isOwner: access.isOwner });
  return { count: list.total, oldest: list.rows[0]?.placedAt ?? null };
}

// Imported when first read, so a caller that only needs the shapes loads no data layer. Each is cache()d, so the sidebar and the
// Overview card count once per render.
const READERS: WaitingReaders = {
  ships: async (access) => oldestOf(await (await import("./db")).listShippedProjects(undefined, queueOf(access), { includeClaimed: true })),
  spot: async (access) => oldestOf(await (await import("./db")).listSecondPassProjects(access.isOwner ? undefined : access.session.slackId, queueOf(access), { includeClaimed: true, hideOwnPass: !access.isOwner })),
  orders: cache((access: AdminAccess) => orders(access, { stage: "placed" })),
  mine: cache((access: AdminAccess) => orders(access, { mine: "1" })),
  // A submitted Custom request waits for a price; only an owner can give one.
  quotes: cache(async () => (await import("@/lib/platform/db")).db().customOrder.count({ where: { status: "submitted" } })),
  reports: cache(async () => (await (await import("./sample/moderation")).pageReports("open", "1", 1)).open),
  bans: cache(async () => (await (await import("./sample/moderation")).pageBanProposals()).total),
  tickets: cache(async () => (await import("./tickets")).countOpenTickets()),
  forms: cache(async () => (await (await import("./sample/content")).listFormSubmissions()).filter((s) => s.status === "pending" && !s.interesting_at).length),
};

// `rail: false` keeps a line off the sidebar, which already counts the review queue itself (nav-counts.ts).
type Line = { key: WaitingKey; href: string; navHref: string; may: (access: AdminAccess) => boolean; one: string; many: string; rail?: false };

const fulfils = (access: AdminAccess) => access.isOwner || access.isFulfiller;

const moderates = (access: AdminAccess) => access.isOwner || access.isModerator;

const LINES: readonly Line[] = [
  { key: "ships", href: "/review", navHref: "/review", rail: false, may: (access) => access.isReviewer, one: "ship to review", many: "ships to review" },
  { key: "spot", href: "/review/spot-check", navHref: "/review", rail: false, may: (access) => access.canSecondPass, one: "spot check", many: "spot checks" },
  { key: "orders", href: "/fulfillment?stage=placed", navHref: "/fulfillment", may: fulfils, one: "order to claim", many: "orders to claim" },
  { key: "mine", href: "/fulfillment?mine=1", navHref: "/fulfillment", may: fulfils, one: "order of yours in progress", many: "orders of yours in progress" },
  { key: "quotes", href: "/fulfillment/custom", navHref: "/fulfillment", may: (access) => access.isOwner, one: "Custom Order to quote", many: "Custom Orders to quote" },
  { key: "reports", href: "/reports", navHref: "/reports", may: moderates, one: "open report", many: "open reports" },
  { key: "bans", href: "/bans?tab=proposed", navHref: "/reports", may: moderates, one: "proposed ban", many: "proposed bans" },
  { key: "tickets", href: "/tickets", navHref: "/tickets", may: (access) => access.isOwner || access.isHelper, one: "open ticket", many: "open tickets" },
  { key: "forms", href: "/forms", navHref: "/events", may: (access) => access.isOwner, one: "form submission to decide", many: "form submissions to decide" },
];

export async function waitingItems(access: AdminAccess, readers: WaitingReaders = READERS, railOnly = false): Promise<WaitingItem[]> {
  const read = await Promise.all(
    LINES.filter((line) => line.may(access) && !(railOnly && line.rail === false)).map(async (line): Promise<WaitingItem | null> => {
      try {
        const read = await readers[line.key](access);
        const { count, oldest } = typeof read === "number" ? { count: read, oldest: null } : read;
        const age = oldest ? Math.floor((Date.now() - oldest.getTime()) / 86_400_000) : 0;
        return { key: line.key, href: line.href, navHref: line.navHref, count, text: `${count} ${count === 1 ? line.one : line.many}${age > 0 ? `, oldest ${age}d` : ""}` };
      } catch (error) {
        // The name only: a database message can quote ids and row values.
        console.error(`[reviewer] ${line.key} count failed:`, error instanceof Error ? error.name : typeof error);
        return null;
      }
    }),
  );
  return read.filter((item): item is WaitingItem => item !== null);
}
