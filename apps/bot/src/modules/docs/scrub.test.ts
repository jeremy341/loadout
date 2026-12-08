// Identical to the copy in the other app (apps/bot/src/modules/docs/scrub.test.ts and apps/landing/lib/platform/bot/scrub.test.ts): both apps keep a copy of scrub.ts and must agree.
import { describe, expect, test } from "bun:test";
import { scrubQuestion } from "./scrub";

const TABLE: readonly (readonly [string, string])[] = [
  // explicit self-introductions
  ["I'm Alex Smith at Lincoln High School; alex@example.com +1 555-123-4567 <@U123456789>", "I'm [name] at [school]; [email] [phone]"],
  ["I'm Jake", "I'm [name]"],
  ["My name is Jake Smith, how many hours for level 3?", "My name is [name], how many hours for level 3?"],
  ["my name is jake", "my name is [name]"],
  ["this is Jake from Ohio, can I join?", "this is [name] from [place], can I join?"],
  ["im jake from texas, how many hours for level 3?", "im [name] from [place], how many hours for level 3?"],
  ["I'm Alex Smith from New York and need help", "I'm [name] from [place] and need help"],
  ["Ask Jane Smith at jane@example.com from Lincoln High about this", "Ask [name] at [email] from [school] about this"],
  // ages
  ["i'm 14 and live in Ohio", "i'm [age] and live in [place]"],
  ["I am 15, can I join?", "I am [age], can I join?"],
  ["I'm a 15 year old builder", "I'm a [age] builder"],
  ["14 years old here", "[age] here"],
  ["14yo asking about ore", "[age] asking about ore"],
  ["im 14 how many ore per hour", "im [age] how many ore per hour"],
  ["I turned 15 last week", "I turned [age] last week"],
  ["I am 20 levels in and need ore", "I am 20 levels in and need ore"],
  ["I'm 15 hours in, what next?", "I'm 15 hours in, what next?"],
  // handles, links, ids
  ["github.com/jake123/proj is mine", "[link] is mine"],
  ["see https://example.com/x?y=1 now", "see [link] now"],
  ["github.com/jake123/proj, thanks", "[link], thanks"],
  ["see www.example.com. Thanks", "see [link]. Thanks"],
  ["jake#1234 asked @jake_99", "[handle] asked [handle]"],
  ["<@U123456789> <#C123456789|general>", ""],
  // programme terms and ordinary sentences survive
  ["What is a General Requisition?", "What is a General Requisition?"],
  ["What are Era Points?", "What are Era Points?"],
  ["How do Systems Track hours work for Technical Depth?", "How do Systems Track hours work for Technical Depth?"],
  ["I am trying to build a keyboard", "I am trying to build a keyboard"],
  ["I'm confused from reading the docs", "I'm confused from reading the docs"],
  ["I'm in the systems track and live in the docs", "I'm in the systems track and live in the docs"],
  ["I'm 3 hours in, what next?", "I'm 3 hours in, what next?"],
  ["understanding the whatsoever withdrawal rules", "understanding the whatsoever withdrawal rules"],
  ["levels 5 8 11 15 18 20 need how many hours", "levels 5 8 11 15 18 20 need how many hours"],
  ["Where is my school's Ore?", "Where is my school's Ore?"],
];

// Shapes that made the old patterns quadratic: a long run with no space, dots, digits, accents, spaces after a plus, repeated openers.
const LONG = 40_000;
const SLOW_SHAPES: readonly (readonly [string, string])[] = [
  ["repeated 'a '", "a ".repeat(LONG / 2)],
  ["repeated 'I am '", "I am ".repeat(LONG / 5)],
  ["one long word", "a".repeat(LONG)],
  ["dotted letters", "a.".repeat(LONG / 2)],
  ["capitals and dots", "A.".repeat(LONG / 2)],
  ["a link then dots", `http://a${".".repeat(LONG)}`],
  ["digits", "1".repeat(LONG)],
  ["accents", "é".repeat(LONG)],
  ["a plus then spaces", `+1${" ".repeat(LONG)}`],
  ["a digit then spaces", `1${" ".repeat(LONG)}z`],
  ["unclosed mentions", "<@a|".repeat(LONG / 4)],
  ["repeated www", "www.".repeat(LONG / 4)],
  ["repeated at signs", "a@".repeat(LONG / 2)],
];

describe("scrubQuestion", () => {
  for (const [input, expected] of TABLE) {
    test(JSON.stringify(input), () => {
      expect(scrubQuestion(input)).toBe(expected);
    });
  }

  test("scrubbing twice changes nothing", () => {
    for (const [input] of TABLE) expect(scrubQuestion(scrubQuestion(input))).toBe(scrubQuestion(input));
  });

  // The first two shapes are the ones in the review (under 50 ms). The others get a looser budget so a busy machine does not fail
  // the test, and are still ten times faster than the old quadratic patterns (over 2 s).
  for (const [index, [name, input]] of SLOW_SHAPES.entries()) {
    test(`${LONG} characters of ${name} scrub in linear time`, () => {
      const started = performance.now();
      scrubQuestion(input);
      expect(performance.now() - started).toBeLessThan(index < 2 ? 50 : 250);
    });
  }

  test("zero-width characters cannot hide an email", () => {
    expect(scrubQuestion("write to ja\u200bke@exam\u200bple.com")).toBe("write to [email]");
  });
});
