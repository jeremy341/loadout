import { describe, expect, test } from "bun:test";
import { UNDO_SECONDS } from "../app/_components/ReviewVerdictBar";

describe("the verdict countdown", () => {
  test("a verdict waits 5 seconds, with Undo, before it is sent", () => {
    expect(UNDO_SECONDS).toBe(5);
  });
});
