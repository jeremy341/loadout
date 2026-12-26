// Time another approval already covered comes off the hours box by itself, and the reviewer can put it back. It is taken off
// first, and the AI third then applies to what is left, so no hour is cut twice. Solo ships on their first approval only: a
// match says how much a project was approved for, not who on a team earned it, and an update has been through this already.
import { aiReason, hoursForAi } from "./aiSuggestion";

export type Overlap = { hours: number; where: string };

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function overlapOf(check: { status: string; earlier: boolean; matches: readonly { hours: number; builderHours: number; program: string; title: string | null }[] } | null | undefined): Overlap | null {
  if (!check || check.status !== "flagged" || check.earlier) return null;
  const counted = check.matches.filter((match) => match.hours > 0);
  if (counted.length === 0) return null;
  // Only what this builder was credited for comes off. With none, the match is still listed for the reviewer to judge.
  const mine = counted.filter((match) => match.builderHours > 0);
  const hours = round1(mine.reduce((sum, match) => sum + match.builderHours, 0));
  return { hours, where: [...new Set((mine.length > 0 ? mine : counted).map((match) => match.program))].join(", ") };
}

/** The AI hours left once `off` of the claim is already covered: the same share of what remains. */
export const aiAfter = (ai: number, claimed: number, off: number): number => (claimed > 0 ? round1((ai * Math.max(0, claimed - off)) / claimed) : 0);

export const creditAfter = (claimed: number, off: number, ai: number): number => hoursForAi(round1(claimed - off), ai);

/** The filled-in reason for whichever of the two cuts are applied. */
export function cutReason(input: { claimed: number; off: number; where: string; ai: number; paid?: number }): string {
  const { claimed, off, where, ai, paid = 0 } = input;
  return [off > 0 ? `${off}h was already approved in ${where}, so it is not counted again.` : "", ai > 0 ? aiReason(round1(claimed - off), ai, paid) : ""].filter(Boolean).join(" ");
}
