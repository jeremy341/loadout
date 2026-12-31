// Evidence flags: things on a ship a reviewer should look at closely, worked out from LOADOUT's own records every time the desk opens
// the ship, so they are never stale. The idea is Ari's (hackclub/ari, flag kinds such as MARATHON_SESSION, IDLE_DEVLOG and
// HOURS_REUSE, each with a severity and a person's dismissal); Ari publishes no licence, so only the idea is taken, and the rules and
// numbers here are LOADOUT's. A flag never refuses a ship or changes a verdict: it says what to look at. A reviewer may dismiss one with
// a reason (evidence-flags-data.ts), and the dismissal is kept for that one flag.
//
// API:
//   EVIDENCE_FLAG_KINDS                      the kinds, in the order the desk lists them
//   evidenceFlags(input)                     pure: the flags for one ship, most serious first
//   normalizeJournalText(text)               pure: the text two entries are compared by
import { MARKDOWN_IMAGE } from "../text-evidence";

export const EVIDENCE_FLAG_KINDS = ["copied-journal", "marathon-day", "hours-gap", "idle-journal"] as const;
export type EvidenceFlagKind = (typeof EVIDENCE_FLAG_KINDS)[number];
export type FlagSeverity = "warn" | "danger";

export type EvidenceFlag = {
  kind: EvidenceFlagKind;
  // Stable for one finding on one ship, so a dismissal stays with it: the kind and the day, entry or pair it is about.
  key: string;
  severity: FlagSeverity;
  title: string;
  what: string;
};

// A day with more than this much tracked coding on one project is worth a look; past the second number it is very unlikely.
export const MARATHON_WARN_SECONDS = 12 * 3600;
export const MARATHON_DANGER_SECONDS = 16 * 3600;
// Journal hours above tracked hours by both this share and this much time.
export const GAP_SHARE = 0.5;
export const GAP_MIN_SECONDS = 2 * 3600;
// An entry claiming at least this much time, with no tracked coding on its day or the day before.
export const IDLE_MIN_HOURS = 1;
// Entries shorter than this are not compared as copies: short texts repeat by chance.
export const COPY_MIN_CHARS = 100;

export type FlagJournal = { seq: number; authorId: string; authorName: string; hours: number; body: string; createdAt: Date };
export type FlagDay = { personId: string; day: string; seconds: number };
export type OtherEntry = { body: string; projectTitle: string; projectSeq: number };

export type EvidenceFlagInput = {
  // Software ships are compared with Hackatime; a Hardware ship has no tracked time to compare.
  kind: "software" | "hardware";
  // This ship's journal entries (an update ship's earlier, approved entries left out).
  journals: readonly FlagJournal[];
  // Tracked seconds per person per UTC day on the Hackatime projects mapped to this ship. Only people with Hackatime linked appear.
  days: readonly FlagDay[];
  // People with Hackatime linked, by id.
  linked: ReadonlySet<string>;
  // Journal entries of the same people on other projects.
  otherEntries: readonly OtherEntry[];
  names: ReadonlyMap<string, string>;
};

export function normalizeJournalText(text: string): string {
  // Photos placed in the text are left out, so a copied entry still matches when only its photos differ.
  return text.replace(MARKDOWN_IMAGE, " ").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const dayOf = (at: Date): string => at.toISOString().slice(0, 10);
const previousDay = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const hoursText = (seconds: number): string => `${Math.round((seconds / 3600) * 10) / 10}h`;

type NameOf = (id: string) => string;

// Copied journal: the same text, at length, on another project.
function copiedJournalFlags(input: EvidenceFlagInput): EvidenceFlag[] {
  const others = new Map<string, OtherEntry>();
  for (const entry of input.otherEntries) {
    const text = normalizeJournalText(entry.body);
    if (text.length >= COPY_MIN_CHARS && !others.has(text)) others.set(text, entry);
  }
  return input.journals.flatMap((entry) => {
    const match = others.get(normalizeJournalText(entry.body));
    if (!match) return [];
    return [{
      kind: "copied-journal" as const,
      key: `copied-journal:${entry.seq}:${match.projectSeq}`,
      severity: "danger" as const,
      title: "Journal entry copied from another project",
      what: `Entry ${entry.seq} by ${entry.authorName} has the same text as an entry on ${match.projectTitle} (#${match.projectSeq}). Check the time is not counted twice.`,
    }];
  });
}

// Marathon day: one person's tracked time on this ship in one day.
function marathonDayFlags(input: EvidenceFlagInput, nameOf: NameOf): EvidenceFlag[] {
  return input.days.filter((day) => day.seconds > MARATHON_WARN_SECONDS).map((day) => ({
    kind: "marathon-day" as const,
    key: `marathon-day:${day.personId}:${day.day}`,
    severity: day.seconds > MARATHON_DANGER_SECONDS ? ("danger" as const) : ("warn" as const),
    title: "Very long coding day",
    what: `${nameOf(day.personId)} tracked ${hoursText(day.seconds)} on ${day.day}. Check the heartbeats look like real work.`,
  }));
}

function totalsBy<T>(rows: readonly T[], keyOf: (row: T) => string, valueOf: (row: T) => number): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(keyOf(row), (totals.get(keyOf(row)) ?? 0) + valueOf(row));
  return totals;
}

const isGap = (claim: number, have: number): boolean => claim - have >= GAP_MIN_SECONDS && claim - have >= have * GAP_SHARE;

// Hours gap: per person with Hackatime linked, journal hours well above tracked hours.
function hoursGapFlags(input: EvidenceFlagInput, nameOf: NameOf): EvidenceFlag[] {
  const claimed = totalsBy(input.journals, (entry) => entry.authorId, (entry) => Math.max(0, entry.hours) * 3600);
  const tracked = totalsBy(input.days, (day) => day.personId, (day) => day.seconds);
  return [...claimed]
    .filter(([personId, claim]) => input.linked.has(personId) && isGap(claim, tracked.get(personId) ?? 0))
    .map(([personId, claim]) => ({
      kind: "hours-gap" as const,
      key: `hours-gap:${personId}`,
      severity: "warn" as const,
      title: "Journal hours above tracked time",
      what: `${nameOf(personId)} claims ${hoursText(claim)} in the journal but tracked ${hoursText(tracked.get(personId) ?? 0)} on this project.`,
    }));
}

// Idle journal: an entry claiming time with no tracked coding that day or the day before.
function idleJournalFlags(input: EvidenceFlagInput): EvidenceFlag[] {
  const active = new Set(input.days.filter((day) => day.seconds > 0).map((day) => `${day.personId}:${day.day}`));
  const idle = (entry: FlagJournal): boolean => {
    const day = dayOf(entry.createdAt);
    return !active.has(`${entry.authorId}:${day}`) && !active.has(`${entry.authorId}:${previousDay(day)}`);
  };
  return input.journals
    .filter((entry) => entry.hours >= IDLE_MIN_HOURS && input.linked.has(entry.authorId) && idle(entry))
    .map((entry) => ({
      kind: "idle-journal" as const,
      key: `idle-journal:${entry.seq}`,
      severity: "warn" as const,
      title: "Journal time with no tracked coding",
      what: `Entry ${entry.seq} by ${entry.authorName} claims ${entry.hours}h, but no coding was tracked on this project on ${dayOf(entry.createdAt)} or the day before.`,
    }));
}

export function evidenceFlags(input: EvidenceFlagInput): EvidenceFlag[] {
  const nameOf: NameOf = (id) => input.names.get(id) ?? "A builder";
  // A Hardware ship has no tracked time, so only the copy check applies to it.
  const tracked = input.kind === "software" ? [...marathonDayFlags(input, nameOf), ...hoursGapFlags(input, nameOf), ...idleJournalFlags(input)] : [];
  const flags = [...copiedJournalFlags(input), ...tracked];
  const rank = (flag: EvidenceFlag) => (flag.severity === "danger" ? 0 : 1) * 10 + EVIDENCE_FLAG_KINDS.indexOf(flag.kind);
  return flags.sort((a, b) => rank(a) - rank(b));
}
