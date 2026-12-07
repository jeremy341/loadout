// The daily summary's pipeline (W2.6), shared by the scheduled job and the two requests. In order: the read of the window (a failed page
// stops it), the safeguarding screen (a flagged message is reported once to its author's route and left out of the model input), the
// neutral labels (from every author in the window, flagged ones too), one model call per part and a merge when there is more than one
// part, then the checks on the bullets (no name, no label, the output filter). A bullet that fails a check fails the run.
// It returns the bullets and what they cover. It never posts or stores anything: the caller decides. RunEnv has no Slack send on purpose.
// API: draftSummary(env, request) -> DraftOutcome, RunEnv, RunRequest, RunFailure, SummaryDraft, SUMMARY_NOTE.
import { capText } from "../../ai/input";
import type { ModelGate } from "../../contracts/model";
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterContext, FilterReply, Safeguard, Screen, ScreenKind } from "../../contracts/safety";
import type { Logger } from "../../types";
import { messageKey, type Seen } from "../safety/screening";
import { labelPeople, mentionsKnownName, neutraliseText, type People } from "../recap/neutral";
import { readWindow, type HistoryClient, type RawMessage } from "./reader";
import { chunkLines, pickParts } from "./chunks";
import { buildMergePrompt, buildPartPrompt, MERGE_SYSTEM, parseBullets, SUMMARY_SYSTEM } from "./prompt";

export type RunEnv = {
  ai: ModelGate;
  botUserId: string;
  botName: string;
  siteBaseUrl: string;
  log: Logger;
  client: HistoryClient;
  // A person's display name, or null when Slack has none. It throws when Slack cannot say, and the run then fails.
  names(userId: string): Promise<string | null>;
  screen: Screen;
  safeguard: Safeguard;
  seen: Seen;
  filter: FilterReply;
};

// oldestMs and latestMs bound the read (latestMs is inclusive). skipTs is the request itself, which is never read back.
export type RunRequest = { channel: string; oldestMs: number; latestMs: number; skipTs?: string };

// paused: the daily budget or the lane's ceiling refused a call. Every other failure is "model", "checks", "read", "names" or "empty".
export type RunFailure = "read" | "empty" | "names" | "paused" | "model" | "checks";
export type SummaryDraft = { bullets: string[]; covered: number; capped: boolean; partial: boolean };
export type DraftOutcome = { ok: true; draft: SummaryDraft } | { ok: false; reason: RunFailure };
type Step<T> = { ok: true; value: T } | { ok: false; reason: RunFailure };

// Written by code, never by the model, so it is stored and shown the same way on every day. It is only added when the summary is partial.
export const SUMMARY_NOTE = "This summary covers only part of the day, because the day was too busy to read in full.";

export const BULLET_MAX = 300;
const BULLETS_MAX = 10;
const LINE_CHARS = 500;
const OUTPUT_TOKENS = 500;
const NAME_LOOKUPS_AT_ONCE = 5;
const LABEL = /\bperson\s+\d/i;

const stop = (reason: RunFailure): { ok: false; reason: RunFailure } => ({ ok: false, reason });

export async function draftSummary(env: RunEnv, request: RunRequest): Promise<DraftOutcome> {
  const prepared = await prepare(env, request);
  if (!prepared.ok) return prepared;
  return finish(env, request.channel, prepared.value);
}

type Prepared = { people: People; lines: string[]; parts: string[][]; sampled: boolean; capped: boolean };

// Reads the window, screens it, labels it and cuts it into the parts the model will read.
async function prepare(env: RunEnv, request: RunRequest): Promise<Step<Prepared>> {
  const read = await readWindow(env.client, { channel: request.channel, oldestMs: request.oldestMs, latestMs: request.latestMs, skipTs: request.skipTs, botName: env.botName });
  if (!read) return stop("read");
  if (read.messages.length === 0) return stop("empty");
  const kept = await screenAndReport(env, request.channel, read.messages);
  if (kept.length === 0) return stop("empty");
  const people = await labelled(env, read.messages);
  if (!people) return stop("names");
  const lines = kept.map((message) => labelLine(message, people));
  const picked = pickParts(chunkLines(lines));
  return { ok: true, value: { people, lines, parts: picked.parts, sampled: picked.sampled, capped: read.capped } };
}

// Calls the model for the parts, checks the bullets, and says what they cover.
async function finish(env: RunEnv, channel: string, prepared: Prepared): Promise<DraftOutcome> {
  const drafted = await draftBullets(env, channel, prepared.parts);
  if (!drafted.ok) return drafted;
  const checked = checkBullets(env, drafted.value, prepared.people, prepared.lines);
  if (!checked) return stop("checks");
  const partial = prepared.sampled || prepared.capped;
  const covered = prepared.parts.reduce((total, part) => total + part.length, 0);
  return { ok: true, draft: { bullets: withNote(checked, partial), covered, capped: prepared.capped, partial } };
}

const labelLine = (message: RawMessage, people: People): string => {
  const label = people.get(message.user ?? "")?.label ?? "Someone";
  return `${label}: ${capText(neutraliseText(message.text ?? "", people), LINE_CHARS)}`;
};

// One model call per part, then one merge when there was more than one part. Calls are made one after another.
async function draftBullets(env: RunEnv, channel: string, parts: string[][]): Promise<Step<string[]>> {
  const drafts: string[] = [];
  for (const part of parts) {
    const answer = await ask(env, channel, SUMMARY_SYSTEM, buildPartPrompt(part));
    if (!answer.ok) return answer;
    drafts.push(...answer.value);
  }
  if (parts.length <= 1) return { ok: true, value: drafts };
  return ask(env, channel, MERGE_SYSTEM, buildMergePrompt(drafts));
}

// The model's bullets, or a failure. A budget or lane refusal is "paused" so the caller can stop quietly.
async function ask(env: RunEnv, channel: string, system: string, prompt: string): Promise<Step<string[]>> {
  const outcome = await env.ai.call({ lane: "summary", userId: env.botUserId, channelId: channel, system, prompt, maxTokens: OUTPUT_TOKENS });
  if (!outcome.ok) return stop(outcome.reason === "budget" || outcome.reason === "lane_limit" ? "paused" : "model");
  const lines = parseBullets(outcome.text);
  return lines.length > 0 ? { ok: true, value: lines } : stop("model");
}

// Every bullet must pass, or none is used. A bullet is cut to the stored length first, so what is checked is what is stored.
function checkBullets(env: RunEnv, raw: readonly string[], people: People, sourceLines: readonly string[]): string[] | null {
  const out: string[] = [];
  for (const bullet of raw) {
    const checked = checkBullet(env, capText(bullet, BULLET_MAX), people, sourceLines);
    if (checked === null) return null;
    out.push(checked);
  }
  return out.length > 0 ? out : null;
}

// The bullet's text as the output filter returns it. Null when it names someone, carries a label, or the filter refuses it.
function checkBullet(env: RunEnv, text: string, people: People, sourceLines: readonly string[]): string | null {
  if (mentionsKnownName(text, people) || LABEL.test(text)) return null;
  const verdict = env.filter(text, filterContext(env, sourceLines));
  return verdict.ok ? capText(verdict.text.trim(), BULLET_MAX) : null;
}

// The filter gets the neutral lines as the retrieved text, so a number that is in the messages is allowed and one that is not is refused.
function filterContext(env: RunEnv, sourceLines: readonly string[]): FilterContext {
  return {
    audience: "addressed",
    published: NO_PUBLISHED_FACTS,
    retrievedText: sourceLines.join(" "),
    siteBaseUrl: env.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  };
}

// A partial summary spends its last bullet on the note, so the stored row keeps the note with the bullets.
function withNote(bullets: readonly string[], partial: boolean): string[] {
  if (!partial) return bullets.slice(0, BULLETS_MAX);
  return [...bullets.slice(0, BULLETS_MAX - 1), SUMMARY_NOTE];
}

// Each flagged message is reported once to its author's route, and left out. Returns the messages that were not flagged.
async function screenAndReport(env: RunEnv, channel: string, messages: readonly RawMessage[]): Promise<RawMessage[]> {
  const kept: RawMessage[] = [];
  let flagged = 0;
  for (const message of messages) {
    const result = env.screen(message.text ?? "");
    if (result.hit) {
      flagged += 1;
      await reportOnce(env, channel, message, result.kind);
    } else {
      kept.push(message);
    }
  }
  if (flagged > 0) env.log.info("summary.flagged", { count: flagged });
  return kept;
}

async function reportOnce(env: RunEnv, channel: string, message: RawMessage, kind: ScreenKind): Promise<void> {
  const key = messageKey(channel, message.ts);
  if (env.seen.has(key)) return;
  env.seen.add(key);
  await env.safeguard.handle({ userId: message.user ?? "", channelId: channel, messageTs: message.ts, dm: false, kind });
}

// Names are looked up a few at a time. A name Slack will not give fails the run, so no unchecked name reaches the labels.
async function labelled(env: RunEnv, messages: readonly RawMessage[]): Promise<People | null> {
  const ids = [...new Set(messages.map((message) => message.user ?? ""))];
  try {
    const authors: { id: string; name: string | null }[] = [];
    for (let i = 0; i < ids.length; i += NAME_LOOKUPS_AT_ONCE) {
      const batch = ids.slice(i, i + NAME_LOOKUPS_AT_ONCE);
      authors.push(...(await Promise.all(batch.map(async (id) => ({ id, name: await env.names(id) })))));
    }
    return labelPeople(authors);
  } catch {
    env.log.warn("summary.names_unavailable");
    return null;
  }
}
