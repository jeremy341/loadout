// Pinned answers for the two high-stakes questions (who may join, has it launched). The wording is never a constant in code:
// each answer is a sentence quoted from the retrieved section, so it changes when the Docs change and cannot go stale.
import type { DocsSection } from "../../contracts/docs";
import { sentencesOf } from "./relevance";

export type PinnedAnswer = { pattern: RegExp; path: string; anchor: string; pick: RegExp };
export const PINNED_ANSWERS: readonly PinnedAnswer[] = [
  { pattern: /\b(?:ages?|aged|how old|old enough|age limit)\b/i, path: "/docs/eligibility", anchor: "", pick: /\bage[ds]?\b.*\b\d{1,2}\s*(?:to|-|–|and)\s*\d{1,2}\b/i },
  { pattern: /\b(?:launch date|is loadout (?:live|open)|go(?:es)? live|open(?:ed)? yet|when\b[^?]{0,30}\blaunch)\b/i, path: "/docs/eligibility", anchor: "where-things-stand", pick: /\b(?:open(?:ed)?|live|launch\w*|confirmed|start date)\b/i },
];

const MAX_PINNED_CHARS = 300;

export function findPinned(question: string): PinnedAnswer | null {
  return PINNED_ANSWERS.find((entry) => entry.pattern.test(question)) ?? null;
}

// The pinned entry's sentence, quoted from the retrieved section. Null when the section is not among the retrieved ones or
// has no sentence that says it, so the normal answer path runs instead.
export function pinnedAnswerFor(question: string, sections: readonly DocsSection[]): { text: string; section: DocsSection } | null {
  const pinned = findPinned(question);
  const section = sections.find((item) => item.path === pinned?.path && item.anchor === pinned.anchor);
  const sentence = section && pinned ? sentencesOf(section.text).find((item) => pinned.pick.test(item)) : undefined;
  return section && sentence && sentence.length <= MAX_PINNED_CHARS ? { text: sentence, section } : null;
}
