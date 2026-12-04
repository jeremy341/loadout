// Emoji-reaction polls (SPEC §1.9 `/pixl-poll` → `/hannes-poll`).
//
// Kept from the original, including one real bug fix that must not regress: the seed
// reactions Hannes itself adds are counted by `reactions.get`, so every tally **subtracts the
// bot's own one** (`count - 1`). Without that, a poll nobody votes in reports 1 vote for
// option one.
//
// Changed: the argument grammar is the one the code actually implements (question and
// options are separated by `;`; Pixl's usage string wrongly showed `|`), and the auto-close
// moves from `setTimeout` + an epoch-ms BIGINT to a `hannes_jobs` row with a `timestamptz`, so
// a poll created minutes before a deploy still closes.

import { app } from "../slack/app.js";
import { db } from "../db/client.js";
import { tsStr } from "../db/client.js";
import { escapeMrkdwn } from "../slack/escape.js";
import { truncate } from "../slack/escape.js";
import { enqueue, registerHandler, type JobRow } from "../jobs.js";

const TABLE = "hannes_polls";
/** Slack's built-in keycap names, for `reactions.add`. */
const EMOJI_NAMES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const EMOJI_DISPLAY = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
const MAX_OPTIONS = 9;
export const POLL_USAGE = "`/hannes-poll <question>; <option>, <option>[, 10min]` — e.g. `/hannes-poll Pizza or tacos?; Pizza, Tacos, 2h`";

export interface PollParse {
  question: string;
  options: string[];
  durationMs: number | null;
  durationLabel: string | null;
}
export type ParseResult = { ok: true; poll: PollParse } | { ok: false; error: string };

const TIME_RE = /^(\d+)\s*(s|sec|secs|second|seconds|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|days)$/i;

export function parseDuration(raw: string): { ms: number; label: string } | null {
  const m = raw.match(TIME_RE);
  if (!m) return null;
  const amount = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const per = unit.startsWith("s") ? 1000 : unit.startsWith("min") ? 60_000 : unit.startsWith("h") ? 3_600_000 : 86_400_000;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { ms: amount * per, label: `${amount}${unit[0]}` };
}

/** The `;` split is the whole grammar; a missing separator is the most common mistake. */
export function parsePollText(text: string): ParseResult {
  const raw = text.trim();
  if (!raw) return { ok: false, error: `Usage: ${POLL_USAGE}` };
  const sep = raw.indexOf(";");
  if (sep === -1) return { ok: false, error: `Put a \`;\` between the question and the options. ${POLL_USAGE}` };

  const question = raw.slice(0, sep).trim();
  if (!question) return { ok: false, error: "The question comes before the `;`." };

  let options = raw
    .slice(sep + 1)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  let durationMs: number | null = null;
  let durationLabel: string | null = null;
  // A trailing duration is a timer, not a choice: `…, 10min` closes the poll in 10 minutes.
  const last = options[options.length - 1];
  if (options.length > 2 && last) {
    const d = parseDuration(last);
    if (d) {
      durationMs = d.ms;
      durationLabel = d.label;
      options = options.slice(0, -1);
    }
  }
  if (options.length < 2) return { ok: false, error: "A poll needs at least two options. " + POLL_USAGE };
  if (options.length > MAX_OPTIONS) return { ok: false, error: `That's ${options.length} options; the cap is ${MAX_OPTIONS} (Slack's number keys).` };
  return { ok: true, poll: { question: truncate(question, 300), options: options.map((o) => truncate(o, 120)), durationMs, durationLabel } };
}

export interface PollRow {
  id: string;
  channel_id: string;
  message_ts: string | null;
  question: string;
  options: string[] | string;
  closes_at: string | null;
  closed_at: string | null;
}

/** Options come back as an array or a JSON string depending on driver version. */
export function pollOptions(row: Pick<PollRow, "options">): string[] {
  if (Array.isArray(row.options)) return row.options.map(String);
  try {
    const parsed = JSON.parse(String(row.options));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Tally and post the result. `count - 1` removes Hannes's own seed reaction. A tie is called
 * a tie rather than picking one at random, because a random "winner" in a community poll
 * starts arguments the bot caused.
 */
export async function closePoll(poll: PollRow, client = app.client): Promise<{ posted: boolean; results: { opt: string; count: number }[]; tie: boolean }> {
  const options = pollOptions(poll);
  const ts = tsStr(poll.message_ts);
  if (!ts || !poll.channel_id) return { posted: false, results: [], tie: false };
  const info = await client.reactions.get({ channel: poll.channel_id, timestamp: ts });
  const reactions = ((info.message as { reactions?: { name: string; count: number }[] } | undefined)?.reactions ?? []) as { name: string; count: number }[];
  const results = options.map((opt, i) => {
    const r = reactions.find((x) => x.name === EMOJI_NAMES[i]);
    return { opt, count: Math.max(0, (r?.count ?? 0) - 1) };
  });
  const lines = options.map((opt, i) => `${EMOJI_DISPLAY[i]} ${escapeMrkdwn(opt)} — *${results[i].count}* vote${results[i].count === 1 ? "" : "s"}`);
  const top = Math.max(...results.map((r) => r.count));
  const winners = results.filter((r) => r.count === top);
  const tie = winners.length > 1 && top > 0;
  const outcome = top === 0 ? "Nobody voted, so there is no result." : tie ? `It's a tie at ${top} vote${top === 1 ? "" : "s"}: ${winners.map((w) => `*${escapeMrkdwn(w.opt)}*`).join(", ")}.` : `🏆 *${escapeMrkdwn(winners[0].opt)}* with ${top} vote${top === 1 ? "" : "s"}.`;

  await client.chat.postMessage({
    channel: poll.channel_id,
    thread_ts: ts,
    text: `*📊 Poll closed:* ${escapeMrkdwn(poll.question)}\n${lines.join("\n")}\n\n${outcome}`,
    unfurl_links: false,
  });
  await db().from(TABLE).update({ closed_at: new Date().toISOString() }).eq("id", poll.id).ignore("poll close stamp");
  return { posted: true, results, tie };
}

/** Boot hook: re-arm every poll whose deadline has not passed. */
export async function loadPendingPolls(): Promise<number> {
  const { data, error } = await db().from<PollRow>(TABLE).select("*").is("closed_at", null).gt("closes_at", new Date().toISOString());
  if (error) {
    console.error("[polls] load failed:", error.message);
    return 0;
  }
  const rows = data ?? [];
  for (const row of rows) {
    // A stable job id per poll, so a restart re-arms the same job rather than duplicating it.
    await enqueue("poll_close", new Date(row.closes_at as string), { pollId: row.id }, { id: `poll-close-${row.id}` });
  }
  if (rows.length) console.log(`[polls] re-armed ${rows.length} pending poll(s)`);
  return rows.length;
}

registerHandler("poll_close", async (job: JobRow) => {
  const pollId = String(job.payload?.pollId ?? "");
  if (!pollId) throw new Error("poll_close job without pollId");
  const { data } = await db().from<PollRow>(TABLE).select("*").eq("id", pollId).maybeSingle();
  if (!data) return; // Deleted or never stored; nothing to close.
  if (data.closed_at) return;
  await closePoll(data);
});

/** Create the message, seed the reactions, and queue the close if a timer was given. */
export async function createPoll(params: { channel: string; userId: string; poll: PollParse }, client = app.client): Promise<{ ok: boolean; error?: string; pollId?: string }> {
  const { question, options, durationMs, durationLabel } = params.poll;
  const body = options.map((o, i) => `${EMOJI_DISPLAY[i]} ${escapeMrkdwn(o)}`).join("\n");
  const timerNote = durationLabel ? ` · closes in ${durationLabel}` : "";
  const msg = await client.chat
    .postMessage({
      channel: params.channel,
      text: `*📊 ${escapeMrkdwn(question)}*\n${body}\n_poll by <@${params.userId}>${timerNote}_\n_React with the number key to vote._`,
      unfurl_links: false,
    })
    .catch((e: Error) => {
      console.error("[polls] post failed:", e.message);
      return null;
    });
  if (!msg?.ts) return { ok: false, error: "Slack didn't take the poll message. Try again in a moment." };

  // Seed reactions so there is something to click. Errors are swallowed on purpose: a
  // missing emoji is cosmetic, and the poll still works by typing the reaction name.
  for (let i = 0; i < Math.min(options.length, MAX_OPTIONS); i++) {
    await client.reactions.add({ channel: params.channel, name: EMOJI_NAMES[i], timestamp: msg.ts }).catch(() => {});
  }

  const id = `poll-${msg.ts.replace(/\W/g, "")}`;
  const { error } = await db()
    .from(TABLE)
    .insert({
      id,
      channel_id: params.channel,
      message_ts: msg.ts,
      question,
      options,
      created_by: params.userId,
      closes_at: durationMs ? new Date(Date.now() + durationMs).toISOString() : null,
    })
    .select("id")
    .maybeSingle();
  if (error) console.error("[polls] insert failed:", error.message);

  if (durationMs) {
    const jobId = `poll-close-${id}`;
    await enqueue("poll_close", new Date(Date.now() + durationMs), { pollId: id }, { id: jobId, channelId: params.channel, ownerSlackId: params.userId });
  }
  return { ok: true, pollId: id };
}
