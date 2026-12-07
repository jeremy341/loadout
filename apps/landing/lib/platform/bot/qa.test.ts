import { describe, expect, test } from "bun:test";
import { QA_RETENTION_DAYS, qaRetentionCutoff } from "./qa";

describe("QA retention", () => {
  test("uses a pure 90-day cutoff for confirmed answers", () => {
    const now = new Date("2026-12-07T00:00:00.000Z");
    expect(QA_RETENTION_DAYS).toBe(90);
    expect(qaRetentionCutoff(now).toISOString()).toBe("2026-09-08T00:00:00.000Z");
  });
});
