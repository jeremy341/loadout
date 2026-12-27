// Every AI-assisted hour counts one third ("AI / 3"): the hours box starts at that, using the share of the new time the AI time
// check found AI-assisted. It is a suggestion: the reviewer can restore the full hours, and nothing is credited until a verdict.
// The share is applied to the claimed (journal) hours, which are fixed at submit, never to what the builder has tracked since.
export type AiSuggestion = { hours: number; aiHours: number; reason: string };

/** The hours to credit when `aiHours` of the claim count one third. */
export const hoursForAi = (claimed: number, aiHours: number): number => Math.round((claimed - (aiHours * 2) / 3) * 10) / 10;

/** The filled-in reason. `paid` is what an update ship had approved before: it is left out, so only new hours are quoted. */
export const aiReason = (claimed: number, aiHours: number, paid = 0): string =>
  `${aiHours}h was AI-assisted and counts one third, so ${round1(hoursForAi(claimed, aiHours) - paid)}h of ${round1(claimed - paid)}h ${paid > 0 ? "new " : ""}is credited.`;

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function aiSuggestion(input: {
  /** The newest time-split check of this submission. */
  check: { status: string; detail: unknown } | null;
  claimed: number;
  /** Hours already approved on an earlier ship of an update; they are not deflated again. */
  prior: number;
  /** A team ship is worked out person by person (teamAiHours), not here. */
  people: number;
}): AiSuggestion | null {
  const { check, claimed, prior, people } = input;
  if (!check || (check.status !== "flagged" && check.status !== "cleared") || people !== 1) return null;
  const detail = check.detail as { humanSeconds?: unknown; aiSeconds?: unknown } | null;
  const ai = Number(detail?.aiSeconds) || 0;
  const human = Number(detail?.humanSeconds) || 0;
  const fresh = claimed - prior;
  if (ai <= 0 || human < 0 || fresh <= 0) return null;
  const aiHours = round1((fresh * ai) / (ai + human));
  const hours = hoursForAi(claimed, aiHours);
  if (hours >= claimed) return null;
  return { hours, aiHours, reason: aiReason(claimed, aiHours, prior) };
}

/** One person's hours to credit when `aiHours` of their `claimed` hours count one third, never above `most`. */
export const personCredit = (claimed: number, aiHours: number, most: number): number => Math.max(0, Math.min(most, hoursForAi(claimed, aiHours)));

/** The AI hours each person on a team ship starts with: their hours times the AI share of their own checked time. */
export function teamAiHours(check: { status: string; detail: unknown } | null, people: readonly { personId: string; claimed: number }[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!check || (check.status !== "flagged" && check.status !== "cleared")) return out;
  const rows = (check.detail as { people?: unknown } | null)?.people;
  if (!Array.isArray(rows)) return out;
  for (const person of people) {
    const row = rows.find((r) => (r as { personId?: unknown } | null)?.personId === person.personId) as { humanSeconds?: unknown; aiSeconds?: unknown } | undefined;
    const ai = Number(row?.aiSeconds) || 0;
    const human = Number(row?.humanSeconds) || 0;
    if (ai <= 0 || human < 0 || person.claimed <= 0) continue;
    out[person.personId] = round1((person.claimed * ai) / (ai + human));
  }
  return out;
}

/** A reason that ends like this still needs the reviewer's "why"; the form does not accept it as it stands. */
export const BY_HAND = "because ";

/** The filled-in reason for a team's cut: whose AI hours, what was changed by hand, and what is left. */
export function teamAiReason(people: readonly { name: string; aiHours: number; byHand?: number }[], credited: number, claimed: number, paid = 0): string {
  const whose = people.filter((person) => person.aiHours > 0).map((person) => `${person.name} ${person.aiHours}h`);
  if (whose.length === 0) return "";
  const hand = people.filter((person) => person.byHand !== undefined).map((person) => `${person.name} to ${person.byHand}h`);
  const ai = `AI-assisted hours count one third (${whose.join(", ")})`;
  return hand.length === 0 ? `${ai}, so ${round1(credited - paid)}h of ${round1(claimed - paid)}h ${paid > 0 ? "new " : ""}is credited.` : `${ai}. Also changed by hand (${hand.join(", ")}), ${BY_HAND}`;
}

/** The solo form's reason once the hours are typed over an AI cut. */
export const aiReasonByHand = (aiHours: number, credited: number): string => `${aiHours}h was AI-assisted and counts one third. Changed by hand to ${credited}h, ${BY_HAND}`;
