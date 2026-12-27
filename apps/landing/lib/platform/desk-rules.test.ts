// The pure rules behind the desk's deadline, ending score, time per file and time per commit.
import { describe, expect, test } from "bun:test";
import { attachCommitStats, type CommitResult } from "@/reviewer-dash/lib/commits";
import { endingScores, scoringWindow } from "@/reviewer-dash/lib/endingScore";
import { aggregateFileTime, attachTrackedTime, mergeSpans } from "./hackatime/file-time";
import { resubmitNotice, submissionDeadline, submissionsClosedFor, type DeadlineShip } from "./submission-deadline";

const HOUR = 3_600_000;
const deadline = new Date("2027-01-10T12:00:00Z");
const at = (hours: number) => new Date(deadline.getTime() + hours * HOUR);
const ship = (over: Partial<DeadlineShip> = {}): DeadlineShip => ({
  status: "draft", firstShippedAt: null, submittedAt: null, statusChangedAt: null, deadlineExtendedUntil: null, ...over,
});
const asked = (hours: number, over: Partial<DeadlineShip> = {}) =>
  ship({ status: "needs-changes", firstShippedAt: at(-200), submittedAt: at(-30), statusChangedAt: at(hours), ...over });

describe("submission deadline", () => {
  test("is off while unset or not a date", () => {
    expect(submissionDeadline("")).toBeNull();
    expect(submissionDeadline("soon")).toBeNull();
    expect(submissionsClosedFor(ship(), at(1000), null)).toBe(false);
    expect(resubmitNotice(ship(), at(1000), null)).toBeNull();
  });

  test("closes new ships and allows one resubmit for changes asked near or after it", () => {
    expect(submissionsClosedFor(ship(), at(-1), deadline)).toBe(false);
    expect(submissionsClosedFor(ship(), at(1), deadline)).toBe(true);
    expect(submissionsClosedFor(asked(-30), at(1), deadline)).toBe(true);
    expect(submissionsClosedFor(asked(-2), at(47), deadline)).toBe(false);
    expect(submissionsClosedFor(asked(-2), at(49), deadline)).toBe(true);
    expect(submissionsClosedFor(asked(5), at(28), deadline)).toBe(false);
    expect(submissionsClosedFor(asked(5), at(30), deadline)).toBe(true);
    // The late ship was the last one.
    expect(submissionsClosedFor(asked(5, { submittedAt: at(1) }), at(6), deadline)).toBe(true);
    expect(submissionsClosedFor(ship({ deadlineExtendedUntil: at(24) }), at(1), deadline)).toBe(false);
  });

  test("the note to the builder gives the date an extension allows", () => {
    const late = { submittedAt: at(1) };
    expect(resubmitNotice(ship(late), at(6), deadline)).toContain("can't be shipped again");
    expect(resubmitNotice(ship({ ...late, deadlineExtendedUntil: at(72) }), at(6), deadline)).toContain("ship again until 13 Jan at 12:00 UTC");
    // An extension that has ended changes nothing.
    expect(resubmitNotice(ship({ ...late, deadlineExtendedUntil: at(5) }), at(6), deadline)).toContain("can't be shipped again");
    // The later of the ordinary window and the extension.
    expect(resubmitNotice(ship({ submittedAt: at(-30), deadlineExtendedUntil: at(72) }), at(6), deadline)).toContain("until 13 Jan at 12:00 UTC");
    expect(resubmitNotice(ship({ submittedAt: at(-30), deadlineExtendedUntil: at(12) }), at(6), deadline)).toContain("until 11 Jan at 18:00 UTC");
  });
});

describe("ending score", () => {
  const window = { start: at(0), end: at(100) };
  const review = (reviewerId: string, verdict: string, hours: number, projectId = "p") => ({ reviewerId, verdict, projectId, at: at(hours) });

  test("needs both dates in order", () => {
    expect(scoringWindow({})).toBeNull();
    expect(scoringWindow({ LOADOUT_ENDING_SCORE_START: "2027-01-02", LOADOUT_ENDING_SCORE_END: "2027-01-01" })).toBeNull();
  });

  test("a removal after the window leaves an earlier counted pass alone", () => {
    const rows = endingScores(
      [review("a", "first_pass_approved", 10), review("a", "first_pass_approved", 150), review("b", "needs_changes", 20)],
      [{ reviewerId: "a", projectId: "p", at: at(160) }],
      window,
    );
    expect(rows.map((row) => [row.reviewerId, row.points, row.rank])).toEqual([["a", 3, 1], ["b", 1, 2]]);
  });
});

describe("time per file and per commit", () => {
  test("counts gaps up to two minutes and hides folders outside the project", () => {
    const report = aggregateFileTime(
      [
        { time: 0, project: "app", entity: "/home/someone/app/src/a.ts" },
        { time: 60, project: "app", entity: "C:\\Users\\someone\\notes\\plan.md" },
        { time: 1000, project: "other", entity: "/x/y" },
      ],
      ["app"],
    );
    expect(report.files).toEqual([
      { path: "notes/plan.md", seconds: 120, inProject: false },
      { path: "src/a.ts", seconds: 60, inProject: true },
    ]);
    expect(report.totalSeconds).toBe(180);
  });

  test("tracked time is unknown for the oldest commit and before the spans read", () => {
    const commits: { date: string; tracked?: number }[] = ["1970-01-01T00:00:00Z", "1970-01-01T00:10:00Z", "1970-01-01T00:20:00Z"].map((date) => ({ date }));
    attachTrackedTime(commits, mergeSpans([{ start: 700, end: 900 }, { start: 800, end: 1000 }]), 600);
    expect(commits.map((commit) => commit.tracked)).toEqual([undefined, undefined, 300]);
  });

  test("commit sizes are read only with a GitHub token", async () => {
    const result = { provider: "github", repo: "a/b", commits: [{ sha: "a".repeat(40) }] } as unknown as CommitResult;
    let calls = 0;
    const fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ stats: { additions: 900, deletions: 2 } }));
    }) as unknown as typeof globalThis.fetch;
    await attachCommitStats(result, 20, { fetch, env: {} as NodeJS.ProcessEnv });
    expect(calls).toBe(0);
    await attachCommitStats(result, 20, { fetch, env: { LOADOUT_GITHUB_TOKEN: "test" } as unknown as NodeJS.ProcessEnv });
    expect(result.commits[0]).toMatchObject({ additions: 900, deletions: 2 });
  });
});
