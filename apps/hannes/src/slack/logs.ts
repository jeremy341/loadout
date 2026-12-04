import type { WebClient } from "@slack/web-api";
import { runtime } from "../runtime.js";
import { escapeMrkdwn } from "./escape.js";

// Operational logging. Never throws: a logging failure must not break the
// feature that triggered it.
//
// Unlike the Pixl original there is no conversations.list name scan and no
// `conversations.join` fallback. In a workspace the size of Hack Club that scan
// gets rate-limited hard, and each retry blocks the shared client queue for 30s+
// — starving every other Slack call the bot makes. Hannes simply requires the
// channel ID in the environment and treats it unset as "logging disabled", which
// also lets `channels:join` stay out of the manifest.

let warned = false;

export async function logEvent(slack: WebClient, text: string): Promise<void> {
  const channel = runtime.logsChannel;
  if (!channel) {
    if (!warned) {
      warned = true;
      console.warn("[logs] HANNES_LOGS_CHANNEL_ID unset, operational logging disabled");
    }
    return;
  }
  try {
    await slack.chat.postMessage({
      channel,
      text: escapeMrkdwn(text).slice(0, 3000),
      unfurl_links: false,
      unfurl_media: false,
    });
  } catch (e: any) {
    const scope = e?.data?.needed ? ` (missing scope: ${e.data.needed})` : "";
    console.error(`[logs] failed: ${e?.data?.error || e?.message}${scope}`);
  }
}

export const debug = (...a: unknown[]) => {
  if (runtime.logLevel === "debug") console.log("[debug]", ...a);
};
export const info = (...a: unknown[]) => {
  if (["debug", "info"].includes(runtime.logLevel)) console.log("[info]", ...a);
};
export const warn = (...a: unknown[]) => console.warn("[warn]", ...a);
export const error = (...a: unknown[]) => console.error("[error]", ...a);
