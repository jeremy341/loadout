import { expect, test } from "bun:test";
import { queueSubmissionStamp, takeSubmissionStamp } from "./submission-stamp";

test("the destination consumes a successful submission only for the matching project", () => {
  queueSubmissionStamp("project-one");

  expect(takeSubmissionStamp("project-two")).toBe(false);
  expect(takeSubmissionStamp("project-one")).toBe(true);
  expect(takeSubmissionStamp("project-one")).toBe(false);
});

test("a subsequent successful submission can play again", () => {
  queueSubmissionStamp("project-one");
  expect(takeSubmissionStamp("project-one")).toBe(true);

  queueSubmissionStamp("project-one");
  expect(takeSubmissionStamp("project-one")).toBe(true);
});

test("a marker nobody picks up within ten seconds is dropped", () => {
  queueSubmissionStamp("project-one", 1_000);
  expect(takeSubmissionStamp("project-one", 1_000 + 10_001)).toBe(false);

  queueSubmissionStamp("project-one", 1_000);
  expect(takeSubmissionStamp("project-one", 1_000 + 9_999)).toBe(true);
});
