import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";

const countPendingByKind = mock(async () => ({ software: 3, hardware: 2 }));
const countReviewTabs = mock(async () => ({ pending: 4 }));
mock.module("@/reviewer-dash/lib/db", () => ({ countPendingByKind, countReviewTabs }));

const { navCountsSafe } = await import("./nav-counts");

const access = { isOwner: true, isReviewer: true, reviewQueues: "both" } as AdminAccess;
// The waiting counts are passed in, so this file reads no database for them.
const noWork = { ships: async () => 0, spot: async () => 0, orders: async () => 0, mine: async () => 0 };
const none = { ...noWork, quotes: async () => 0, reports: async () => 0, bans: async () => 0, tickets: async () => 0, forms: async () => 0 };
const some = { ...noWork, quotes: async () => 0, reports: async () => 2, bans: async () => 1, tickets: async () => 4, forms: async () => 3 };

describe("reviewer nav counts", () => {
  let logged: ReturnType<typeof spyOn<Console, "error">>;
  beforeEach(() => {
    logged = spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    logged.mockRestore();
  });

  test("adds both queues together and says so", async () => {
    const { counts, labels } = await navCountsSafe(access, none);
    expect(counts["/review"]).toBe(5);
    expect(labels["/review"]).toBe("5 ships waiting for first review: 3 software and 2 hardware");
    expect(logged).not.toHaveBeenCalled();
  });

  test("a failed count leaves the page without badges and logs the error name only", async () => {
    class PrismaClientKnownRequestError extends Error {
      override name = "PrismaClientKnownRequestError";
    }
    countPendingByKind.mockImplementationOnce(async () => {
      throw new PrismaClientKnownRequestError("select from ship where slack_id = 'U123' failed");
    });

    expect(await navCountsSafe(access, none)).toEqual({ counts: {}, labels: {} });
    expect(logged.mock.calls).toEqual([["[reviewer] nav counts failed:", "PrismaClientKnownRequestError"]]);
  });

  test("adds the counts that share a hub and shows each role only what it can open", async () => {
    const owner = await navCountsSafe(access, some);
    expect(owner.counts["/reports"]).toBe(3);
    expect(owner.labels["/reports"]).toBe("2 open reports and 1 proposed ban");
    expect([owner.counts["/tickets"], owner.counts["/events"]]).toEqual([4, 3]);

    const moderator = await navCountsSafe({ isModerator: true } as AdminAccess, some);
    expect(moderator.counts).toEqual({ "/reports": 3 });

    const helper = await navCountsSafe({ isHelper: true } as AdminAccess, some);
    expect(helper.counts).toEqual({ "/tickets": 4 });
  });
});
