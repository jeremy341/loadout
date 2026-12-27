// Help desk health for the Tickets page, from the Ticket and TicketMessage rows. Counts and medians only, no names. The bot's Docs
// answers are not stored as messages, so only helper replies are counted. Server only. Never reads the sample tickets.
import { db } from "@/lib/platform/db";
import { median } from "@/lib/platform/program-review-stats";

export const HEALTH_DAYS = 30;
// A median of fewer tickets than this says more about one ticket than about the desk.
export const MIN_TICKETS = 3;
const HOUR_MS = 3_600_000;
const AGES = [{ label: "Under 4h", under: 4 }, { label: "4h to 1d", under: 24 }, { label: "1d to 3d", under: 72 }, { label: "Over 3d", under: Infinity }];

export type HealthTicket = { createdAt: Date; closedAt: Date | null; status: string; firstReplyAt: Date | null };

export type TicketHealth = {
  opened: number;
  replyHours: number | null;
  closeHours: number | null;
  // What became of the tickets opened in the window.
  outcome: { replied: number; closedUnanswered: number; waiting: number };
  // Open tickets with no helper reply now, whenever they were opened.
  unanswered: { label: string; count: number }[];
  // Up to three UTC hours with the most new tickets.
  busiest: { hour: number; count: number }[];
};

const span = (from: Date, to: Date) => Math.max(0, to.getTime() - from.getTime()) / HOUR_MS;
const enough = (values: number[]) => (values.length >= MIN_TICKETS ? median(values) : null);

export function summarizeHealth(recent: readonly HealthTicket[], waitingNow: readonly { createdAt: Date }[], now: Date): TicketHealth {
  const replied = recent.filter((ticket) => ticket.firstReplyAt);
  const hours = new Map<number, number>();
  for (const ticket of recent) hours.set(ticket.createdAt.getUTCHours(), (hours.get(ticket.createdAt.getUTCHours()) ?? 0) + 1);
  const unanswered = AGES.map(({ label }) => ({ label, count: 0 }));
  for (const ticket of waitingNow) unanswered[AGES.findIndex((age) => span(ticket.createdAt, now) < age.under)]!.count += 1;
  const closedUnanswered = recent.filter((ticket) => !ticket.firstReplyAt && ticket.status !== "open").length;
  return {
    opened: recent.length,
    replyHours: enough(replied.map((ticket) => span(ticket.createdAt, ticket.firstReplyAt!))),
    closeHours: enough(recent.flatMap((ticket) => (ticket.status !== "open" && ticket.closedAt ? [span(ticket.createdAt, ticket.closedAt)] : []))),
    outcome: { replied: replied.length, closedUnanswered, waiting: recent.length - replied.length - closedUnanswered },
    unanswered,
    busiest: [...hours].map(([hour, count]) => ({ hour, count })).sort((a, b) => b.count - a.count || a.hour - b.hour).slice(0, 3),
  };
}

export async function ticketHealth(now: Date = new Date()): Promise<TicketHealth> {
  const since = new Date(now.getTime() - HEALTH_DAYS * 24 * HOUR_MS);
  const [recent, waiting] = await Promise.all([
    db().ticket.findMany({
      where: { createdAt: { gte: since, lte: now } },
      select: { createdAt: true, closedAt: true, status: true, messages: { where: { authorKind: "helper" }, orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true } } },
    }),
    db().ticket.findMany({ where: { status: "open", createdAt: { lte: now }, messages: { none: { authorKind: "helper" } } }, select: { createdAt: true } }),
  ]);
  return summarizeHealth(recent.map(({ messages, ...ticket }) => ({ ...ticket, firstReplyAt: messages[0]?.createdAt ?? null })), waiting, now);
}
