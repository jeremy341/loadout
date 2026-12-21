// A new top-level question in the help channel: reaction, placeholder, ticket (retried while the
// site is down), the Docs answer edited into the placeholder, then the title prompt. There is no similar-ticket link: the site's link
// pointed at a staff page that does not read it, so it was removed until a page a participant can open exists.
// API: createQuestionIntake(deps, promptTitle) -> handleQuestion(message).
import { capText } from "../../ai/input";
import type { SlackBlock } from "../../slack/app";
import { joinSafe, mrkdwn, safeLink, userText, type SafeText } from "../../slack/egress";
import { SiteError, type TicketRow } from "../../types";
import { COPY, buttons, section } from "./copy";
import type { DeskDeps, Incoming } from "./flow";
import { looksNonEnglish } from "./rules";

const MINUTE = 60_000;
export const TICKET_RETRY_WINDOW_MS = 15 * MINUTE;
export const TICKET_RETRY_EVERY_MS = MINUTE;
export const TICKET_TEXT_MAX = 4000;

type Reply = { text: SafeText; blocks: SlackBlock[] };
type Docs = { text: string; links: string[] } | null;

// A refusal that sending again cannot fix (a bad request, a missing row). A timeout (408) and a rate limit (429) may pass later.
function isPermanent(err: unknown): boolean {
  return err instanceof SiteError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
}

// Creates the ticket, retrying every minute for 15 minutes; a permanent refusal stops at once. The placeholder changes on the first
// failure that will be retried.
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
      if (isPermanent(err) || d.now().getTime() >= deadline) return null;
      if (!warned) {
        warned = true;
        await onFirstFailure();
      }
      await d.sleep(TICKET_RETRY_EVERY_MS);
    }
  }
}

async function answerSafely(d: DeskDeps, text: string, asker: { userId: string; channelId: string }) {
  try {
    const answer = await d.answer(text, { lane: "desk", userId: asker.userId, channelId: asker.channelId });
    // A notice ("That detail is not published yet.") is not an answer, so the reply says a helper will answer instead.
    return answer?.unavailable || answer?.notice ? null : answer;
  } catch (err) {
    d.log.warn("docs_answer_failed", { error: err });
    return null;
  }
}

// Doc citations arrive as site paths ("/docs/ore"); they get the site base URL and only https links are shown.
function absoluteLink(d: DeskDeps, link: string): SafeText {
  return safeLink(link.startsWith("/") ? `${d.siteBaseUrl.replace(/\/+$/, "")}${link}` : link);
}

function docsBody(d: DeskDeps, docs: Docs): SafeText {
  if (!docs) return COPY.helperWillAnswer;
  const body = userText(docs.text);
  const links = docs.links.slice(0, 3).map((l) => absoluteLink(d, l)).filter((l) => l !== "");
  return links.length > 0 ? mrkdwn`${body}\n\n${COPY.readMore} ${joinSafe(links, " ")}` : body;
}

function replyFor(d: DeskDeps, docs: Docs, ticketId: string): Reply {
  const body = docsBody(d, docs);
  return {
    text: body,
    blocks: [section(body), buttons([{ id: "desk_resolve", label: "Mark as resolved", value: ticketId }])],
  };
}

// Edits the placeholder in place. If it never got posted, the reply goes in the thread instead.
// If the edit fails, the reply is posted in the thread so the answer and the Resolve button are not lost. Should the edit have landed
// after all, the thread shows the reply twice, which is less harmful than none.
async function showReply(d: DeskDeps, m: Incoming, placeholderTs: string | undefined, reply: Reply): Promise<void> {
  if (placeholderTs) {
    const edited = await d.web.update({ channel: m.channel, ts: placeholderTs, text: reply.text, blocks: reply.blocks });
    if (edited.ok) return;
    d.log.warn("reply_edit_failed", { code: edited.code });
  }
  const result = await d.web.post({ channel: m.channel, threadTs: m.ts, text: reply.text, blocks: reply.blocks });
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
  if (!ticket) await gaveUp(d, m, placeholder?.ts);
  return { ticket, placeholderTs: placeholder?.ts };
}

// No ticket was opened: the placeholder stops promising another try, and the "open" reaction comes off the question.
async function gaveUp(d: DeskDeps, m: Incoming, placeholderTs: string | undefined): Promise<void> {
  d.log.error("ticket_gave_up");
  const edited = placeholderTs ? await d.web.update({ channel: m.channel, ts: placeholderTs, text: COPY.notOpened }) : null;
  if (!edited?.ok) await d.web.say({ channel: m.channel, threadTs: m.ts, text: COPY.notOpened });
  const removed = await d.web.unreact(m.channel, m.ts, d.emoji.open);
  if (!removed.ok) d.log.info("open_reaction_not_removed", { code: removed.code });
}

export function createQuestionIntake(d: DeskDeps, promptTitle: (ticket: TicketRow, channel: string, user: string) => Promise<void>) {
  return async function handleQuestion(m: Incoming): Promise<void> {
    const { ticket, placeholderTs } = await openTicket(d, m);
    if (!ticket) return;
    d.stats.ticketsOpened++;

    // Slack allows 40,000 characters. The answerer caps the text to what the ticket keeps.
    const docs = await answerSafely(d, capText(m.text, TICKET_TEXT_MAX), { userId: m.user, channelId: m.channel });
    if (docs) d.stats.answeredFromDocs++;
    await showReply(d, m, placeholderTs, replyFor(d, docs, ticket.id));
    await promptTitle(ticket, m.channel, m.user);
  };
}
