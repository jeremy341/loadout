import { describe, expect, test } from "bun:test";
import { aiSuggestion, hoursForAi } from "./aiSuggestion";

const allAi = { status: "flagged", detail: { humanSeconds: 0, aiSeconds: 3600 } };

describe("aiSuggestion", () => {
  test("a fully AI ship counts one third", () => {
    expect(aiSuggestion({ check: allAi, claimed: 70, prior: 0, people: 1 })?.hours).toBe(23.3);
  });

  test("an update deflates only its new time", () => {
    expect(aiSuggestion({ check: allAi, claimed: 16, prior: 10, people: 1 })?.hours).toBe(12);
  });

  test("a mixed ship counts only its AI share at one third", () => {
    const half = { status: "cleared", detail: { humanSeconds: 1800, aiSeconds: 1800 } };
    expect(aiSuggestion({ check: half, claimed: 70, prior: 0, people: 1 })).toMatchObject({ hours: 46.7, aiHours: 35 });
    expect(aiSuggestion({ check: { status: "cleared", detail: { humanSeconds: 3600, aiSeconds: 0 } }, claimed: 70, prior: 0, people: 1 })).toBeNull();
  });

  test("nothing is suggested for a dismissed, team or unchecked ship", () => {
    expect(aiSuggestion({ check: { ...allAi, status: "dismissed" }, claimed: 10, prior: 0, people: 1 })).toBeNull();
    expect(aiSuggestion({ check: allAi, claimed: 10, prior: 0, people: 2 })).toBeNull();
    expect(aiSuggestion({ check: null, claimed: 10, prior: 0, people: 1 })).toBeNull();
  });

  test("typed AI hours give the hours to credit", () => {
    expect(hoursForAi(70, 0)).toBe(70);
    expect(hoursForAi(70, 35)).toBe(46.7);
    expect(hoursForAi(16, 6)).toBe(12);
  });
});
