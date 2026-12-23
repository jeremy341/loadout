// Channel posts: a top-level message the site asks the Slack bot to post into a named channel (the outbox kind "channel-post:<topic>",
// slackId = the channel, href = a site path or null). Pure: no database; every function has a bun test (channel-posts.test.ts).
// The queueing wrapper is enqueueChannelPost in outbox-data.ts.
//
// API:
//   CHANNEL_POST_PREFIX = "channel-post:"
//   type ChannelPostTopic = "review-verdict" | "code-host" | "shop" | "queue-digest" | "ship-alert" | "report-alert"
//   channelPostKind(topic) -> string
//   postSafeText(text, max) -> string   hidden characters removed, one line, angle brackets turned into lookalikes (so no Slack link or
//                                       mention syntax survives), cut to max characters. The bot still escapes the text itself: this
//                                       function must not entity-escape, or the bot would escape twice.
//   verdictPost(title, shipId) -> { text, href }     the line for a project approved for good
//   pushPost(total, commits) -> string               one line per commit (at most PUSH_LINES_MAX), then "and N more"
//   mergePost(number, title, author) -> string       a merged pull request into main
import { postSafeText } from "./channel-post-text";

export { postSafeText } from "./channel-post-text";

export const CHANNEL_POST_PREFIX = "channel-post:";
export const PUSH_LINES_MAX = 10;
const TITLE_MAX = 120;
const SUBJECT_MAX = 40;
const LOGIN_MAX = 39;

export type ChannelPostTopic = "review-verdict" | "code-host" | "shop" | "queue-digest" | "ship-alert" | "report-alert";
export type PushCommit = { sha: string; subject: string };

export function channelPostKind(topic: ChannelPostTopic): string {
  return `${CHANNEL_POST_PREFIX}${topic}`;
}

// The site path of the public project page (the same page the bot's people list links to).
export function verdictPost(title: string, shipId: string): { text: string; href: string } {
  return {
    text: `Approved on LOADOUT: ${postSafeText(title, TITLE_MAX)}`,
    href: `/dashboard/explore/${encodeURIComponent(shipId)}`,
  };
}

function commitLine(commit: PushCommit): string {
  return [commit.sha, postSafeText(commit.subject, SUBJECT_MAX)].filter((part) => part !== "").join(" ");
}

export function pushPost(total: number, commits: readonly PushCommit[]): string {
  const shown = commits.slice(0, PUSH_LINES_MAX);
  const header = `Pushed to main: ${total} ${total === 1 ? "commit" : "commits"}`;
  const more = total - shown.length;
  const tail = more > 0 ? [`and ${more} more`] : [];
  return [header, ...shown.map(commitLine), ...tail].join("\n");
}

export function mergePost(number: number, title: string, author: string): string {
  return `Merged PR #${number} into main: ${postSafeText(title, TITLE_MAX)} (by ${postSafeText(author, LOGIN_MAX)})`;
}
