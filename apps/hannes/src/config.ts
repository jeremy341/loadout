// src/config.ts — HAND-MAINTAINED. There is no generator for this file.
//
// Every change here must be reflected in docs/SPEC.md §8 and in .env.example.
//
// HARD RULE (SPEC §6.1, §8.2): this file must not contain any LOADOUT program
// number — no Ore rate, no level threshold, no discount percentage, no
// Requisition level, no prize price. Those are read from the live docs corpus
// at runtime by src/loadout/facts.ts. `bun run check:config` enforces it.
//
// The reason is a real defect this bot exists to avoid: the other LOADOUT bot
// pins its rules in a JSON file, and that file now contradicts the published
// docs on the currency name, the level cap and the Requisition levels.

// ─── Origins ─────────────────────────────────────────────────────────────────

// Two literals, each used twice or more, so each gets exactly one place to change.
//
// `SITE`: two literals for one deployment is two chances to disagree after a move, and a
// `search-index` URL that has drifted from the site URL gives a bot that quotes a retired corpus
// while its citations point somewhere else.
//
// `REPO`: the same argument applies to the User-Agent. A bot that identifies itself with a URL
// nobody can open has made a promise about who is asking, and broken it in the one header whose
// whole job is to be honest. The URL used to name a `loadout/hannes` repository that does not
// exist; it is derived from the one repo literal now, which is the repository this code lives in.
const SITE = "https://loadout.dino.icu";
const REPO = "https://github.com/jeremy341/loadout";

// ─── Brand ───────────────────────────────────────────────────────────────────

export const BRAND = {
  name: "Hannes",
  slug: "hannes",
  /** Lower-case, for `/hannes-*`. */
  commandPrefix: "/hannes-",
  /** For `hannes:listen`, `hannes:journal`, … */
  inlinePrefix: "hannes:",
  threadStop: "HANNESSTOP",
  threadStart: "HANNESSTART",
  /** Value of `app` in `hannes_audit_log`. */
  auditApp: "hannes",
  /** Every Hannes table starts with this (SPEC §7.1). */
  tablePrefix: "hannes_",
  // The site's miners' greeting is *not* used in bot output: the language decision
  // for Hannes is English only, with no greeting exception (SPEC §4.3 as settled).
  user_agent: `HannesBot/1.0 (+${REPO}; docs-sync)`,
} as const;

// ─── Program identity ────────────────────────────────────────────────────────

export const PROGRAM = {
  name: "LOADOUT",
  site: SITE,
  docs: `${SITE}/docs`,
  searchIndex: `${SITE}/docs/search-index.json`,
  repo: REPO,
  /** Where builders ask a question a human should see. */
  helpChannelName: "loadout-help",
  /** The main public channel. */
  mainChannelName: "loadout",
} as const;

/**
 * The four tracks, verbatim from `/docs/tracks`. Research Mode is explicitly
 * *not* a fifth one (`/docs/faq#is-research-mode-a-fifth-track`).
 */
export const TRACKS = ["tools", "systems", "compute", "hardware"] as const;
export type Track = (typeof TRACKS)[number];

/** Display names as the docs write them. */
export const TRACK_LABELS: Record<Track, string> = {
  tools: "Tools",
  systems: "Systems",
  compute: "Compute",
  hardware: "Hardware",
};

/** The four review dimensions, `/docs/projects#examples`. */
export const REVIEW_DIMENSIONS = [
  { id: "originality", label: "Originality" },
  { id: "technical_depth", label: "Technical Depth" },
  { id: "execution", label: "Execution" },
  { id: "documentation", label: "Documentation" },
] as const;
export type ReviewDimension = (typeof REVIEW_DIMENSIONS)[number]["id"];

/**
 * The one reviewer reason the docs name explicitly, `/docs/tracks#one-project-one-track`.
 * Offered as a quick-pick in the send-back modal (SPEC §6.5).
 */
export const NAMED_SEND_BACK_REASON = "Does not fit the track";

// ─── Models ──────────────────────────────────────────────────────────────────

// Three tiers, because the docs-answer call has a much harder job than a
// 5-token classifier (SPEC §1.6.2). Defaults are deliberately empty: an unset
// key disables AI rather than silently picking a model that may not exist.
export const MODELS = {
  chat: process.env.HANNES_MODEL ?? "",
  answer: process.env.HANNES_ANSWER_MODEL ?? "",
  utility: process.env.HANNES_UTILITY_MODEL ?? "",
} as const;

export const PROVIDER_SORT = process.env.HANNES_PROVIDER_SORT || "latency";

// ─── Citation and link policy ────────────────────────────────────────────────

/**
 * Only these hosts may appear as links in a Hannes reply (SPEC §5.6).
 *
 * The program host is read off `site` rather than spelled a second time: a deployment that moves the
 * docs must move the allowlist with it, or every citation the bot is allowed to make becomes a
 * disallowed one and the reply renders as plain text.
 */
export const CITATION_HOSTS: readonly string[] = [new URL(SITE).hostname, "github.com"];

/** GitHub paths allowed under `github.com`. */
export const ALLOWED_REPO_SLUGS = ["jeremy341/loadout"] as const;

/** Known 404s. Never emit a link to these (SPEC §3.9 C16). */
export const BLOCKED_PATHS = [
  "/docs/code-of-conduct",
  "/docs/toolbelt",
  "/docs/flagship",
  "/accessibility",
] as const;

/**
 * Doc page slugs, used to validate a citation resolves. Derived from the index
 * at runtime; this list is only the boot-time floor so a citation can be
 * checked before the first fetch. Source: SPEC §0.2 "Pages covered".
 */
export const KNOWN_DOC_PAGES = [
  "start", "eligibility", "projects", "tracks", "research", "shipping",
  "first-project", "git", "project-types", "time-setup", "submitting",
  "tracking", "review", "ai-teams", "progress", "prizes", "pricing",
  "requisitions", "custom-orders", "eras", "help", "faq", "about", "team",
  "characters",
] as const;

// ─── Slack app manifest (SPEC §2.4) ──────────────────────────────────────────

export const REQUIRED_SCOPES = [
  "chat:write",
  "im:write",
  "channels:history",
  "groups:history",
  "im:history",
  "mpim:history",
  "channels:read",
  "groups:read",
  "users:read",
  "reactions:write",
  "reactions:read",
  "app_mentions:read",
  "commands",
] as const;

/**
 * Explicitly NOT requested. `channels:join` and `users:read.email` in
 * particular: Hannes resolves the log channel from an env var instead of
 * joining by name, and must never hold member email addresses.
 */
export const FORBIDDEN_SCOPES = [
  "channels:join",
  "channels:write.invites",
  "groups:write.invites",
  "users:read.email",
  "chat:write.public",
  "pins:read",
  "pins:write",
  "bookmarks:read",
  "bookmarks:write",
  "team:read",
  "admin:apps:write",
] as const;

export const REQUIRED_EVENTS = [
  "message.channels",
  "message.groups",
  "message.im",
  "message.mpim",
  "app_mention",
  "reaction_added",
  "reaction_removed",
  "member_joined_channel",
] as const;

/**
 * Every interactive action id the app registers. `src/scripts/checkManifest.ts` greps the
 * source for `app.action("…")` and fails if this list and the handlers disagree in either
 * direction, because a button whose action id is not in the manifest silently does nothing.
 */
export const REGISTERED_ACTION_IDS = [
  "mark_resolved",
  "reopen_ticket",
  "view_faq",
  "skip_title",
  "open_title_modal",
  "ship_accept",
  "ship_sendback",
  "ship_evidence_add",
  "ship_submit_now",
  "ship_withdraw",
] as const;

/** Same discipline for modal `callback_id`s. */
export const REGISTERED_CALLBACK_IDS = [
  "title_modal",
  "ship_submit_modal",
  "ship_accept_modal",
  "ship_sendback_modal",
  "ship_evidence_modal",
] as const;

// ─── Behaviour knobs ─────────────────────────────────────────────────────────

/** Channels Hannes never speaks in, not even when mentioned. Per deployment. */
export const SILENCED_CHANNELS = new Set<string>(
  (process.env.HANNES_DEFER_CHANNELS || "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^[CGD][A-Z0-9]{5,}$/.test(s)),
);

/** Where AI-derived context is capped, SPEC §1.6.1. */
export const CONTEXT_BUDGET = {
  untrustedTotal: 3000,
  speakerFacts: 20,
  traits: 3,
  styleNotes: 400,
  searchResults: 1500,
} as const;

/** Sliding window for AI calls, SPEC §1.6. */
export const AI_RATE_LIMIT = { max: 8, windowMs: 60_000 } as const;
export const ADMIN_AI_RATE_LIMIT = { max: 60, windowMs: 60_000 } as const;

/** Tickets idle for this long are auto-closed. Ported from Pixl. */
export const TICKET_AUTOCLOSE_MS = 5 * 86400_000;
export const TICKET_AUTOCLOSE_SWEEP_MS = 24 * 60 * 60 * 1000;

/** The "set a title" prompt disappears after this. */
export const TITLE_PROMPT_TIMEOUT_MS = 3 * 60 * 1000;
/** Dedupe windows, both in-memory and documented as restart-lossy. */
export const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

/** `hannes:journal` validation, from the 8-hour rule (SPEC §6.5). */
export const JOURNAL_HOURS_KEY = "journal.hours_per_entry";

/** Send-back reasons shorter than this are rejected (SPEC §6.5). */
export const MIN_SEND_BACK_REASON = 20;

/** Calculator input ceiling (SPEC §6.2). */
export const MAX_CALC_HOURS = 10000;

/** Retrieval: candidates ranked before score filtering. */
export const RETRIEVAL_CANDIDATES = 12;
