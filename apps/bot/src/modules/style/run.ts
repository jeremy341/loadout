// The style run (W2.4). In order: the platform's opt-out list (a read failure means no run at all), the opt-outs made in this process,
// the minimum count (a skip keeps the buffer for the next run), the swap of the buffer for an empty one, the neutral labels, the model
// gate, the name check and the output filter, and then the save. The save is refused when training was stopped during the run.
// A failure keeps the previous notes. Nothing is stored except the notes; the log holds the outcome and no message text.
// API: runStyle(env, isCurrent) -> Promise<"saved" | "failed" | "skipped" | "stale">, StyleRunEnv.
import { capText, fitLines } from "../../ai/input";
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterReply } from "../../contracts/safety";
import type { Ctx } from "../../types";
import { labelPeople, mentionsKnownName, neutraliseText, type People } from "../recap/neutral";
import type { Collected, MessageBuffer } from "./buffer";
import { STYLE_MAX_AGE_MS, STYLE_MIN_MESSAGES, STYLE_NOTES_MAX } from "./command";
import { buildStylePrompt, STYLE_SYSTEM } from "./prompt";

export type RunOutcome = "saved" | "failed" | "skipped" | "stale";

export type StyleRunEnv = {
  ctx: Ctx;
  buffer: MessageBuffer;
  // People who sent "style off" in this process. They are left out even before the platform's list is read.
  optedOutNow: ReadonlySet<string>;
  // A person's display name, or null when Slack has none. It throws when Slack cannot say, and the run then fails.
  names(userId: string): Promise<string | null>;
  filter: FilterReply;
  now(): number;
};

// The model is sent at most this much, labels included, and the longest line of it. Its output is capped in tokens.
const INPUT_CHARS = 6000;
const LINE_CHARS = 500;
const OUTPUT_TOKENS = 600;
// The notes must not refer to a labelled speaker, as "Person 1" would show in the messages.
const LABEL = /\bperson\s+\d/i;
// Notes carry no digit at all: a number in a style note is a claim the bot could repeat as fact, and the output filter only catches some
// of them (money, dates, percentages).
const DIGIT = /\d/;

export async function runStyle(env: StyleRunEnv, isCurrent: () => boolean): Promise<RunOutcome> {
  const { ctx, buffer } = env;
  let optedOut: string[];
  try {
    optedOut = await ctx.site.styleOptOuts();
  } catch {
    ctx.log.warn("style.optouts_unavailable");
    return "failed";
  }
  buffer.pruneBefore(env.now() - STYLE_MAX_AGE_MS);
  buffer.forget(new Set([...optedOut, ...env.optedOutNow]));
  if (buffer.size() < STYLE_MIN_MESSAGES) return "skipped";
  const notes = await draftNotes(env, buffer.take());
  if (notes === null) return "failed";
  if (!isCurrent()) return "stale";
  try {
    await ctx.site.setStyle(notes);
    return "saved";
  } catch {
    ctx.log.warn("style.store_failed");
    return "failed";
  }
}

// The notes the model wrote, checked and cut, or null when the run must not save anything.
async function draftNotes(env: StyleRunEnv, batch: readonly Collected[]): Promise<string | null> {
  const people = await labelled(env, batch);
  if (!people) return null;
  const lines = batch.map((message) => `${people.get(message.user)?.label ?? "Someone"}: ${neutraliseText(message.text, people)}`);
  const kept = fitLines(lines.map((text) => ({ text })), INPUT_CHARS, LINE_CHARS).map((line) => line.text);
  const outcome = await env.ctx.ai.call({
    lane: "style",
    userId: env.ctx.botUserId,
    channelId: env.ctx.config.styleTrainingChannelId,
    system: STYLE_SYSTEM,
    prompt: buildStylePrompt(kept),
    maxTokens: OUTPUT_TOKENS,
  });
  return outcome.ok ? checkedNotes(env, outcome.text, people, kept) : null;
}

// The labels come from the names Slack gives. A name Slack will not give fails the run: these notes last for hours, so a name the bot
// could not check must not be left in them.
async function labelled(env: StyleRunEnv, batch: readonly Collected[]): Promise<People | null> {
  const ids = [...new Set(batch.map((message) => message.user))];
  try {
    const authors = await Promise.all(ids.map(async (id) => ({ id, name: await env.names(id) })));
    return labelPeople(authors);
  } catch {
    env.ctx.log.warn("style.names_unavailable");
    return null;
  }
}

// True when the notes name a labelled speaker, carry a digit, or name one of the run's people.
function isUnfit(text: string, people: People): boolean {
  return LABEL.test(text) || DIGIT.test(text) || mentionsKnownName(text, people);
}

// The notes are kept only when they are fit (see isUnfit) and pass the output filter. The filter gets the labelled lines as the
// retrieved text, so a claim it checks against the messages is judged against them.
function checkedNotes(env: StyleRunEnv, raw: string, people: People, sourceLines: readonly string[]): string | null {
  const text = raw.trim();
  if (text === "" || isUnfit(text, people)) return null;
  const verdict = env.filter(text, {
    audience: "addressed",
    published: NO_PUBLISHED_FACTS,
    retrievedText: sourceLines.join(" "),
    siteBaseUrl: env.ctx.config.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  });
  return verdict.ok ? capText(verdict.text.trim(), STYLE_NOTES_MAX) : null;
}
