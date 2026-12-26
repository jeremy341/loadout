import { describe, expect, test } from "bun:test";
import { aiSuggestion } from "./aiSuggestion";

const allAi = { status: "flagged", score: 0, detail: { humanSeconds: 0, aiSeconds: 3600 } };

describe("aiSuggestion", () => {
  test("a fully AI ship counts one third", () => {
    expect(aiSuggestion({ check: allAi, claimed: 70, prior: 0, people: 1 })?.hours).toBe(23.3);
  });

  test("an update deflates only its new time", () => {
    expect(aiSuggestion({ check: allAi, claimed: 16, prior: 10, people: 1 })?.hours).toBe(12);
  });

  test("nothing is suggested for a mixed, dismissed, team or unchecked ship", () => {
    expect(aiSuggestion({ check: { ...allAi, score: 40 }, claimed: 10, prior: 0, people: 1 })).toBeNull();
    expect(aiSuggestion({ check: { ...allAi, status: "dismissed" }, claimed: 10, prior: 0, people: 1 })).toBeNull();
    expect(aiSuggestion({ check: allAi, claimed: 10, prior: 0, people: 2 })).toBeNull();
    expect(aiSuggestion({ check: null, claimed: 10, prior: 0, people: 1 })).toBeNull();
  });
});
