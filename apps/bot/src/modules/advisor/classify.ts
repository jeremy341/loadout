// Deterministic project-fit checks based on the published track examples and common names for that work.
import type { Track, TrackDescriptions } from "./tracks";

export type Classification = { track: Track; confidence: "high" | "low"; matched: string[] };
export type ThinIdea = { tooThin: boolean; why: string };

const TERMS: Record<Track, readonly string[]> = {
  tools: ["cli", "tool", "editor", "library", "parser", "compiler"],
  systems: ["system", "server", "database", "kernel", "daemon", "network", "architecture", "recovery"],
  compute: ["renderer", "solver", "pipeline", "benchmark", "webgpu", "gpu", "simulation", "inference"],
  hardware: ["board", "pcb", "enclosure", "firmware", "solder", "keyboard", "circuit", "device"],
};
const ACTION = /\b(?:build|make|write|design|create|implement|develop|solder|benchmark|compare|measure|reproduce|test|investigate|evaluate)\w*\b/i;
const PLACEHOLDER = /\b(?:something|anything|cool stuff|a thing|an app|a project)\b/i;

function words(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[a-z0-9]+/g)?.map((word) => word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word) ?? []);
}

function countMatches(ideaWords: Set<string>, description: string, terms: readonly string[]): string[] {
  const descriptionWords = words(description);
  return [...new Set([...descriptionWords, ...terms])].filter((word) => ideaWords.has(word) || [...ideaWords].some((candidate) => candidate.startsWith(word) && word.length > 3));
}

export function ideaTooThin(idea: string): ThinIdea {
  const trimmed = idea.trim();
  const tooShort = words(trimmed).size < 5;
  const noAction = !ACTION.test(trimmed);
  const vague = PLACEHOLDER.test(trimmed) && !/\b(?:using|with|that|which|because)\b/i.test(trimmed);
  const tooThin = tooShort || noAction || vague;
  return { tooThin, why: tooShort ? "there is not enough detail yet" : noAction ? "the technical work is not clear yet" : "the idea needs a technical core" };
}

type Score = { matched: string[]; score: number };

// The one track with the most matches, or null when nothing matched or two tracks tie.
function clearWinner(ordered: [string, Score][]): [string, Score] | null {
  const [first, second] = ordered;
  if (!first || !first[1].score) return null;
  return first[1].score === second?.[1].score ? null : first;
}

export function classifyIdea(idea: string, descriptions: TrackDescriptions): Classification | null {
  const ideaWords = words(idea);
  const scores = Object.fromEntries(Object.entries(descriptions).map(([track, info]) => {
    if (!info.builds && !info.evidence) return [track, { matched: [], score: 0 }];
    const matched = countMatches(ideaWords, `${info.builds} ${info.evidence}`, TERMS[track as Track]);
    return [track, { matched, score: matched.length }];
  })) as Record<Track, Score>;
  const ordered = Object.entries(scores).sort((a, b) => b[1].score - a[1].score);
  const winner = clearWinner(ordered);
  if (!winner) return null;
  const [track, result] = winner;
  return { track: track as Track, confidence: result.score > 1 ? "high" : "low", matched: result.matched };
}
