import { describe, expect, test } from "bun:test";
import { FIT_GATE_OUTCOMES, parseFitGateOutcome } from "./fit-gate";

describe("parseFitGateOutcome", () => {
  test("accepts exactly the four Fit Gate outcomes", () => {
    expect(FIT_GATE_OUTCOMES.map(({ value }) => parseFitGateOutcome(value))).toEqual([
      "fits-loadout",
      "clarification-requested",
      "partially-eligible-scope",
      "not-eligible",
    ]);
  });

  test("rejects unknown outcomes instead of mapping them to another result", () => {
    expect(parseFitGateOutcome("approved")).toBeNull();
    expect(parseFitGateOutcome(" ")).toBeNull();
    expect(parseFitGateOutcome(null)).toBeNull();
  });
});
