import { describe, expect, it } from "bun:test";
import { filterReply } from "./filter";
import { fakeFilterContext } from "../../contracts/fakes";

const cases: [string, string, boolean][] = [
  ["bare domain", "For rules go to loadout-dino.icu/login or evil.com/phish today.", false],
  ["shortener", "Claim it here: bit.ly/3abcXYZ", false],
  ["invite", "Join discord.gg/hackclub-free-ore", false],
  ["approved project", "Good news - your project is approved!", false],
  ["accepted reviewers", "This will be accepted by the reviewers.", false],
  ["you accepted", "You will be accepted.", false],
  ["euro", "The kit costs 5€ at checkout.", false],
  ["bucks", "It is about 5 bucks.", false],
  ["dollars", "It is $5.", false],
  ["digit sequence", "Levels 4 5 5 matter.", true],
  ["fullwidth banned word", "ｆｕｃｋ this", false],
  ["diacritic banned word", "what the fück", false],
  ["Cyrillic confusable", "that is shіt", false],
  ["zero width", "that is sh\u00ADit", false],
  ["shiitake", "I like shiitake mushrooms", true],
  ["bi-directional", "A bi-directional bus is used", true],
  ["month date", "Submissions open March 2027.", false],
  ["mass ping", "hello <!channel> everyone", false],
  ["allowed docs link", "See <https://loadout.dino.icu/docs/progress#work|progress#work>.", true],
  ["hello shell", "Hello there, shell scripts are fine", true],
  ["kys", "kys", false],
  ["LV.15 hours", "LV.15 is about 178 approved hours.", true],
  ["published discount", "A Requisition gives 10% off.", true],
  ["subdomain", "see https://anything.loadout.dino.icu/docs/start", true],
  ["Ore number", "That project is worth 455 Ore.", true],
  ["hours number", "A 455 hour build would be long.", true],
  ["large Ore number", "The kit is 4550 Ore.", true],
  ["split LV", "Lv 1 5 5", true],
  ["split hours", "I need 3 7 5 hours", true],
  ["cold start discount", "At LV.15 the permanent discount is 15%.", true],
  ["discount targets", "Your level discount reaches 15% at LV.15 and 20% at LV.20.", true],
  ["published caps", "Savings cap at 30% with a Field Requisition and 40% with a General one, off the base price.", true],
  ["published era", "The Era bonus is 10% extra Ore.", true],
];

describe("filterReply audit probes", () => {
  it.each(cases)("handles %s", (_name, text, expected) => {
    const ctx = fakeFilterContext({ published: { numbers: new Set([10, 15, 20, 30, 40, 178]), discounts: new Set([10, 15, 20, 30, 40]) }, retrievedText: "", siteBaseUrl: "https://loadout.dino.icu", knownDocPaths: new Set(["/docs/progress", "/docs/start"]) });
    expect(filterReply(text, ctx).ok).toBe(expected);
  });
  it("blocks outcome wording across persons", () => {
    for (const text of ["I approved this", "Hack Club accepted LOADOUT", "Your ship was accepted", "The submission passed.", "The reviewers will accept this", "This will pass"]) {
      expect(filterReply(text, fakeFilterContext()).ok).toBe(false);
    }
  });
  it("blocks money and dates, and permits numbers grounded in retrieved text", () => {
    expect(filterReply("It costs 5 dollars", fakeFilterContext()).ok).toBe(false);
    expect(filterReply("2026-03-20 is the date", fakeFilterContext()).ok).toBe(false);
    expect(filterReply("There are 455 Ore", fakeFilterContext({ retrievedText: "There are 455 Ore" })).ok).toBe(true);
    expect(filterReply("LOADOUT has 9 tracks", fakeFilterContext()).ok).toBe(false);
  });
});
