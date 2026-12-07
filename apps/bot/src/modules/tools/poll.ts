// Pure poll helpers: the message text, the reaction names for options 1 to 9, and vote counting.
// API: pollText, NUMBER_REACTIONS, countVotes(reaction, botUserId), formatResults(question, options, votes).
// Why: Slack reactions are named ("one", "two"), so the mapping from option to reaction is kept in one place.
// The question and the options are typed by a person, so both texts are built with the egress helpers and cannot ping,
// link or break the post.
import { escapeText, joinSafe, mrkdwn, userText, type SafeText } from "../../slack/egress";

const FLAT = { oneLine: true, defangDomains: true } as const;
const VOTE = escapeText("vote");
const VOTES = escapeText("votes");

export const NUMBER_REACTIONS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"] as const;

export type SlackReaction = { name?: string; count?: number; users?: string[] };

export function pollText(question: string, options: readonly string[]): SafeText {
  const lines = options.map((o, i) => mrkdwn`${i + 1}. ${userText(o, FLAT)}`);
  return joinSafe([mrkdwn`Poll: ${userText(question, FLAT)}`, ...lines, escapeText("React with the number you pick.")]);
}

// Counts humans only. The bot's own seed reaction is excluded by id; when Slack omits the user list the bot's
// reaction is removed from the count instead.
export function countVotes(reaction: SlackReaction | undefined, botUserId: string): number {
  if (!reaction) return 0;
  if (reaction.users) return reaction.users.filter((u) => u !== botUserId).length;
  return Math.max(0, (reaction.count ?? 0) - 1);
}

export function formatResults(question: string, options: readonly string[], votes: readonly number[]): SafeText {
  const lines = options.map((o, i) => {
    const n = votes[i] ?? 0;
    return mrkdwn`${i + 1}. ${userText(o, FLAT)}: ${n} ${n === 1 ? VOTE : VOTES}`;
  });
  return joinSafe([mrkdwn`Poll closed: ${userText(question, FLAT)}`, ...lines]);
}
