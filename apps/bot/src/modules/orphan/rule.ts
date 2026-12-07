// The "thx" rule decision (spec section 8). Pure: it reads the last-thanked times and says whether to reply.
// API: shouldThank(event, { config, lastThanked, now, identity? }) -> boolean, THANK_COOLDOWN_MS.
// Why the whole help channel is skipped: the bot cannot tell a ticket thread from other help-channel posts
// without a site call, so it never thanks inside the help channel at all. That is the safe side of the spec.
import { isOwnMessage, type BotIdentity } from "../../contracts/identity";
import { isSilencedChannel, type SilenceSettings } from "../../silence";

export const THANK_COOLDOWN_MS = 10 * 60 * 1000;

export type OrphanEvent = {
  channel: string;
  ts: string;
  thread_ts?: string;
  subtype?: string;
  bot_id?: string;
  user?: string;
};

// A thank-you is a reply the bot starts itself, so it is never given in a silenced channel.
export type ThankConfig = { orphanBotId: string; helpChannelId: string } & SilenceSettings;

export type ThankState = {
  config: ThankConfig;
  lastThanked: ReadonlyMap<string, number>;
  now: number;
  // The bot's own ids, so it never thanks itself.
  identity?: BotIdentity;
};

// Only plain bot posts from the other bot. Edits, deletes and joins are not new messages from it.
function isOrphanPost(event: OrphanEvent, orphanBotId: string): boolean {
  if (event.subtype && event.subtype !== "bot_message") return false;
  return event.bot_id === orphanBotId || event.user === orphanBotId;
}

function isHelpChannel(channel: string, helpChannelId: string): boolean {
  return Boolean(helpChannelId) && channel === helpChannelId;
}

function isCoolingDown(last: number | undefined, now: number): boolean {
  return last !== undefined && now - last < THANK_COOLDOWN_MS;
}

export function shouldThank(event: OrphanEvent, { config, lastThanked, now, identity = { userId: "", botId: "" } }: ThankState): boolean {
  // Empty id switches the rule off entirely.
  if (!config.orphanBotId) return false;
  if (!isOrphanPost(event, config.orphanBotId)) return false;
  // Never answer our own messages: compare each field with its own id (a user id is not a bot id).
  if (isOwnMessage(event, identity)) return false;
  if (isHelpChannel(event.channel, config.helpChannelId)) return false;
  if (isSilencedChannel(event.channel, config)) return false;
  return !isCoolingDown(lastThanked.get(event.channel), now);
}
