// The Slack side of resolving a help ticket. The desk's Resolve button and the site's resolve (outbox item "ticket-resolved:<id>")
// both use it: it moves the reaction on the question and posts the resolved note with the Reopen control. It never changes the ticket
// record; the caller does that (the desk through the site, the site itself for its own resolve).
// API: swapTicketReaction(slack, channel, ts, to), postResolved(web, ticket, text), EmojiNames, ResolveSlack.
import type { Result, SlackWeb } from "../../slack/app";
import type { SafeText } from "../../slack/egress";
import type { TicketRow } from "../../types";
import { buttons, section } from "./copy";

export type EmojiNames = { open: string; resolved: string };
export type ResolveSlack = { web: SlackWeb; emoji: EmojiNames };

// Moves the reaction on the question between the open and the resolved emoji.
export async function swapTicketReaction(slack: ResolveSlack, channel: string, ts: string, to: "open" | "resolved"): Promise<void> {
  const remove = to === "open" ? slack.emoji.resolved : slack.emoji.open;
  const add = to === "open" ? slack.emoji.open : slack.emoji.resolved;
  await slack.web.unreact(channel, ts, remove);
  await slack.web.react(channel, ts, add);
}

// The resolved note in the ticket's thread, with the Reopen control for that ticket.
export function postResolved(web: SlackWeb, ticket: TicketRow, text: SafeText): Promise<Result<{ ts: string }>> {
  return web.post({
    channel: ticket.channelId,
    threadTs: ticket.messageTs,
    text,
    blocks: [section(text), buttons([{ id: "desk_reopen", label: "Reopen", value: ticket.id }])],
  });
}
