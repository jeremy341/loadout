import { describe, expect, test } from "bun:test";
import { aiSuggestion, hoursForAi, personCredit, teamAiHours, teamAiReason } from "./aiSuggestion";

const allAi = { status: "flagged", detail: { humanSeconds: 0, aiSeconds: 3600 } };

describe("aiSuggestion", () => {
  test("a fully AI ship counts one third", () => {
    expect(aiSuggestion({ check: allAi, claimed: 70, prior: 0, people: 1 })?.hours).toBe(23.3);
  });

  test("an update deflates only its new time", () => {
    expect(aiSuggestion({ check: allAi, claimed: 16, prior: 10, people: 1 })?.hours).toBe(12);
    // Only the new hours are quoted to whoever reads the reason.
    expect(aiSuggestion({ check: allAi, claimed: 16, prior: 10, people: 1 })?.reason).toBe("6h was AI-assisted and counts one third, so 2h of 6h new is credited.");
    expect(teamAiReason([{ name: "A", aiHours: 6 }], 12, 16, 10)).toBe("AI-assisted hours count one third (A 6h), so 2h of 6h new is credited.");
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

test("a team's AI hours come from each person's own checked share, and someone unchecked gets none", () => {
  const check = { status: "cleared", detail: { people: [{ personId: "a", humanSeconds: 3600, aiSeconds: 3600 }, { personId: "b", humanSeconds: 3600, aiSeconds: 0 }] } };
  expect(teamAiHours(check, [{ personId: "a", claimed: 24 }, { personId: "b", claimed: 18 }, { personId: "c", claimed: 12 }])).toEqual({ a: 12 });
  expect(personCredit(24, 12, 24)).toBe(16);
  // A box never gives more than the entries can hold.
  expect(personCredit(24, 0, 20)).toBe(20);
  expect(teamAiReason([{ name: "A", aiHours: 12 }, { name: "B", aiHours: 0 }], 46, 54)).toBe("AI-assisted hours count one third (A 12h), so 46h of 54h is credited.");
});
