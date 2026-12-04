// Ship flow logic (SPEC §6.5), kept apart from the Slack handlers so the rules — helpers
// only, reason required, hours bounded, nothing ever auto-accepted — can be driven with a
// fake client and no socket.
//
// Two things are deliberate throughout:
//   * The status change is the atomic part (`transition` puts the old status in the WHERE),
//     so two helpers clicking at once produce one decision and one notification.
//   * Notifications never claim to be what they are not: the illustration is an
//     illustration, the label says the submissions window has not opened, and hours are
//     labelled claimed or approved and never "verified".

import type { WebClient } from "@slack/web-api";
import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { audit } from "../audit.js";
import { isAdmin, isHelper } from "../slack/access.js";
import { factNumber, loadFacts } from "../loadout/facts.js";
import { fmtHours, fmtOre, publishGates } from "../loadout/calculators.js";
import { truncate } from "../slack/escape.js";
import { NAMED_SEND_BACK_REASON, PROGRAM } from "../config.js";
import { db } from "../db/client.js";
import {
  ERAS_BONUS_URL,
  REHEARSAL_LABEL,
  REVIEW_EARN_URL,
  REVIEW_FEEDBACK_URL,
  REVIEW_STAGES_URL,
  SHIPPING_CHECKLIST_URL,
  TIME_SETUP_URL,
  TRACKING_URL,
  isTerminal,
  type ShipRow,
} from "./types.js";
import { cardTs, getShip, listJournal, shipNumbers, transition } from "./store.js";
import { countJournal } from "./store.js";
import { shipCardBlocks, shipCardText } from "./blocks.js";
import { journalWarning, resubmitWarning, validateApprovedHours, validateSendBackReason } from "./validate.js";
import type { ShipOp } from "./store.js";

export interface FlowResult {
  op: ShipOp;
  message: string;
  ship?: ShipRow;
  /** Set when a builder notification could not be delivered, so the reply says so. */
  notifyFailed?: boolean;
}

/** `accepted` and `withdrawn` are terminal; nothing here moves a ship out of them. Lives in
 *  `types.js` beside `TERMINAL_STATUSES` so it can be imported without the Slack transport; re-exported
 *  here for the callers that reach for it through the flow. */
export { isTerminal };

/**
 * The Ore/XP illustration for a given hour figure.
 *
 * Computed from the runtime facts, so the numbers track the docs page rather than this
 * file. Any rate that fails to parse drops its line: a payout-shaped number with no source
 * is the worst possible thing to show next to a review action, and one missing line is a
 * visible, honest gap.
 */
export async function oreIllustration(hours: number, eraProject: boolean, eraBonusAlreadyPaid: boolean): Promise<string> {
  const f = await loadFacts();
  publishGates(f);
  const perHour = factNumber(f, "ore.per_hour");
  const xpPerHour = factNumber(f, "xp.per_hour");
  const eraPct = factNumber(f, "era.bonus_percent");
  const eraPoints = factNumber(f, "era.points_per_hour");

  const paysBonus = eraProject && !eraBonusAlreadyPaid && eraPct !== null;
  const lines: string[] = [];
  if (perHour !== null) {
    const base = hours * perHour;
    const bonus = paysBonus ? base * (eraPct as number) : 0;
    lines.push(`*Illustration at the published rates:* ${fmtOre(base)} Ore base${paysBonus ? ` + ${fmtOre(bonus)} Era bonus (${fmtHours((eraPct as number) * 100)}%)` : eraProject && eraBonusAlreadyPaid ? ` · Era bonus already paid on this project, so not added again` : ""} = *${fmtOre(base + bonus)} Ore*`);
  }
  if (xpPerHour !== null) lines.push(`${fmtOre(hours * xpPerHour)} Track XP`);
  if (eraPoints !== null) lines.push(`${fmtOre(hours * eraPoints)} Era Points`);
  if (!lines.length) return "";

  return [
    `⛏ ${lines.join(" · ")}`,
    `_${fmtHours(hours)} × the published rates (${PROGRAM.site}${REVIEW_EARN_URL}). An illustration, not a payout: payout timing is still listed as unsettled and submissions have not opened._`,
  ].join("\n");
}

/**
 * Submit a draft (or a sent-back ship) for review. Author-only, never from a terminal
 * state, and the two journal warnings ride along on the card so the helper sees them with
 * the work rather than after deciding.
 */
export async function submitShip(shipId: string, actorSlackId: string, client: WebClient = app.client): Promise<FlowResult> {
  const ship = await getShip(shipId);
  if (!ship) return { op: "not_found", message: `I don't have a ship called ${shipId}.` };
  if (ship.author_slack_id !== actorSlackId) {
    void audit({ action: "ships.submit", slackId: actorSlackId, target: shipId, result: "denied" }, isAdmin(actorSlackId));
    return { op: "denied", message: "Only the builder who started a ship can submit it." };
  }
  if (isTerminal(ship)) return { op: "conflict", message: `${shipId} is ${ship.status}. That's a finished state.` };
  if (ship.status === "submitted") return { op: "conflict", message: `${shipId} is already in front of a helper.` };

  const isResubmit = ship.status === "sent_back";
  const f = await loadFacts();
  const entries = await countJournal(ship.id);
  const numbers = shipNumbers(ship);
  const warnings = [
    journalWarning(numbers.claimed, entries, factNumber(f, "journal.hours_per_entry")),
    isResubmit ? resubmitWarning(numbers.claimed, await getShip(ship.previous_ship_id ?? ""), factNumber(f, "ship.resubmit_min_hours")) : null,
  ].filter(Boolean) as string[];

  const moved = await transition(
    ship.id,
    ["draft", "sent_back"],
    "submitted",
    { submitted_at: new Date().toISOString() },
    { slackId: actorSlackId, decision: isResubmit ? "resubmit" : undefined, reason: isResubmit ? "Resubmitted after a send-back." : null },
  );
  if (moved.op !== "ok" || !moved.row) {
    return { op: moved.op, message: moved.op === "conflict" ? `${shipId} changed status just now — run it again to see where it stands.` : `I couldn't record ${shipId} as submitted.` };
  }

  await postShipCard(moved.row, client, { journalCount: entries, warnings });
  const notify = await notifyBuilder(
    client,
    moved.row,
    isResubmit
      ? `Your ship ${shipId} is back in front of a helper with the same reference — not a new one.`
      : `Your ship ${shipId} — *${truncate(ship.project_name, 80)}* — is recorded as *submitted*. A helper can look at it in ${shipsChannelMention()}.`,
  );
  return {
    op: "ok",
    message: `Recorded ${shipId} as submitted.${warnings.length ? ` I also left ${warnings.length === 1 ? "a note" : "notes"} for the helper about the journal.` : ""}${notify ? "" : " (I couldn't DM you — the card in the ships channel has the state.)"}`,
    ship: moved.row,
    notifyFailed: !notify,
  };
}

function shipsChannelMention(): string {
  return runtime.shipsChannel ? `<#${runtime.shipsChannel}|the ships channel>` : "the ships channel";
}

/**
 * Post the ship card into the ships channel and remember its ts so a later decision can
 * replace the review buttons with the outcome. Returns the ts, or null when the channel is
 * unconfigured or the post failed — the ship row is already written either way.
 */
export async function postShipCard(
  ship: ShipRow,
  client: WebClient = app.client,
  extra: { journalCount?: number; warnings?: string[] } = {},
): Promise<string | null> {
  const channel = runtime.shipsChannel;
  if (!channel) {
    console.warn("[ships] HANNES_SHIPS_CHANNEL is unset — ship recorded, card not posted");
    return null;
  }
  try {
    const illustration = await oreIllustration(Number(ship.claimed_hours ?? 0), ship.era_project, ship.era_bonus_paid);
    const res = await client.chat.postMessage({
      channel,
      text: shipCardText(ship),
      blocks: shipCardBlocks(ship, { ...extra, illustration, canReview: true }) as never,
      unfurl_links: false,
      unfurl_media: false,
    });
    const ts = res.ts ?? null;
    // The card ts is what `editCard` needs to replace the buttons, so it is worth a
    // best-effort write; a lost ts only costs a follow-up reply instead.
    if (ts) await db().from("hannes_ships").update({ card_ts: ts, channel_id: channel }).eq("id", ship.id).ignore("ship card ts");
    return ts;
  } catch (e) {
    console.error("[ships] card post failed:", (e as Error).message);
    return null;
  }
}

/**
 * Accept a ship. Helper-only; approved hours are required, numeric and bounded by the
 * claim; the illustration is recorded and the Era bonus is paid at most once per ship.
 */
export async function acceptShip(shipId: string, helperSlackId: string, approvedHoursInput: string | number, client: WebClient = app.client): Promise<FlowResult> {
  if (!(await isHelper(helperSlackId))) {
    void audit({ action: "ships.accept", slackId: helperSlackId, target: shipId, result: "denied" }, false);
    return { op: "denied", message: "Only a helper can accept a ship. If you think you should be one, ask in the `#${PROGRAM.helpChannelName}` channel." };
  }
  const ship = await getShip(shipId);
  if (!ship) return { op: "not_found", message: `I don't have a ship called ${shipId}.` };
  if (ship.status !== "submitted") {
    return { op: "conflict", message: `${shipId} is ${ship.status}. Only a submitted ship can be accepted, and nothing here is automatic — you decide.` };
  }

  const v = validateApprovedHours(approvedHoursInput, Number(ship.claimed_hours ?? 0));
  if (!v.ok) return { op: "invalid", message: v.error ?? "Approved hours are required." };
  const approved = Number(v.value);
  const numbers = shipNumbers(ship);

  const f = await loadFacts();
  const perHour = factNumber(f, "ore.per_hour");
  const xpPerHour = factNumber(f, "xp.per_hour");
  const eraPct = factNumber(f, "era.bonus_percent");
  const eraPoints = factNumber(f, "era.points_per_hour");
  // Once per project (SPEC §6.5 C5). The flag lives on the row, so a resubmission of the
  // same ship after a send-back can't collect it twice, and the reason is written down.
  const paysBonus = ship.era_project && !ship.era_bonus_paid && eraPct !== null;
  const bonus = paysBonus && perHour !== null ? approved * perHour * (eraPct as number) : 0;

  const moved = await transition(
    ship.id,
    "submitted",
    "accepted",
    {
      approved_hours: approved,
      base_ore: perHour === null ? null : approved * perHour,
      era_bonus_ore: paysBonus ? bonus : 0,
      total_ore: perHour === null ? null : approved * perHour + bonus,
      track_xp: xpPerHour === null ? null : Math.round(approved * xpPerHour),
      era_points: eraPoints === null ? null : Math.round(approved * eraPoints),
      era_bonus_paid: ship.era_bonus_paid || paysBonus,
      decided_at: new Date().toISOString(),
    },
    {
      slackId: helperSlackId,
      decision: "accept",
      approvedHours: approved,
      reason: paysBonus ? null : ship.era_project ? "Era bonus already paid on this project." : null,
    },
  );
  if (moved.op !== "ok" || !moved.row) {
    return { op: moved.op, message: moved.op === "conflict" ? `${shipId} was already decided by another helper — run /hannes-list to see where it stands.` : `I couldn't record ${shipId} as accepted.` };
  }

  const illustration = await oreIllustration(approved, ship.era_project, !paysBonus && ship.era_bonus_paid);
  await editCard(moved.row, client, `Accepted by <@${helperSlackId}> at ${fmtHours(approved)} approved hours.`, illustration);
  const notify = await notifyBuilder(
    client,
    moved.row,
    [
      `${shipId} — *${truncate(ship.project_name, 80)}* — is recorded as accepted at *${fmtHours(approved)} approved hours* (you claimed ${fmtHours(numbers.claimed)}).`,
      illustration,
      REHEARSAL_LABEL,
    ].join("\n\n"),
  );
  return {
    op: "ok",
    message: `Recorded ${shipId} as accepted at ${fmtHours(approved)} approved hours.${approved < numbers.claimed ? ` Fewer than you claimed — that's normal, see ${PROGRAM.site}${TRACKING_URL}.` : ""}${notify ? "" : " (I couldn't DM the builder; the card shows the outcome.)"}`,
    ship: moved.row,
    notifyFailed: !notify,
  };
}

/**
 * Send a ship back. Helper-only, and the reason is mandatory and must read as a sentence:
 * `validateSendBackReason` refuses a bare dimension word.
 */
export async function sendShipBack(shipId: string, helperSlackId: string, reason: string, dimensions: string[] = [], client: WebClient = app.client): Promise<FlowResult> {
  if (!(await isHelper(helperSlackId))) {
    void audit({ action: "ships.send_back", slackId: helperSlackId, target: shipId, result: "denied" }, false);
    return { op: "denied", message: "Only a helper can send a ship back." };
  }
  const check = validateSendBackReason(reason);
  if (!check.ok) return { op: "invalid", message: check.error ?? "A written reason is required." };

  const ship = await getShip(shipId);
  if (!ship) return { op: "not_found", message: `I don't have a ship called ${shipId}.` };
  if (ship.status !== "submitted") return { op: "conflict", message: `${shipId} is ${ship.status}. Only a submitted ship can be sent back.` };

  const trimmed = reason.trim().slice(0, 1500);
  const moved = await transition(ship.id, "submitted", "sent_back", { decided_at: new Date().toISOString() }, {
    slackId: helperSlackId,
    decision: "send_back",
    reason: trimmed,
    dimensions,
  });
  if (moved.op !== "ok" || !moved.row) {
    return { op: moved.op, message: moved.op === "conflict" ? `${shipId} was already decided by another helper.` : `I couldn't record ${shipId} as sent back.` };
  }

  await editCard(moved.row, client, `Sent back by <@${helperSlackId}>.`, `*Reason:* ${trimmed.replace(/\n/g, "\n")}`);
  const notify = await notifyBuilder(
    client,
    moved.row,
    [
      `${shipId} — *${truncate(ship.project_name, 80)}* — came back. The reason, from <@${helperSlackId}>, verbatim:`,
      `> ${trimmed.replace(/\n/g, "\n> ")}`,
      dimensions.length ? `*Dimensions:* ${dimensions.join(", ")}` : "",
      `Add what's missing and send it back in — same reference, not a new ship. Your hours stay in your records while you do that.`,
      REHEARSAL_LABEL,
      `${PROGRAM.site}${REVIEW_FEEDBACK_URL}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  void audit({ action: "ships.send_back", slackId: helperSlackId, target: shipId, result: "ok", meta: { dimensions: dimensions.length } }, false);
  return { op: "ok", message: `Sent ${shipId} back with the reason recorded.${notify ? "" : " (I couldn't DM the builder; the card shows it.)"}`, ship: moved.row, notifyFailed: !notify };
}

/** Withdraw. Author-only, and only from `draft` or `sent_back`. */
export async function withdrawShip(shipId: string, actorSlackId: string, client: WebClient = app.client): Promise<FlowResult> {
  const ship = await getShip(shipId);
  if (!ship) return { op: "not_found", message: `I don't have a ship called ${shipId}.` };
  if (ship.author_slack_id !== actorSlackId) {
    void audit({ action: "ships.withdraw", slackId: actorSlackId, target: shipId, result: "denied" }, isAdmin(actorSlackId));
    return { op: "denied", message: "Only the builder who started a ship can withdraw it." };
  }
  if (ship.status !== "draft" && ship.status !== "sent_back") {
    return { op: "conflict", message: `A ${ship.status} ship can't be withdrawn. Withdraw from draft, or after a send-back.` };
  }
  const moved = await transition(ship.id, ["draft", "sent_back"], "withdrawn", { decided_at: new Date().toISOString() }, {
    slackId: actorSlackId,
    decision: "withdraw",
    reason: "Withdrawn by the builder.",
  });
  if (moved.op !== "ok") return { op: moved.op, message: `I couldn't withdraw ${shipId}.` };
  await editCard(moved.row ?? ship, client, `Withdrawn by <@${actorSlackId}>.`, "");
  return { op: "ok", message: `Withdrew ${shipId}. Nothing was accepted and no hours were recorded as approved.`, ship: moved.row };
}

/**
 * Replace the card's review buttons with the outcome. If the card can't be edited (an
 * older message, or a lost ts) the outcome goes as a thread reply instead, so the channel
 * always ends up showing the true state.
 */
async function editCard(ship: ShipRow, client: WebClient, note: string, illustration = ""): Promise<void> {
  const channel = runtime.shipsChannel;
  const ts = cardTs(ship);
  if (!channel || !ts) return;
  const text = [shipCardText(ship), note, illustration, REHEARSAL_LABEL].filter(Boolean).join("\n");
  try {
    await client.chat.update({
      channel,
      ts,
      text,
      blocks: shipCardBlocks(ship, { canReview: false, illustration: [note, illustration].filter(Boolean).join("\n") }) as never,
    });
  } catch {
    await client.chat
      .postMessage({ channel, thread_ts: ts, text: `${note}${illustration ? `\n${illustration}` : ""} ${REHEARSAL_LABEL}`, unfurl_links: false })
      .catch(() => {});
  }
}

/**
 * Tell the builder. DM first; on failure fall back to a thread reply on the card, because
 * the alternative is a silent success. Returns whether the DM landed.
 */
async function notifyBuilder(client: WebClient, ship: ShipRow, text: string): Promise<boolean> {
  try {
    const open = await client.conversations.open({ users: ship.author_slack_id });
    const channel = open.channel?.id;
    if (!channel) throw new Error("no im channel");
    await client.chat.postMessage({ channel, text, unfurl_links: false, unfurl_media: false });
    return true;
  } catch (e) {
    console.warn("[ships] builder DM failed:", (e as Error).message);
    const cardChannel = runtime.shipsChannel;
    const ts = cardTs(ship);
    if (cardChannel && ts) {
      await client.chat
        .postMessage({ channel: cardChannel, thread_ts: ts, text: `<@${ship.author_slack_id}> ${truncate(text.replace(/_[^_]*_/g, ""), 2000)} ${REHEARSAL_LABEL}`, unfurl_links: false })
        .catch(() => {});
    }
    return false;
  }
}

/** The reviewer's quick reference, for `/hannes-review`. Every line is a published rule. */
export function reviewCheatsheet(): string[] {
  return [
    `A ship comes back *with a short written reason*, and that reason is what the builder acts on. ${PROGRAM.site}${REVIEW_STAGES_URL}`,
    `Say which dimension mattered — Originality, Technical Depth, Execution, or Documentation. ${PROGRAM.site}${REVIEW_STAGES_URL}`,
    `"${NAMED_SEND_BACK_REASON}" is the one reviewer reason the docs name outright. ${PROGRAM.site}/docs/tracks#one-project-one-track`,
    `Approving part of a ship is normal: tracked, journaled and approved work are three different things. ${PROGRAM.site}${TRACKING_URL}`,
    `A repeat ship needs at least the published number of new approved hours, and hours already paid for an earlier ship stay out of it. ${PROGRAM.site}${SHIPPING_CHECKLIST_URL}`,
    `The Era bonus is once per project, so resubmitting after a send-back doesn't pay it again. ${PROGRAM.site}${ERAS_BONUS_URL}`,
    `Claimed hours are self-reported and nothing here is time-tracking proof. ${PROGRAM.site}${TIME_SETUP_URL}`,
    `Nothing recorded here is a submission to LOADOUT. ${REHEARSAL_LABEL}`,
  ];
}

/** Journal entries behind a ship, for `/hannes-journal` and the card's count. */
export async function journalFor(shipId: string): Promise<{ count: number; entries: Awaited<ReturnType<typeof listJournal>> }> {
  const entries = await listJournal(shipId);
  return { count: entries.length, entries };
}
