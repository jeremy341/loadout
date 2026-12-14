// Sample data for the operations pages of the reviewer site (tickets, budget, operation entries), as Pixl-shaped rows.
// Built from LOADOUT's own sample data (lib/reviewer/fulfilment.ts, lib/platform/shop.ts, lib/reviewer/budget.ts and the review
// fixtures), so the handles, order numbers and prices match the rest of the site. Prices are in Ore. Everything is invented: no real name, email, address or repository. `slack_id` holds a handle.
// Only types are imported from ./ops, so nothing here runs the db adapter.
import { HELPERS, TICKETS } from "@/lib/reviewer/fulfilment";
import type { PixlTicket, PixlThreadMessage, OperationEntrySeed } from "./ops";
import { PROJECTS, slackIdFor } from "./index";

const HOUR = 3_600_000;
export const NOW = Date.now();
export const isoAgo = (hoursAgo: number): string => new Date(NOW - hoursAgo * HOUR).toISOString();

// ---- Tickets (support requests) ----

// A message timestamp, the key the tickets API uses: ten digits of seconds, a dot, six digits.
const tsFor = (hoursAgo: number, index: number): string => `${Math.floor((NOW - hoursAgo * HOUR) / 1000)}.${String(100000 + index).padStart(6, "0")}`;

export function seedTickets(): { tickets: PixlTicket[]; threads: Map<string, PixlThreadMessage[]> } {
  const tickets: PixlTicket[] = [];
  const threads = new Map<string, PixlThreadMessage[]>();
  TICKETS.forEach((ticket, index) => {
    const opened = ticket.thread[0]?.hoursAgo ?? 24;
    const msgTs = tsFor(opened, index);
    const closed = ticket.status === "resolved";
    tickets.push({
      msg_ts: msgTs,
      description: ticket.thread[0]?.text ? `${ticket.subject}\n${ticket.thread[0].text}` : ticket.subject,
      title: ticket.subject,
      status: closed ? "closed" : "open",
      opened_by_slack_id: slackIdFor(ticket.builder),
      claimed_by_slack_id: ticket.thread.find((message) => message.from === "staff")?.who ?? null,
      closed_by_slack_id: closed ? (ticket.resolvedBy ?? null) : null,
      closed_at: closed && ticket.resolvedHoursAgo !== undefined ? isoAgo(ticket.resolvedHoursAgo) : null,
      permalink: null,
      ticket_number: 300 + index,
    });
    threads.set(
      msgTs,
      ticket.thread.map((message, position) => ({
        ts: tsFor(message.hoursAgo, index * 10 + position + 1),
        text: message.text,
        name: message.who,
        avatar: null,
        isFirst: position === 0,
        isBot: false,
      })),
    );
  });
  return { tickets, threads };
}

export const SAMPLE_HELPER_IDS: readonly string[] = HELPERS.map((helper) => helper.id);

// ---- Operation entries (a sample campaign over real sample projects) ----

const ENTRY_CYCLE = ["entered", "shipped", "eligible", "needs_changes", "approved", "approved", "ineligible", "shipped"] as const;

export function seedOperationEntries(): OperationEntrySeed[] {
  const projects = PROJECTS.slice(0, 15);
  return projects.map((project, index) => {
    const status = ENTRY_CYCLE[index % ENTRY_CYCLE.length];
    const shipped = status !== "entered";
    const eligibleHours = 4 + ((index * 7) % 23);
    const approved = status === "approved" ? eligibleHours : 0;
    return {
      id: 100 + index,
      projectId: project.id,
      projectName: project.name,
      ownerName: project.user_id.replace(/^u-/, ""),
      status,
      joinedAt: isoAgo(24 * (20 - index) + 5),
      firstQualifiedShipAt: shipped ? isoAgo(24 * (14 - index) + 2) : null,
      eligibleHours,
      approvedHours: approved,
      paidHours: status === "approved" ? approved : 0,
      upliftPx: status === "approved" ? Math.round(approved * 10) : 0,
      evidenceIncomplete: index % 6 === 3,
      trialHoldSkipped: false,
    };
  });
}
