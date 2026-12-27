import { describe, expect, test } from "bun:test";
import { markAfterSubmit } from "./commitEvidence";
import type { CommitResult } from "./commits";

const commit = (date: string, committedAt?: string) => ({ sha: date, message: "m", author: "a", url: "u", date, committedAt });
const list = (): CommitResult => ({
  repo: "a/b",
  error: null,
  commits: [commit("2026-12-05T17:00:00Z"), commit("2026-12-05T19:00:00Z"), commit("2026-12-01T00:00:00Z", "2026-12-06T00:00:00Z")],
});
const submittedAt = new Date("2026-12-05T18:00:00Z");

describe("markAfterSubmit", () => {
  test("marks later commits of a locked ship, including a backdated one", () => {
    const result = list();
    markAfterSubmit(result, { status: "submitted", submittedAt });
    expect(result.commits.map((c) => Boolean(c.afterSubmit))).toEqual([false, true, true]);
  });

  test("marks nothing on a ship that was sent back", () => {
    const result = list();
    markAfterSubmit(result, { status: "needs-changes", submittedAt });
    expect(result.commits.some((c) => c.afterSubmit)).toBe(false);
  });
});
