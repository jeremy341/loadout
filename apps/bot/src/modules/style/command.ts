// Style training's triggers, words and limits (W2.4). Pure: no Slack, no site and no model.
// The admin trigger is a message that starts with the bot's name and ":train", then start, status, stop or "stop clear".
// A person opts out or back in with a direct message that is exactly "style off" or "style on" (any case).
// API: isTrainingRequest(text, botName), trainingRest(text, botName), parseTrainingCommand(rest), styleDmWord(text), isPersonEvent(event),
//      STYLE_INTERVAL_MS, STYLE_BUFFER_MAX, STYLE_MIN_MESSAGES, STYLE_MAX_AGE_MS, STYLE_NOTES_MAX.
import { matchNameTrigger } from "../../name-trigger";
import type { BotName, RawText } from "../../text-names";

export const STYLE_INTERVAL_MS = 6 * 60 * 60_000;
// The most messages kept while training is on. The oldest is dropped first.
export const STYLE_BUFFER_MAX = 300;
// Fewer messages than this, after opt-outs, and the run is skipped quietly. The buffer is kept for the next time.
export const STYLE_MIN_MESSAGES = 20;
// Messages older than this are dropped at run time, so a quiet channel does not keep them indefinitely.
export const STYLE_MAX_AGE_MS = 24 * 60 * 60_000;
// The longest notes the bot stores. The platform refuses a longer PUT, so the bot cuts to this first.
export const STYLE_NOTES_MAX = 1500;

export type TrainingCommand = "start" | "status" | "stop" | "stop clear";
export type StyleDmWord = "on" | "off";

// The event fields the style module reads. Only a person's message counts (see isPersonEvent).
export type StyleEvent = { channel: string; channel_type?: string; user?: string; text?: string; ts: string; subtype?: string; bot_id?: string };

// The text after "<botname>:train", or null when the message is not a training request. The name is matched whole.
export function trainingRest(text: RawText, botName: BotName): RawText | null {
  return matchNameTrigger({ text, botName }, ["train"])?.rest ?? null;
}

export function isTrainingRequest(text: RawText, botName: BotName): boolean {
  return trainingRest(text, botName) !== null;
}

const COMMANDS: readonly TrainingCommand[] = ["start", "status", "stop", "stop clear"];

// The command word, in lower case with single spaces. Anything else is null, and the caller says what the commands are.
export function parseTrainingCommand(rest: string): TrainingCommand | null {
  const word = rest.trim().toLowerCase().replace(/\s+/g, " ");
  return COMMANDS.find((command) => command === word) ?? null;
}

// "style off" or "style on" as the whole message, or null. The caller checks that it came in a direct message.
export function styleDmWord(text: string): StyleDmWord | null {
  const word = text.trim().toLowerCase();
  if (word === "style off") return "off";
  if (word === "style on") return "on";
  return null;
}

// A message from a person: not a bot, not an edit or a join, and from someone.
export function isPersonEvent(event: { user?: string; subtype?: string; bot_id?: string }): boolean {
  return Boolean(event.user) && !event.subtype && !event.bot_id;
}
