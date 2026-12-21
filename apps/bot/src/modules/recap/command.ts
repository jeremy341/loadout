// The channel recap's trigger, timeframe and window. Pure: no Slack and no model.
// The trigger is a message that starts with the bot's name and the word recap, then an optional timeframe: 30m, 2h, 1d or today.
// Units are minutes, hours and days, from five minutes to seven days. "today" starts at midnight in Europe/Berlin.
// API: isRecapRequest(event, config), recapRest(text, botName), parseRecapWindow(rest), windowStartMs(window, nowMs),
//      startOfTodayBerlin(nowMs), windowName(window), RECAP_DEFAULT_WINDOW, RECAP_COOLDOWN_MS, RECAP_MAX_MESSAGES.
import { startOfTodayBerlin } from "../../berlin-calendar";
import { matchNameTrigger } from "../../name-trigger";
import { isQuietChannel, type SilenceSettings } from "../../silence";
import type { BotName, ChannelId, RawText } from "../../text-names";

export { startOfTodayBerlin } from "../../berlin-calendar";

export const RECAP_DEFAULT_WINDOW: RecapWindow = { kind: "minutes", minutes: 360 };
export const RECAP_COOLDOWN_MS = 10 * 60_000;
export const RECAP_MAX_MESSAGES = 100;

const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
const UNIT_MINUTES: Record<string, number> = { m: 1, h: 60, d: 1440 };
const TIMEFRAME = /^(\d{1,6})\s*([mhd])$/i;
const TODAY = /^today$/i;

export type RecapWindow = { kind: "minutes"; minutes: number } | { kind: "today" };
export type RecapWindowParse = { ok: true; window: RecapWindow } | { ok: false };

// Who asked, where, and which message asked (its ts is the request itself and is never read back).
export type RecapRequest = { channel: string; user: string; ts: string; threadTs?: string; window: RecapWindow };

export type RecapEvent = { channel: string; user?: string; text?: string; subtype?: string; bot_id?: string };
// recapEverywhere: with no channel listed and a model key set, a recap works in any channel the bot is in (help, silenced and review
// channels aside), as Pixl's bot's does.
export type RecapConfig = { botName: string; helpChannelId: string; recapChannelIds: readonly string[]; recapEverywhere?: boolean } & SilenceSettings;

// The text after "<botname>:recap", or null when the message is not a recap request. The name is matched whole.
export function recapRest(text: RawText, botName: BotName): RawText | null {
  return matchNameTrigger({ text, botName }, ["recap"])?.rest ?? null;
}

// A silenced channel and the review channel get no name-triggered reply, so a recap request there is not one.
const isRecapChannel = (channel: ChannelId, config: RecapConfig): boolean =>
  channel !== config.helpChannelId && (config.recapEverywhere === true || config.recapChannelIds.includes(channel)) && !isQuietChannel(channel, config);
const isPersonMessage = (event: RecapEvent): boolean => Boolean(event.user) && !event.subtype && !event.bot_id;

// A recap request is a person's message in a listed channel (never the help channel) that starts with the bot's name and recap.
export function isRecapRequest(event: RecapEvent, config: RecapConfig): boolean {
  return isRecapChannel(event.channel, config) && isPersonMessage(event) && recapRest(event.text ?? "", config.botName) !== null;
}

export function parseRecapWindow(rest: RawText): RecapWindowParse {
  if (rest === "") return { ok: true, window: RECAP_DEFAULT_WINDOW };
  if (TODAY.test(rest)) return { ok: true, window: { kind: "today" } };
  const match = TIMEFRAME.exec(rest);
  const unit = match?.[2]?.toLowerCase() ?? "";
  const minutes = match ? Number(match[1]) * (UNIT_MINUTES[unit] ?? 0) : 0;
  return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? { ok: true, window: { kind: "minutes", minutes } } : { ok: false };
}

export function windowStartMs(window: RecapWindow, nowMs: number): number {
  return window.kind === "today" ? startOfTodayBerlin(nowMs) : nowMs - window.minutes * 60_000;
}


export function windowName(window: RecapWindow): string {
  if (window.kind === "today") return "today";
  const { minutes } = window;
  if (minutes % 1440 === 0) return minutes === 1440 ? "the last day" : `the last ${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "the last hour" : `the last ${minutes / 60} hours`;
  return minutes === 1 ? "the last minute" : `the last ${minutes} minutes`;
}
