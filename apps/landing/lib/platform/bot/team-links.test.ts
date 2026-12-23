import { describe, expect, test } from "bun:test";
import { checkHref, reviewDeskBase, signedReply } from "./outbox";

describe("review desk links and signed replies", () => {
  test("the desk base is the first review host, or nothing", () => {
    expect(reviewDeskBase({})).toBeNull();
    expect(reviewDeskBase({ LOADOUT_REVIEW_HOST: "review.a.test, review.b.test" })).toBe("https://review.a.test");
    expect(reviewDeskBase({ LOADOUT_REVIEW_HOST: "evil.test/path" })).toBeNull();
  });

  test("a link is allowed under the desk and nowhere else", () => {
    expect(checkHref("https://review.a.test/reports/1", "", "https://review.a.test").ok).toBe(true);
    expect(checkHref("https://review.a.test.evil.test/reports/1", "", "https://review.a.test").ok).toBe(false);
    expect(checkHref("https://review.a.test/reports/1", "").ok).toBe(false);
  });

  test("a reply carries its author's Slack id, or says a helper", () => {
    expect(signedReply("U0000000005", "hi")).toBe("[by:U0000000005] hi");
    expect(signedReply(undefined, "hi")).toBe("[by:helper] hi");
  });
});
