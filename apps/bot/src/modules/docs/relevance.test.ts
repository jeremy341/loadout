import { describe, expect, test } from "bun:test";
import type { DocsSection } from "../../contracts/docs";
import { cutAtSentence, firstCoveringSection, sentencesOf, stem, topicTerms } from "./relevance";
import { quotedAnswer } from "./fallback";

const section = (heading: string, text: string, anchor = ""): DocsSection => ({ path: "/docs/progress", anchor, heading, text });
const LEVELS = section("Your field levels", "Each track has 20 lifetime levels. LV.15 is about 178 approved hours of solid work in one track.", "levels");
const ORE = section("Ore", "Ore is earned from approved hours and spent in the shop.", "ore");

describe("topic terms", () => {
  test("drops filler and groups synonyms and plurals", () => {
    const terms = topicTerms("how many hours do I need for levels?");
    expect(terms.map((group) => group[0])).toEqual(["hour", "level"]);
    expect(topicTerms("what is the currency")[0]).toContain("ore");
    expect(stem("hours")).toBe("hour");
    expect(stem("class")).toBe("class");
  });
});

describe("covering section", () => {
  test("a section that covers the question's topic words is used", () => {
    expect(firstCoveringSection("how many hours for each level", [ORE, LEVELS])?.anchor).toBe("levels");
  });

  test("a question the sections do not cover gets nothing", () => {
    expect(firstCoveringSection("what is the weather in Paris", [LEVELS, ORE])).toBeNull();
    expect(firstCoveringSection("when does the stock arrive in Paris", [LEVELS, ORE])).toBeNull();
    expect(firstCoveringSection("the", [LEVELS])).toBeNull();
  });

  test("one matching word out of three is not coverage", () => {
    expect(firstCoveringSection("weather forecast for the level", [LEVELS])).toBeNull();
  });
});

describe("cutAtSentence", () => {
  test("keeps whole sentences and never ends mid-sentence", () => {
    const text = `${"First sentence has ten words in it for the test. ".repeat(8)}Last sentence with 178 hours.`;
    const cut = cutAtSentence(text, 120);
    expect(cut.length).toBeLessThanOrEqual(120);
    expect(cut.endsWith(".")).toBe(true);
    expect(cut).toBe(sentencesOf(text).slice(0, 2).join(" "));
  });

  test("a short text is returned whole", () => {
    expect(cutAtSentence("One. Two.", 600)).toBe("One. Two.");
  });

  test("a first sentence longer than the limit is cut at a word and marked", () => {
    const cut = cutAtSentence(`${"word ".repeat(200)}end.`, 50);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect(cut).not.toMatch(/wor…$/);
  });

  test("a decimal number is not a sentence end", () => {
    expect(sentencesOf("It costs 1.5 Ore. Next.")).toEqual(["It costs 1.5 Ore.", "Next."]);
  });
});

describe("quoted fallback answer", () => {
  test("quotes the covering section and adds the conflict note", () => {
    expect(quotedAnswer("how many hours per level", [LEVELS], "Pages differ.")).toBe(`${LEVELS.text}\n\nPages differ.`);
  });

  test("says nothing when no section covers the question", () => {
    expect(quotedAnswer("what is the weather", [LEVELS, ORE], null)).toBeNull();
  });
});
