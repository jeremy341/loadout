// Conversation (the Pixorpheus parity change): replies when the bot is named, @-mentioned or written to directly, joins a conversation
// uninvited now and then, and learns harmless facts about the people it talks with. The rules are in rules.ts.
// Each reply sees the last few messages of its thread or channel with people replaced by neutral labels, the tone notes, the community
// facts and what the bot remembers about the person it is answering (theirs only). Every reply goes through the output filter: an asked
// reply that fails it gets one neutral line, a join-in posts nothing. Mute state, the batches and the join-in cooldowns live in memory,
// so a restart clears them.
// API: createChatModule(options) -> BotModule; the default export uses the production output filter.
import type { App } from "@slack/bolt";
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterReply } from "../../contracts/safety";
import { isOwnMessage } from "../../contracts/identity";
import { escapeText, userText } from "../../slack/egress";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import type { BotModule, Ctx, TimeoutScheduler } from "../../types";
import { docsAnswerText } from "../desk/intake";
import { plainSlackText } from "../../slack/incoming-text";
import { identityProblem } from "../memory/identity";
import { labelPeople, mentionsKnownName, neutraliseText, type People } from "../recap/neutral";
import { filterReply } from "../safety/filter";
import { SEARCH_DECISION_SYSTEM, parseSearchQuery, resultsBlock, webSearch } from "./search";
import {
  CHAT_INPUT_MAX, CHAT_MAX_TOKENS, CONTEXT_MESSAGES, FACTS_IN_PROMPT, JOIN_DECISION_SYSTEM, MEMORY_SYSTEM,
  TRAIT_CHANCE, TRAITS_SYSTEM, batchDelayMs, chatIntent, conversationKey, docsQuestion, parseFacts, parseJoinDecision, parseReaction, parseTraits, personaPrompt, threadMute,
  type ChatEvent, type ChatIntent,
} from "./rules";

export const BLOCKED_REPLY = escapeText("I'd better not answer that one here. A helper in the help channel can.");
const NAME_TTL_MS = 60 * 60_000;
const NAME_CACHE_MAX = 500;
const NOTES_TTL_MS = 5 * 60_000;
// Slack's largest page for replies. A page starts at the thread's first message, so a short one would miss the latest messages.
const THREAD_LIMIT = 1000;

type ContextMessage = { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string };
type ContextClient = {
  conversations: {
    history(args: { channel: string; limit: number }): Promise<{ messages?: ContextMessage[] }>;
    replies(args: { channel: string; ts: string; limit: number }): Promise<{ messages?: ContextMessage[] }>;
  };
};

export type ChatOptions = {
  filter?: FilterReply;
  // 0 (inclusive) to 1 (exclusive), for the join-in odds.
  random?: () => number;
  timers?: TimeoutScheduler;
  // For the web search in direct messages.
  fetch?: typeof fetch;
};

type Batch = { intent: ChatIntent; events: ChatEvent[]; timer: unknown };

type Env = {
  ctx: Ctx;
  web: SlackWeb;
  client: ContextClient;
  filter: FilterReply;
  random: () => number;
  timers: TimeoutScheduler;
  fetch: typeof fetch;
  mutedThreads: Set<string>;
  batches: Map<string, Batch>;
  inFlight: Set<string>;
  lastJoin: Map<string, number>;
  names: Map<string, { name: string | null; at: number }>;
  notes: { at: number; style: string | null; facts: string[] } | null;
};

const realTimers: TimeoutScheduler = {
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

async function nameOf(env: Env, userId: string): Promise<string | null> {
  const now = env.ctx.now().getTime();
  const cached = env.names.get(userId);
  if (cached && now - cached.at < NAME_TTL_MS) return cached.name;
  const found = await env.web.userInfo(userId);
  const name = found.ok ? found.value.name || null : null;
  if (env.names.size >= NAME_CACHE_MAX) env.names.clear();
  env.names.set(userId, { name, at: now });
  return name;
}

// The tone notes and the community facts, read at most every five minutes. A failed read leaves them out of this reply.
async function sharedNotes(env: Env): Promise<{ style: string | null; facts: string[] }> {
  const now = env.ctx.now().getTime();
  if (env.notes && now - env.notes.at < NOTES_TTL_MS) return env.notes;
  const [style, facts] = await Promise.all([
    env.ctx.site.style().then((s) => s.notes).catch(() => null),
    env.ctx.config.communityFactsEnabled ? env.ctx.site.listServerFacts().then((list) => list.map((f) => f.text)).catch(() => []) : Promise.resolve([]),
  ]);
  env.notes = { at: now, style, facts };
  return env.notes;
}

async function readContext(env: Env, event: ChatEvent): Promise<ContextMessage[]> {
  try {
    const read = event.thread_ts
      ? await env.client.conversations.replies({ channel: event.channel, ts: event.thread_ts, limit: THREAD_LIMIT })
      : await env.client.conversations.history({ channel: event.channel, limit: CONTEXT_MESSAGES });
    const messages = [...(read.messages ?? [])].sort((a, b) => Number(a.ts) - Number(b.ts));
    return messages.slice(-CONTEXT_MESSAGES);
  } catch {
    env.ctx.log.warn("chat.context_unavailable");
    return [];
  }
}

const clip = (text: string, max: number): string => (Array.from(text).length <= max ? text : `${Array.from(text).slice(0, max).join("")}…`);

type Conversation = { people: People; transcript: string };

// The conversation as neutral lines: people are "Person N", the bot's own lines are "You", other bots and edits are left out. The batch's
// messages are added when the read did not return them yet.
const isPersonAuthor = (message: ContextMessage): boolean => Boolean(message.user) && !message.bot_id;

// One transcript line, or null for an edit, an empty message or another bot.
function lineOf(message: ContextMessage, own: { userId: string; botId: string }, people: People): string | null {
  const text = (message.text ?? "").trim();
  if (text === "" || message.subtype) return null;
  if (isOwnMessage(message, own)) return `You: ${clip(text, 500)}`;
  if (!isPersonAuthor(message)) return null;
  return `${people.get(message.user!)?.label ?? "Someone"}: ${clip(neutraliseText(text, people), CHAT_INPUT_MAX)}`;
}

async function conversation(env: Env, batch: Batch): Promise<Conversation> {
  const last = batch.events[batch.events.length - 1]!;
  const read = await readContext(env, last);
  const seen = new Set(read.map((m) => m.ts));
  const messages: ContextMessage[] = [...read, ...batch.events.filter((e) => !seen.has(e.ts))];
  const own = { userId: env.ctx.botUserId, botId: env.ctx.botId };
  const authors = [...new Set(messages.filter((m) => isPersonAuthor(m) && !isOwnMessage(m, own)).map((m) => m.user!))];
  const people = labelPeople(await Promise.all(authors.map(async (id) => ({ id, name: await nameOf(env, id) }))));
  const lines = messages.map((message) => lineOf(message, own, people)).filter((line): line is string => line !== null);
  return { people, transcript: lines.join("\n") };
}

// What the bot remembers about the speaker, after the same identity check the memory listing uses.
async function speakerFacts(env: Env, speaker: string, people: People): Promise<string[]> {
  if (!env.ctx.config.memoryLearningEnabled) return [];
  try {
    const view = await env.ctx.site.memory(speaker, speaker);
    return view.facts
      .filter((fact) => identityProblem(fact.text, people, env.ctx.config.siteBaseUrl) === null)
      .slice(-FACTS_IN_PROMPT)
      .map((fact) => fact.text);
  } catch {
    return [];
  }
}

async function shouldJoin(env: Env, batch: Batch, talk: Conversation, speaker: string): Promise<boolean> {
  const { ctx } = env;
  const last = batch.events[batch.events.length - 1]!;
  const now = ctx.now().getTime();
  const since = now - (env.lastJoin.get(last.channel) ?? -Infinity);
  if (since < ctx.config.joinInCooldownMinutes * 60_000) return false;
  const decided = await ctx.ai.call({ lane: "chime", userId: speaker, channelId: last.channel, system: JOIN_DECISION_SYSTEM, prompt: talk.transcript, maxTokens: 5 });
  if (!decided.ok || !parseJoinDecision(decided.text)) return false;
  // A good opening is acted on only some of the time, so the bot does not answer every one.
  if (env.random() * 100 >= ctx.config.joinInPercent) return false;
  env.lastJoin.set(last.channel, now);
  return true;
}

function replyBlocked(text: string, people: People): boolean {
  return mentionsKnownName(text, people) || /\bPerson\s+\d+\b/i.test(text);
}

async function learnFrom(env: Env, speaker: string, events: readonly ChatEvent[], people: People): Promise<void> {
  const { ctx } = env;
  if (!ctx.config.memoryLearningEnabled) return;
  const own = events.filter((e) => e.user === speaker);
  const said = own.map((e) => clip(neutraliseText(e.text ?? "", people), CHAT_INPUT_MAX)).join("\n").trim();
  if (said === "") return;
  const found = await ctx.ai.call({ lane: "memory", userId: speaker, channelId: own[own.length - 1]!.channel, system: MEMORY_SYSTEM, prompt: said, maxTokens: 120 });
  if (!found.ok) return;
  const facts = parseFacts(found.text).filter((fact) => identityProblem(fact, people, ctx.config.siteBaseUrl) === null);
  const sourceTs = own[own.length - 1]!.ts;
  if (facts.length > 0) await ctx.site.rememberFacts(speaker, facts.map((text) => ({ text, sourceTs })));
  if (env.random() < TRAIT_CHANCE) await learnStyle(env, speaker, said, own[own.length - 1]!);
}

// How the person writes, from the same messages, as one to three words from a fixed list. Stored as their communication style.
async function learnStyle(env: Env, speaker: string, said: string, last: ChatEvent): Promise<void> {
  const found = await env.ctx.ai.call({ lane: "memory", userId: speaker, channelId: last.channel, system: TRAITS_SYSTEM, prompt: said, maxTokens: 20 });
  const traits = found.ok ? parseTraits(found.text) : [];
  if (traits.length > 0) await env.ctx.site.rememberTraits(speaker, traits, last.ts);
}

// The message the reply answers: the newest one that asked, or for a join-in the newest one.
function targetOf(env: Env, batch: Batch): ChatEvent {
  const asked = [...batch.events].reverse().find((e) => batch.intent === "join" || chatIntent(e, settingsOf(env)) === "reply");
  return asked ?? batch.events[batch.events.length - 1]!;
}

async function writeReply(env: Env, batch: Batch, talk: Conversation, target: ChatEvent): Promise<string | null> {
  const { ctx } = env;
  const speaker = target.user ?? "";
  const notes = await sharedNotes(env);
  const system = personaPrompt({
    botName: ctx.config.botName,
    mode: batch.intent,
    dm: target.channel_type === "im",
    styleNotes: notes.style,
    communityFacts: notes.facts,
    speakerFacts: await speakerFacts(env, speaker, talk.people),
  });
  const label = talk.people.get(speaker)?.label ?? "the person";
  const found = target.channel_type === "im" ? await searchFor(env, talk, target) : "";
  const prompt = `${talk.transcript}${found ? `\n\n${found}` : ""}\n\nWrite your reply to ${label}'s latest message.`;
  const answer = await ctx.ai.call({ lane: "chat", userId: speaker, channelId: target.channel, system, prompt, maxTokens: CHAT_MAX_TOKENS });
  return answer.ok ? answer.text : null;
}

// In a direct message with the search key set: the model decides whether the latest message needs a web search and words the query;
// the results go into the reply prompt. Any failure means no results, never no reply.
async function searchFor(env: Env, talk: Conversation, target: ChatEvent): Promise<string> {
  const { ctx } = env;
  if (!ctx.config.braveSearchKey) return "";
  const latest = clip(neutraliseText(target.text ?? "", talk.people), CHAT_INPUT_MAX);
  const decided = await ctx.ai.call({ lane: "search", userId: target.user ?? "", channelId: target.channel, system: SEARCH_DECISION_SYSTEM, prompt: latest, maxTokens: 30 });
  const query = decided.ok ? parseSearchQuery(decided.text) : null;
  if (query === null) return "";
  return resultsBlock(await webSearch(env.fetch, ctx.config.braveSearchKey, query).catch(() => []));
}

// The reply as it may be posted, or null when it must not be. An asked reply that fails the checks becomes one neutral line.
function checkedReply(env: Env, intent: ChatIntent, text: string, people: People) {
  const verdict = env.filter(text, {
    audience: intent === "reply" ? "addressed" : "chime",
    published: NO_PUBLISHED_FACTS,
    retrievedText: "",
    siteBaseUrl: env.ctx.config.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  });
  if (verdict.ok && !replyBlocked(verdict.text, people)) return userText(verdict.text, { max: 1500 });
  return intent === "reply" ? BLOCKED_REPLY : null;
}

// A channel reply goes in the thread of the message; a direct message is answered where it was written.
function replyThread(target: ChatEvent): { threadTs?: string } {
  const threadTs = target.channel_type === "im" ? target.thread_ts : target.thread_ts ?? target.ts;
  return threadTs ? { threadTs } : {};
}

// What the bot does in answer: an optional reaction and an optional line. A reply that was only a reaction posts no text.
async function plannedReply(env: Env, batch: Batch, talk: Conversation, target: ChatEvent) {
  const written = await writeReply(env, batch, talk, target);
  if (written === null) return null;
  const { reaction, text } = parseReaction(written);
  if (text === "") return reaction ? { reaction, text: null } : null;
  return { reaction, text: checkedReply(env, batch.intent, text, talk.people) };
}

// The same answer path as /loadout-ask, with its switch (DOCS_ANSWERS_ENABLED) and limits. Null when the Docs do not cover the question
// or the path is unavailable; the ordinary conversation reply follows then.
async function docsReply(env: Env, target: ChatEvent) {
  const { ctx } = env;
  const question = docsQuestion(target, ctx.botUserId);
  if (question === null) return null;
  const answer = await ctx
    .answer(plainSlackText(question), { lane: "ask", userId: target.user ?? "", channelId: target.channel })
    .catch(() => null);
  if (!answer || answer.unavailable || answer.notice) return null;
  return docsAnswerText(ctx.config, answer);
}

async function runBatch(env: Env, batch: Batch): Promise<void> {
  const { ctx } = env;
  const target = targetOf(env, batch);
  const speaker = target.user ?? "";
  const covered = batch.intent === "reply" ? await docsReply(env, target) : null;
  if (covered !== null) {
    await ctx.say({ channel: target.channel, text: covered, ...replyThread(target) });
    return;
  }
  const talk = await conversation(env, batch);
  if (batch.intent === "join" && !(await shouldJoin(env, batch, talk, speaker))) return;
  const planned = await plannedReply(env, batch, talk, target);
  if (planned === null) return;
  if (planned.reaction) await env.web.react(target.channel, target.ts, planned.reaction);
  if (planned.text === null) return;
  const posted = await ctx.say({ channel: target.channel, text: planned.text, ...replyThread(target) });
  if (posted) await learnFrom(env, speaker, batch.events, talk.people).catch(() => ctx.log.warn("chat.learn_failed"));
}

function settingsOf(env: Env) {
  const { config } = env.ctx;
  return {
    botName: config.botName,
    botUserId: env.ctx.botUserId,
    helpChannelId: config.helpChannelId,
    styleTrainingChannelId: config.styleTrainingChannelId,
    joinInPercent: config.joinInPercent,
    silencedChannelIds: config.silencedChannelIds,
    reviewChannelId: config.reviewChannelId,
    mutedThreads: env.mutedThreads,
  };
}

function flush(env: Env, key: string): void {
  const batch = env.batches.get(key);
  env.batches.delete(key);
  if (!batch) return;
  // One reply at a time per conversation; a batch that arrives while one is running is dropped, not queued behind it.
  if (env.inFlight.has(key)) return;
  env.inFlight.add(key);
  void runBatch(env, batch)
    .catch(() => env.ctx.log.warn("chat.reply_failed"))
    .finally(() => env.inFlight.delete(key));
}

function enqueue(env: Env, intent: ChatIntent, event: ChatEvent): void {
  const key = conversationKey(event);
  const batch = env.batches.get(key) ?? { intent, events: [], timer: null };
  if (batch.timer !== null) env.timers.clearTimer(batch.timer);
  batch.events.push(event);
  if (intent === "reply") batch.intent = "reply";
  batch.timer = env.timers.setTimer(() => flush(env, key), batchDelayMs(batch.intent));
  env.batches.set(key, batch);
}

// The mute word in a person's thread message, or null.
function muteWordOf(event: ChatEvent, botName: string): "stop" | "start" | null {
  const inThread = Boolean(event.thread_ts && event.user) && !event.subtype;
  return inThread ? threadMute(event.text ?? "", botName) : null;
}

async function applyMute(env: Env, event: ChatEvent, mute: "stop" | "start"): Promise<void> {
  const key = conversationKey(event);
  if (mute === "stop") env.mutedThreads.add(key);
  else env.mutedThreads.delete(key);
  await env.web.react(event.channel, event.ts, mute === "stop" ? "zipper_mouth_face" : "wave");
}

async function onMessage(env: Env, event: ChatEvent): Promise<void> {
  const { ctx } = env;
  if (!ctx.ai.enabled() || isOwnMessage(event, { userId: ctx.botUserId, botId: ctx.botId })) return;
  const mute = muteWordOf(event, ctx.config.botName);
  if (mute) return applyMute(env, event, mute);
  const intent = chatIntent(event, settingsOf(env));
  if (intent) enqueue(env, intent, event);
}

export function createChatModule(options: ChatOptions = {}): BotModule {
  return {
    name: "chat",
    register(app: App, ctx: Ctx) {
      if (!ctx.config.chatEnabled) return;
      const env: Env = {
        ctx,
        web: getSlackWeb(app.client, ctx.log),
        client: app.client as unknown as ContextClient,
        filter: options.filter ?? filterReply,
        random: options.random ?? Math.random,
        timers: options.timers ?? realTimers,
        fetch: options.fetch ?? globalThis.fetch,
        mutedThreads: new Set(),
        batches: new Map(),
        inFlight: new Set(),
        lastJoin: new Map(),
        names: new Map(),
        notes: null,
      };
      app.event("message", async ({ event }) => {
        await onMessage(env, event as unknown as ChatEvent).catch(() => ctx.log.warn("chat.message_failed"));
      });
    },
  };
}

export default createChatModule();
