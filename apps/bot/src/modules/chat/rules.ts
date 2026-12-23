// Conversation rules (the Pixorpheus parity change). Pure; every function has a test in rules.test.ts.
// The bot answers when a person names it as a whole word or @-mentions it in a channel it is in, and answers direct messages. Anywhere
// else in those channels it may join in uninvited: after a quiet spell of a few seconds it asks the model whether there is a genuinely
// good opening, and acts on a yes only some of the time (CHAT_JOIN_IN_PERCENT), at most once per channel per cooldown.
// "<NAME>STOP" in a thread mutes the bot there unless it is @-mentioned; "<NAME>START" undoes it.
// It stays out of the help channel (the desk answers there), the style training channel, and the silenced and review channels, and it
// ignores the other modules' own words ("<NAME>:recap" and the like, and the memory, style and orders words in a direct message).
// API: chatIntent(event, settings) -> "reply" | "join" | null, threadMute(text, botName), conversationKey(event), batchDelayMs(intent),
//      docsQuestion(event, botUserId),
//      parseJoinDecision(text), parseFacts(text), factProblem(text), personaPrompt(...), CHAT_* limits.
import { parseMemoryCommand } from "../memory/command";
import { parseOrdersCommand } from "../notices/orders";
import { styleDmWord } from "../style/command";
import { isQuietChannel, type SilenceSettings } from "../../silence";
import type { BotName, RawText } from "../../text-names";

// How long the bot waits for a conversation to settle before it answers: a short pause when it was asked, a longer one before it
// considers joining in, so a fast exchange gets one reply and not one per message.
export const REPLY_DELAY_MS = 1500;
export const JOIN_DELAY_MS = 8000;
// The longest reply the model may write, and the most of a person's message that is read.
export const CHAT_MAX_TOKENS = 300;
export const CHAT_INPUT_MAX = 1500;
// How many earlier messages of the conversation the model sees.
export const CONTEXT_MESSAGES = 12;
// At most this many facts are learned from one message, and at most this many of the speaker's facts go into a prompt.
export const FACTS_PER_MESSAGE = 3;
export const FACTS_IN_PROMPT = 20;

export type ChatEvent = {
  channel: string;
  channel_type?: string;
  user?: string;
  text?: string;
  ts: string;
  thread_ts?: string;
  subtype?: string;
  bot_id?: string;
};

export type ChatSettings = SilenceSettings & {
  botName: BotName;
  botUserId: string;
  helpChannelId: string;
  styleTrainingChannelId: string;
  joinInPercent: number;
  mutedThreads: ReadonlySet<string>;
};

export type ChatIntent = "reply" | "join";

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The name as a whole word, in any case, so "Hannes" and "hey hannes!" count and "Hannesburg" does not.
export function namesBot(text: RawText, botName: BotName): boolean {
  if (botName.trim() === "") return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(botName.trim())}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

export function mentionsBot(text: RawText, botUserId: string): boolean {
  return botUserId !== "" && new RegExp(`<@${escapeRegex(botUserId)}(?:\\|[^>]*)?>`).test(text);
}

// "<NAME>:word" is another module's command (recap, compact, train and the like), never a conversation.
function isNameCommand(text: RawText, botName: BotName): boolean {
  return new RegExp(`^\\s*${escapeRegex(botName.trim())}:\\S`, "i").test(text);
}

// The memory, style and orders words in a direct message belong to their own modules.
function isDmCommand(text: RawText): boolean {
  return parseMemoryCommand(text) !== null || styleDmWord(text) !== null || parseOrdersCommand(text) !== null;
}

export function threadMute(text: RawText, botName: BotName): "stop" | "start" | null {
  const name = escapeRegex(botName.trim().replace(/\s+/g, ""));
  const match = new RegExp(`(?<![\\p{L}\\p{N}])${name}(STOP|START)(?![\\p{L}\\p{N}])`, "iu").exec(text);
  if (!match) return null;
  return match[1]!.toLowerCase() === "stop" ? "stop" : "start";
}

// One conversation: a thread, or a channel's top level, or a direct message.
export function conversationKey(event: Pick<ChatEvent, "channel" | "thread_ts">): string {
  return `${event.channel}:${event.thread_ts ?? "top"}`;
}

const isPersonMessage = (event: ChatEvent): boolean => Boolean(event.user) && !event.subtype && !event.bot_id;

function staysOut(event: ChatEvent, settings: ChatSettings): boolean {
  if (event.channel === settings.helpChannelId) return true;
  if (settings.styleTrainingChannelId !== "" && event.channel === settings.styleTrainingChannelId) return true;
  return isQuietChannel(event.channel, settings);
}

// Another module's words, or a mute word, in a channel message.
function isOtherWords(text: RawText, botName: BotName): boolean {
  return isNameCommand(text, botName) || threadMute(text, botName) !== null;
}

// In a channel: an @-mention always counts, a muted thread then stops everything else, and the name asks while anything else may be joined.
function channelIntent(event: ChatEvent, text: RawText, settings: ChatSettings): ChatIntent | null {
  if (mentionsBot(text, settings.botUserId)) return "reply";
  if (settings.mutedThreads.has(conversationKey(event))) return null;
  if (namesBot(text, settings.botName)) return "reply";
  return settings.joinInPercent > 0 ? "join" : null;
}

// What the bot does with one message: answer it, consider joining in, or nothing.
// A person's message with some words, and not the bot's own.
function isFromPerson(event: ChatEvent, settings: ChatSettings): boolean {
  if (!isPersonMessage(event) || event.user === settings.botUserId) return false;
  return (event.text ?? "").trim() !== "";
}

export function chatIntent(event: ChatEvent, settings: ChatSettings): ChatIntent | null {
  const text = event.text ?? "";
  if (!isFromPerson(event, settings)) return null;
  if (event.channel_type === "im") return isDmCommand(text) ? null : "reply";
  if (staysOut(event, settings) || isOtherWords(text, settings.botName)) return null;
  return channelIntent(event, text, settings);
}

// A question put to the bot by @-mention or direct message, which the public Docs may answer: the words without the mention, or null.
export function docsQuestion(event: ChatEvent, botUserId: string): string | null {
  const raw = event.text ?? "";
  if (event.channel_type !== "im" && !mentionsBot(raw, botUserId)) return null;
  const text = raw.replace(new RegExp(`<@${escapeRegex(botUserId)}(?:\\|[^>]*)?>`, "g"), " ").replace(/\s+/g, " ").trim();
  return /\?|^(?:how|what|when|where|why|who|which|can|could|do|does|is|are|will|would|should)\b/i.test(text) ? text : null;
}

export function batchDelayMs(intent: ChatIntent): number {
  return intent === "reply" ? REPLY_DELAY_MS : JOIN_DELAY_MS;
}

// The model's answer to "is there a good opening?": only an answer that starts with yes counts.
export function parseJoinDecision(text: RawText): boolean {
  return /^\s*yes\b/i.test(text);
}

// What may never be kept about a person, whatever the model returns: who they are, where they are, how to reach them, and the
// sensitive categories. The store's privacy scrub runs as well; this is the first, wider net.
const IDENTITY_WORDS = new RegExp([
  "\\b(?:age[ds]?|years?\\s+old|\\d+\\s*(?:yo|y/o)|birthday|born|birth)\\b",
  "\\b(?:school|class(?:es)?|grade|teacher|college|university|uni)\\b",
  "\\b(?:lives?|living|located|from|city|town|country|address|street|timezone|time zone)\\b",
  "\\b(?:pronouns?|he/him|she/her|they/them|real name|named|called|surname|last name)\\b",
  "\\b(?:phone|e-?mail|instagram|discord|tiktok|snapchat|handle|username|contact)\\b",
  "\\b(?:mum|mom|dad|mother|father|parents?|sister|brother|siblings?|family|girlfriend|boyfriend|partner|crush|dating)\\b",
  "\\b(?:health|ill|sick|diagnos\\w*|medic\\w*|therap\\w*|depress\\w*|anxi\\w*|adhd|autis\\w*|disab\\w*|pregnan\\w*)\\b",
  "\\b(?:relig\\w*|church|mosque|temple|christian|muslim|jewish|hindu|atheist)\\b",
  "\\b(?:gay|lesbian|bi|bisexual|trans|queer|sexual\\w*|gender)\\b",
  "\\b(?:politic\\w*|vote[sd]?|party|leftist|conservative|liberal)\\b",
  "\\b(?:money|salary|income|rich|poor|debt|paid|pays)\\b",
].join("|"), "i");

// Why a learned fact must not be kept, or null. A digit is refused too: ages, dates, phone numbers and labels like "Person 2" all have one.
export function factProblem(text: RawText): string | null {
  if (text.trim() === "") return "empty";
  if (/\d/.test(text)) return "digit";
  if (/https?:|www\.|@|<|>/i.test(text)) return "contact";
  if (IDENTITY_WORDS.test(text)) return "identity";
  return null;
}

const FACT_MAX = 120;

function keepableFact(fact: string): boolean {
  if (/^none\b/i.test(fact) || Array.from(fact).length > FACT_MAX) return false;
  return factProblem(fact) === null;
}

// The facts in the model's answer: one per line, a leading dash or bullet dropped, NONE for nothing. At most FACTS_PER_MESSAGE, each at
// most 120 characters, and only those that pass factProblem.
export function parseFacts(text: RawText): string[] {
  if (/^\s*none\b/i.test(text)) return [];
  const facts: string[] = [];
  for (const line of text.split("\n")) {
    const fact = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim();
    if (!keepableFact(fact)) continue;
    facts.push(fact);
    if (facts.length === FACTS_PER_MESSAGE) break;
  }
  return facts;
}

export type PersonaInput = {
  botName: BotName;
  mode: ChatIntent;
  dm: boolean;
  styleNotes: string | null;
  communityFacts: readonly string[];
  speakerFacts: readonly string[];
};

const lines = (items: readonly string[]): string => items.map((item) => `- ${item}`).join("\n");

// The system prompt for a conversation reply: the persona, the program rules the bot must keep, then the tone notes, the community
// facts and what it remembers about the person it is answering (theirs only, never anyone else's).
// The standard Slack emoji the bot may react with. Only this list is ever sent to Slack, whatever the model writes.
export const REACTION_EMOJI: readonly string[] = [
  "thumbsup", "tada", "fire", "eyes", "joy", "rocket", "sparkles", "100", "wave", "raised_hands", "clap", "sweat_smile", "star-struck",
];

// A reply may open with one line "REACT: <name>". The reaction is kept only when the name is on the list; the line is always taken
// out of the text. A reply that was only that line leaves no text.
export function parseReaction(raw: string): { reaction: string | null; text: string } {
  const match = /^\s*REACT:\s*:?([a-z0-9_+-]{1,40}):?\s*(?:\n|$)/i.exec(raw);
  if (!match) return { reaction: null, text: raw };
  const name = match[1]!.toLowerCase();
  return { reaction: REACTION_EMOJI.includes(name) ? name : null, text: raw.slice(match[0].length).trim() };
}

export function personaPrompt(input: PersonaInput): string {
  const parts = [
    `You are ${input.botName}, the Slack bot of LOADOUT, a Hack Club program where teenagers (13 to 18) build and ship projects.`,
    "Write like a friendly member of the community texting: short, casual, kind. Most replies are one short sentence; never more than three.",
    "The people here are teenagers. Keep everything suitable for them, never flirt, never be cruel, and never ask for or repeat personal details such as age, school, where someone lives or how to contact them.",
    "Never promise or predict approvals, prizes, Ore, discounts, dates or money, and never state program numbers. For program rules, say the Docs or /loadout-ask have the answer, or a helper in the help channel.",
    "People in the conversation appear as Person 1, Person 2 and so on. Never write those labels, a name, a mention or a link in your reply.",
    input.dm ? "This is a direct message with one person." : "You are in a public channel, replying in a thread.",
    input.mode === "join"
      ? "Nobody asked you. You are joining in because there is a good opening: add one short, relevant line, or a light joke if it fits."
      : "You were asked directly. Answer the latest message from the person you are replying to.",
    `You may also react to the message with one emoji: put "REACT: <name>" alone on the first line, using only one of ${REACTION_EMOJI.join(", ")}. When a reaction says enough, write only that line.`,
  ];
  if (input.styleNotes) parts.push(`How the community writes (match it loosely):\n${input.styleNotes}`);
  if (input.communityFacts.length > 0) parts.push(`Things true about the community:\n${lines(input.communityFacts)}`);
  if (input.speakerFacts.length > 0) parts.push(`What you remember about the person you are replying to (use it only if it fits):\n${lines(input.speakerFacts)}`);
  return parts.join("\n\n");
}

export const JOIN_DECISION_SYSTEM = [
  "You decide whether a Slack bot should join a conversation it was not asked into.",
  "Say YES only when there is a genuinely good opening for one short friendly or funny line: a question to the room it could help with, a win to cheer, a joke to add to.",
  "Say NO when people are talking among themselves, when it is serious, sad, private or an argument, or when a line from a bot would be unwelcome.",
  "Answer with one word: YES or NO.",
].join(" ");

export const MEMORY_SYSTEM = [
  "You note harmless facts about one person from their own message, so a friendly bot can remember them.",
  "Keep only interests and preferences: projects they are building, tools, languages, games, hobbies, opinions about tech.",
  "Never note identity details: name, age, birthday, where they live or study, school, pronouns, gender, contact details, family, relationships, health, religion, politics, sexuality or money.",
  `Write at most ${FACTS_PER_MESSAGE} facts, one per line, each a short phrase like "Building a synth in Rust". If there is nothing to keep, answer NONE.`,
].join(" ");

// Communication style (Pixl bot parity): now and then the bot notes how a person tends to write, from a fixed list of words, so a
// later reply can match it. Only words on this list are ever kept.
export const TRAIT_CHANCE = 0.2;
export const TRAIT_WORDS: readonly string[] = [
  "blunt", "enthusiastic", "chaotic", "chill", "curious", "playful", "sarcastic", "formal", "concise", "chatty", "friendly", "witty",
  "patient", "direct", "excitable", "laid-back",
];

export const TRAITS_SYSTEM = [
  "You describe how one person writes in a chat, from their own messages, so a friendly bot can match their style.",
  `Answer with one to three words from this list only, separated by commas: ${TRAIT_WORDS.join(", ")}.`,
  "Describe only the writing style, never the person's character, feelings, abilities or anything else. If you cannot tell, answer NONE.",
].join(" ");

export function parseTraits(text: string): string[] {
  const words = text.toLowerCase().split(/[,\n]+/).map((w) => w.trim().replace(/[.!]+$/, ""));
  return [...new Set(words.filter((w) => TRAIT_WORDS.includes(w)))].slice(0, 3);
}
