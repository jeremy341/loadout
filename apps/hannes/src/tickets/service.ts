import type { WebClient } from "@slack/web-api";
import { db, dbEnabled, tsStr } from "../db/client.js";
import { runtime } from "../runtime.js";
import { app } from "../slack/app.js";
import { isSlackAdmin } from "../env.js";
import { isHelper } from "../slack/access.js";
import { audit } from "../audit.js";
import { aiEnabled, aiCall } from "../ai/client.js";
import { take } from "../ai/rateLimit.js";
import { MAX_TOKENS } from "../ai/persona.js";
import { sanitizeAIOutput } from "../ai/outputFilter.js";
import { answerQuestion } from "../docs/answer.js";
import { indexReady } from "../docs/store.js";
import { clip, NO_ANSWER } from "../docs/text.js";
import { normalizeTicket } from "./repo.js";
import { creatingTickets, pendingTickets, processedHelpMsgs, rememberIn, titlePrompts, DEDUPE_TTL_MS } from "./state.js";
import type { PendingTicketEvent, TicketRow } from "./types.js";
import { TICKET_AUTOCLOSE_MS, TITLE_PROMPT_TIMEOUT_MS, BRAND } from "../config.js";
import { PROGRAM } from "../config.js";

// The help desk state machine (SPEC §1.5, §2.3). Ported from Pixl's ticket service.
//
// TWO STATES ONLY: open ⇄ closed. There is no "in progress" and no assignment, because
// nothing in the source ever read a claim column — a status the code never acts on is a
// status that lies in the UI.
//
// EVERY TRANSITION IS A CONDITIONAL UPDATE. `update(...).eq("status", <current>)` puts
// the precondition in the WHERE clause instead of a prior SELECT, so two helpers pressing
// the same button at the same moment cannot both pass a check-then-act race and both post
// the closing side effects. The loser re-selects and reports `already_closed` /
// `already_open` / `not_found`. This is the single most important property of the port.

const TABLE = "hannes_tickets";

/** The LOADOUT FAQ page, not a landing-page anchor (SPEC §1.5 change). */
export const FAQ_URL = `${PROGRAM.docs}/faq`;

/** Where a ticket reply goes. Config, never a hardcoded channel ID. */
function helpChannel(): string | null {
  return runtime.helpChannel;
}

/**
 * Answer a new help-channel question from the docs before a human is needed.
 *
 * Hannes is the primary help bot (SPEC §0.4 decision), which is a change from Pixl:
 * pixo's docs answer was removed from #pixl-help at the operator's request. Here it is
 * the point of the flow — but it is posted as a real thread message, not an ephemeral,
 * because Slack has no API to delete an ephemeral afterwards and a resolved ticket
 * should not keep a stale answer on screen.
 */
export async function answerFromDocs(event: PendingTicketEvent, client: WebClient): Promise<boolean> {
  const question = (event.text || "").trim();
  if (question.length < 15) return false;
  if (!indexReady() || !aiEnabled()) return false;
  // The gate Pixl lacked: ticket creation was an unthrottled way to burn the shared
  // model budget, because this call sat outside the chat rate limiter.
  if (!take(event.user, "answer").allowed) return false;

  try {
    const result = await answerQuestion({ question, askerId: event.user });
    if (result.kind === "no_answer" || result.text === NO_ANSWER || result.kind === "filtered") return false;
    const text = sanitizeAIOutput(result.text);
    if (!text) return false;
    // The framing has to match the provenance. A supplement answer's own label says "Not in the Docs
    // yet", so a header claiming "found this in the docs" contradicts the message directly beneath it
    // — and the contradiction lands on the half the builder should trust least.
    const fromDocs = result.kind === "docs" || result.kind === "pinned";
    const header = fromDocs ? `${BRAND.name} found this in the docs:` : `${BRAND.name} found this on the ${PROGRAM.name} site:`;
    const banner = fromDocs ? ":book: From the docs, before a human gets here:" : ":book: From the site, before a human gets here:";
    await client.chat.postMessage({
      channel: event.channel,
      thread_ts: event.ts,
      text: header,
      unfurl_links: false,
      unfurl_media: false,
      blocks: [
        { type: "context", elements: [{ type: "mrkdwn", text: banner }] },
        { type: "section", text: { type: "mrkdwn", text } },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Surface a similar previously-resolved ticket. Same 60-closed-ticket query as Pixl, with
 * the model call moved onto the utility lane of the rate limiter (§1.5).
 */
export async function checkFAQAndSimilar(event: PendingTicketEvent, client: WebClient): Promise<void> {
  const question = event.text || "";
  if (question.length < 15) return;
  if (!aiEnabled()) return;
  if (!take(event.user, "utility").allowed) return;
  if (!dbEnabled()) return;

  let rows: { description: string; permalink: string | null; title: string | null }[] = [];
  try {
    const res = await db()
      .from(TABLE)
      .select("description, permalink, title")
      .eq("status", "closed")
      .not("description", "is", null)
      .neq("description", "[no text - see thread for attachments]")
      .order("closed_at", { ascending: false })
      .limit(60);
    rows = res.data ?? [];
  } catch {
    return;
  }
  if (!rows.length) return;

  try {
    const ticketList = rows.map((t, i) => `${i + 1}. ${clip(t.title || t.description.slice(0, 100), 120)}`).join("\n");
    const res = await aiCall({
      tier: "utility",
      max_tokens: 5,
      messages: [
        {
          role: "system",
          content:
            "You match support questions to previously resolved tickets. If the new question is clearly the same problem as one of the listed tickets, reply with only that ticket's number. If none match well enough, reply NONE. Be strict.",
        },
        // Quoted, and framed as data: the question came from a chat message.
        { role: "user", content: `New question, quoted:\n"""\n${clip(question, 600)}\n"""\n\nResolved tickets:\n${ticketList}` },
      ],
    });
    const answer = sanitizeAIOutput(res.data.choices?.[0]?.message?.content?.trim() ?? "");
    const idx = parseInt(answer || "", 10) - 1;
    if (Number.isNaN(idx) || idx < 0 || idx >= rows.length) return;

    const match = rows[idx];
    const label = match.title || clip(match.description, 80);
    const linkPart = match.permalink ? ` Check <${match.permalink}|this similar resolved question> — it might answer yours.` : "";
    await client.chat.postEphemeral({
      channel: event.channel,
      user: event.user,
      text: "A similar question was already resolved.",
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `:mag: A similar question was resolved before:\n*${label}*${linkPart}\n\nIf that doesn't answer it, your ticket stands and a helper will follow up.`,
          },
        },
        {
          type: "actions" as const,
          elements: [
            {
              type: "button" as const,
              text: { type: "plain_text" as const, text: "Open the FAQ" },
              url: FAQ_URL,
              action_id: "view_faq",
            },
          ],
        },
      ],
    });
  } catch {
    /* a failed similarity guess is silent — the ticket is still open either way */
  }
}

/**
 * Delete the "set a title" prompt. The timestamp is read from memory first, then from
 * `title_prompt_ts` in Postgres, so a restart inside the prompt window still cleans it up.
 */
export async function deleteTitlePrompt(msgTs: string, client: WebClient, knownTs: string | null = null): Promise<void> {
  const mem = titlePrompts.get(msgTs);
  titlePrompts.delete(msgTs);
  const channel = mem?.channel || helpChannel() || "";
  let ts = knownTs || mem?.ts;
  if (!ts) {
    try {
      const { data } = await db().from(TABLE).select("title_prompt_ts").eq("msg_ts", msgTs).maybeSingle();
      ts = data?.title_prompt_ts ? tsStr(data.title_prompt_ts) ?? undefined : undefined;
    } catch {
      /* no row, nothing to delete */
    }
  }
  if (!ts || !channel) return;
  try {
    await client.chat.delete({ channel, ts });
  } catch {
    /* already gone, or not ours to delete */
  }
  db()
    .from(TABLE)
    .update({ title_prompt_ts: null })
    .eq("msg_ts", msgTs)
    .ignore("clear title_prompt_ts");
}

export async function createTicket(event: PendingTicketEvent, title: string | null, client: WebClient): Promise<void> {
  if (!dbEnabled()) return;
  // Two paths can reach here for one message (timer and modal submit); the set is the lock.
  if (creatingTickets.has(event.ts)) return;
  creatingTickets.add(event.ts);
  const timer = setTimeout(() => creatingTickets.delete(event.ts), DEDUPE_TTL_MS);
  timer.unref?.();

  const pending = pendingTickets.get(event.ts);
  if (pending) {
    clearTimeout(pending.timer);
    pendingTickets.delete(event.ts);
  }

  let ticketRow: TicketRow | null;
  try {
    const r = await db().from(TABLE).select("*").eq("msg_ts", event.ts).limit(1).maybeSingle();
    ticketRow = normalizeTicket(r.data);
  } catch (e) {
    console.error("[createTicket] select failed:", (e as Error).message);
    creatingTickets.delete(event.ts);
    return;
  }

  if (!ticketRow) {
    // Fallback: the pre-create in handleNewQuestion hasn't landed or failed.
    const description = event.text || "[no text - see thread for attachments]";
    const r = await db()
      .from(TABLE)
      .insert({ msg_ts: event.ts, description, status: "open", opened_by_slack_id: event.user })
      .select()
      .single();
    ticketRow = normalizeTicket(r.data);
    if (!ticketRow) {
      // Likely a unique violation from a concurrent call: the builder reports it via
      // r.error rather than throwing, so re-select instead of trusting the insert failed.
      const retry = await db().from(TABLE).select("*").eq("msg_ts", event.ts).limit(1).maybeSingle();
      ticketRow = normalizeTicket(retry.data);
    }
    if (!ticketRow) {
      console.error("[createTicket] could not find or create a ticket for", event.ts);
      creatingTickets.delete(event.ts);
      return;
    }
  }

  let permalink: string | undefined;
  try {
    const pl = await client.chat.getPermalink({ channel: event.channel, message_ts: event.ts });
    permalink = pl.permalink ?? undefined;
  } catch {
    /* permalinks are nice-to-have */
  }

  try {
    const updates: Record<string, unknown> = {};
    if (title) updates.title = clip(title, 100);
    if (permalink) updates.permalink = permalink;
    if (Object.keys(updates).length) {
      const updated = await db().from(TABLE).update(updates).eq("msg_ts", event.ts).select().single();
      if (updated.data) ticketRow = normalizeTicket(updated.data);
    }
  } catch {
    /* the row exists; a missing title is not worth losing it over */
  }
  creatingTickets.delete(event.ts);
}

export async function handleNewQuestion(event: PendingTicketEvent, client: WebClient): Promise<void> {
  if (!rememberIn(processedHelpMsgs, event.ts)) return;

  // Timed so a slow first reply can be diagnosed from the logs: our code, or Slack's
  // round trip?
  const startedAt = Date.now();
  const channel = event.channel;

  // The reply people are watching for goes out FIRST, before any DB or reaction
  // round-trip. Everything after this is fire-and-forget.
  await client.chat.postMessage({
    channel,
    thread_ts: event.ts,
    text: "Someone will be here to help soon.",
    unfurl_links: false,
    unfurl_media: false,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Got it — someone will be here to help soon. While you wait, the <${FAQ_URL}|FAQ> covers most of what people ask.`,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Mark as resolved" },
            style: "primary",
            action_id: "mark_resolved",
            value: event.ts,
          },
        ],
      },
    ],
  });
  console.log(`[tickets] first reply posted in ${Date.now() - startedAt}ms`);

  db()
    .from(TABLE)
    .insert({
      msg_ts: event.ts,
      description: event.text || "[no text]",
      status: "open",
      opened_by_slack_id: event.user,
    })
    .then(
      () => undefined,
      (e: unknown) => {
        // A unique violation means an earlier call already created it, which is fine.
        const msg = e instanceof Error ? e.message : String(e);
        if (!/unique|duplicate/i.test(msg)) console.error("[tickets] insert failed:", msg);
      },
    );

  client.reactions.add({ channel, name: "thinking_face", timestamp: event.ts }).catch(() => {});

  await offerTitlePrompt(event, client);

  const timer = setTimeout(() => createTicket(event, null, app.client), TITLE_PROMPT_TIMEOUT_MS);
  timer.unref?.();
  pendingTickets.set(event.ts, { event, timer });

  // Docs answer first, similar-ticket as the fallback, both off the critical path.
  answerFromDocs(event, client)
    .then((answered) => {
      if (!answered) return checkFAQAndSimilar(event, client);
    })
    .catch(() => {});
}

/**
 * Posted as a real thread message rather than an ephemeral, so it can be deleted later:
 * Slack offers no way to remove an ephemeral once it is out.
 */
async function offerTitlePrompt(event: PendingTicketEvent, client: WebClient): Promise<void> {
  const channel = event.channel;
  try {
    const prompt = await client.chat.postMessage({
      channel,
      thread_ts: event.ts,
      text: `<@${event.user}> give your ticket a short title so helpers can triage it faster.`,
      unfurl_links: false,
      unfurl_media: false,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `<@${event.user}> a short title helps whoever picks this up answer it faster.`,
          },
        },
        {
          type: "actions",
          elements: [
            { type: "button", text: { type: "plain_text", text: "Set title" }, action_id: "open_title_modal", value: event.ts },
            { type: "button", text: { type: "plain_text", text: "Skip" }, action_id: "skip_title", value: event.ts },
          ],
        },
      ],
    });
    const ts = prompt.ts ?? null;
    if (ts) titlePrompts.set(event.ts, { channel, ts });
    // Best-effort durability: the in-memory map covers the common case, the column is
    // what makes the prompt deletable across a restart.
    if (ts) {
      db()
        .from(TABLE)
        .update({ title_prompt_ts: ts })
        .eq("msg_ts", event.ts)
        .ignore("record title_prompt_ts");
    }
  } catch {
    /* no prompt is not a reason to lose the ticket */
  }
}

export async function handleMessageInThread(event: PendingTicketEvent & { thread_ts?: string }, client: WebClient): Promise<void> {
  if (!dbEnabled()) return;
  const { data: rawTicket } = await db().from(TABLE).select("*").eq("msg_ts", event.thread_ts).maybeSingle();
  const ticket = normalizeTicket(rawTicket);
  if (!ticket) return;

  const isHelper = await checkIsHelper(event.user);
  const text = event.text || "";
  const firstWord = text.trim().split(/\s+/)[0]?.toLowerCase();

  if (isHelper && firstWord?.startsWith("?")) {
    await runMacro(firstWord.slice(1), ticket, event, client);
    return;
  }

  db()
    .from(TABLE)
    .update({ last_msg_at: new Date().toISOString() })
    .eq("msg_ts", event.thread_ts)
    .ignore("touch last_msg_at");
}

/**
 * A helper is an env admin or a row in `hannes_helpers` (SPEC §2.1).
 *
 * CHANGED FROM Pixl: the admin list used to be re-parsed here, so this path and
 * `isSlackAdmin` could disagree about who was an admin — the classic way an env typo ends
 * up granting or revoking power in exactly one place. There is now one implementation, in
 * `src/slack/access.ts`, and it fails closed when the roster cannot be read.
 */
export async function checkIsHelper(slackUserId: string): Promise<boolean> {
  return isHelper(slackUserId);
}

export function ticketResultText(result: string): string | null {
  if (result === "already_closed") return "this ticket is already resolved";
  if (result === "already_open") return "this ticket is already open";
  if (result === "not_found") return "couldn't find this ticket";
  return null;
}

export async function notifyIfNotOk(result: string, ticket: { msg_ts: string }, event: PendingTicketEvent, client: WebClient): Promise<void> {
  const text = ticketResultText(result);
  if (!text) return;
  try {
    await client.chat.postEphemeral({ channel: event.channel, thread_ts: ticket.msg_ts, user: event.user, text });
  } catch {
    /* ephemeral can fail on a left channel; the state is already correct */
  }
}

const macros: Record<string, (ticket: { msg_ts: string }, event: PendingTicketEvent, client: WebClient) => Promise<void>> = {
  resolve: async (ticket, event, client) => {
    const result = await resolveTicket(ticket.msg_ts, event.user, client);
    await notifyIfNotOk(result, ticket, event, client);
  },
  close: async (ticket, event, client) => {
    const result = await resolveTicket(ticket.msg_ts, event.user, client);
    await notifyIfNotOk(result, ticket, event, client);
  },
  faq: async (ticket, event, client) => {
    await client.chat
      .postMessage({
        channel: event.channel,
        thread_ts: ticket.msg_ts,
        text: `The docs FAQ has this: <${FAQ_URL}|FAQ>`,
        unfurl_links: false,
      })
      .catch(() => {});
    const result = await resolveTicket(ticket.msg_ts, event.user, client);
    await notifyIfNotOk(result, ticket, event, client);
  },
  reopen: async (ticket, event, client) => {
    const result = await reopenTicket(ticket.msg_ts, event.user, client);
    await notifyIfNotOk(result, ticket, event, client);
  },
};

export const TICKET_MACROS = Object.keys(macros);

export async function runMacro(name: string, ticket: { msg_ts: string }, event: PendingTicketEvent, client: WebClient): Promise<void> {
  if (!macros[name]) {
    await client.chat
      .postEphemeral({
        channel: event.channel,
        thread_ts: ticket.msg_ts,
        user: event.user,
        text: `\`?${name}\` is not a macro. Available: ${TICKET_MACROS.map((m) => `\`?${m}\``).join(", ")}`,
      })
      .catch(() => {});
    return;
  }
  await macros[name](ticket, event, client);
  await deleteMacroMessage(name, event, client);
}

/**
 * The macro message is deleted with the *user* token, because a bot cannot delete a
 * human's message. If Slack refuses, that is logged and the transition still stands —
 * the ticket is resolved either way, and an uncleaned `?resolve` line is cosmetic.
 */
async function deleteMacroMessage(name: string, event: PendingTicketEvent, client: WebClient): Promise<void> {
  if (!runtime.userToken) {
    console.warn(JSON.stringify({ macro_not_deleted: true, reason: "no_user_token", macro: name }));
    return;
  }
  try {
    await client.chat.delete({ channel: event.channel, ts: event.ts, token: runtime.userToken } as never);
  } catch (e) {
    const code = (e as { data?: { error?: string } }).data?.error ?? (e as Error).message;
    console.warn(JSON.stringify({ macro_not_deleted: true, reason: code, macro: name }));
  }
}

export async function resolveTicket(msgTs: string, resolverSlackId: string, client: WebClient): Promise<string> {
  if (!dbEnabled()) return "not_found";
  const channel = helpChannel();
  // Conditional update: `status = 'open'` is in the WHERE, not a prior SELECT, so only
  // the caller that actually flips the row runs the side effects below.
  const { data: won } = await db()
    .from(TABLE)
    .update({ status: "closed", closed_at: new Date().toISOString(), closed_by_slack_id: resolverSlackId })
    .eq("msg_ts", msgTs)
    .eq("status", "open")
    .select("msg_ts");

  if (!won || won.length === 0) {
    const { data: check } = await db().from(TABLE).select("status").eq("msg_ts", msgTs).maybeSingle();
    if (!check) return "not_found";
    return "already_closed";
  }

  if (channel) {
    await client.chat
      .postMessage({
        channel,
        thread_ts: msgTs,
        text: `Resolved by <@${resolverSlackId}>.`,
        unfurl_links: false,
        unfurl_media: false,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `Resolved by <@${resolverSlackId}>. If you have more questions, post a new thread.` },
          },
          {
            type: "actions",
            elements: [{ type: "button", action_id: "reopen_ticket", text: { type: "plain_text", text: "Reopen" }, value: msgTs }],
          },
        ],
      })
      .catch(() => {});
  }

  const { data: rawTicketRow } = await db().from(TABLE).select("*").eq("msg_ts", msgTs).maybeSingle();
  const ticketRow = normalizeTicket(rawTicketRow);
  swapReactions(channel, msgTs, client, "white_check_mark", "thinking_face");
  await deleteTitlePrompt(msgTs, client, ticketRow?.title_prompt_ts ?? null);
  void audit({ action: "ticket.resolve", slackId: resolverSlackId, target: msgTs, result: "ok" }, isSlackAdmin(resolverSlackId));
  return "ok";
}

export async function reopenTicket(msgTs: string, reopenerSlackId: string, client: WebClient): Promise<string> {
  if (!dbEnabled()) return "not_found";
  const channel = helpChannel();
  // Same conditional-update pattern: only the caller that flips closed → open proceeds.
  const { data: won } = await db()
    .from(TABLE)
    .update({ status: "open", closed_at: null, closed_by_slack_id: null })
    .eq("msg_ts", msgTs)
    .eq("status", "closed")
    .select("msg_ts");

  if (!won || won.length === 0) {
    const { data: check } = await db().from(TABLE).select("status").eq("msg_ts", msgTs).maybeSingle();
    if (!check) return "not_found";
    return "already_open";
  }

  if (channel) {
    await client.chat
      .postMessage({ channel, thread_ts: msgTs, text: `Reopened by <@${reopenerSlackId}>.`, unfurl_links: false })
      .catch(() => {});
  }
  swapReactions(channel, msgTs, client, "thinking_face", "white_check_mark");
  void audit({ action: "ticket.reopen", slackId: reopenerSlackId, target: msgTs, result: "ok" }, isSlackAdmin(reopenerSlackId));
  return "ok";
}

/** 🤔 ⇄ ✅, both best-effort: a reaction is not worth failing a transition over. */
function swapReactions(channel: string | null, msgTs: string, client: WebClient, add: string, remove: string): void {
  if (!channel) return;
  client.reactions.add({ channel, name: add, timestamp: msgTs }).catch(() => {});
  client.reactions.remove({ channel, name: remove, timestamp: msgTs }).catch(() => {});
}

/** The title prompt is a public thread message, so only its author should act on it. */
export async function isTicketAuthor(msgTs: string, userId: string): Promise<boolean> {
  const pending = pendingTickets.get(msgTs);
  if (pending?.event?.user) return pending.event.user === userId;
  try {
    const { data } = await db().from(TABLE).select("opened_by_slack_id").eq("msg_ts", msgTs).maybeSingle();
    return data?.opened_by_slack_id === userId;
  } catch {
    return false;
  }
}

export async function autoCloseOldTickets(): Promise<void> {
  if (!dbEnabled()) return;
  const channel = helpChannel();
  try {
    const cutoff = new Date(Date.now() - TICKET_AUTOCLOSE_MS);
    const { data: openTickets } = await db().from(TABLE).select("*").eq("status", "open");
    const stale = (openTickets ?? [])
      .map(normalizeTicket)
      .filter((t): t is TicketRow => {
        if (!t?.msg_ts) return false;
        const msgDate = new Date(parseFloat(t.msg_ts) * 1000);
        const lastDate = t.last_msg_at ? new Date(t.last_msg_at) : msgDate;
        return msgDate < cutoff && lastDate < cutoff;
      });

    for (const ticket of stale) {
      try {
        if (channel) {
          await app.client.chat.postMessage({
            channel,
            thread_ts: ticket.msg_ts,
            text: "This ticket has had no activity for a while, so it's being closed. If you still need help, post the question again in a new thread and someone will pick it up.",
            unfurl_links: false,
          });
        }
        // Conditional again, so a manual resolve during the loop cannot be overwritten.
        await db()
          .from(TABLE)
          .update({ status: "closed", closed_at: new Date().toISOString() })
          .eq("msg_ts", ticket.msg_ts)
          .eq("status", "open");
        // `closed_by_slack_id` is deliberately left null: nobody closed it.
        swapReactions(channel, ticket.msg_ts, app.client, "white_check_mark", "thinking_face");
        await deleteTitlePrompt(ticket.msg_ts, app.client, ticket.title_prompt_ts);
      } catch (e) {
        console.error("[autoClose] ticket error:", (e as Error).message);
      }
    }
    if (stale.length) console.log(`[autoClose] closed ${stale.length} stale ticket(s)`);
  } catch (e) {
    // Never throws: a dead database must not take the bot down on a timer.
    console.error("[autoClose]", (e as Error).message);
  }
}

/**
 * Counts for `/hannes-helpstats`. Read-only, and it distinguishes a human resolution from an
 * auto-close by `closed_by_slack_id IS NULL` — that is what `autoCloseOldTickets` leaves behind,
 * and the ratio between the two is the number that tells a helper whether the sweep is too
 * aggressive. Returns null when the table cannot be read, so the command can say that instead of
 * reporting zeroes, which would look like a quiet day.
 */
export async function ticketStats(): Promise<{ open: number; resolved: number; auto_closed: number; total: number } | null> {
  if (!dbEnabled()) return null;
  try {
    const { data, error } = await db().from(TABLE).select("msg_ts,status,closed_by_slack_id");
    if (error) return null;
    const rows = (data as { msg_ts: string; status: string; closed_by_slack_id: string | null }[]) ?? [];
    let open = 0;
    let resolved = 0;
    let autoClosed = 0;
    for (const r of rows) {
      if (r.status === "open") open++;
      else if (r.closed_by_slack_id) resolved++;
      else autoClosed++;
    }
    return { open, resolved, auto_closed: autoClosed, total: rows.length };
  } catch (e) {
    console.error("[tickets] stats read failed:", (e as Error).message);
    return null;
  }
}
