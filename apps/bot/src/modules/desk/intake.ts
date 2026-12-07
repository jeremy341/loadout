// A new top-level question in the help channel (spec section 3, steps 1 to 6): reaction, placeholder, ticket (retried while the
// site is down), a helper handoff and similar ticket edited into the placeholder, then the title prompt.
// API: createQuestionIntake(deps, promptTitle) -> handleQuestion(message).
import { capText } from "../../ai/input";
import type { SlackBlock } from "../../slack/app";
import { mrkdwn, safeLink, type SafeText } from "../../slack/egress";
import type { TicketRow } from "../../types";
import { COPY, buttons, section } from "./copy";
import type { DeskDeps, Incoming } from "./flow";
import { looksNonEnglish } from "./rules";

const MINUTE = 60_000;
export const TICKET_RETRY_WINDOW_MS = 15 * MINUTE;
export const TICKET_RETRY_EVERY_MS = MINUTE;
export const TICKET_TEXT_MAX = 4000;
const SIMILAR_QUERY_MAX = 1000;

type Reply = { text: SafeText; blocks: SlackBlock[] };

// Creates the ticket, retrying every minute for 15 minutes. The placeholder changes on the first failure.
async function createTicketWithRetry(d: DeskDeps, m: Incoming, onFirstFailure: () => Promise<void>): Promise<TicketRow | null> {
  const deadline = d.now().getTime() + TICKET_RETRY_WINDOW_MS;
  let warned = false;
  for (;;) {
    try {
      const created = await d.site.createTicket({
        channelId: m.channel,
        messageTs: m.ts,
        authorSlackId: m.user,
        text: m.text.slice(0, TICKET_TEXT_MAX),
      });
      return created.ticket;
    } catch (err) {
      d.log.warn("ticket_create_failed", { error: err });
      if (d.now().getTime() >= deadline) return null;
      if (!warned) {
        warned = true;
        await onFirstFailure();
      }
      await d.sleep(TICKET_RETRY_EVERY_MS);
    }
  }
}

async function similarSafely(d: DeskDeps, text: string) {
  try {
    return await d.site.similarTicket(text);
  } catch (err) {
    d.log.warn("similar_lookup_failed", { error: err });
    return null;
  }
}

// Make site-relative ticket links absolute and accept only HTTPS destinations.
function absoluteLink(d: DeskDeps, link: string): SafeText {
  return safeLink(link.startsWith("/") ? `${d.siteBaseUrl.replace(/\/+$/, "")}${link}` : link);
}

function replyFor(d: DeskDeps, similar: { url: string } | null, ticketId: string): Reply {
  let body = COPY.helperWillAnswer;
  const similarLink = similar ? absoluteLink(d, similar.url) : null;
  if (similarLink) body = mrkdwn`${body}\n\n${COPY.similar} ${similarLink}`;
  return {
    text: body,
    blocks: [section(body), buttons([{ id: "desk_resolve", label: "Mark as resolved", value: ticketId }])],
  };
}

// Edits the placeholder in place. If it never got posted, the reply goes in the thread instead.
async function showReply(d: DeskDeps, m: Incoming, placeholderTs: string | undefined, reply: Reply): Promise<void> {
  const result = placeholderTs
    ? await d.web.update({ channel: m.channel, ts: placeholderTs, text: reply.text, blocks: reply.blocks })
    : await d.web.post({ channel: m.channel, threadTs: m.ts, text: reply.text, blocks: reply.blocks });
  if (!result.ok) d.log.warn("reply_failed", { code: result.code });
}

async function openTicket(d: DeskDeps, m: Incoming) {
  await d.web.react(m.channel, m.ts, d.emoji.open);
  const placeholder = await d.web.say({
    channel: m.channel,
    threadTs: m.ts,
    text: looksNonEnglish(m.text) ? COPY.english : COPY.looking,
  });
  const ticket = await createTicketWithRetry(d, m, async () => {
    if (placeholder) await d.web.update({ channel: m.channel, ts: placeholder.ts, text: COPY.unreachable });
  });
  return { ticket, placeholderTs: placeholder?.ts };
}

export function createQuestionIntake(d: DeskDeps, promptTitle: (ticket: TicketRow, channel: string, user: string) => Promise<void>) {
  return async function handleQuestion(m: Incoming): Promise<void> {
    const { ticket, placeholderTs } = await openTicket(d, m);
    if (!ticket) {
      d.log.error("ticket_gave_up");
      return;
    }
    d.stats.ticketsOpened++;

    const similar = await similarSafely(d, capText(m.text, SIMILAR_QUERY_MAX));
    await showReply(d, m, placeholderTs, replyFor(d, similar, ticket.id));
    await promptTitle(ticket, m.channel, m.user);
  };
}
