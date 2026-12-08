import { describe, expect, test } from "bun:test";
import { isGrounded } from "./grounding";

const none = new Set<number>();
const check = (answer: string, retrievedText: string, facts: ReadonlySet<number> = none) => isGrounded(answer, { retrievedText, factNumbers: facts });
const LEVEL = "Level 3 needs 178 approved hours of solid work in one track.";

test("refuses a number absent from retrieved text and facts", () => {
  expect(check("You earn 500 Ore.", "Ore comes from approved hours.")).toBe(false);
});

describe("suffixed and spelled numbers", () => {
  test("a figure written 40h, 12k or forty is not smuggled past the check", () => {
    expect(check("Level 3 needs 40h.", LEVEL)).toBe(false);
    expect(check("It costs 12k Ore.", LEVEL)).toBe(false);
    expect(check("Needs forty hours.", LEVEL)).toBe(false);
    expect(check("It takes forty-two hours.", LEVEL)).toBe(false);
    expect(check("Eligible prizes pay five times more.", LEVEL)).toBe(false);
    expect(check("That is a 5x bonus.", LEVEL)).toBe(false);
    expect(check("You reach the 10th level.", LEVEL)).toBe(false);
  });

  test("the same figures pass when the text says them", () => {
    expect(check("Level 3 needs 178h.", LEVEL)).toBe(true);
    expect(check("Level 3 needs 178 hours.", LEVEL)).toBe(true);
    expect(check("It costs 12k Ore.", "Prizes cost 12,000 Ore.")).toBe(true);
    expect(check("It costs twelve thousand Ore.", "Prizes cost 12,000 Ore.")).toBe(true);
    expect(check("You reach the 3rd level.", LEVEL)).toBe(true);
    expect(check("A 5x bonus applies.", "A 5x bonus applies on Fridays.")).toBe(true);
    expect(check("A five times bonus applies.", "A 5x bonus applies on Fridays.")).toBe(true);
  });

  test("percent and the word percent are the same unit", () => {
    expect(check("You get 15 percent off.", "Your discount reaches 15% at LV.15.")).toBe(true);
    expect(check("You get 20% off.", "Your discount reaches 15% at LV.15.")).toBe(false);
  });

  test("the pronoun one is not a quantity, but one hour is", () => {
    expect(check("Pick one of the tracks.", "Four lifetime tracks.")).toBe(true);
    expect(check("It takes one hour.", "Four lifetime tracks.")).toBe(false);
  });
});

describe("numbers must sit next to the same unit", () => {
  const SOURCE = "Each track has 20 lifetime levels. LV.15 is about 178 approved hours. Eligible prizes start at 400 Ore. Levels 5, 8, 11 and 15 each give a Requisition worth 10%.";

  test("a number that exists for another unit does not ground this one", () => {
    expect(check("Level 15 needs 10 hours.", SOURCE)).toBe(false);
    expect(check("Level 178 needs 15 hours.", SOURCE)).toBe(false);
    expect(check("Prizes start at 178 Ore.", SOURCE)).toBe(false);
    expect(check("You get 400 hours.", SOURCE)).toBe(false);
  });

  test("the true pairing passes", () => {
    expect(check("Level 15 needs about 178 hours.", SOURCE)).toBe(true);
    expect(check("Prizes start at 400 Ore.", SOURCE)).toBe(true);
    expect(check("Levels 5, 8 and 11 give a Requisition.", SOURCE)).toBe(true);
    expect(check("There are 20 levels.", SOURCE)).toBe(true);
  });

  test("a source figure with no unit of its own (a table cell) can stand for the unit", () => {
    expect(check("Level 3 needs 178 hours.", "Level Hours 3 178")).toBe(true);
  });

  test("published fact numbers still ground a figure that has no unit", () => {
    expect(check("The cap is 40.", "Savings are capped.", new Set([40]))).toBe(true);
    expect(check("The cap is 41.", "Savings are capped.", new Set([40]))).toBe(false);
  });

  test("dates, ranges and thousands separators keep working", () => {
    expect(check("LOADOUT is for students aged 13 to 18.", "LOADOUT is for high-school students aged 13 to 18.")).toBe(true);
    expect(check("LOADOUT is for students aged 13 to 19.", "LOADOUT is for high-school students aged 13 to 18.")).toBe(false);
    expect(check("It costs 1,200 Ore.", "Costs 1200 Ore.")).toBe(true);
  });
});
