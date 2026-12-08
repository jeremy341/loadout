// Research Mode detection. It is an overlay on a technical track, never a fifth track.
export const RESEARCH_MODIFIER_LABEL = "Research Mode is a modifier, not a fifth track.";
const RESEARCH_SIGNAL = /\b(?:research|compare|comparison|benchmark|measure|measuring|reproduce|reproduction|investigat|study|evaluat|test(?:s|ing)? which|survey)\b/i;

export function isResearchMode(text: string): boolean {
  return RESEARCH_SIGNAL.test(text);
}
