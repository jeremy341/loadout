// What the joke, roast and slang commands share: their environment, the output check and where they may post.
// API: Env, Command, Handler, copy(text), postsAllowed(ctx, channel), checked(env, text) -> string | null.
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterReply } from "../../contracts/safety";
import { isQuietChannel } from "../../silence";
import type { SlackWeb } from "../../slack/app";
import { escapeText, type SafeText, type SlashReply } from "../../slack/egress";
import type { Ctx } from "../../types";

export type Command = { text: string; user_id: string; channel_id: string };
export type Env = { ctx: Ctx; web: SlackWeb; fetch: typeof fetch; filter: FilterReply };
export type Handler = (env: Env, command: Command, reply: SlashReply) => Promise<void>;

export const copy = (text: string): SafeText => escapeText(text);

// The channels where nothing is posted: the help channel and the silenced and review channels.
export function postsAllowed(ctx: Ctx, channel: string): boolean {
  return channel !== ctx.config.helpChannelId && !isQuietChannel(channel, ctx.config);
}

// The text as it may be shown, or null when the output filter refuses it.
export function checked(env: Env, text: string): string | null {
  const verdict = env.filter(text, {
    audience: "addressed",
    published: NO_PUBLISHED_FACTS,
    retrievedText: "",
    siteBaseUrl: env.ctx.config.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  });
  return verdict.ok ? verdict.text : null;
}
