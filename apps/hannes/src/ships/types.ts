// Ship intake and helper review (SPEC §6.5).
//
// THIS IS A REHEARSAL RECORD, NOT THE PROGRAM'S SYSTEM OF RECORD. The docs are explicit
// that LOADOUT "doesn't yet have participant accounts, submissions, reviews or orders"
// (`/docs/eligibility#where-things-stand`) and that the Hackatime/Lapse connections "aren't
// live yet" (`/docs/time-setup`). The flow exists so builders can rehearse a submission, so
// helpers can practise reviewing, and so the team has working intake on the day it opens.
//
// Every card, DM and notification therefore carries `REHEARSAL_LABEL`, and it is appended
// in code rather than being a string someone remembers to include.

import { BRAND, NAMED_SEND_BACK_REASON, TRACKS, type Track } from "../config.js";
import { PROGRAM } from "../config.js";

export type ShipStatus = "draft" | "submitted" | "sent_back" | "accepted" | "withdrawn";

export const SHIP_STATUSES: readonly ShipStatus[] = ["draft", "submitted", "sent_back", "accepted", "withdrawn"];
/** §6.5: accepted and withdrawn are terminal. */
export const TERMINAL_STATUSES: readonly ShipStatus[] = ["accepted", "withdrawn"];

/**
 * `accepted` and `withdrawn` are terminal; nothing moves a ship out of them.
 *
 * This lives beside `TERMINAL_STATUSES`, not in the flow, because it is a fact about the status
 * vocabulary rather than a step in the state machine. `flow.ts` re-exports it. Defining it next to
 * the array also means the two can be compared by eye: the predicate is the array, spelled out.
 */
export function isTerminal(ship: { status: ShipStatus }): boolean {
  return TERMINAL_STATUSES.includes(ship.status);
}

export interface ShipRow {
  id: string;
  author_slack_id: string;
  project_name: string;
  version_label: string;
  track: Track;
  era_project: boolean;
  summary: string;
  how_it_works: string;
  your_part: string;
  ai_and_sources: string;
  known_limits: string;
  repo_url: string;
  demo_url: string | null;
  claimed_hours: number;
  approved_hours: number | null;
  base_ore: number | null;
  era_bonus_ore: number | null;
  total_ore: number | null;
  track_xp: number | null;
  era_points: number | null;
  era_bonus_paid: boolean;
  status: ShipStatus;
  previous_ship_id: string | null;
  channel_id: string | null;
  card_ts: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  decided_at: string | null;
}

export interface JournalRow {
  id: number | string;
  ship_id: string;
  author_slack_id: string;
  body: string;
  hours_claimed: number | null;
  created_at: string;
}

export interface EvidenceRow {
  id: number | string;
  ship_id: string;
  url: string;
  label: string;
  created_at: string;
}

export type DecisionKind = "accept" | "send_back" | "withdraw" | "resubmit";

export interface DecisionRow {
  id: number | string;
  ship_id: string;
  actor_slack_id: string;
  decision: DecisionKind;
  reason: string | null;
  approved_hours: number | null;
  dimensions: string[];
  created_at: string;
}

/**
 * The label every surface must show. Exported as a constant and appended by the renderers
 * so a new notification type cannot quietly omit it; `test/ships.test.ts` greps for it.
 */
export const REHEARSAL_LABEL = `_${BRAND.name} rehearsal record — LOADOUT submissions have not opened. Nothing here is a submission._`;

export const REHEARSAL_DOC_URL = "/docs/eligibility#where-things-stand";

/**
 * The hours sentence every journal reply and ship card must carry, verbatim (SPEC §6.5).
 *
 * It lives here rather than in `journal.ts` for the same reason `runtime` moved to `env`-level:
 * `journal.ts` imports the Slack app, so a test that wants to pin the exact wording would need
 * production tokens to run. This file imports only `config.js`, so the string is assertable offline.
 *
 * The wording is load-bearing in two directions. "claimed" is what keeps a rehearsed hour count from
 * reading like an approved one, and "aren't live yet" is what keeps the flow from claiming the
 * Hackatime/Lapse integration the docs say has not shipped (`/docs/time-setup`).
 */
export const HOURS_DISCLAIMER =
  "Recorded as *claimed* hours. Hackatime (software) or Lapse (hardware) is the evidence a reviewer checks — those connections aren't live yet, so this doesn't prove anything on its own.";
export const TIME_SETUP_URL = "/docs/time-setup";
export const SUBMIT_OUTLINE_URL = "/docs/submitting#outline";
export const TRACKING_URL = "/docs/tracking#tracked-journaled-and-approved-work";
export const REVIEW_STAGES_URL = "/docs/review#stages";
export const REVIEW_FEEDBACK_URL = "/docs/review#feedback";
export const REVIEW_EARN_URL = "/docs/review#how-much-does-a-ship-earn";
export const SHIPPING_VERSIONS_URL = "/docs/shipping#versions";
export const SHIPPING_CHECKLIST_URL = "/docs/shipping#checklist";
export const ERAS_BONUS_URL = "/docs/eras#bonus";
export const ERAS_QUALIFY_URL = "/docs/eras#qualify";

/**
 * The modal fields, exactly as §6.5 tabulates them: block id, action id, requirement and
 * length cap. One table means the validation, the modal builder and the prefill cannot
 * drift apart from each other.
 */
export interface ShipField {
  key: keyof ShipRow & string;
  block_id: string;
  action_id: string;
  label: string;
  hint: string;
  required: boolean;
  max_length: number;
  kind: "text" | "longtext" | "number" | "select" | "checkbox" | "url";
}

export const SHIP_FIELDS: ShipField[] = [
  {
    key: "project_name",
    block_id: "ship_project",
    action_id: "ship_project_input",
    label: "Project name",
    hint: "What you call it.",
    required: true,
    max_length: 120,
    kind: "text",
  },
  {
    key: "version_label",
    block_id: "ship_version",
    action_id: "ship_version_input",
    label: "Version",
    hint: 'e.g. "v1", "v2 — adds offline sync".',
    required: true,
    max_length: 40,
    kind: "text",
  },
  {
    key: "track",
    block_id: "ship_track",
    action_id: "ship_track_select",
    label: "Track",
    hint: "One track only. A project has exactly one; XP from this ship goes to that track.",
    required: true,
    max_length: 0,
    kind: "select",
  },
  {
    key: "era_project",
    block_id: "ship_era",
    action_id: "ship_era_checkbox",
    label: "Era project",
    hint: "Tick the Era box when you submit your project. Marking it doesn't affect whether the ship is accepted.",
    required: false,
    max_length: 0,
    kind: "checkbox",
  },
  {
    key: "summary",
    block_id: "ship_summary",
    action_id: "ship_summary_input",
    label: "Project and version",
    hint: "What somebody can do with it, and what this ship adds.",
    required: true,
    max_length: 1500,
    kind: "longtext",
  },
  {
    key: "how_it_works",
    block_id: "ship_how",
    action_id: "ship_how_input",
    label: "How it works",
    hint: "The important design decisions, difficult parts and tradeoffs.",
    required: true,
    max_length: 2000,
    kind: "longtext",
  },
  {
    key: "your_part",
    block_id: "ship_part",
    action_id: "ship_part_input",
    label: "Your part",
    hint: "What you made yourself, what teammates did and what you reused.",
    required: true,
    max_length: 1500,
    kind: "longtext",
  },
  {
    key: "ai_and_sources",
    block_id: "ship_ai",
    action_id: "ship_ai_input",
    label: "AI and sources",
    hint: "Where you got help, what you changed and how you checked it.",
    required: true,
    max_length: 1500,
    kind: "longtext",
  },
  {
    key: "known_limits",
    block_id: "ship_limits",
    action_id: "ship_limits_input",
    label: "Known limits",
    hint: "What remains missing, unreliable or untested.",
    required: true,
    max_length: 1000,
    kind: "longtext",
  },
  {
    key: "repo_url",
    block_id: "ship_repo",
    action_id: "ship_repo_input",
    label: "Source URL",
    hint: "Your repository or project page. https:// only.",
    required: true,
    max_length: 300,
    kind: "url",
  },
  {
    key: "demo_url",
    block_id: "ship_demo",
    action_id: "ship_demo_input",
    label: "Demo or evidence URL",
    hint: "Optional. https:// only.",
    required: false,
    max_length: 300,
    kind: "url",
  },
  {
    key: "claimed_hours",
    block_id: "ship_hours",
    action_id: "ship_hours_input",
    label: "Claimed hours",
    hint: "Hours you're claiming for this ship. Self-reported — a reviewer checks the tracker.",
    required: true,
    max_length: 0,
    kind: "number",
  },
];

export const TRACK_OPTIONS = TRACKS.map((t) => ({
  text: { type: "plain_text" as const, text: t.charAt(0).toUpperCase() + t.slice(1) },
  value: t,
}));

/** The four review dimensions a send-back reason may name (`/docs/review#quality`). */
export const DIMENSION_OPTIONS = [
  { text: { type: "plain_text" as const, text: "Originality" }, value: "originality" },
  { text: { type: "plain_text" as const, text: "Technical Depth" }, value: "technical_depth" },
  { text: { type: "plain_text" as const, text: "Execution" }, value: "execution" },
  { text: { type: "plain_text" as const, text: "Documentation" }, value: "documentation" },
];

/** Offered as a quick-pick because it is the one reviewer reason the docs name. */
export const SEND_BACK_QUICK_PICK = NAMED_SEND_BACK_REASON;

export const SITE = PROGRAM.site;

// The pages the journal and hours replies cite. Split from the review pages because a
// builder recording work needs the *recording* rules, not the deciding ones.
export const JOURNAL_HOW_URL = "/docs/tracking#what-a-useful-journal-says";
export const JOURNAL_EVIDENCE_URL = "/docs/tracking#useful-evidence";
export const NO_DOUBLE_COUNT_URL = "/docs/tracking#no-double-counting";
export const TEAM_HOURS_URL = "/docs/ai-teams#can-i-build-with-a-teammate";
