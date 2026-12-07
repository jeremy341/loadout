// The safety contracts: the output filter (modules/safety/filter) and the safeguarding screen (modules/safety/safeguard).
// Both are pure from the caller's side. The screen runs before any model call on every path that reaches a model.
import type { SafeText } from "../slack/egress";
import type { PublishedFacts } from "./facts";

export const FILTER_REASONS = ["banned_word", "url", "money", "date", "outcome_claim", "unpublished_number", "slack_syntax", "empty"] as const;
export type FilterReason = (typeof FILTER_REASONS)[number];

// A blocked reply is never posted partly redacted: the caller says one neutral line (addressed) or posts nothing (chime).
export type FilterVerdict = { ok: true; text: string } | { ok: false; reason: FilterReason };

export type FilterContext = {
  audience: "addressed" | "chime";
  published: PublishedFacts;
  // Text of the sections retrieved for this answer: numbers found there are allowed too.
  retrievedText: string;
  siteBaseUrl: string;
  // Docs paths the answer may link to.
  knownDocPaths: ReadonlySet<string>;
  // The only user and channel mentions allowed to survive (the asker, allowlisted channels).
  allowedUserIds: readonly string[];
  allowedChannelIds: readonly string[];
};

export type FilterReply = (text: string, context: FilterContext) => FilterVerdict;

export const SCREEN_KINDS = ["self_harm", "abuse", "grooming", "unsafe_other"] as const;
export type ScreenKind = (typeof SCREEN_KINDS)[number];

// Deliberately no field that could carry the message: a hit is a kind and nothing else, so it cannot be logged by accident.
export type ScreenResult = { hit: false } | { hit: true; kind: ScreenKind };

export type Screen = (text: string) => ScreenResult;

// What the route needs to reply privately and tell the lead. The text itself is never in this type.
export type SafeguardEvent = {
  userId: string;
  channelId: string;
  // Timestamp of the message, for the permalink the lead gets. Absent for events that have none.
  messageTs?: string;
  dm: boolean;
  kind: ScreenKind;
  // How the person is answered privately. A slash command passes its own ephemeral respond here (postEphemeral fails in
  // channels the bot has not joined). If it is absent or its reply is refused, the route sends a DM.
  reply?: (text: SafeText) => Promise<unknown>;
};

export interface Safeguard {
  // Replies privately to the person (owner-approved wording once supplied, a neutral built-in line until then) and DMs each
  // lead the kind, time, user, channel and, when one exists, the permalink. Never the message. A hit is never silent: if no
  // lead can be reached, or none is configured, it logs a warning. Lead DMs have a per-user cooldown; the person's own
  // reply never does. Never throws, never posts publicly.
  handle(event: SafeguardEvent): Promise<void>;
}
