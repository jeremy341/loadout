import { describe, expect, test } from "bun:test";
import { isMandatory, NOTIFICATION_KINDS, switchableKinds } from "./notifications";

const staffOnly = ["review-reshipped", "review-assignment", "staff-pay"];

describe("switchableKinds", () => {
  test("a builder sees no staff switch and no switch that is always on", () => {
    const kinds = switchableKinds(null);
    for (const kind of staffOnly) expect(kinds).not.toContain(kind);
    expect(kinds).toEqual(NOTIFICATION_KINDS.filter((kind) => !isMandatory(kind) && !staffOnly.includes(kind)));
  });

  test("a reviewer sees all of them", () => {
    expect(switchableKinds({ isReviewer: true, isFulfiller: false })).toEqual(NOTIFICATION_KINDS.filter((kind) => !isMandatory(kind)));
  });

  test("a fulfiller sees the pay switch but not the reviewer ones", () => {
    const kinds = switchableKinds({ isReviewer: false, isFulfiller: true });
    expect(kinds).toContain("staff-pay");
    expect(kinds).not.toContain("review-assignment");
    expect(kinds).not.toContain("review-reshipped");
  });
});
