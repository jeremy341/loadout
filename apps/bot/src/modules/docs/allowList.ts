// The allow-list: what the bot may STORE (the QA cache key and the cached answer) about a question.
// A list of patterns (scrub.ts) can only remove what it knows how to recognise, and people introduce themselves in more ways
// than any list names. So the stored form works the other way round: a word is kept only if it is known to be harmless.
// Known means: a number, a word that appears in the Docs the bot has loaded (page titles, headings and body text), or an everyday
// English function word or question word. Every other word becomes a fixed placeholder.
//   - A question is written to or looked up in the QA cache only when no word was replaced.
//   - A model answer is cached only then, and only if every capitalised word in it also occurs in the retrieved Docs text, so
//     "Hi Jake, you earn ..." can never be cached.
// The allow-list runs bot-side because only the bot has the Docs vocabulary. The site scrubs again on receipt with the explicit
// patterns only (lib/platform/bot/scrub.ts) and caps lengths.
// API: vocabularyOf(rows) -> Vocabulary; reduceToKnown(text, vocabulary) -> { text, replaced }; groundedProperWords(answer, retrievedText) -> boolean.
import { words, type IndexedSection } from "./bm25";
import { stem } from "./relevance";

export type Vocabulary = ReadonlySet<string>;
export type Reduced = { text: string; replaced: number };

export const UNKNOWN_WORD = "[word]";
export const NO_VOCABULARY: Vocabulary = new Set();

// A scrub placeholder ("[name]", "[age]") or a run of letters and digits. One linear pass; punctuation between tokens is kept.
const TOKEN = /\[[a-z]{1,8}\]|[\p{L}\p{N}]+/gu;
const NUMBER = /^\p{N}{1,6}$/u;
const CAPITALISED = /\p{Lu}[\p{L}]*/gu;

const FUNCTION_WORDS = new Set(("a an the and or but so if of to in on at by for from with about as is are am was were be been being it its this " +
  "that these those i me my mine we us our you your they them their he she him her his hers what whats when where why who whom whose which how " +
  "can could do does did done doing will would should shall must have has had not no yes dont doesnt didnt cant cannot wont isnt arent wasnt " +
  "im ive ill id youre theyre thats theres hows wheres whos s t d ll re ve m there here just still also very really too all any some more most " +
  "much many other another only same such than then now up down out over under into after before again once each every both few get got gets " +
  "getting go going goes want wants need needs know tell please thanks thank hi hello hey ok okay ask asking question questions anyone someone " +
  "everyone one two three four five six seven eight nine ten first last next new old").split(" "));

function addWord(into: Set<string>, word: string): void {
  into.add(word);
  into.add(stem(word));
}

function wordsOf(text: string): Set<string> {
  const found = new Set<string>();
  for (const word of words(text)) addWord(found, word);
  return found;
}

// Every word of the loaded Docs (title, heading and body of each section), plus its plural-insensitive stem.
export function vocabularyOf(rows: readonly IndexedSection[]): Vocabulary {
  const found = new Set<string>();
  for (const row of rows) {
    for (const word of [row.title, row.section.heading, row.section.text].flatMap(words)) addWord(found, word);
  }
  return found;
}

function isKnown(token: string, vocabulary: Vocabulary): boolean {
  if (NUMBER.test(token)) return true;
  const lower = token.toLocaleLowerCase();
  return FUNCTION_WORDS.has(lower) || vocabulary.has(lower) || vocabulary.has(stem(lower));
}

// Keeps the known words and replaces the rest. A placeholder that scrub.ts already wrote counts as replaced: something personal was there.
export function reduceToKnown(text: string, vocabulary: Vocabulary): Reduced {
  let replaced = 0;
  const reduced = text.replace(TOKEN, (token) => {
    if (token.startsWith("[")) { replaced += 1; return token; }
    if (isKnown(token, vocabulary)) return token;
    replaced += 1;
    return UNKNOWN_WORD;
  });
  return { text: reduced, replaced };
}

// True when every capitalised word of the answer is an everyday word or occurs in the retrieved Docs text.
export function groundedProperWords(answer: string, retrievedText: string): boolean {
  const docs = wordsOf(retrievedText);
  return (answer.match(CAPITALISED) ?? []).every((word) => {
    const lower = word.toLocaleLowerCase();
    return FUNCTION_WORDS.has(lower) || docs.has(lower) || docs.has(stem(lower));
  });
}
