// The "<botname>:word" trigger shared by recap, daily summary and style training. Pure.
// API: matchNameTrigger({ text, botName }, words) -> { word, rest } | null. The message must start with the bot's name, a colon
// and one of the words (any case). The name is matched whole, and rest is what follows, trimmed.
import type { BotName, RawText } from "./text-names";

export type NameTrigger<Word> = { word: Word; rest: RawText };

export function matchNameTrigger<Word extends RawText>(message: { text: RawText; botName: BotName }, words: readonly Word[]): NameTrigger<Word> | null {
  const name = message.botName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^\\s*${name}:(${words.join("|")})(?=\\s|$)`, "i").exec(message.text);
  const word = words.find((candidate) => candidate === match?.[1]?.toLowerCase());
  if (!match || word === undefined) return null;
  return { word, rest: message.text.slice(match[0].length).trim() };
}
