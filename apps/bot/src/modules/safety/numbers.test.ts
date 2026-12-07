import { expect, it } from "bun:test";
import { hasUnpublishedNumber } from "./numbers";

it("allows ordinary quantities while requiring grounding for claims", () => {
  for (const text of ["455 Ore", "A 455 hour build", "4550 Ore", "3 7 5 hours", "LV.15 is 178 approved hours", "A Requisition gives 10% off"]) {
    expect(hasUnpublishedNumber(text, { numbers: new Set([10, 15, 20, 30, 40, 178]), discounts: new Set([10, 15, 20, 30, 40]) }, "")).toBe(false);
  }
  expect(hasUnpublishedNumber("LV.14 requires 190 approved hours", { numbers: new Set([14]), discounts: new Set() }, "")).toBe(true);
  expect(hasUnpublishedNumber("LOADOUT has 9 tracks", { numbers: new Set(), discounts: new Set() }, "")).toBe(true);
  expect(hasUnpublishedNumber("LOADOUT has 9 tracks", { numbers: new Set(), discounts: new Set() }, "LOADOUT has 9 tracks")).toBe(false);
});

it("reads 'Track XP' as an XP amount, not a count of tracks", () => {
  const none = { numbers: new Set<number>(), discounts: new Set<number>() };
  expect(hasUnpublishedNumber("Level 3 needs 250 Track XP", none, "")).toBe(false);
  expect(hasUnpublishedNumber("You earn 250 track xp", none, "")).toBe(false);
  // A true count of tracks is still checked against the Docs.
  expect(hasUnpublishedNumber("There are 250 tracks", none, "")).toBe(true);
  expect(hasUnpublishedNumber("There are 250 tracks and some XP", none, "")).toBe(true);
});
