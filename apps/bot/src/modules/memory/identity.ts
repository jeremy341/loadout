// Check each historical fact against the identity rules before display.
import { factScreenProblem } from "../commands/facts-rules";
import { mentionsKnownName, type People } from "../recap/neutral";

// A speaker label such as "Person 2" has a digit, so the digit rule also refuses a fact that points at a labelled speaker.
const DIGIT = /\d/;

export function identityProblem(text: string, people: People, siteBaseUrl: string): string | null {
  if (DIGIT.test(text)) return "digit";
  if (mentionsKnownName(text, people)) return "name";
  return factScreenProblem(text, siteBaseUrl) === null ? null : "screen";
}

export function shownFacts<T extends { text: string }>(facts: readonly T[], people: People, siteBaseUrl: string): { shown: T[]; hidden: number } {
  const shown = facts.filter((fact) => identityProblem(fact.text, people, siteBaseUrl) === null);
  return { shown, hidden: facts.length - shown.length };
}
