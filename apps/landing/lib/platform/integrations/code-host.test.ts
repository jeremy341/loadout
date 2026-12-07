import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { codeHostDecision, codeHostSettings, deliveryIdOf, verifyCodeHostSignature } from "./code-host";

const SECRET = "0123456789abcdef-secret";
const CHANNEL = "C0123456789";
const enc = (text: string) => new TextEncoder().encode(text);
const signed = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("codeHostSettings", () => {
  const on = { LOADOUT_CODE_HOST_NOTICES: "on", LOADOUT_CODE_HOST_SECRET: SECRET, LOADOUT_CODE_HOST_CHANNEL_ID: CHANNEL };

  test("off unless the switch is exactly on", () => {
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_NOTICES: "" })).toBeNull();
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_NOTICES: "ON" })).toBeNull();
    expect(codeHostSettings(on)).toEqual({ secret: SECRET, channelId: CHANNEL });
  });

  test("needs a secret of at least 16 characters and a channel's Slack id", () => {
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_SECRET: "short" })).toBeNull();
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_SECRET: undefined })).toBeNull();
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_CHANNEL_ID: "U0123456789" })).toBeNull();
    expect(codeHostSettings({ ...on, LOADOUT_CODE_HOST_CHANNEL_ID: "" })).toBeNull();
  });
});

describe("verifyCodeHostSignature", () => {
  const body = enc('{"zen":"hi"}');

  test("accepts the HMAC of the raw bytes", () => {
    expect(verifyCodeHostSignature({ secret: SECRET, signature: signed('{"zen":"hi"}'), body })).toBe(true);
  });

  test("refuses a changed body, a wrong secret, a missing or malformed signature, and a short secret", () => {
    expect(verifyCodeHostSignature({ secret: SECRET, signature: signed('{"zen":"ho"}'), body })).toBe(false);
    expect(verifyCodeHostSignature({ secret: SECRET, signature: signed('{"zen":"hi"}', "another-secret-value"), body })).toBe(false);
    expect(verifyCodeHostSignature({ secret: SECRET, signature: null, body })).toBe(false);
    expect(verifyCodeHostSignature({ secret: SECRET, signature: "sha256=abc", body })).toBe(false);
    expect(verifyCodeHostSignature({ secret: "short", signature: signed('{"zen":"hi"}', "short"), body })).toBe(false);
  });
});

describe("deliveryIdOf", () => {
  test("accepts a delivery id of letters, digits and dashes", () => {
    expect(deliveryIdOf("72d3162e-cc78-11e3-81ab-4c9367dc0958")).toBe("72d3162e-cc78-11e3-81ab-4c9367dc0958");
  });

  test("refuses a missing, short or oddly shaped id", () => {
    expect(deliveryIdOf(null)).toBeNull();
    expect(deliveryIdOf("short")).toBeNull();
    expect(deliveryIdOf("abc 123 def ghi")).toBeNull();
    expect(deliveryIdOf("a".repeat(81))).toBeNull();
  });
});

describe("codeHostDecision", () => {
  test("a ping is answered and nothing else", () => {
    expect(codeHostDecision("ping", { zen: "x" })).toEqual({ kind: "ping" });
  });

  test("a payload that is not an object is invalid", () => {
    expect(codeHostDecision("push", [1, 2])).toEqual({ kind: "invalid" });
    expect(codeHostDecision("push", "text")).toEqual({ kind: "invalid" });
  });

  test("an unknown event is ignored", () => {
    expect(codeHostDecision("issues", { action: "opened" })).toEqual({ kind: "ignored" });
  });

  test("a push to main becomes one line per commit with a short id", () => {
    const decision = codeHostDecision("push", {
      ref: "refs/heads/main",
      size: 2,
      commits: [
        { id: SHA, message: "Fix the thing\n\nLonger body" },
        { id: "not-a-sha", message: "Second commit" },
      ],
    });
    expect(decision).toEqual({ kind: "notice", text: "Pushed to main: 2 commits\n0123456 Fix the thing\nSecond commit" });
  });

  test("pushes to other branches, deletions and empty pushes are ignored", () => {
    expect(codeHostDecision("push", { ref: "refs/heads/feature", commits: [{ id: SHA, message: "x" }] })).toEqual({ kind: "ignored" });
    expect(codeHostDecision("push", { ref: "refs/heads/main", deleted: true, commits: [] })).toEqual({ kind: "ignored" });
    expect(codeHostDecision("push", { ref: "refs/heads/main", commits: [] })).toEqual({ kind: "ignored" });
  });

  test("the total comes from size when GitHub truncates the commit list", () => {
    const decision = codeHostDecision("push", { ref: "refs/heads/main", size: 25, commits: [{ id: SHA, message: "one" }] });
    expect(decision.kind === "notice" && decision.text.startsWith("Pushed to main: 25 commits")).toBe(true);
  });

  test("a commit message cannot ping or hide a link", () => {
    const decision = codeHostDecision("push", {
      ref: "refs/heads/main",
      commits: [{ id: SHA, message: "<!channel> <https://evil.example|read this>" }],
    });
    expect(decision.kind === "notice" && decision.text).not.toMatch(/[<>]/);
  });

  test("a merged pull request into main becomes one line with the number, title and author", () => {
    const decision = codeHostDecision("pull_request", {
      action: "closed",
      pull_request: { number: 42, title: "Add the shop", merged: true, base: { ref: "main" }, user: { login: "builder" } },
    });
    expect(decision).toEqual({ kind: "notice", text: "Merged PR #42 into main: Add the shop (by builder)" });
  });

  test("a pull request that was closed unmerged, merged into another branch, or opened is ignored", () => {
    const base = { number: 1, title: "t", user: { login: "u" } };
    expect(codeHostDecision("pull_request", { action: "closed", pull_request: { ...base, merged: false, base: { ref: "main" } } })).toEqual({ kind: "ignored" });
    expect(codeHostDecision("pull_request", { action: "closed", pull_request: { ...base, merged: true, base: { ref: "dev" } } })).toEqual({ kind: "ignored" });
    expect(codeHostDecision("pull_request", { action: "opened", pull_request: { ...base, merged: false, base: { ref: "main" } } })).toEqual({ kind: "ignored" });
  });

  test("events from bot accounts are ignored", () => {
    expect(codeHostDecision("push", { ref: "refs/heads/main", sender: { type: "Bot" }, commits: [{ id: SHA, message: "x" }] })).toEqual({ kind: "ignored" });
    const botMerge = { action: "closed", pull_request: { number: 3, title: "t", merged: true, base: { ref: "main" }, user: { login: "dependabot[bot]" } } };
    expect(codeHostDecision("pull_request", botMerge)).toEqual({ kind: "ignored" });
  });
});
