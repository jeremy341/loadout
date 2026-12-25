import { describe, expect, test } from "bun:test";
import { nextReviewArgs, nextReviewHref, pickNextShip, type NextRow } from "./reviewNext";

const row = (id: number, over: Partial<NextRow> = {}): NextRow => ({ id, status: "shipped", ...over }) as NextRow;
const all = (rows: NextRow[]) => new Set(rows.map((r) => Number(r.id)));

describe("pickNextShip", () => {
  test("takes the first ship after the excluded one, in waiting order", () => {
    const q = [row(1), row(2), row(3)];
    expect(pickNextShip(q, 2, all(q))).toBe(1);
    expect(pickNextShip(q, 1, all(q))).toBe(2);
  });
  test("skips ships on hold, the viewer's own, claimed by someone else, and ones the viewer may not open", () => {
    const q = [row(1, { hold_at: "2026-01-01" }), row(2, { own: true }), row(3, { claimedBy: "bob" }), row(4), row(5)];
    expect(pickNextShip(q, 99, new Set([1, 2, 3, 5]))).toBe(5);
  });
  test("is null when nothing is left, and a string id from the database still matches", () => {
    expect(pickNextShip([row(1)], 1, all([row(1)]))).toBeNull();
    const q = [{ id: "7", status: "shipped" } as unknown as NextRow];
    expect(pickNextShip(q, 1, new Set([7]))).toBe(7);
  });
});

describe("nextReviewHref", () => {
  test("after the last ban proposal the reviewer goes back to the proposed bans", () => {
    expect(nextReviewHref(null, "second_review", true)).toBe("/review/proposed-bans");
    expect(nextReviewHref(2043, "second_review", true)).toBe("/review/2043");
    expect(nextReviewHref(null, "second_review")).toBe("/review/spot-check");
  });

  test("the next ship's page, or the queue when there is none", () => {
    expect(nextReviewHref(2043)).toBe("/review/2043");
    expect(nextReviewHref(null)).toBe("/review");
  });
});

describe("nextReviewArgs", () => {
  test("carries the viewer's own scope, so the page and the action ask the same question", () => {
    const access = { session: { slackId: "ada" }, canSecondPass: true, isOwner: false, canOpenFullQueue: false, reviewQueues: "hardware" as const };
    expect(nextReviewArgs(access, "Ada (ada)", 12, "shipped")).toEqual({
      viewer: "ada",
      by: "Ada (ada)",
      canSecondPass: true,
      isSuper: false,
      fullQueue: false,
      excludeId: 12,
      prefer: "shipped",
      reviewQueues: "hardware",
    });
  });
});
