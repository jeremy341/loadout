import { MIN_SEND_BACK_REASON, TRACKS, type Track } from "../config.js";
import { SHIP_FIELDS, type ShipRow } from "./types.js";

// Submission validation (SPEC §6.5).
//
// Split out from the Slack modal code so the rules can be unit tested without a Slack
// client, and so `/hannes-sendback` in a slash command and the modal's save button enforce
// exactly the same thing. The rules are also all enforced in the database (0006), which is
// deliberate: the CHECK constraints are what stop a future caller from writing a ship with
// more approved hours than claimed.

export interface FieldValues {
  [key: string]: string | boolean | undefined;
}

export interface Validation {
  ok: boolean;
  /** Field key → problem, for `response_urls`-style inline errors where supported. */
  errors: Record<string, string>;
  /** Normalised values ready for the database. */
  values: Partial<ShipRow>;
}

const URL_RE = /^https:\/\/[^\s]+$/i;

export function validateShip(values: FieldValues): Validation {
  const errors: Record<string, string> = {};
  const out: Partial<ShipRow> = {};

  for (const field of SHIP_FIELDS) {
    const raw = values[field.block_id];
    if (field.kind === "checkbox") {
      (out as Record<string, unknown>)[field.key] = raw === true;
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (field.required && !text) {
      errors[field.key] = `${field.label} is required.`;
      continue;
    }
    if (field.kind === "select") {
      const track = text.toLowerCase();
      const found = (TRACKS as readonly string[]).find((t) => t === track);
      if (!found) errors[field.key] = `Pick one of: ${TRACKS.join(", ")}.`;
      else (out as Record<string, unknown>)[field.key] = found as Track;
      continue;
    }
    if (field.kind === "number") {
      const n = Number(text.replace(/,/g, ""));
      if (!text || !Number.isFinite(n) || n < 0) errors[field.key] = `${field.label} must be a number of hours.`;
      // The ceiling is a schema constraint (numeric(8,2) plus a CHECK), and it exists to
      // catch a fat-fingered "20000", not to make a policy claim about a program whose
      // hour rules are still being published.
      else if (n > 2000) errors[field.key] = `${field.label} can't be above 2,000 — that's the field's limit, not a program rule.`;
      else (out as Record<string, unknown>)[field.key] = n;
      continue;
    }
    if (field.kind === "url" && text && !URL_RE.test(text)) {
      errors[field.key] = `${field.label} must start with https://`;
      continue;
    }
    if (field.max_length && text.length > field.max_length) {
      errors[field.key] = `${field.label} is over ${field.max_length} characters.`;
      continue;
    }
    (out as Record<string, unknown>)[field.key] = text;
  }

  // `demo_url` is optional; an empty string would violate `notImplemented` expectations
  // in the card renderer, so normalise it to null.
  if (!out.demo_url) out.demo_url = null;

  return { ok: Object.keys(errors).length === 0, errors, values: out };
}

/**
 * A send-back reason must be a sentence, not a word. §6.5: "The written reason says which
 * of them mattered for the decision" — a one-word reason is the thing the docs promise
 * builders will not get, so it is refused rather than stored.
 */
export function validateSendBackReason(reason: string | undefined | null): { ok: boolean; error?: string } {
  const text = (reason ?? "").trim();
  if (!text) return { ok: false, error: "A send-back needs a written reason — the reviewer's note is the useful part." };
  if (text.length < MIN_SEND_BACK_REASON) {
    return { ok: false, error: `That's ${text.length} characters. Say which of Originality, Technical Depth, Execution or Documentation mattered, in at least ${MIN_SEND_BACK_REASON}.` };
  }
  // "ok", "fine", "do it again" repeated: a length floor alone can be met with junk.
  const distinct = new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  if (distinct.size < 4) return { ok: false, error: "That reads as filler. Name the dimension and what to change." };
  return { ok: true };
}

/** Approved hours must be a real number within what was claimed. */
export function validateApprovedHours(input: string | number | undefined | null, claimed: number): { ok: boolean; value?: number; error?: string } {
  const raw = typeof input === "number" ? String(input) : (input ?? "").trim().replace(/,/g, "");
  if (!raw) return { ok: false, error: "Approved hours are required — an accepted ship with no figure is meaningless." };
  if (!/^\d+(\.\d+)?$/.test(raw)) return { ok: false, error: "Approved hours must be a number." };
  const n = Number(raw);
  if (n > claimed) return { ok: false, error: `Approved hours can't exceed the ${claimed} claimed. A reviewer approves part of a ship, not more of it.` };
  return { ok: true, value: n };
}

/**
 * The 8-hour journal check (§6.5). The expected entry count is derived from the docs fact,
 * never from a constant, and a shortfall is a WARNING: the docs say the figures "can
 * differ" and a reviewer may approve only part.
 */
export function expectedJournalEntries(claimedHours: number, hoursPerEntry: number | null): number | null {
  if (!hoursPerEntry || hoursPerEntry <= 0) return null;
  return Math.ceil(Math.max(0, claimedHours) / hoursPerEntry);
}

export function journalWarning(claimedHours: number, entries: number, hoursPerEntry: number | null): string | null {
  if (!hoursPerEntry || hoursPerEntry <= 0) return null;
  const expected = Math.ceil(claimedHours / hoursPerEntry);
  if (entries >= expected || expected === 0) return null;
  return `You've claimed ${trimNum(claimedHours)} hours with ${entries} journal ${entries === 1 ? "entry" : "entries"}. At one entry every ${trimNum(hoursPerEntry)} hours that's about ${expected}. Not a block — the docs say the figures can differ — but a reviewer will notice.`;
}

/**
 * Resubmission sanity (§6.5). The published minimum is in *new approved* hours, and Hannes cannot
 * know those — approval is a reviewer's number, not a field the builder fills in. What it can see is
 * two claims, so it compares those and says the word "claimed" out loud. That makes the sentence a
 * pointer at the rule rather than a ruling: a builder whose earlier ship was only partly approved
 * gets a nudge, not a refusal, and the thing it nudges about (`/docs/tracking#no-double-counting`) is
 * the one rule a repeat submission can genuinely break.
 */
export function resubmitWarning(claimedHours: number, previous: ShipRow | null, minNewHours: number | null): string | null {
  if (!previous) return null;
  const prev = Number(previous.claimed_hours ?? 0);
  const lines: string[] = [];
  const gap = claimedHours - prev;
  if (minNewHours && gap < minNewHours) {
    lines.push(
      gap <= 0
        ? `A repeat ship needs at least ${trimNum(minNewHours)} new approved hours. This claims ${trimNum(claimedHours)} and ${previous.id} claimed ${trimNum(prev)}, so there's nothing new here as written.`
        : `A repeat ship needs at least ${trimNum(minNewHours)} new approved hours. This claims ${trimNum(claimedHours)} and ${previous.id} claimed ${trimNum(prev)} — ${trimNum(gap)} more, which may not be enough.`,
    );
  }
  lines.push("Leave out hours already paid for an earlier ship.");
  return lines.join("\n");
}

function trimNum(n: number): string {
  return Number(n.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
