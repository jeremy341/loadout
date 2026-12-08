// Contracts for the output filter (modules/safety/filter).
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
