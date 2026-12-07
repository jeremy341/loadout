// What the answerer says when no model reads the sections: a quote from the first retrieved section that really covers the
// question, cut at a sentence. Nothing that covers the question means null, and the caller says "not in the Docs".
import type { DocsSection } from "../../contracts/docs";
import { cutAtSentence, firstCoveringSection } from "./relevance";

export function quotedAnswer(question: string, sections: readonly DocsSection[], conflict: string | null): string | null {
  const section = firstCoveringSection(question, sections);
  if (!section) return null;
  return `${cutAtSentence(section.text)}${conflict ? `\n\n${conflict}` : ""}`;
}
