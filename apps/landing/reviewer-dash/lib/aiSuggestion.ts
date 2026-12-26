// When the AI time check finds no person-typed time at all, the hours box starts at a third of the new time ("AI / 3"). It is a
// suggestion: the reviewer can restore the full hours, and nothing is credited until a verdict. The share is applied to the claimed
// (journal) hours, which are fixed at submit, never to what the builder has tracked since.
export type AiSuggestion = { hours: number; reason: string };

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function aiSuggestion(input: {
  /** The newest time-split check of this submission. */
  check: { status: string; score: number | null; detail: unknown } | null;
  claimed: number;
  /** Hours already approved on an earlier ship of an update; they are not deflated again. */
  prior: number;
  /** The check reads the owner's time only, so a team ship gets no suggestion. */
  people: number;
}): AiSuggestion | null {
  const { check, claimed, prior, people } = input;
  if (!check || check.status !== "flagged" || check.score !== 0 || people !== 1) return null;
  const aiSeconds = Number((check.detail as { aiSeconds?: unknown } | null)?.aiSeconds) || 0;
  const fresh = claimed - prior;
  if (aiSeconds <= 0 || fresh <= 0) return null;
  const hours = round1(prior + fresh / 3);
  if (hours >= claimed) return null;
  return { hours, reason: `The AI time check found 100% AI-assisted time, so the ${round1(fresh)}h of new time count one third: ${hours}h of ${claimed}h.` };
}
