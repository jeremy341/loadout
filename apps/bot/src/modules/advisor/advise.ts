// Project-fit advice. API: adviseIdea(input, deps) -> grounded private guidance, { safeguarded: true } after a safeguarding hit
// (the person was already answered privately and the leads told), or null when nothing safe can be said.
import type { DocsSource } from "../../contracts/docs";
import { NO_PUBLISHED_FACTS } from "../../contracts/facts";
import type { ModelGate } from "../../contracts/model";
import type { FilterContext, FilterReply, Safeguard, Screen } from "../../contracts/safety";
import { isGrounded } from "../docs/grounding";
import { filterReply as defaultFilter } from "../safety/filter";
import type { SafeText } from "../../slack/egress";
import { classifyIdea, ideaTooThin } from "./classify";
import { readTracks, FOUR_FIELDS_CITATION, type Track } from "./tracks";
import { isResearchMode, RESEARCH_MODIFIER_LABEL } from "./research";

export type AdvisorInput = { idea: string; userId: string; channelId: string; dm?: boolean; reply?: (text: SafeText) => Promise<unknown> };
export type AdvisorAnswer = { track: Track | null; research: boolean; text: string; links: string[]; safeguarded?: false };
export type AdvisorSafeguarded = { safeguarded: true };
export type AdvisorDeps = { ai: ModelGate; docs: DocsSource; screen: Screen; safeguard: Safeguard; filter?: FilterReply; siteBaseUrl: string; model?: string };

const REVIEW_LABEL = "Guidance only: this is not a review decision or a promise of acceptance.";

function safeFallback(track: Track, evidence: string, research: boolean): string {
  const label = `${track[0]?.toUpperCase() ?? ""}${track.slice(1)}`;
  const lines = [`This work most closely matches the published ${label} examples.`];
  if (evidence) lines.push(`What to show: ${evidence}`);
  if (research) lines.push(RESEARCH_MODIFIER_LABEL, "Include the question, method, evidence, and result so the investigation can be followed.");
  lines.push("Log the decisions you made and show the finished work in use.", REVIEW_LABEL);
  return lines.join("\n\n");
}

function filterContext(text: string, deps: AdvisorDeps): FilterContext {
  return { audience: "addressed", published: NO_PUBLISHED_FACTS, retrievedText: text, siteBaseUrl: deps.siteBaseUrl, knownDocPaths: new Set(["/docs/tracks"]), allowedUserIds: [], allowedChannelIds: [] };
}

async function privateScreen(input: AdvisorInput, deps: AdvisorDeps): Promise<boolean> {
  const result = deps.screen(input.idea);
  if (!result.hit) return false;
  await deps.safeguard.handle({ userId: input.userId, channelId: input.channelId, dm: input.dm ?? false, kind: result.kind, reply: input.reply });
  return true;
}

async function generatedReason(input: { ai: ModelGate; track: Track; builds: string; evidence: string; signals: string[]; userId: string; channelId: string; model?: string }): Promise<string> {
  const outcome = await input.ai.call({
    lane: "advise", userId: input.userId, channelId: input.channelId, maxTokens: 140, model: input.model,
    system: "Write one short reason the listed technical signals resemble the named field. Use only the supplied public track description. Do not decide review outcomes, make promises, add numbers, or ask for or repeat personal details.",
    prompt: `Track: ${input.track}\nPublished examples: ${input.builds}\nPublished evidence: ${input.evidence}\nTechnical signals: ${input.signals.join(", ")}`,
  });
  return outcome.ok ? outcome.text.trim().slice(0, 240) : "";
}

// The model's reason, kept only when every number in it is in the published track text. "" when there is none.
async function groundedRationale(request: Parameters<typeof generatedReason>[0] | null, retrievedText: string): Promise<string> {
  const rationale = request ? await generatedReason(request) : "";
  return isGrounded(rationale, { retrievedText, factNumbers: NO_PUBLISHED_FACTS.numbers }) ? rationale : "";
}

// The draft if the reply filter passes it, otherwise the fallback without the model's reason, otherwise nothing.
function filterWithFallback(draft: string, base: string, check: (text: string) => ReturnType<FilterReply>): string | null {
  const filtered = check(draft);
  if (filtered.ok) return filtered.text;
  const fallback = check(base);
  return fallback.ok ? fallback.text : null;
}

function noPlacement(guidance: string): AdvisorAnswer {
  return { track: null, research: false, text: `${guidance}\n\n${REVIEW_LABEL}`, links: [FOUR_FIELDS_CITATION] };
}

type Placement = { name: Track; track: { builds: string; evidence: string }; signals: string[]; modelAvailable: boolean };

async function placedAdvice(input: AdvisorInput, deps: AdvisorDeps, placement: Placement): Promise<AdvisorAnswer | null> {
  const { name, track, signals } = placement;
  const research = isResearchMode(input.idea);
  const retrievedText = `${track.builds} ${track.evidence}`.trim();
  const request = { ai: deps.ai, track: name, builds: track.builds, evidence: track.evidence, signals, userId: input.userId, channelId: input.channelId, model: deps.model };
  const rationale = await groundedRationale(placement.modelAvailable ? request : null, retrievedText);
  const base = safeFallback(name, track.evidence, research);
  const draft = rationale ? `${rationale}\n\n${base}` : base;
  const filter = deps.filter ?? defaultFilter;
  const context = filterContext(retrievedText, deps);
  const text = filterWithFallback(draft, base, (candidate) => filter(candidate, context));
  return text === null ? null : { track: name, research, text, links: [FOUR_FIELDS_CITATION] };
}

export async function adviseIdea(input: AdvisorInput, deps: AdvisorDeps): Promise<AdvisorAnswer | AdvisorSafeguarded | null> {
  if (await privateScreen(input, deps)) return { safeguarded: true };
  const modelAvailable = deps.ai.enabled();
  const tracks = await readTracks(deps.docs);
  const thin = ideaTooThin(input.idea);
  if (thin.tooThin) return noPlacement(`I need a little more detail: ${thin.why}. Say what it will do, what you will build yourself, and what you can show.`);
  const classification = classifyIdea(input.idea, tracks);
  if (!classification) return noPlacement("I cannot place this idea from the published track examples yet. Add the technical parts you will build and show.");
  return placedAdvice(input, deps, { name: classification.track, track: tracks[classification.track], signals: classification.matched, modelAvailable });
}
