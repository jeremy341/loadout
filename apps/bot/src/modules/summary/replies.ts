// The daily summary's words (W2.6). Refusals, errors and cooldown notices are private and come from here. A summary is the only thing posted,
// in the thread of the request. composeSummary is the one place that builds a posted summary, and it escapes every value it is given.
// API: the REPLY_* lines, hintText(botName), deletedText(removed, day), deleteFailedText(code), failureText(reason), composeSummary(title,
//      bullets, note) -> SafeText, todayNote(draft), STORED_NOTE.
import { SUMMARY_MAX_MESSAGES } from "./command";
import { BULLET_MAX, type RunFailure, type SummaryDraft } from "./run";
import { escapeText, joinSafe, mrkdwn, userText, type SafeText } from "../../slack/egress";

export const REPLY_UNAVAILABLE = "Summaries are not available right now.";
export const REPLY_COOLDOWN = "You can ask for a summary of this channel once every 10 minutes.";
export const REPLY_BUSY = "A summary for that day is already being made. Try again in a minute.";
export const REPLY_READ_FAILED = "I could not read the channel just now. Try again later.";
export const REPLY_EMPTY = "There is nothing to summarise for that time yet.";
export const REPLY_PAUSED = "Summaries are paused for now because the model budget is spent. Try again later.";
export const REPLY_FAILED = "I could not make a summary just now. Try again later.";
export const REPLY_SAVE_FAILED = "I made the summary but could not save it, so nothing was stored. Try again later.";
export const REPLY_NOT_ADMIN = "A channel summary is not personal data you can delete yourself. Ask a lead to remove it.";
export const REPLY_FORBIDDEN = "The platform does not list you as an admin for summaries, so nothing was deleted.";
export const REPLY_ADMIN_LIST = "Summary deletes are off until the platform admin list is set, so nothing was deleted.";
export const REPLY_DELETE_FAILED = "I could not delete the summaries just now. Nothing was confirmed, so try again later.";

// Said under a stored summary that was read back, not made now.
export const STORED_NOTE = "This summary was made by a model and may miss things. It does not name or quote anyone.";
const MODEL_NOTE = "This summary is made by a model and may miss things. It does not name or quote anyone.";

export const hintText = (botName: string): string => `Use ${botName}:compact for today so far, or ${botName}:yesterday for yesterday's summary.`;

export function failureText(reason: RunFailure): string {
  switch (reason) {
    case "read":
      return REPLY_READ_FAILED;
    case "empty":
      return REPLY_EMPTY;
    case "paused":
      return REPLY_PAUSED;
    default:
      return REPLY_FAILED;
  }
}

export function deletedText(removed: number, day: string | null): string {
  if (day === null) return `Removed ${removed} stored ${removed === 1 ? "summary" : "summaries"} for this channel.`;
  if (removed === 0) return `There was no stored summary for ${day}.`;
  return `Removed the stored summary for ${day}.`;
}

export function deleteFailedText(code: string): string {
  if (code === "forbidden") return REPLY_FORBIDDEN;
  if (code === "admin_list_not_configured") return REPLY_ADMIN_LIST;
  return REPLY_DELETE_FAILED;
}

// Covers-count and the cap, for a summary made now. A partial summary already says so in its last bullet.
export function todayNote(draft: SummaryDraft): string {
  const parts = [`Covers ${draft.covered} messages.`];
  if (draft.capped) parts.push(`There were more than ${SUMMARY_MAX_MESSAGES} messages, so this covers the latest ${SUMMARY_MAX_MESSAGES}.`);
  parts.push(MODEL_NOTE);
  return parts.join(" ");
}

// The title, the bullets and a closing note, in Slack markup. Every value is escaped, so model or site text cannot ping or link.
export function composeSummary(title: string, bullets: readonly string[], note: string): SafeText {
  const items = joinSafe(bullets.map((bullet) => mrkdwn`• ${userText(bullet, { max: BULLET_MAX, defangDomains: true })}`), "\n");
  return mrkdwn`*${escapeText(title)}*\n${items}\n_${escapeText(note)}_`;
}
