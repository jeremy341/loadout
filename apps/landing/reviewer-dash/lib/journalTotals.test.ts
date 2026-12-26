import { describe, expect, test } from "bun:test";
import { journalTotals } from "@/reviewer-dash/app/_components/ReviewDetailTabs";
import type { JournalRow } from "./db";

const entry = (hours: number, approved_hours: number | null, review_action: string | null) => ({ hours, approved_hours, review_action }) as JournalRow;

describe("journalTotals", () => {
  test("adds claimed and credited hours and counts what nobody has decided", () => {
    expect(journalTotals([entry(7, null, null), entry(9, 4.5, "partial"), entry(3, 0, "reject")])).toEqual({ claimed: 19, credited: 11.5, undecided: 1 });
  });
});
