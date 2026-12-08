import { describe, expect, test } from "bun:test";
import { groundedProperWords, NO_VOCABULARY, reduceToKnown, UNKNOWN_WORD, vocabularyOf } from "./allowList";
import { scrubQuestion } from "./scrub";

const vocabulary = vocabularyOf([
  { title: "Progress", section: { path: "/docs/progress", anchor: "levels", heading: "Levels", text: "A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours." } },
  { title: "Eras", section: { path: "/docs/eras", anchor: "length", heading: "How long is an Era", text: "An Era lasts two weeks." } },
]);

// What the answerer stores: the explicit scrub first, then the allow-list.
function stored(question: string) {
  return reduceToKnown(scrubQuestion(question), vocabulary);
}

describe("reduceToKnown", () => {
  test.each([
    "im jake smith from ohio how many hours for level 3",
    "my son jake is 14, how many ore does he need",
    "hi its jake, how many hours do i need for level 3",
    "jake here: how many hours for level 3",
    "Jake Smith asks how many ore",
    "What do I get for level 3? -Jake",
    "I am a 9th grader at lincoln high, how many ore",
    "my github is jakecodes, how many hours",
    "my email is jake at gmail dot com",
    "I live at 123 Main Street",
  ])("a question with a name, place or handle has a replaced word: %s", (question) => {
    const result = stored(question);
    expect(result.replaced).toBeGreaterThan(0);
    expect(result.text).not.toMatch(/jake|smith|ohio|lincoln|gmail|jakecodes|main street/i);
  });

  test("the shape of the question survives: unknown words become one fixed placeholder", () => {
    expect(stored("im jake smith from ohio how many hours for level 3").text).toBe(`im ${UNKNOWN_WORD} ${UNKNOWN_WORD} from ${UNKNOWN_WORD} how many hours for level 3`);
  });

  test.each([
    "What level after approved hours?",
    "How many approved hours for level 15?",
    "how long does an era last",
    "How is Ore earned from an hour?",
    "what's the level for 178 hours",
  ])("an ordinary Docs question is kept whole: %s", (question) => {
    const result = stored(question);
    expect(result.replaced).toBe(0);
    expect(result.text).toBe(scrubQuestion(question));
  });

  test("plural and singular forms of a Docs word are both known", () => {
    expect(stored("level hour eras").replaced).toBe(0);
  });

  test("a placeholder written by the scrub counts as a replaced word", () => {
    expect(stored("I'm Jake, what level after approved hours").replaced).toBe(1);
    expect(stored("I'm 14, what level after approved hours").replaced).toBe(1);
  });

  test("a long run of digits (a phone or id) is not a number", () => {
    expect(reduceToKnown("level 1234567890", vocabulary).replaced).toBe(1);
    expect(reduceToKnown("level 178", vocabulary).replaced).toBe(0);
  });

  test("with no Docs vocabulary only numbers and everyday words survive", () => {
    expect(reduceToKnown("how many hours for level 3", NO_VOCABULARY).text).toBe(`how many ${UNKNOWN_WORD} for ${UNKNOWN_WORD} 3`);
  });

  test("a word that only looks like a Docs word is not known", () => {
    expect(reduceToKnown("levelz", vocabulary).replaced).toBe(1);
  });
});

describe("groundedProperWords", () => {
  const docs = "A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours in the Systems track.";

  test("accepts an answer whose capitalised words are everyday words or in the Docs text", () => {
    expect(groundedProperWords("A builder reaches level 15. Ore is earned in the Systems track.", docs)).toBe(true);
    expect(groundedProperWords("You earn Ore from approved hours.", docs)).toBe(true);
  });

  test("rejects an answer that greets or names someone", () => {
    expect(groundedProperWords("Hi Jake, you earn Ore from approved hours.", docs)).toBe(false);
    expect(groundedProperWords("Hello Jake Smith from Ohio, level 15 needs 178 hours.", docs)).toBe(false);
  });
});
