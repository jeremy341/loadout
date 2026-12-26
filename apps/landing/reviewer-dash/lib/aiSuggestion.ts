// Every AI-assisted hour counts one third ("AI / 3"): the hours box starts at that, using the share of the new time the AI time
// check found AI-assisted. It is a suggestion: the reviewer can restore the full hours, and nothing is credited until a verdict.
// The share is applied to the claimed (journal) hours, which are fixed at submit, never to what the builder has tracked since.
export type AiSuggestion = { hours: number; percent: number; reason: string };

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function aiSuggestion(input: {
  /** The newest time-split check of this submission. */
  check: { status: string; detail: unknown } | null;
  claimed: number;
  /** Hours already approved on an earlier ship of an update; they are not deflated again. */
  prior: number;
  /** The check reads the owner's time only, so a team ship gets no suggestion. */
  people: number;
}): AiSuggestion | null {
  const { check, claimed, prior, people } = input;
  if (!check || (check.status !== "flagged" && check.status !== "cleared") || people !== 1) return null;
  const detail = check.detail as { humanSeconds?: unknown; aiSeconds?: unknown } | null;
  const ai = Number(detail?.aiSeconds) || 0;
  const human = Number(detail?.humanSeconds) || 0;
  const fresh = claimed - prior;
  if (ai <= 0 || human < 0 || fresh <= 0) return null;
  const share = ai / (ai + human);
  const hours = round1(prior + fresh * (1 - (share * 2) / 3));
  if (hours >= claimed) return null;
  const percent = Math.round(share * 100);
  return { hours, percent, reason: `The AI time check found ${percent}% AI-assisted time. Those hours count one third, so ${hours}h of ${claimed}h is credited.` };
}
