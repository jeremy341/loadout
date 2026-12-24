import { describe, expect, test } from "bun:test";
import { queueProgress } from "./ReviewQueue";

describe("the public queue's progress bar", () => {
  test("is full at the front of the queue and nearly empty at the back", () => {
    expect(queueProgress(1, 10)).toBe(10);
    expect(queueProgress(10, 10)).toBe(1);
  });
});
