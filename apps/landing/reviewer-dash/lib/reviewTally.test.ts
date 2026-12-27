import { describe, expect, test } from "bun:test";
import { reviewEffort, reviewTally } from "@/reviewer-dash/app/_components/ReviewDetailTabs";

describe("past reviews", () => {
  test("tallies changes and approvals", () => {
    expect(reviewTally([{ verdict: "needs_changes" }, { verdict: "approved" }, { verdict: "unshipped" }])).toBe("3 past reviews · 1 asked for changes · 1 approval");
  });

  test("says what the reviewer opened", () => {
    expect(reviewEffort({ total_seconds: 20, repo_opened: true, demo_opened: false })).toBe("under a minute on the ship · repo opened · demo not opened");
  });
});
