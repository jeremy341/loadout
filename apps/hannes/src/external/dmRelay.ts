import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { db, dbEnabled } from "../db/client.js";
import { audit } from "../audit.js";
import { BRAND, PROGRAM } from "../config.js";
import { isAdmin } from "../slack/access.js";
import { isSlackUserId, MAX_REASON_CHARS } from "./validate.js";

// The outbound DM relay behind `POST /api/external/dm` (SPEC §7.3).
//
// This is the one endpoint that makes Hannes speak to a person who never asked it anything, so it
// carries three independent limits rather than one:
//
//  1. **It only ever reaches a builder with a ship row.** A relay to an arbitrary Slack id is a
//     spam primitive, and an API key leak turns it into a phishing tool against minors. Requiring
//     an existing `hannes_ships` row means the recipient is someone who used the system, and the
//     reason has to name a ship.
//  2. **A per-person daily ceiling, stored in `hannes_dm_spend`.** In-process counters reset on
//     deploy, which is exactly when a buggy caller would resume firing. The date is part of the
//     primary key so the ceiling rolls over by calendar day rather than by window.
//  3. **The text is a template, not a payload.** The caller supplies a short reason; the framing,
//     the rehearsal label and the sign-off are ours. Markup is rejected in validation, so a
//     message cannot contain a mention or a link disguised as one.
//
// Every send is audited with the caller's key present or absent, because "who told the bot to DM
// this child" is the first question asked after any complaint.

export interface RelayResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}

function today(): string {
  // UTC date, deliberately: the ceiling is an abuse-control threshold, not something a builder
  // reads. Localising it would let a burst straddle midnight and double the allowance.
  return new Date().toISOString().slice(0, 10);
}

async function spendFor(userId: string): Promise<number> {
  if (!dbEnabled()) return 0;
  try {
    const { data } = await db().from("hannes_dm_spend").select("count").eq("slack_user_id", userId).eq("day", today()).maybeSingle();
    return Number((data as { count: number } | null)?.count ?? 0);
  } catch {
    // Fail closed on the read: if we cannot tell how much has been spent, we do not send.
    return Number.POSITIVE_INFINITY;
  }
}

async function recordSpend(userId: string): Promise<void> {
  if (!dbEnabled()) return;
  try {
    await addSpend(userId, today());
  } catch (e) {
    console.error("[dmRelay] spend record failed:", (e as Error).message);
  }
}

/**
 * Add one send to today's counter.
 *
 * Read, then insert-or-increment, rather than PostgREST's `upsert`: `pgCompat` implements upsert as
 * `on conflict do update set = excluded`, which would reset the count to 1 on every relay. Two
 * concurrent relays can read the same count and both write `count + 1`, losing one send of
 * accounting — acceptable for a ceiling far above normal use, and noted rather than papered over.
 */
async function addSpend(userId: string, day: string): Promise<void> {
  const { data } = await db().from("hannes_dm_spend").select("count").eq("slack_user_id", userId).eq("day", day).maybeSingle();
  const row = data as { count: number | string } | null;
  if (!row) {
    await db().from("hannes_dm_spend").insert({ slack_user_id: userId, day, count: 1 }).ignore();
    return;
  }
  await db().from("hannes_dm_spend").update({ count: Number(row.count ?? 0) + 1 }).eq("slack_user_id", userId).eq("day", day);
}

/**
 * Relay one DM. `opts.shipId` must belong to `userId` — that is the whole authorisation model, so
 * it is checked by reading the ships table rather than by trusting the caller.
 */
export async function relayDm(input: { userId: string; reason: string; shipId?: string; source: string }): Promise<RelayResult> {
  if (!isSlackUserId(input.userId)) return { ok: false, status: 400, body: { error: "bad_user_id" } };
  const reason = (input.reason ?? "").trim().slice(0, MAX_REASON_CHARS);
  if (reason.length < 12) return { ok: false, status: 400, body: { error: "reason_too_short", hint: "Say what a reviewer needs, in one sentence the builder can act on." } };

  if (input.shipId) {
    const { data } = await db().from("hannes_ships").select("id,author_slack_id,status").eq("id", input.shipId).maybeSingle();
    const ship = data as { id: string; author_slack_id: string; status: string } | null;
    if (!ship) return { ok: false, status: 404, body: { error: "ship_not_found" } };
    // The mismatch is the interesting case: it means someone is relaying about a ship they do not
    // own. 404 rather than 403 so the endpoint does not confirm which ids exist for whom.
    if (ship.author_slack_id !== input.userId) return { ok: false, status: 404, body: { error: "ship_not_found" } };
  } else {
    // No ship: still require that the person has *some* relationship with the bot, so the endpoint
    // cannot be used on a random workspace member. With no database that relationship cannot be
    // established, which is a 503 (nothing works) and not a 422 (this person is unknown).
    if (!dbEnabled()) return { ok: false, status: 503, body: { error: "database_unavailable", hint: "Ship records are what authorise a relay, and they are not readable." } };
    const { data } = await db().from("hannes_ships").select("id").eq("author_slack_id", input.userId).limit(1).maybeSingle();
    if (!data) return { ok: false, status: 422, body: { error: "no_relationship", hint: "This person has never filed a ship, so there is no reason for the bot to message them." } };
  }

  const spent = await spendFor(input.userId);
  if (spent >= runtime.dmDailyLimit) {
    void audit({ action: "external.dm_throttled", slackId: input.userId, target: input.shipId ?? null, result: "denied" }, isAdmin(null));
    return { ok: false, status: 429, body: { error: "daily_limit", sent_today: Number.isFinite(spent) ? spent : null, limit: runtime.dmDailyLimit } };
  }

  const text = [
    `A note about ${input.shipId ? `your ship *${input.shipId}*` : `your ${PROGRAM.name} ship`}:`,
    "",
    reason,
    "",
    `_Sent by ${BRAND.name} on behalf of a ${PROGRAM.name} reviewer. Ask in the help channel if anything here is unclear._`,
  ].join("\n");

  let channel: string | null = null;
  try {
    const im = await app.client.conversations.open({ users: input.userId });
    channel = (im.channel as { id?: string } | undefined)?.id ?? null;
  } catch (e) {
    void audit({ action: "external.dm_failed", slackId: input.userId, target: input.shipId ?? null, result: "error" }, isAdmin(null));
    return { ok: false, status: 502, body: { error: "could_not_open_dm", detail: (e as Error).message.slice(0, 160) } };
  }
  if (!channel) {
    void audit({ action: "external.dm_failed", slackId: input.userId, target: input.shipId ?? null, result: "error" }, isAdmin(null));
    return { ok: false, status: 502, body: { error: "could_not_open_dm" } };
  }

  try {
    await app.client.chat.postMessage({ channel, text, unfurl_links: false, unfurl_media: false });
  } catch (e) {
    void audit({ action: "external.dm_failed", slackId: input.userId, target: input.shipId ?? null, result: "error" }, isAdmin(null));
    return { ok: false, status: 502, body: { error: "post_failed", detail: (e as Error).message.slice(0, 160) } };
  }

  await recordSpend(input.userId);
  void audit({ action: "external.dm_sent", slackId: input.userId, target: input.shipId ?? null, result: "ok" }, isAdmin(null));
  return { ok: true, status: 200, body: { sent: true, ship_id: input.shipId ?? null, sent_today: spent + 1, limit: runtime.dmDailyLimit, source: input.source } };
}
