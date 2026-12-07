import { describe, expect, test } from "bun:test";
import { announceApproval, announcesVerdict, verdictPostConfig } from "./review-posts";

describe("announcesVerdict", () => {
  test("only a final approval posts", () => {
    expect(announcesVerdict("approve", { final: true, reroute: false })).toBe(true);
  });

  test("a first-pass approval is parked, so it does not post", () => {
    expect(announcesVerdict("approve", { final: false, reroute: false })).toBe(false);
  });

  test("an approval that overturns a ban proposal goes back to the second pass, so it does not post", () => {
    expect(announcesVerdict("approve", { final: true, reroute: true })).toBe(false);
  });

  test("needs-changes, a ban and a ban proposal never post", () => {
    expect(announcesVerdict("needs_changes", { final: true, reroute: false })).toBe(false);
    expect(announcesVerdict("banned", { final: true, reroute: false })).toBe(false);
    expect(announcesVerdict("banned", { final: false, reroute: false })).toBe(false);
  });
});

describe("verdictPostConfig", () => {
  const on = { LOADOUT_REVIEW_VERDICT_POSTS: "on", LOADOUT_REVIEW_CHANNEL_ID: "C0123456789" };

  test("off unless the switch is exactly on and the channel is a channel id", () => {
    expect(verdictPostConfig({})).toBeNull();
    expect(verdictPostConfig({ ...on, LOADOUT_REVIEW_VERDICT_POSTS: "true" })).toBeNull();
    expect(verdictPostConfig({ ...on, LOADOUT_REVIEW_CHANNEL_ID: "U0123456789" })).toBeNull();
    expect(verdictPostConfig(on)).toEqual({ channelId: "C0123456789" });
  });
});

describe("announceApproval", () => {
  test("does nothing and does not touch the database while the switch is off", async () => {
    await expect(announceApproval({ id: "ship1", title: "t", ownerId: "p1" }, new Date(), {})).resolves.toBeUndefined();
  });
});
