import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";

const countPendingByKind = mock(async () => ({ software: 3, hardware: 2 }));
const countReviewTabs = mock(async () => ({ pending: 4 }));
mock.module("@/reviewer-dash/lib/db", () => ({ countPendingByKind, countReviewTabs }));

const { navCountsSafe } = await import("./nav-counts");

const access = { isOwner: true, isReviewer: true, reviewQueues: "both" } as AdminAccess;

describe("reviewer nav counts", () => {
  let logged: ReturnType<typeof spyOn<Console, "error">>;
  beforeEach(() => {
    logged = spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    logged.mockRestore();
  });

  test("adds both queues together and says so", async () => {
    const { counts, labels } = await navCountsSafe(access);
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

    expect(await navCountsSafe(access)).toEqual({ counts: {}, labels: {} });
    expect(logged.mock.calls).toEqual([["[reviewer] nav counts failed:", "PrismaClientKnownRequestError"]]);
  });
});
