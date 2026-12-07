// The recap pipeline. In order: the person's cooldown, the model switch, the read of the window, the safeguarding screen (a hit means
// no model call, and each flagged message is reported once to its author's safeguard route), the neutral labels, the model gate, the
// output checks, and then one private reply. A refusal at any step gives one neutral line. Nothing is posted in the channel and
// nothing is stored.
// API: runRecap(env, request) -> Promise<void>. The REPLY_* lines are the only text a refusal can show.
import { fitLines } from "../../ai/input";
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterReply, Safeguard, Screen, ScreenKind } from "../../contracts/safety";
import type { WindowLimiter } from "../../limits";
import { escapeText, mrkdwn, userText, type SafeText } from "../../slack/egress";
import type { Ctx } from "../../types";
import { messageKey, type Seen } from "../safety/screening";
import { RECAP_MAX_MESSAGES, windowName, windowStartMs, type RecapRequest } from "./command";
import { labelPeople, mentionsKnownName, neutraliseText, type People } from "./neutral";
import { buildRecapPrompt, RECAP_SYSTEM } from "./prompt";
import { readRecapMessages, type HistoryClient, type RawMessage } from "./read";

export const REPLY_FAILED = "I could not make a recap just now. Try again later.";
export const REPLY_EMPTY = "There is nothing to recap in that time.";
export const REPLY_READ_FAILED = "I could not read the channel just now. Try again later.";
export const REPLY_PAUSED = "Recaps are paused for today because the daily budget is spent.";
export const REPLY_COOLDOWN = "You can ask for a recap once every 10 minutes.";
export const REPLY_UNAVAILABLE = "Recaps are not available right now.";

// The text the model is sent, labels included, and the longest line of it.
const INPUT_CHARS = 6000;
const LINE_CHARS = 500;
const OUTPUT_TOKENS = 300;
const OUTPUT_CHARS = 1200;

export type RecapEnv = {
  ctx: Ctx;
  client: HistoryClient;
  names(userId: string): Promise<string | null>;
  screen: Screen;
  safeguard: Safeguard;
  seen: Seen;
  filter: FilterReply;
  // The only way out: a private reply to the person who asked.
  reply(request: RecapRequest, text: SafeText): Promise<void>;
  limiter: WindowLimiter;
  now(): number;
};

function say(env: RecapEnv, request: RecapRequest, text: string): Promise<void> {
  return env.reply(request, escapeText(text));
}

export async function runRecap(env: RecapEnv, request: RecapRequest): Promise<void> {
  if (!env.limiter.has(request.user, env.now())) return say(env, request, REPLY_COOLDOWN);
  if (!env.ctx.ai.enabled()) return say(env, request, REPLY_UNAVAILABLE);
  const read = await readRecapMessages(env.client, { request, oldestMs: windowStartMs(request.window, env.now()), botName: env.ctx.config.botName });
  if (!read) return say(env, request, REPLY_READ_FAILED);
  if (read.messages.length === 0) return say(env, request, REPLY_EMPTY);
  if (await reportHits(env, request, read.messages)) return say(env, request, REPLY_FAILED);
  return summarise(env, request, read.messages, read.more);
}

// Every flagged message is reported once to its author's safeguard route. Returns true when any message was flagged.
async function reportHits(env: RecapEnv, request: RecapRequest, messages: readonly RawMessage[]): Promise<boolean> {
  let flagged = false;
  for (const message of messages) {
    const result = env.screen(message.text ?? "");
    if (!result.hit) continue;
    flagged = true;
    await reportOnce(env, request.channel, message, result.kind);
  }
  return flagged;
}

async function reportOnce(env: RecapEnv, channel: string, message: RawMessage, kind: ScreenKind): Promise<void> {
  const key = messageKey(channel, message.ts);
  if (env.seen.has(key)) return;
  env.seen.add(key);
  await env.safeguard.handle({ userId: message.user ?? "", channelId: channel, messageTs: message.ts, dm: false, kind });
}

async function authorNames(env: RecapEnv, messages: readonly RawMessage[]): Promise<{ id: string; name: string | null }[]> {
  const ids = [...new Set(messages.map((message) => message.user ?? ""))];
  return Promise.all(ids.map(async (id) => ({ id, name: await env.names(id) })));
}

async function summarise(env: RecapEnv, request: RecapRequest, messages: readonly RawMessage[], more: boolean): Promise<void> {
  const people = labelPeople(await authorNames(env, messages));
  const lines = messages.map((message) => `${people.get(message.user ?? "")?.label ?? "Someone"}: ${neutraliseText(message.text ?? "", people)}`);
  const kept = fitLines(lines.map((text) => ({ text })), INPUT_CHARS, LINE_CHARS).map((line) => line.text);

  env.limiter.take(request.user, env.now());
  const outcome = await env.ctx.ai.call({
    lane: "recap",
    userId: request.user,
    channelId: request.channel,
    system: RECAP_SYSTEM,
    prompt: buildRecapPrompt(kept),
    maxTokens: OUTPUT_TOKENS,
  });
  if (!outcome.ok) return say(env, request, outcome.reason === "budget" ? REPLY_PAUSED : REPLY_FAILED);

  const bullets = checkedBullets(env, outcome.text, people, kept);
  if (!bullets) return say(env, request, REPLY_FAILED);
  return env.reply(request, composeRecap(request, bullets, { covered: kept.length, more, cut: kept.length < lines.length }));
}

// The model's words are shown only when they name no one of the window and pass the output filter. The filter gets the
// neutral lines as the retrieved text, so a number that is in the messages is allowed and a number that is not is refused.
function checkedBullets(env: RecapEnv, raw: string, people: People, sourceLines: readonly string[]): SafeText | null {
  if (mentionsKnownName(raw, people)) return null;
  const verdict = env.filter(raw, {
    audience: "addressed",
    published: NO_PUBLISHED_FACTS,
    retrievedText: sourceLines.join(" "),
    siteBaseUrl: env.ctx.config.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  });
  return verdict.ok ? userText(verdict.text, { max: OUTPUT_CHARS, defangDomains: true }) : null;
}

type Coverage = { covered: number; more: boolean; cut: boolean };

function coverageNote({ covered, more, cut }: Coverage): string {
  const parts = [`Covers ${covered} messages.`];
  if (more) parts.push(`There were more than ${RECAP_MAX_MESSAGES} messages, so this covers the most recent ${RECAP_MAX_MESSAGES}.`);
  if (cut) parts.push("Only the latest ones fit in the length limit.");
  parts.push("This is a summary and may miss things. It does not name or quote anyone.");
  return parts.join(" ");
}

function composeRecap(request: RecapRequest, bullets: SafeText, coverage: Coverage): SafeText {
  const phrase = request.threadTs ? `${windowName(request.window)} in this thread` : windowName(request.window);
  const title = escapeText(`Recap of ${phrase}`);
  const note = escapeText(coverageNote(coverage));
  return mrkdwn`*${title}*\n${bullets}\n_${note}_`;
}
