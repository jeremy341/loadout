// What happens to a ticket after it exists: helper macros, the Resolve and Reopen buttons and auto-close.
// API: createTicketLifecycle(deps) -> { runMacro, resolveByButton, reopenByButton, runAutoClose }.
import { mrkdwn, safeLink } from "../../slack/egress";
import type { TicketRow } from "../../types";
import { COPY } from "./copy";
import type { DeskDeps } from "./flow";
import { postResolved, swapTicketReaction } from "./resolve-slack";
import { shouldAutoClose, type Macro } from "./rules";

export const FAQ_PATH = "/docs/faq";

type ButtonClick = { ticketId: string; actor: string; channel: string | undefined };
type ButtonChange = { from: TicketRow["status"]; apply: (d: DeskDeps, t: TicketRow, actor: string) => Promise<void> };

// Moves the reaction on the question between the open and resolved emoji.
function swapReaction(d: DeskDeps, t: TicketRow, to: "open" | "resolved"): Promise<void> {
  return swapTicketReaction(d, t.channelId, t.messageTs, to);
}

async function resolveTicket(d: DeskDeps, t: TicketRow, actor: string): Promise<void> {
  await d.site.updateTicket(t.id, { status: "closed", closedBy: actor });
  await swapReaction(d, t, "resolved");
  await postResolved(d.web, t, COPY.resolved);
}

async function reopenTicket(d: DeskDeps, t: TicketRow, actor: string): Promise<void> {
  await d.site.updateTicket(t.id, { status: "open", closedBy: null, actorSlackId: actor });
  await swapReaction(d, t, "open");
}

async function postFaq(d: DeskDeps, t: TicketRow): Promise<void> {
  const link = safeLink(`${d.siteBaseUrl.replace(/\/+$/, "")}${FAQ_PATH}`);
  await d.web.post({ channel: t.channelId, threadTs: t.messageTs, text: mrkdwn`${COPY.faq} ${link}` });
}

async function runMacro(d: DeskDeps, ticket: TicketRow, macro: Macro, actor: string): Promise<void> {
  if (macro === "reopen") {
    if (ticket.status === "closed") await reopenTicket(d, ticket, actor);
    return;
  }
  // The FAQ macro posts the link first and then resolves like ?resolve.
  if (macro !== "resolve") await postFaq(d, ticket);
  if (ticket.status === "open") await resolveTicket(d, ticket, actor);
}

// The author or a helper may press the button, and only on a ticket in the state the button changes.
async function changeByButton(d: DeskDeps, click: ButtonClick, change: ButtonChange): Promise<void> {
  const t = await d.site.getTicket(click.ticketId);
  if (!t || t.status !== change.from) return;
  const allowed = click.actor === t.authorSlackId || (await d.isHelper(click.actor));
  if (!allowed) {
    await d.web.ephemeral({ channel: click.channel ?? t.channelId, user: click.actor, text: COPY.resolveDenied });
    return;
  }
  await change.apply(d, t, click.actor);
}

async function listOpenSafely(d: DeskDeps): Promise<TicketRow[]> {
  try {
    return await d.site.listOpenTickets();
  } catch (err) {
    d.log.warn("auto_close_list_failed", { error: err });
    return [];
  }
}

// True when the quiet ticket was closed. A note Slack refused leaves it open, so the next run tries again.
async function closeQuietTicket(d: DeskDeps, t: TicketRow): Promise<boolean> {
  try {
    const posted = await d.web.post({ channel: t.channelId, threadTs: t.messageTs, text: COPY.autoClose });
    if (!posted.ok) return false;
    await d.site.updateTicket(t.id, { status: "closed", closedBy: d.botUserId, actorSlackId: d.botUserId });
    await swapReaction(d, t, "resolved");
    d.stats.autoClosed++;
    return true;
  } catch (err) {
    d.log.warn("auto_close_failed", { error: err });
    return false;
  }
}

// Spec section 3: one note per quiet ticket, closed through the site, reaction flipped. Returns how many closed.
async function runAutoClose(d: DeskDeps): Promise<number> {
  let closed = 0;
  for (const t of await listOpenSafely(d)) {
    if (shouldAutoClose(t, d.now()) && (await closeQuietTicket(d, t))) closed++;
  }
  return closed;
}

export function createTicketLifecycle(d: DeskDeps) {
  return {
    runMacro: (ticket: TicketRow, macro: Macro, actor: string) => runMacro(d, ticket, macro, actor),
    resolveByButton: (ticketId: string, actor: string, channel: string | undefined) =>
      changeByButton(d, { ticketId, actor, channel }, { from: "open", apply: resolveTicket }),
    reopenByButton: (ticketId: string, actor: string, channel: string | undefined) =>
      changeByButton(d, { ticketId, actor, channel }, { from: "closed", apply: reopenTicket }),
    runAutoClose: () => runAutoClose(d),
  };
}
