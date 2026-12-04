// `hannes:journal` and `hannes:hours` — the out-of-band recording commands (SPEC §6.5).
//
// The line these must never cross is the one the docs draw: a journal entry is a record you
// wrote, not proof anyone verified. `/docs/time-setup` names Hackatime and Lapse as the
// evidence a reviewer can check, and those connections are not live, so Hannes states that
// on every hours write rather than letting a number look like a timesheet. The wording is a
// constant, and `test/ships.test.ts` asserts it appears — a paraphrase written later by
// someone tidying the file would quietly turn a disclaimer into a claim.

import type { WebClient } from "@slack/web-api";
import { app } from "../slack/app.js";
import { factNumber, loadFacts } from "../loadout/facts.js";
import { fmtHours } from "../loadout/calculators.js";
import { JOURNAL_HOURS_KEY, PROGRAM } from "../config.js";
import { truncate } from "../slack/escape.js";
import { addJournal, countJournal, findOpenDraft, getShip, listJournal, upsertDraft } from "./store.js";
import { expectedJournalEntries, journalWarning } from "./validate.js";
import {
  HOURS_DISCLAIMER,
  JOURNAL_EVIDENCE_URL,
  JOURNAL_HOW_URL,
  NO_DOUBLE_COUNT_URL,
  REHEARSAL_LABEL,
  TEAM_HOURS_URL,
  TIME_SETUP_URL,
  TRACKING_URL,
  type ShipRow,
} from "./types.js";

export const MAX_JOURNAL_CHARS = 2000;
// The verbatim §6.5 sentence now lives in `types.js`, beside `REHEARSAL_LABEL`, so the wording is
// assertable without importing the Slack app. Re-exported because callers reach for it through here.
export { HOURS_DISCLAIMER };

export interface InlineResult {
  /** The reply text. Empty means the event was not ours and the handler stays silent. */
  text: string;
  /** True when something was actually written. */
  wrote: boolean;
}

/**
 * Resolve which ship a recording command applies to: `ship-12` when named, otherwise the
 * sender's own open draft. Never someone else's ship — a journal entry is authored by the
 * person who did the work (`/docs/tracking#no-double-counting`).
 */
export async function resolveTarget(authorSlackId: string, arg: string): Promise<{ ship?: ShipRow; error?: string }> {
  const named = arg.match(/ship-\d+/i)?.[0];
  if (named) {
    const ship = await getShip(named.toLowerCase());
    if (!ship) return { error: `I don't have a ship called ${named}.` };
    if (ship.author_slack_id !== authorSlackId) return { error: "That isn't your ship. Teammates record their own hours and journal." };
    if (ship.status === "accepted" || ship.status === "withdrawn") return { error: `${ship.id} is ${ship.status}, so it's closed to new entries.` };
    return { ship };
  }
  const draft = await findOpenDraft(authorSlackId);
  if (!draft) return { error: `You don't have an open ship draft. Start one with /hannes-ship, then record against it.` };
  return { ship: draft };
}

/**
 * `hannes:journal [text]` — append an entry.
 *
 * With no text it explains what a useful entry looks like instead of writing an empty row.
 * The 8-hour rule comes back as a warning attached to the reply, never a refusal: the docs
 * say tracked, journaled and approved figures "can differ".
 */
export async function journalCommand(rest: string, authorSlackId: string, client: WebClient = app.client): Promise<InlineResult> {
  const body = rest.trim();
  const target = await resolveTarget(authorSlackId, body);
  if (target.error) return { text: target.error, wrote: false };
  const ship = target.ship as ShipRow;

  const entry = body.replace(/ship-\d+/i, "").trim();
  if (!entry) {
    return {
      text: [
        `Nothing to record for ${ship.id}. Add the text after the command:`,
        "`hannes:journal wrote the modbus reader, then found it dropped frames above 50 Hz and halved the poll rate`",
        `What a reviewer looks for is in the docs: ${PROGRAM.site}${JOURNAL_HOW_URL} and ${PROGRAM.site}${JOURNAL_EVIDENCE_URL}.`,
        `Count each stretch of work once and record your own contribution: ${PROGRAM.site}${NO_DOUBLE_COUNT_URL}`,
      ].join("\n"),
      wrote: false,
    };
  }
  if (entry.length > MAX_JOURNAL_CHARS) {
    return { text: `That's ${entry.length} characters — entries cap at ${MAX_JOURNAL_CHARS}. Split it across two, that's normal.`, wrote: false };
  }

  const claimed = Number(ship.claimed_hours ?? 0) || null;
  const op = await addJournal(ship.id, authorSlackId, entry, claimed);
  if (op !== "ok") return { text: `I couldn't save that entry (${op}). Your text is above, copy it if you retry.\n> ${truncate(entry, 600)}`, wrote: false };

  const entries = await countJournal(ship.id);
  const f = await loadFacts();
  const perEntry = factNumber(f, JOURNAL_HOURS_KEY);
  const lines = [`Journaled on ${ship.id} — entry ${entries}. ${REHEARSAL_LABEL}`];
  const warn = journalWarning(Number(ship.claimed_hours ?? 0), entries, perEntry);
  if (warn) lines.push(warn);
  if (claimed) {
    lines.push(`Your ${fmtHours(Number(ship.claimed_hours ?? 0))} claimed hours are ${claimed === 0 ? "unset" : "what you wrote yourself"}; a reviewer decides approved hours. ${PROGRAM.site}${TRACKING_URL}`);
  } else {
    lines.push(`No claimed hours recorded yet: \`hannes:hours 12\`. ${PROGRAM.site}${TIME_SETUP_URL}`);
  }
  // Entries on a project page are public by default, so the builder hears that from the bot
  // that just wrote one, rather than discovering it at review time.
  lines.push(`Journal entries on a project page are public by default. ${PROGRAM.site}${TRACKING_URL}`);
  return { text: lines.join("\n\n"), wrote: true };
}

/**
 * `hannes:hours [n]` — record claimed hours on the open draft.
 *
 * Always ends with `HOURS_DISCLAIMER`, whatever else the reply says, including the refusal
 * paths: the point is that nobody can mistake this field for verified time.
 */
export async function hoursCommand(rest: string, authorSlackId: string, _client: WebClient = app.client): Promise<InlineResult> {
  const target = await resolveTarget(authorSlackId, rest);
  if (target.error) return { text: `${target.error}\n${HOURS_DISCLAIMER} ${PROGRAM.site}${TIME_SETUP_URL}`, wrote: false };
  const ship = target.ship as ShipRow;

  const raw = rest.replace(/ship-\d+/i, "").trim();
  const n = Number(raw.replace(/,/g, "").replace(/\bhrs?\b|\bhours?\b/i, "").trim());
  if (!raw || !Number.isFinite(n) || n < 0) {
    return {
      text: [`Say how many hours, e.g. \`hannes:hours 12\`. Decimals are fine (\`7.5\`).`, HOURS_DISCLAIMER, `${PROGRAM.site}${TIME_SETUP_URL}`].join("\n"),
      wrote: false,
    };
  }
  // 2,000 is the column's ceiling, not a program rule about how much anyone may work.
  if (n > 2000) {
    return { text: `\`${fmtHours(n)}\` is past the field's 2,000 limit — that's the storage ceiling, not a rule about how long you're allowed to build. Split the work across ships or versions.`, wrote: false };
  }

  const res = await upsertDraft({ authorSlackId, values: { claimed_hours: n } });
  if (res.op !== "ok" || !res.row) return { text: `I couldn't record that (${res.op}).`, wrote: false };
  const row = res.row;

  const f = await loadFacts();
  const perEntry = factNumber(f, JOURNAL_HOURS_KEY);
  const entries = await countJournal(row.id);
  const lines = [`Claimed hours for ${row.id}: *${fmtHours(n)}*. ${REHEARSAL_LABEL}`];
  if (perEntry !== null) {
    const expected = expectedJournalEntries(n, perEntry) ?? 0;
    const gap = expected - entries;
    lines.push(
      gap > 0
        ? `At the published rate of one entry per ${fmtHours(perEntry)} hours that's *${expected} entries*, and you have ${entries} — about ${gap} short. Not a block: ${PROGRAM.site}${TRACKING_URL}`
        : `You have ${entries} entries against the ${expected} that rate implies. Solid.`,
    );
  }
  lines.push(HOURS_DISCLAIMER);
  lines.push(`${PROGRAM.site}${TIME_SETUP_URL} · teammates: ${PROGRAM.site}${TEAM_HOURS_URL}`);
  return { text: lines.join("\n\n"), wrote: true };
}

/** Recent entries, for `/hannes-journal ship-12`. */
export async function journalSummary(ship: ShipRow, limit = 5): Promise<string> {
  const entries = await listJournal(ship.id);
  if (!entries.length) return `${ship.id} has no journal entries yet. ${PROGRAM.site}${JOURNAL_HOW_URL}`;
  const shown = entries.slice(-limit);
  const f = await loadFacts();
  const warn = journalWarning(Number(ship.claimed_hours ?? 0), entries.length, factNumber(f, JOURNAL_HOURS_KEY));
  return [
    `${ship.id} — ${entries.length} entr${entries.length === 1 ? "y" : "ies"}, newest last:`,
    ...shown.map((e) => `• ${truncate(String(e.body ?? ""), 200)}${e.hours_claimed ? ` (${fmtHours(Number(e.hours_claimed))}h)` : ""}`),
    warn ?? "",
    HOURS_DISCLAIMER,
  ]
    .filter(Boolean)
    .join("\n");
}

export function _expectedForTests(hours: number, perEntry: number | null): number | null {
  return expectedJournalEntries(hours, perEntry);
}
