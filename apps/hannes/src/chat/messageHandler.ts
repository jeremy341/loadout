// The message router (SPEC §1.9). One `app.message` listener decides whether Hannes speaks,
// what an inline `hannes:` command does, and when a batch of messages becomes one reply.
//
// Ported from `pixorpheus/src/chat/messageHandler.ts`, and the **guard order is kept exactly
// as it is**, because each guard is a scar from a real incident:
//
//   1. `SILENCED_CHANNELS` — other people's channels; not even a mention is answered there.
//   2. own bot — otherwise every reply Hannes posts re-enters the handler and it talks to
//      itself until the rate limiter stops it.
//   3. `subtype && subtype !== "bot_message"` — joins/room-topic edits/file-only posts must
//      not summon an AI.
//   4. `processedMsgTs` dedupe, entries dropped after 60 000 ms — Slack redelivers.
//   5. `text.startsWith("##")` — the human convention for "not for the bot".
//
// Also kept: **the emoji-shortcode strip happens before any name check**, because `:yay-pixo:`
// literally contains the bot's name and used to wake it up; and the review-channel rule, which
// for Hannes is the ships channel — a place where a bot chiming into a verdict discussion is
// exactly wrong.
//
// Dropped from the original: the fulfillment-alert branch (no orders to alert on), the
// "thx orphan" easter egg (a Pixl/Orpheus in-joke), and every trigger phrase that named
// another product.

import type { WebClient } from "@slack/web-api";
import type { PendingReply } from "./thread.js";
import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { aiPost } from "../ai/client.js";
import { MAX_TOKENS } from "../ai/persona.js";
import { sanitizeAIOutput } from "../ai/outputFilter.js";
import { shouldChimeIn } from "../ai/search.js";
import { extractMemory, extractPersonality, ensureUserName, getDisplayName, resolveUserMentions } from "../memory/users.js";
import { extractStyle, saveStyleMemory } from "../memory/style.js";
import { BRAND, SILENCED_CHANNELS } from "../config.js";
import { truncate } from "../slack/escape.js";
import { isAdmin } from "../slack/access.js";
import { botIdentity } from "../slack/identity.js";
import { bump } from "../stats.js";
import { audit } from "../audit.js";
import { TRAIN_OFF, TRAIN_ON, TRAIN_STATUS, isTrainingAllowed } from "./training.js";
import { getAIReply } from "./getAIReply.js";
import { hoursCommand, journalCommand } from "../ships/journal.js";
import { compactChannel, compactDateStr, computeCompactSince, getStoredCompact } from "./dailyCompact.js";
import {
  REPLY_DEBOUNCE_MS,
  activeThreads,
  isMuted,
  noteThreadActivity,
  pendingReplies,
  pushHistory,
  dmHistory,
  maybeUpdateThreadSummary,
  seedDMHistory,
  seedThreadHistory,
  setMuted,
  threadHistory,
  threadKey,
} from "./thread.js";

const processedMsgTs = new Set<string>();

// Style training and listening are in-process on purpose: a half-collected corpus that
// survives a restart is not something anyone can reason about, and losing a session in
// progress is an admin's problem, not a builder's.
let trainingMode = false;
let trainingMessages: string[] = [];
let listenMode = false;
let listenChannel: string | null = null;
let listenMessages: string[] = [];

/**
 * Does this message address Hannes?
 *
 * Three ways: an explicit `<@botId>` mention, a DM, or a reply whose parent is Hannes's own
 * message. The name-in-prose case is deliberately *not* one of them — that is what the chime
 * classifier is for, and the emoji strip above exists because treating prose as a mention was
 * a bug.
 */
function mentionsBot(text: string): boolean {
  return Boolean(botIdentity.userId && text.includes(`<@${botIdentity.userId}>`));
}

/** `hannes:recap`, `<@bot> hannes:recap`, `@hannes recap` — the inline command grammar. */
export function matchInline(text: string, name: string, botUserId: string | null = botIdentity.userId): string | null {
  let t = text.trim();
  if (botUserId) t = t.replace(new RegExp(`^<@${botUserId}>\\s*`, "i"), "");
  t = t.replace(/^@\S+\s+/, (full) => (full.toLowerCase().includes(BRAND.slug) ? full.replace(/^@\S+\s+/, "") : full));
  const prefixed = new RegExp(`^${BRAND.inlinePrefix}${name}\\b\\s*(.*)$`, "i");
  const bare = new RegExp(`^${name}\\b\\s*(.*)$`, "i");
  const m = t.match(prefixed) ?? (mentionsBot(text) ? t.match(bare) : null);
  return m ? m[1].trim() : null;
}

function threadRoot(m: AnyMessage): string | undefined {
  return m.thread_ts ?? m.ts;
}

type AnyMessage = any;

app.message(async ({ message, client }) => {
  const m = message as AnyMessage;
  const channel: string = m.channel ?? "";
  if (!channel) return;
  const text: string = m.text ?? "";
  const userId: string | undefined = typeof m.user === "string" ? m.user : undefined;

  // ─── guards, in order ───
  if (SILENCED_CHANNELS.has(channel)) return;
  if (m.bot_id && m.bot_id === botIdentity.appId) return;
  if (m.subtype && m.subtype !== "bot_message") return;
  if (m.ts && processedMsgTs.has(m.ts)) return;
  if (m.ts) {
    processedMsgTs.add(m.ts);
    const timer = setTimeout(() => processedMsgTs.delete(m.ts), 60_000);
    timer.unref?.();
  }
  if (text.startsWith("##")) return;

  // Slack emoji shortcodes like `:wave-hannes:` literally contain the bot's name. Strip
  // every shortcode before anything looks for a name, so only prose counts.
  const stripped = text.replace(/:[a-z0-9_'+-]+:/gi, " ").trim();
  const lower = stripped.toLowerCase();

  // ─── mute macros (SPEC §4.9) ───
  if (userId && (lower === BRAND.threadStop.toLowerCase() || lower === BRAND.threadStart.toLowerCase())) {
    const stop = lower === BRAND.threadStop.toLowerCase();
    const root = threadRoot(m);
    if (root) setMuted(threadKey(channel, root), stop);
    await client.chat
      .postEphemeral({ channel, user: userId, thread_ts: m.thread_ts, text: stop ? `Quiet in this thread. \`${BRAND.threadStart}\` to bring me back.` : `Back in this thread.` })
      .catch(() => {});
    return;
  }
  const rootKey = threadKey(channel, threadRoot(m));
  if (isMuted(rootKey)) return;

  // ─── inline commands ───
  if (userId) {
    const journalArg = matchInline(stripped, "journal");
    if (journalArg !== null) return void (await replyInline(client, m, await journalCommand(journalArg, userId, client)));

    const hoursArg = matchInline(stripped, "hours");
    if (hoursArg !== null) return void (await replyInline(client, m, await hoursCommand(hoursArg, userId, client)));

    if (matchInline(stripped, "recap") !== null) return void (await recap(client, m, matchInline(stripped, "recap") ?? ""));
    if (matchInline(stripped, "compact") !== null) return void (await compact(client, m, matchInline(stripped, "compact") ?? ""));
    if (await handleTrainingTriggers(client, m, lower, userId)) return;
  }

  // ─── the ships channel is for humans deciding ───
  // Same rule Pixl had for the review channel: Hannes stays out unless it is spoken to,
  // because a bot volunteering an opinion on whether someone's ship is good is not help.
  const staffChannel = Boolean(runtime.shipsChannel && channel === runtime.shipsChannel);
  const helpChannel = Boolean(runtime.helpChannel && channel === runtime.helpChannel);

  // ─── another bot: keep the context, never respond ───
  if (m.bot_id) {
    if (m.thread_ts) pushHistory(threadHistory, threadKey(channel, m.thread_ts), { role: "user", content: `[${botLabel(m)}]: ${resolveUserMentions(text)}` });
    return;
  }

  const isMention = m.channel_type === "im" || mentionsBot(stripped) || (m.thread_ts ? await repliedToBot(client, m, rootKey) : false);
  if (staffChannel && !isMention) return;

  if (userId) void ensureUserName(userId, client).catch(() => {});

  // A non-mention only reaches the model through the chime classifier, and never in the
  // help channel (a human is already there) or a channel nobody asked about.
  if (!isMention) {
    if (m.channel_type === "im" || helpChannel || staffChannel || !userId) return;
    if (!aiEnabledNow()) return;
    const verdict = await shouldChimeIn([`${getDisplayName(userId) || userId}: ${resolveUserMentions(stripped)}`]);
    if (verdict === "skip") return;
    schedule(client, m, userId, verdict === "direct", verdict === "chime" ? "You are choosing whether to join a conversation between other people; keep it to one useful line." : undefined);
    return;
  }

  schedule(client, m, userId ?? null, true, "You were mentioned.");
});

function botLabel(m: AnyMessage): string {
  return m.bot_profile?.name || m.username || "another bot";
}

function aiEnabledNow(): boolean {
  return Boolean(runtime.openrouterKey);
}

/**
 * Is this a reply to something Hannes said? Only checked inside a thread, and cached in
 * `threadMemory.botInvited`, because it costs a `conversations.replies` call.
 */
async function repliedToBot(client: WebClient, m: AnyMessage, key: string): Promise<boolean> {
  if (!m.thread_ts || !botIdentity.userId) return false;
  try {
    const { messages } = await client.conversations.replies({ channel: m.channel, ts: m.thread_ts, limit: 50 });
    const list = messages ?? [];
    const mine = list.some((x) => x.user === botIdentity.userId || x.bot_id === botIdentity.appId);
    // The root of the thread being Hannes's is the strong signal; a mention anywhere in the
    // batch is the weak one, and only counts when Hannes has already spoken here.
    const parentIsBot = list[0]?.bot_id === botIdentity.appId || list[0]?.user === botIdentity.userId;
    return mine && (parentIsBot || mentionsBot(m.text ?? ""));
  } catch {
    return false;
  }
}

/** Batch messages arriving back-to-back so one thought gets one reply. */
function schedule(client: WebClient, m: AnyMessage, userId: string | null, isMention: boolean, chimeLine?: string): void {
  const key = threadKey(m.channel, threadRoot(m));
  const existing = pendingReplies.get(key);
  const entry: PendingReply = existing ?? {
    messages: [],
    channel: m.channel,
    threadTs: m.thread_ts ?? m.ts,
    userId: userId ?? "",
    isMention,
    chimeLine,
    placeholder: undefined as Promise<string | undefined> | undefined,
  };
  entry.isMention = entry.isMention || isMention;
  entry.chimeLine = entry.chimeLine ?? chimeLine;
  if (userId) entry.userId = userId;
  if (m.ts) entry.lastMsgTs = m.ts;
  entry.messages.push({
    user: userId ?? "someone",
    text: resolveUserMentions(m.text ?? ""),
    name: m.bot_id ? botLabel(m) : getDisplayName(userId) ?? undefined,
  });
  if (m.thread_ts) noteThreadActivity(key);

  // Post the "…" the moment someone is spoken to, before any batching or model work, so
  // being addressed feels instant. A chime gets no placeholder: it may never reply.
  if (isMention && !existing && !entry.placeholder) {
    entry.placeholder = placeholder(client, m.channel, m.thread_ts ?? undefined);
  }
  if (existing?.timer) clearTimeout(existing.timer);
  const timer = setTimeout(() => void flush(key, client), REPLY_DEBOUNCE_MS);
  timer.unref?.();
  entry.timer = timer;
  pendingReplies.set(key, entry);
}

async function placeholder(client: WebClient, channel: string, threadTs?: string): Promise<string | undefined> {
  try {
    const res = await client.chat.postMessage({ channel, thread_ts: threadTs, text: "…" });
    return res.ts;
  } catch {
    return undefined;
  }
}

async function flush(key: string, client: WebClient): Promise<void> {
  const batch = pendingReplies.get(key);
  pendingReplies.delete(key);
  if (!batch || !batch.messages.length) return;

  const dm = dmKey(batch.channel);
  if (dm) await seedDMHistoryIfNeeded(batch.channel, client);
  else if (batch.threadTs) await seedThreadHistory(key, batch.channel, batch.threadTs, client);

  const history = dm ? dmHistory.get(dm) ?? [] : threadHistory.get(key) ?? [];
  const { text, silent } = await getAIReply({
    client,
    channel: batch.channel,
    threadTs: batch.threadTs,
    userId: batch.userId || null,
    messages: batch.messages.map((x) => x.text),
    history,
    isDM: Boolean(dm),
    isMention: batch.isMention,
    chimeLine: batch.chimeLine,
    threadLine: batch.threadTs ? undefined : "This is a top-level channel message, not a thread.",
    placeholder: batch.placeholder,
  });
  if (!silent && text) {
    bump("aiReplies");
    const asstTurn = { role: "assistant" as const, content: text };
    if (dm) pushHistory(dmHistory, dm, asstTurn);
    else pushHistory(threadHistory, key, asstTurn);
    void extractMemory(batch.userId, batch.messages.map((x) => x.text)).catch(() => {});
    void extractPersonality(batch.userId, batch.messages.map((x) => x.text)).catch(() => {});
  }
  if (!dm) void maybeUpdateThreadSummary(key);
}

function dmKey(channel: string): string | null {
  return channel.startsWith("D") ? channel : null;
}

async function seedDMHistoryIfNeeded(channel: string, client: WebClient): Promise<void> {
  if (dmHistory.has(channel) && dmHistory.get(channel)!.length) return;
  await seedDMHistory(channel, client);
}

async function replyInline(client: WebClient, m: AnyMessage, res: { text: string; wrote: boolean }): Promise<void> {
  if (!res.text) return;
  await client.chat
    .postEphemeral({ channel: m.channel, user: m.user, thread_ts: m.thread_ts, text: res.text })
    .catch(async () => {
      await client.chat.postMessage({ channel: m.channel, thread_ts: m.thread_ts, text: res.text }).catch(() => {});
    });
}

// ─── hannes:recap (SPEC §1.9 defaults kept) ────────────────────────────────

async function recap(client: WebClient, m: AnyMessage, arg: string): Promise<void> {
  let oldest: string | undefined;
  if (arg === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    oldest = String(d.getTime() / 1000);
  } else {
    const match = arg.match(/^(\d+)(h|min|d)$/i);
    if (match) {
      const amount = parseInt(match[1], 10);
      const unit = match[2].toLowerCase();
      const ms = unit === "min" ? amount * 60_000 : unit === "h" ? amount * 3_600_000 : amount * 86_400_000;
      oldest = String((Date.now() - ms) / 1000);
    }
  }
  // 6 hours, as in the original.
  if (!oldest) oldest = String((Date.now() - 6 * 3_600_000) / 1000);

  try {
    let msgs: { text?: string; user?: string; bot_id?: string; ts?: string }[] = [];
    if (m.thread_ts) {
      const data = await client.conversations.replies({ channel: m.channel, ts: m.thread_ts, limit: 100 });
      msgs = (data.messages || []).filter((x) => x.text && x.ts !== m.ts);
    } else {
      const data = await client.conversations.history({ channel: m.channel, oldest, limit: 100 });
      msgs = (data.messages || []).filter((x) => x.text && !x.bot_id).reverse();
    }
    if (!msgs.length) {
      await client.chat.postEphemeral({ channel: m.channel, user: m.user, text: "Nothing here in that window." });
      return;
    }
    await Promise.all([...new Set(msgs.map((x) => x.user).filter(Boolean) as string[])].map((uid) => ensureUserName(uid, client)));
    const combined = msgs.map((x) => `${getDisplayName(x.user) || x.user || "someone"}: ${x.text}`).join("\n");
    const res = await aiPost({
      tier: "utility",
      messages: [
        { role: "system", content: "Summarize this Slack conversation in 3-5 bullet points. Focus on topics, decisions and anything actionable. English only. No intro sentence. Never state a program figure or date that is not in the messages." },
        { role: "user", content: truncate(combined, 6000) },
      ],
      max_tokens: MAX_TOKENS.recap,
    });
    // Model output summarising people: same filter as every other reply. "" means dropped.
    const summary = sanitizeAIOutput(res.data.choices?.[0]?.message?.content?.trim() || "").trim();
    await client.chat.postEphemeral({
      channel: m.channel,
      user: m.user,
      thread_ts: m.thread_ts,
      text: summary || "I couldn't summarise that one.",
    });
  } catch (e) {
    console.error("[recap]", e instanceof Error ? e.message : String(e));
    await client.chat.postEphemeral({ channel: m.channel, user: m.user, text: "The recap failed — try again in a moment." }).catch(() => {});
  }
}

// ─── hannes:compact ────────────────────────────────────────────────────────

async function compact(client: WebClient, m: AnyMessage, arg: string): Promise<void> {
  const threadTs = m.thread_ts ?? m.ts;
  try {
    let label = "today";
    let result: { summary: string; messageCount: number } | null = null;
    if (arg === "yesterday") {
      label = "yesterday";
      result = await getStoredCompact(compactDateStr(1), compactChannel() ?? m.channel);
      if (!result) result = await computeCompactSince(1, compactChannel() ?? m.channel);
    } else {
      result = await computeCompactSince(0, m.channel);
    }
    const intro =
      label === "yesterday"
        ? `Yesterday in that channel (${result?.messageCount ?? 0} messages):`
        : `So far today (${result?.messageCount ?? 0} messages):`;
    await client.chat.postMessage({
      channel: m.channel,
      thread_ts: threadTs,
      text: result ? `${intro}\n${result.summary}\n\n_${BRAND.name} summaries are model-written; the messages above are the source._` : "Nothing to summarise yet.",
    });
  } catch (e) {
    console.error("[compact]", e instanceof Error ? e.message : String(e));
    await client.chat.postMessage({ channel: m.channel, thread_ts: threadTs, text: "The compact didn't run — try again shortly." }).catch(() => {});
  }
}

// ─── style training and listening (admins, training channel only) ───────────

async function handleTrainingTriggers(client: WebClient, m: AnyMessage, lower: string, userId: string): Promise<boolean> {
  const allowed = isTrainingAllowed(userId, m.channel);
  const say = async (text: string) => {
    await client.chat.postMessage({ channel: m.channel, text }).catch(() => {});
  };

  if (lower === TRAIN_ON.toLowerCase()) {
    if (!allowed) return false;
    trainingMode = true;
    trainingMessages = [];
    await say(`Watching this channel for style. Talk normally, and say \`${TRAIN_OFF}\` when you're done — nothing is saved before then.`);
    return true;
  }
  if (lower === TRAIN_OFF.toLowerCase()) {
    if (!allowed) return false;
    trainingMode = false;
    if (trainingMessages.length < 5) {
      await say(`Not enough messages to learn a style from (${trainingMessages.length}). Chat more next time.`);
      trainingMessages = [];
      return true;
    }
    await say(`Working — ${trainingMessages.length} messages.`);
    const style = await extractStyle(trainingMessages);
    if (style) {
      await saveStyleMemory(style);
      await say(`Style notes saved from ${trainingMessages.length} messages.`);
      void audit({ action: "style.save", slackId: userId, target: "hannes_style_memory", result: "ok", meta: { messages: trainingMessages.length } }, isAdmin(userId));
    } else {
      await say("That didn't produce usable style notes. Try again after a busier stretch.");
    }
    trainingMessages = [];
    return true;
  }
  if (trainingMode && allowed) {
    trainingMessages.push(`${getDisplayName(userId) || userId}: ${m.text ?? ""}`);
    return true;
  }

  // Listening is the same machinery with a silent start: collect in public, stop, learn.
  if (lower === TRAIN_STATUS.toLowerCase()) {
    if (!allowed) return false;
    await client.chat
      .postEphemeral({ channel: m.channel, user: userId, text: trainingMode ? `Training is ON — ${trainingMessages.length} messages collected.` : "Training is OFF. \`" + TRAIN_ON + "\` starts it." })
      .catch(() => {});
    return true;
  }
  if (lower === "hannes:listen?") {
    if (!allowed) return false;
    await client.chat
      .postEphemeral({ channel: m.channel, user: userId, text: listenMode ? `Listening in <#${listenChannel}> — ${listenMessages.length} messages collected.` : "Not listening right now." })
      .catch(() => {});
    return true;
  }
  if (lower === "hannes:listen") {
    if (!allowed) return false;
    listenMode = true;
    listenChannel = m.channel;
    listenMessages = [];
    return true;
  }
  if (lower === "hannes:stoplisten") {
    if (!allowed || !listenMode || m.channel !== listenChannel) return false;
    listenMode = false;
    const collected = listenMessages.length;
    if (collected >= 5) {
      void extractStyle(listenMessages)
        .then((s) => (s ? saveStyleMemory(s) : null))
        .catch(() => {});
    }
    await say(`Stopped listening (${collected} messages${collected >= 5 ? ", style notes queued" : ", not enough to learn from"}).`);
    listenMessages = [];
    listenChannel = null;
    return true;
  }
  if (listenMode && allowed && m.channel === listenChannel) {
    listenMessages.push(`${getDisplayName(userId) || userId}: ${m.text ?? ""}`);
    return true;
  }
  return false;
}
