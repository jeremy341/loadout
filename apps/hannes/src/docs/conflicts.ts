// The inter-page conflicts, as data. SPEC §3.9 found sixteen of them by reading
// the pages side by side; seven are things a user can actually ask about.
//
// Deliberately: **no numbers in this file.** §6.1 forbids hardcoding a program
// number, and a conflict resolution is exactly where a tired implementer writes
// one down. So each entry records only which pages disagree, which one Hannes
// follows, and why. The values themselves come from the fetched sections, which
// means the disclosure is still true after Jerry edits a page — and still true
// if the edit makes the two pages agree.
//
// The standing rule (§3.9): name both pages, say which one is being followed and
// why, and link /docs/eligibility#which-rules-can-i-rely-on. Never silently pick.

export interface ConflictSide {
  /** Index-relative section URL, e.g. "/docs/prizes#catalog". */
  url: string;
  /** "specific" is the dedicated rule, "general" is a summary or passing mention. */
  role: "specific" | "general" | "external";
  /** For role=external: who published the other value, e.g. "Orry". */
  source?: string;
}

export interface ConflictEntry {
  id: string;
  topic: string;
  patterns: RegExp[];
  sides: ConflictSide[];
  /** The URL that explains which rules are citable. Always attached. */
  why: string;
}

/** §3.9, filtered to the rows a builder can ask a bot about. */
export const CONFLICTS: ConflictEntry[] = [
  {
    id: "C1",
    topic: "Track XP split",
    patterns: [/split/i, /how much xp/i, /xp.*track/i, /two tracks/i, /xp.*split/i],
    sides: [
      { url: "/docs/tracks#one-project-one-track", role: "specific" },
      { url: "/docs/progress#xp", role: "general" },
    ],
    why: "Several pages state one track per project in separate sentences; the progress page contradicts itself inside one section, so the dedicated rule wins.",
  },
  {
    id: "C2",
    topic: "Starter kit price",
    patterns: [/esp ?32/i, /starter kit/i, /how many hours.*kit/i, /board.*ore/i],
    sides: [
      { url: "/docs/prizes#catalog", role: "specific" },
      { url: "/docs/start#hours", role: "general" },
    ],
    why: "The catalog page is the catalog; the start page is an illustration and points at the catalog itself.",
  },
  {
    id: "C3",
    topic: "Discount cap",
    patterns: [/\bcap\b/i, /max.*discount/i, /how much.*off/i, /combined/i, /stack.*requisition/i],
    sides: [
      { url: "/docs/pricing#how-a-price-is-worked-out", role: "specific" },
      { url: "/docs/eligibility#where-things-stand", role: "general" },
    ],
    why: "The status table is a summary. The pricing and requisitions pages state the rule, and agree with each other.",
  },
  {
    id: "C4",
    topic: "Era length",
    patterns: [/how long.*era/i, /era.*last/i, /when.*era.*end/i, /era.*two weeks/i, /era.*timer/i],
    sides: [
      { url: "/docs/eras#advance", role: "specific" },
      { url: "/docs/progress#what-stays-with-you", role: "general" },
    ],
    why: "The Eras page is the dedicated, internally consistent description: the quoted time is a minimum, and nothing advances on a timer.",
  },
  {
    id: "C5",
    topic: "Era bonus conditions",
    patterns: [/era.*bonus/i, /bonus.*ore/i, /era.*extra/i],
    sides: [
      { url: "/docs/eras#bonus", role: "specific" },
      { url: "/docs/progress#levels", role: "general" },
    ],
    why: "The Eras page adds the conditions the progress page omits, including whether it is paid again after a send-back.",
  },
  {
    id: "C6",
    topic: "General requisitions",
    patterns: [/general requisition/i, /flagship/i, /extra.*ticket/i],
    sides: [
      { url: "/docs/pricing#how-a-price-is-worked-out", role: "specific" },
      { url: "/", role: "external", source: "the landing page" },
    ],
    why: "The docs are the citable source and say this route is not announced. The landing page is not in the search index, so it cannot be cited as a rule.",
  },
  {
    id: "C8",
    topic: "AI usage limit",
    patterns: [/\bai\b.*(limit|cap|percent|%)|limit.*\bai\b/i, /how much.*ai/i, /ai.*allowed/i],
    sides: [
      { url: "/docs/ai-teams#ai-help", role: "specific" },
      { url: "/docs/ai-teams", role: "general" },
    ],
    why: "Another bot's pinned corpus states a percentage limit that no docs page contains. The docs page is citable and says there is no limit at the moment.",
  },
  {
    id: "C10",
    topic: "Maximum level",
    patterns: [/max.*(level|lv)/i, /highest level/i, /level.*(cap|limit)/i, /how many levels/i],
    sides: [
      { url: "/docs/progress#levels", role: "specific" },
      { url: "/docs/prizes#pricing", role: "general" },
    ],
    why: "Four citable sources agree on one number; only an unpinned bot config says otherwise.",
  },
  {
    id: "C11",
    topic: "Requisition levels",
    patterns: [/requisition.*(level|when|lv)/i, /what level.*requisition/i],
    sides: [
      { url: "/docs/requisitions#how-you-earn-one", role: "specific" },
      { url: "/docs/faq#what-does-a-requisition-do", role: "general" },
    ],
    why: "The requisitions page lists the levels directly; several other citable pages repeat the same list.",
  },
];

/** Where Hannes points for "which rule can I actually rely on". */
export const RULE_AUTHORITY_URL = "/docs/eligibility#which-rules-can-i-rely-on";

/** Every section URL a conflict layer wants in the candidate set, for a match. */
export function conflictCandidateUrls(entry: ConflictEntry): string[] {
  return entry.sides.filter((s) => s.role !== "external").map((s) => s.url);
}

/**
 * Which conflicts a question touches. More than one is allowed and intended:
 * "does my xp split and what's the cap" is genuinely two conflicts, and the
 * disclosure lists both rather than guessing which one the user meant.
 */
export function matchConflicts(norm: string): ConflictEntry[] {
  return CONFLICTS.filter((c) => c.patterns.some((p) => p.test(norm)));
}
