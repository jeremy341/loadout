// The ship log (spec W1.9): one short line in the staff log channel for each ship announcement. It says what happened, who
// (the display name) and when. Never message text, never a mention.
// API: createShipLog({ channelId, web, log, now?, backoffMs? }) -> { join(), record(slackId, at) }; both never reject.
//      shipLogLine(name, at) -> SafeText, at most SHIP_LOG_MAX characters once escaped.
// An empty channel id turns the log off. A failed post stops the log for 15 minutes; nothing else waits on it. A failed join is only
// logged: conversations.join cannot join a private channel, and the bot can still post there once someone has invited it.
import type { SlackWeb } from "../../slack/app";
import { escapeText, mrkdwn, userText, type SafeText } from "../../slack/egress";
import type { Logger } from "../../types";

export const SHIP_LOG_MAX = 200;
export const SHIP_LOG_BACKOFF_MS = 15 * 60_000;

export type ShipLogWeb = Pick<SlackWeb, "say" | "join" | "userInfo">;
export type ShipLog = { join(): Promise<void>; record(slackId: string, at: Date): Promise<void> };

function whenText(at: Date): string {
  return `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

// The name is cut before it is escaped, and escaping can make it longer, so each try is measured and a shorter name is used when
// the line is too long. With no usable name the line still has the time.
export function shipLogLine(name: string, at: Date): SafeText {
  const when = escapeText(whenText(at));
  for (const max of [60, 30]) {
    const who = userText(name, { oneLine: true, defangDomains: true, max });
    if (who === "") continue;
    const line = mrkdwn`Ship announced by ${who} at ${when}.`;
    if (line.length <= SHIP_LOG_MAX) return line;
  }
  return mrkdwn`Ship announced at ${when}.`;
}

// A failed name lookup is not a failed post: the line goes out without a name.
async function displayName(web: Pick<ShipLogWeb, "userInfo">, slackId: string): Promise<string> {
  const info = await web.userInfo(slackId);
  return info.ok ? info.value.name : "";
}

export function createShipLog(opts: { channelId: string; web: ShipLogWeb; log: Logger; now?: () => number; backoffMs?: number }): ShipLog {
  const now = opts.now ?? (() => Date.now());
  const backoffMs = opts.backoffMs ?? SHIP_LOG_BACKOFF_MS;
  let retryAt = 0;

  const pause = (event: string, code: string): void => {
    retryAt = now() + backoffMs;
    opts.log.warn(event, { code });
  };

  return {
    async join() {
      if (!opts.channelId) return;
      try {
        const joined = await opts.web.join(opts.channelId);
        if (!joined.ok) opts.log.warn("ship_log.join_failed", { code: joined.code });
      } catch {
        opts.log.warn("ship_log.join_failed", { code: "unknown" });
      }
    },

    async record(slackId, at) {
      if (!opts.channelId || now() < retryAt) return;
      try {
        const name = await displayName(opts.web, slackId);
        const posted = await opts.web.say({ channel: opts.channelId, text: shipLogLine(name, at) });
        if (!posted) pause("ship_log.post_failed", "refused");
      } catch {
        pause("ship_log.post_failed", "unknown");
      }
    },
  };
}
