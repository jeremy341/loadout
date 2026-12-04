/**
 * Slack mrkdwn treats &, < and > as syntax (mentions, channel refs, links). Any
 * user-controlled string headed into a text/mrkdwn field must go through this
 * first, or it can spoof mentions (<@U123|fake}), mass-ping (<!channel>), or
 * render a clickable link under the bot's identity.
 */
export function escapeMrkdwn(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Hard character cut, used after escaping so a cut cannot split an entity. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + "…";
}

/** A one-line block-safe preview of arbitrary user text. */
export function preview(text: string, max = 100): string {
  return truncate(escapeMrkdwn((text || "").replace(/\s+/g, " ").trim()), max);
}
