// The roast and slang commands, pure rules: the slang service's address, reading its answers, the model prompts and the fixed texts
// shared by the three commands (the joke's own rules are in joke.ts). Nothing here touches the network, Slack or the model.
// API: slangUrl(term) -> string; parseSlang(json) -> string[]; slangTerm(text) -> string | null;
//      ROAST_SYSTEM, roastPrompt(self), SLANG_SYSTEM, slangPrompt(term, definitions), parseSlangAnswer(text) -> string | null; FUN_TEXT.
import type { CommandInfo } from "../commands/catalog";

export const FUN_COMMANDS: readonly CommandInfo[] = [
  { name: "/loadout-joke", usage: "/loadout-joke", summary: "Post a clean joke in this channel.", audience: "everyone" },
  { name: "/loadout-roast", usage: "/loadout-roast [@member]", summary: "A friendly roast of you or a member, posted in this channel.", audience: "everyone" },
  { name: "/loadout-urban", usage: "/loadout-urban <word>", summary: "What a slang word means, cleaned up. Only you see it.", audience: "everyone" },
];

const SLANG_TERM_MAX = 40;
const SLANG_DEFINITIONS = 5;
const SLANG_DEFINITION_MAX = 500;

// The word or short phrase to look up: letters, digits, spaces, apostrophes and hyphens only, at most 40 characters.
export function slangTerm(text: string): string | null {
  const term = text.trim().replace(/\s+/g, " ");
  if (term === "" || term.length > SLANG_TERM_MAX) return null;
  return /^[\p{L}\p{N}' -]+$/u.test(term) ? term : null;
}

export function slangUrl(term: string): string {
  return `https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(term)}`;
}

// The best-voted definitions, at most five, with the dictionary's [link] brackets removed and each cut to 500 characters.
export function parseSlang(json: unknown): string[] {
  const list = (json as { list?: unknown } | null)?.list;
  if (!Array.isArray(list)) return [];
  return list
    .filter((d): d is { definition: string; thumbs_up?: number } => typeof d?.definition === "string")
    .sort((a, b) => (b.thumbs_up ?? 0) - (a.thumbs_up ?? 0))
    .slice(0, SLANG_DEFINITIONS)
    .map((d) => d.definition.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, SLANG_DEFINITION_MAX))
    .filter((d) => d !== "");
}

export const SLANG_SYSTEM = [
  "You explain a slang word to a teenager (13 to 18) on a Slack server about building projects.",
  "You get a few definitions from a user-written slang dictionary. Many are crude, wrong or jokes.",
  "Pick the one common, harmless meaning and explain it in one or two short, clean sentences in your own words.",
  "If every meaning is sexual, about drugs, violent, hateful or an insult, or you are not sure, answer only NONE.",
  "No quotes from the definitions, no swearing, no links, no names, no preamble.",
].join(" ");

export function slangPrompt(term: string, definitions: readonly string[]): string {
  return `Word: ${term}\n\nDefinitions:\n${definitions.map((d, i) => `${i + 1}. ${d}`).join("\n")}`;
}

export function parseSlangAnswer(text: string): string | null {
  const answer = text.trim();
  return answer === "" || /^none\b/i.test(answer) ? null : answer;
}

export const ROAST_SYSTEM = [
  "You write one short, playful roast for a Slack server where teenagers (13 to 18) build and ship projects.",
  "Keep it affectionate, so the person laughs too: tease them about things every builder does, like unfinished projects, bugs, too many browser tabs or naming variables badly.",
  "Never mention looks, body, weight, race, gender, sexuality, religion, family, money, school, grades, health, disability, age or anything personal.",
  "No swearing, no names, no mentions, no links, no emoji. One or two sentences, nothing else.",
].join(" ");

// The model is told only whether the person roasted is the one who asked. No name, id or stored fact about them is sent.
export function roastPrompt(self: boolean): string {
  return self ? "Write a roast of the person who asked for it." : "Write a roast of the person they named.";
}

export const ROAST_REMOVE_ACTION = "fun_roast_remove";

export const FUN_TEXT = {
  jokeNone: "No joke right now. Try again in a moment.",
  roastOff: "Roasts need the model, which is not set up here.",
  roastNone: "No roast right now. Try again in a moment.",
  roastUsage: "Use: /loadout-roast, or /loadout-roast @member.",
  roastNotPerson: "I only roast people who are members here.",
  notHere: "That is not on in this channel.",
  slangOff: "Slang lookups need the model, which is not set up here.",
  slangUsage: "Use: /loadout-urban <word>, a word or short phrase of up to 40 letters.",
  slangNone: "I could not find a clean meaning for that.",
  removed: "Removed.",
  removeDenied: "Only the person who asked, the person roasted, or a helper can remove this.",
  removeFailed: "I could not remove it. Try again in a moment.",
  removeButton: "Remove",
};
