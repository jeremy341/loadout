// What is waiting for a person on the staff desk: the one list behind the sidebar counts and the Overview's "Waiting for you" card.
// Each line is read only for a role that can open the page it links to (the same gates as lib/reviewer/route-matrix.ts), and a count
// that cannot be read is left out, never shown as zero.
import { cache } from "react";
import type { AdminAccess } from "./roles";

export type WaitingKey = "quotes" | "reports" | "bans" | "tickets" | "forms";

export type WaitingItem = {
  key: WaitingKey;
  href: string;
  // The rail entry the count sits on: a hub's own address, so a tab's count shows on its hub.
  navHref: string;
  count: number;
  // "3 open reports"
  text: string;
};

export type WaitingReaders = Record<WaitingKey, () => Promise<number>>;

// Imported when first read, so a caller that only needs the shapes loads no data layer. Each is cache()d, so the sidebar and the
// Overview card count once per render.
const READERS: WaitingReaders = {
  // A submitted Custom request waits for a price; only an owner can give one.
  quotes: cache(async () => (await import("@/lib/platform/db")).db().customOrder.count({ where: { status: "submitted" } })),
  reports: cache(async () => (await (await import("./sample/moderation")).pageReports("open", "1", 1)).open),
  bans: cache(async () => (await (await import("./sample/moderation")).pageBanProposals()).total),
  tickets: cache(async () => (await import("./tickets")).countOpenTickets()),
  forms: cache(async () => (await (await import("./sample/content")).listFormSubmissions()).filter((s) => s.status === "pending" && !s.interesting_at).length),
};

type Line = { key: WaitingKey; href: string; navHref: string; may: (access: AdminAccess) => boolean; one: string; many: string };

const moderates = (access: AdminAccess) => access.isOwner || access.isModerator;

const LINES: readonly Line[] = [
  { key: "quotes", href: "/fulfillment/custom", navHref: "/fulfillment", may: (access) => access.isOwner, one: "Custom Order to quote", many: "Custom Orders to quote" },
  { key: "reports", href: "/reports", navHref: "/reports", may: moderates, one: "open report", many: "open reports" },
  { key: "bans", href: "/bans?tab=proposed", navHref: "/reports", may: moderates, one: "proposed ban", many: "proposed bans" },
  { key: "tickets", href: "/tickets", navHref: "/tickets", may: (access) => access.isOwner || access.isHelper, one: "open ticket", many: "open tickets" },
  { key: "forms", href: "/forms", navHref: "/events", may: (access) => access.isOwner, one: "form submission to decide", many: "form submissions to decide" },
];

export async function waitingItems(access: AdminAccess, readers: WaitingReaders = READERS): Promise<WaitingItem[]> {
  const read = await Promise.all(
    LINES.filter((line) => line.may(access)).map(async (line): Promise<WaitingItem | null> => {
      try {
        const count = await readers[line.key]();
        return { key: line.key, href: line.href, navHref: line.navHref, count, text: `${count} ${count === 1 ? line.one : line.many}` };
      } catch (error) {
        // The name only: a database message can quote ids and row values.
        console.error(`[reviewer] ${line.key} count failed:`, error instanceof Error ? error.name : typeof error);
        return null;
      }
    }),
  );
  return read.filter((item): item is WaitingItem => item !== null);
}
