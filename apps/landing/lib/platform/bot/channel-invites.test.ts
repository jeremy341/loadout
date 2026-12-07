import { describe, expect, test } from "bun:test";
import { backfillMayApply, channelInvitesOn, inviteDedupe, inviteKind, parseBackfillArgs, slackIdJustSet } from "./channel-invites";

describe("invite kinds and dedupe keys", () => {
  test("the kinds are the two the bot reads", () => {
    expect(inviteKind("main")).toBe("channel-invite:main");
    expect(inviteKind("review")).toBe("channel-invite:review");
  });

  test("one dedupe key per person and channel, so the live queue and the backfill never double up", () => {
    expect(inviteDedupe("main", "p1")).toBe("channel-invite:main:p1");
    expect(inviteDedupe("review", "p1")).toBe("channel-invite:review:p1");
    expect(inviteDedupe("main", "p1")).not.toBe(inviteDedupe("review", "p1"));
  });
});

describe("the switch", () => {
  test("only the exact word on turns invites on", () => {
    expect(channelInvitesOn({ LOADOUT_CHANNEL_INVITES: "on" })).toBe(true);
    for (const value of ["", "ON", "true", "1", " on"]) expect(channelInvitesOn({ LOADOUT_CHANNEL_INVITES: value })).toBe(false);
    expect(channelInvitesOn({})).toBe(false);
  });
});

describe("slackIdJustSet", () => {
  test("true only when the stored id went from empty to set", () => {
    expect(slackIdJustSet(null, "U12345678")).toBe(true);
    expect(slackIdJustSet(undefined, "U12345678")).toBe(true);
    expect(slackIdJustSet("", "U12345678")).toBe(true);
  });

  test("false when the id was already set, even to a different one", () => {
    expect(slackIdJustSet("U12345678", "U12345678")).toBe(false);
    expect(slackIdJustSet("U11111111", "U22222222")).toBe(false);
  });
});

describe("backfill arguments", () => {
  test("a dry run by default, for main or review", () => {
    expect(parseBackfillArgs(["main"])).toEqual({ ok: true, value: { channel: "main", apply: false, list: false } });
    expect(parseBackfillArgs(["review", "--apply"])).toEqual({ ok: true, value: { channel: "review", apply: true, list: false } });
  });

  test("anything else is refused", () => {
    for (const argv of [[], ["--apply"], ["both"], ["main", "review"], ["main", "--dry-run"]]) {
      expect(parseBackfillArgs(argv).ok).toBe(false);
    }
  });
});

describe("backfillMayApply", () => {
  test("a dry run never needs the switch", () => {
    expect(backfillMayApply({ apply: false }, {})).toEqual({ ok: true, value: true });
  });

  test("--apply is refused unless the switch is exactly on", () => {
    expect(backfillMayApply({ apply: true }, {}).ok).toBe(false);
    expect(backfillMayApply({ apply: true }, { LOADOUT_CHANNEL_INVITES: "yes" }).ok).toBe(false);
    expect(backfillMayApply({ channel: "review", apply: true }, { LOADOUT_CHANNEL_INVITES: "on" })).toEqual({ ok: true, value: true });
  });
});

test("Slack ids are listed only when explicitly requested", () => {
  expect(parseBackfillArgs(["main"])).toMatchObject({ value: { list: false } });
  expect(parseBackfillArgs(["review", "--apply", "--list"])).toEqual({ ok: true, value: { channel: "review", apply: true, list: true } });
});
