// /loadout-funfact: one short, surprising and true fact on a light topic, written by the model and shown only to the person who asked.
// The reply passes the same output filter as a conversation reply; a reply the filter refuses, or no model, gives a fixed line.
// API: FUNFACT_SYSTEM, FUNFACT_OFF, FUNFACT_UNAVAILABLE, topicFor(random), funFact(ctx, asker, filter, random) -> SafeText.
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { FilterReply } from "../../contracts/safety";
import { escapeText, userText, type SafeText } from "../../slack/egress";
import type { Ctx } from "../../types";

const FUNFACT_MAX_TOKENS = 120;
// Picked at random so two people in a row rarely get the same kind of fact.
const TOPICS = ["space", "animals", "the ocean", "computers", "the human body", "physics", "plants", "maths", "inventions", "music", "weather", "food"];

export const FUNFACT_SYSTEM = [
  "You write one surprising, true fact for a teenager on a Slack server about building projects.",
  "Keep it to one or two short sentences, friendly and suitable for 13 to 18 year olds.",
  "Only state facts that are well established; if you are not sure a detail is true, choose another fact.",
  "No people's names, no violence, no health or medical claims, no politics or religion, no links, no emoji, no preamble.",
].join(" ");

export const FUNFACT_OFF = escapeText("Fun facts need the model, which is not set up here.");
export const FUNFACT_UNAVAILABLE = escapeText("No fact right now. Try again in a moment.");

export function topicFor(random: number): string {
  return TOPICS[Math.min(TOPICS.length - 1, Math.floor(random * TOPICS.length))]!;
}

export async function funFact(ctx: Ctx, asker: { userId: string; channelId: string }, filter: FilterReply, random = Math.random()): Promise<SafeText> {
  if (!ctx.ai.enabled()) return FUNFACT_OFF;
  const answer = await ctx.ai.call({
    lane: "funfact",
    userId: asker.userId,
    channelId: asker.channelId,
    system: FUNFACT_SYSTEM,
    prompt: `Give one surprising fact about ${topicFor(random)}.`,
    maxTokens: FUNFACT_MAX_TOKENS,
  });
  if (!answer.ok || answer.text.trim() === "") return FUNFACT_UNAVAILABLE;
  const verdict = filter(answer.text.trim(), {
    audience: "addressed",
    published: NO_PUBLISHED_FACTS,
    retrievedText: "",
    siteBaseUrl: ctx.config.siteBaseUrl,
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
  });
  return verdict.ok ? userText(verdict.text, { max: 400 }) : FUNFACT_UNAVAILABLE;
}
