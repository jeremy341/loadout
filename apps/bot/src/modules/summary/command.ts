// The daily summary's triggers, days and limits (W2.6). Pure: no Slack, no site and no model.
// A message that starts with the bot's name and ":compact" is today so far; ":yesterday" is yesterday's stored summary. A bot admin
// may also send ":compact delete <YYYY-MM-DD>" or ":compact delete all". Days are Europe/Berlin calendar days, so a clock-change day
// runs for 23 or 25 hours and its boundaries come from the zone, never from adding 24 hours.
// API: summaryRequestOf(event, config) -> { word, rest } | null, isSummaryRequest(event, config), summaryRest(text, botName),
//      parseSummaryCommand(word, rest) -> SummaryCommand, berlinDayOf(ms), addDays(day, n), isRealDay(text), dayStartMs(day),
//      dayWindow(day), nextDailyRunAt(nowMs), SUMMARY_COOLDOWN_MS, SUMMARY_MAX_MESSAGES, SUMMARY_PAGE_LIMIT, SUMMARY_RETRY_MS.
import { addDays, berlinDayOf, dayStartMs } from "../../berlin-calendar";
import { isPersonEvent } from "../style/command";
import { isQuietChannel, type SilenceSettings } from "../../silence";
import { matchNameTrigger } from "../../name-trigger";
import type { BotName, ChannelId, DayText, RawText } from "../../text-names";

export const SUMMARY_COOLDOWN_MS = 10 * 60_000;
// The most messages read for one day. Past this the summary covers the latest part of the day and says so.
export const SUMMARY_MAX_MESSAGES = 5000;
// Messages per page of history. Slack pages back from the newest message.
export const SUMMARY_PAGE_LIMIT = 200;
// A failed daily run is tried once more after this long.
export const SUMMARY_RETRY_MS = 30 * 60_000;

export { addDays, berlinDayOf, dayStartMs, dayWindow } from "../../berlin-calendar";

// The daily run starts five minutes past midnight, Berlin time.
const DAILY_RUN_OFFSET_MS = 5 * 60_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type SummaryWord = "compact" | "yesterday";
export type SummaryRequest = { word: SummaryWord; rest: string };
export type SummaryCommand = { kind: "today" } | { kind: "yesterday" } | { kind: "delete"; day: string } | { kind: "delete_all" } | { kind: "hint" };

// The event fields the summary reads, and the config it needs.
export type SummaryEvent = { channel: string; user?: string; text?: string; subtype?: string; bot_id?: string };
// summaryEverywhere: with no channel listed and a model key set, "compact" and "yesterday" work in any channel the bot is in (help,
// silenced and review channels aside). The stored daily run still covers only the listed channels.
export type SummaryConfig = { botName: string; helpChannelId: string; summaryChannelIds: readonly string[]; summaryEverywhere?: boolean } & SilenceSettings;

// The word and the text after it, or null when the message does not start with "<botname>:compact" or "<botname>:yesterday".
export function summaryRest(text: RawText, botName: BotName): SummaryRequest | null {
  return matchNameTrigger<SummaryWord>({ text, botName }, ["compact", "yesterday"]);
}

// A silenced channel and the review channel get no name-triggered reply, so a summary request there is not one.
const isSummaryChannel = (channel: ChannelId, config: SummaryConfig): boolean =>
  channel !== config.helpChannelId && (config.summaryEverywhere === true || config.summaryChannelIds.includes(channel)) && !isQuietChannel(channel, config);

// The request, when a person writes it in a listed channel (never the help channel). Null for anything else.
export function summaryRequestOf(event: SummaryEvent, config: SummaryConfig): SummaryRequest | null {
  if (!isSummaryChannel(event.channel, config) || !isPersonEvent(event)) return null;
  return summaryRest(event.text ?? "", config.botName);
}

export function isSummaryRequest(event: SummaryEvent, config: SummaryConfig): boolean {
  return summaryRequestOf(event, config) !== null;
}

export function isRealDay(text: DayText): boolean {
  if (!DAY.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

// "delete <day>" and "delete all" are the only admin forms. Anything else, including a bad day, gets the hint.
function parseDelete(rest: RawText): SummaryCommand {
  const words = rest.trim().split(/\s+/);
  if (words.length !== 2 || words[0]?.toLowerCase() !== "delete") return { kind: "hint" };
  const target = words[1] ?? "";
  if (target.toLowerCase() === "all") return { kind: "delete_all" };
  return isRealDay(target) ? { kind: "delete", day: target } : { kind: "hint" };
}

export function parseSummaryCommand(word: SummaryWord, rest: RawText): SummaryCommand {
  if (word === "yesterday") return rest === "" ? { kind: "yesterday" } : { kind: "hint" };
  return rest === "" ? { kind: "today" } : parseDelete(rest);
}


// The next five-past-midnight in Berlin that is after this instant.
export function nextDailyRunAt(nowMs: number): number {
  const today = berlinDayOf(nowMs);
  const todays = dayStartMs(today) + DAILY_RUN_OFFSET_MS;
  return todays > nowMs ? todays : dayStartMs(addDays(today, 1)) + DAILY_RUN_OFFSET_MS;
}
