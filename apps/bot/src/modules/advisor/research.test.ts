import { expect, test } from "bun:test";
import { isResearchMode, RESEARCH_MODIFIER_LABEL } from "./research";

test("research signals modify the project and never add a fifth track", () => {
  const goldenCases: [string, boolean][] = [
    ["", false], ["build a thing", false], ["benchmark two parsers", true],
    ["I will compare and measure", true], ["an investigation", false],
    ["Reproduction of a paper", true], ["test which is faster", true], ["tests which", true],
    ["surveyed", false], ["EVALUATE it", false], ["studying", false], ["evaluating the thing", false],
  ];
  for (const [idea, expected] of goldenCases) expect(isResearchMode(idea)).toBe(expected);
  expect(isResearchMode("I will solder a keyboard PCB and write its firmware")).toBe(false);
  expect(RESEARCH_MODIFIER_LABEL).toContain("modifier");
  expect(RESEARCH_MODIFIER_LABEL).toContain("not a fifth track");
});
