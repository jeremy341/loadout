// The daily compact (SPEC §1.9): an end-of-day digest of the main channel, generated once
// a day and **stored silently** — a builder only ever sees it by asking (`hannes:compact`).
//
// Ported from `pixorpheus/src/chat/dailyCompact.ts`. What is kept is the part that encodes
// decisions rather than Pixl's brand:
//   * timezone-aware scheduling with clamped hour/minute, so a bad env var delays a digest
//     instead of stopping the bot;
//   * silent on a quiet day — "nothing to store just means no row, not an empty one";
//   * the upsert on (channel_id, compact_date), so a redelivered run can't create a second
//     digest for the same day;
//   * `safeCompactSummary` on **write and on read**, which is what makes pre-filter rows
//     harmless; the source-text guard in `test/compactSummary.test.ts` asserts both calls
//     stay in this file.
//
// Changed: `DAILY_COMPACT_*` → `HANNES_COMPACT_*`, the channel comes from config instead of
// a hardcoded Pixl id, the table is `hannes_daily_compacts`, and an unset main channel means
// the scheduler says so once and does nothing rather than guessing a channel.

import type { WebClient } from "@slack/web-api";
import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { db } from "../db/client.js";
import { aiPost } from "../ai/client.js";
import { MAX_TOKENS } from "../ai/persona.js";
import { ensureUserName, getDisplayName } from "../memory/users.js";
import { safeCompactSummary } from "./compactSummary.js";
import { truncate } from "../slack/escape.js";

const TABLE = "hannes_daily_compacts";
/** Input cap for one day of chat, and the output budget it gets. */
const COMBINED_CAP = 12000;

interface CompactMessage {
  user?: string;
  text?: string;
}

/**
 * The timezone's UTC offset in minutes (positive east of UTC) at an instant.
 *
 * `hour % 24` is not tidiness: en-US renders midnight as "24", which would push the
 * computed offset a whole hour ahead once a day.
 */
export function tzOffsetMinutes(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return (asUTC - at.getTime()) / 60000;
}

/**
 * [start, end) unix-seconds for one local calendar day in `tz`, `daysAgo` back, plus that
 * day's "YYYY-MM-DD".
 *
 * Approximate right at a DST transition — it uses "now"'s offset throughout. Pixl documented
 * the same tolerance for its digest scheduler; a digest off by an hour twice a year is worth
 * not depending on a timezone library for.
 */
export function localDayRangeUnix(tz: string, daysAgo: number): { startSec: number; endSec: number; dateStr: string } {
  const now = new Date();
  const offsetMs = tzOffsetMinutes(tz, now) * 60000;
  const wallNow = now.getTime() + offsetMs;
  const wallMidnightToday = Math.floor(wallNow / 86400000) * 86400000;
  const wallMidnightTarget = wallMidnightToday - daysAgo * 86400000;
  const startMs = wallMidnightTarget - offsetMs;
  return {
    startSec: Math.floor(startMs / 1000),
    endSec: Math.floor((startMs + 86400000) / 1000),
    dateStr: new Date(wallMidnightTarget).toISOString().slice(0, 10),
  };
}

/** "YYYY-MM-DD" for `daysAgo` days back from today, in the configured timezone. */
export function compactDateStr(daysAgo: number, tz = runtime.compactTz): string {
  return localDayRangeUnix(tz, daysAgo).dateStr;
}

async function fetchChannelMessages(client: WebClient, channel: string, oldestSec: number, latestSec: number): Promise<CompactMessage[]> {
  const data = await client.conversations.history({ channel, oldest: String(oldestSec), latest: String(latestSec), limit: 1000 });
  // Bots are excluded: a digest of a human channel that quotes three bots is not what
  // anyone asks for when they say "what did I miss".
  return (data.messages || []).filter((m) => m.text && !m.bot_id).reverse();
}

async function summarizeMessages(client: WebClient, msgs: CompactMessage[]): Promise<string | null> {
  if (!msgs.length) return null;
  await Promise.all([...new Set(msgs.map((m) => m.user).filter(Boolean) as string[])].map((uid) => ensureUserName(uid, client)));
  const combined = msgs.map((m) => `${getDisplayName(m.user) || m.user || "someone"}: ${m.text}`).join("\n");
  try {
    const res = await aiPost({
      tier: "utility",
      messages: [
        {
          role: "system",
          content:
            "Summarize a full day of Slack conversation for the LOADOUT builder community in 5-10 bullet points. Focus on key topics, questions, decisions, ships and anything actionable. English only. No intro sentence, just the bullets. Never state a date, deadline or program figure that is not in the messages.",
        },
        { role: "user", content: truncate(combined, COMBINED_CAP) },
      ],
      max_tokens: MAX_TOKENS.compact,
    });
    return safeCompactSummary(res.data.choices?.[0]?.message?.content);
  } catch (e) {
    console.error("[compact] summarize failed:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Where the digest runs: config, never a guessed channel id. */
export function compactChannel(): string | null {
  return runtime.mainChannel ?? runtime.helpChannel ?? null;
}

/**
 * Generate and store the compact for one local day (default: the day that just ended).
 * Silent on a quiet day — no row, not an empty one.
 */
export async function generateDailyCompact(daysAgo = 1, channel = compactChannel()): Promise<boolean> {
  if (!channel) {
    console.warn("[compact] HANNES_MAIN_CHANNEL unset — skipping daily compact");
    return false;
  }
  const { startSec, endSec, dateStr } = localDayRangeUnix(runtime.compactTz, daysAgo);
  try {
    const msgs = await fetchChannelMessages(app.client, channel, startSec, endSec);
    if (!msgs.length) return false;
    const summary = await summarizeMessages(app.client, msgs);
    if (!summary) return false;
    await db()
      .from(TABLE)
      .upsert({ channel_id: channel, compact_date: dateStr, summary, message_count: msgs.length }, { onConflict: "channel_id,compact_date" });
    console.log(`[compact] stored ${dateStr} for ${channel} (${msgs.length} messages)`);
    return true;
  } catch (e) {
    console.error("[compact] generate failed:", e instanceof Error ? e.message : String(e));
    return false;
  }
}

/**
 * The stored compact for a local date.
 *
 * `safeCompactSummary` again on the way out, so a row written before the filter existed (or
 * by a different build) is cleaned on read rather than posted as-is.
 */
export async function getStoredCompact(dateStr: string, channel = compactChannel()): Promise<{ summary: string; messageCount: number } | null> {
  if (!channel) return null;
  const { data } = await db().from(TABLE).select("summary, message_count").eq("channel_id", channel).eq("compact_date", dateStr).maybeSingle();
  if (!data) return null;
  const row = data as { summary: string; message_count: number | string };
  const summary = safeCompactSummary(row.summary);
  if (!summary) return null;
  return { summary, messageCount: Number(row.message_count ?? 0) };
}

/** A day in progress has no stored row, so `hannes:compact` computes it live. */
export async function computeCompactSince(daysAgo: number, channel = compactChannel()): Promise<{ summary: string; messageCount: number } | null> {
  if (!channel) return null;
  const { startSec, endSec } = localDayRangeUnix(runtime.compactTz, daysAgo);
  const msgs = await fetchChannelMessages(app.client, channel, startSec, Math.min(endSec, Math.floor(Date.now() / 1000)));
  if (!msgs.length) return null;
  const summary = await summarizeMessages(app.client, msgs);
  if (!summary) return null;
  return { summary, messageCount: msgs.length };
}

/** Ms until the next configured hour:minute in the configured timezone. */
export function msUntilNextCompact(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: runtime.compactTz,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const nowSec = (get("hour") % 24) * 3600 + get("minute") * 60 + get("second");
  let untilSec = runtime.compactHour * 3600 + runtime.compactMinute * 60 - nowSec;
  if (untilSec <= 0) untilSec += 24 * 3600;
  return untilSec * 1000;
}

let started = false;

/**
 * Start the daily loop. It reschedules itself after every run, so one throw doesn't end the
 * feature for the life of the process, and the delay is recomputed each time so a DST change
 * shifts the run with the local clock.
 */
export function scheduleDailyCompact(): void {
  if (started) return;
  started = true;
  if (!compactChannel()) {
    console.warn("[compact] no main or help channel configured — daily compacts are off");
    return;
  }
  const arm = () => {
    const timer = setTimeout(() => {
      Promise.resolve()
        .then(() => generateDailyCompact(1))
        .catch((e) => console.error("[compact] run failed:", e instanceof Error ? e.message : String(e)))
        .finally(arm);
    }, msUntilNextCompact());
    timer.unref?.();
  };
  arm();
}

/** Test seam: the loop is a single self-rescheduling timeout, so reset it between runs. */
export function _resetCompactSchedulerForTests(): void {
  started = false;
}
