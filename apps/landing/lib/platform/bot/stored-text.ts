// The text the bot stores about people (memory facts, summary bullets, style notes) is run through the explicit scrub layer on receipt,
// then capped. Staff-written community facts are not scrubbed: they are not about a person and round-trip as written.
// Pure; the rules are in scrub.ts (and its test).
//
// API:
//   storedText(raw, max) -> string     scrubbed (names, handles, links, ages, schools and so on removed), at most `max` characters
import { scrubQuestion } from "./scrub";

export function storedText(raw: string, max: number): string {
  return Array.from(scrubQuestion(raw)).slice(0, max).join("");
}
