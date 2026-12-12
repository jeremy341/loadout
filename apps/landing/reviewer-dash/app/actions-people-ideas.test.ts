import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";
import * as realNavigation from "next/navigation";
import type { AdminAccess } from "../lib/roles";
import { content } from "../lib/sample/content-data";

const testEnv: Record<string, string | undefined> = process.env;

const real = { guard: { ...realGuard }, navigation: { ...realNavigation } };
const access = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
  isOwner: true, isReviewer: true, isHelper: false, isFulfiller: false,
  canSecondPass: true, canEditSubmission: true, canFraudReview: true, canAiDraft: true,
  canOpenFullQueue: true, reviewQueues: "both",
} as AdminAccess;
const redirects: string[] = [];

mock.module("../lib/guard", () => ({ ...real.guard, requirePage: async () => access }));
mock.module("next/navigation", () => ({
  ...real.navigation,
  redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); },
}));

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/navigation", () => real.navigation);
  mock.restore();
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});
const saved = { node: testEnv.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);

const actions = await import("./actions-people");

function ideaForm(extra: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("ideaId", "9001");
  data.set("reason", "Off topic");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return data;
}
const noticeError = (): string | null => new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error");

describe("sample Ideas moderation actions", () => {
  const idea = { id: 9001, banned_at: null as string | null, ban_reason: "", ban_by: "" };
  beforeEach(() => {
    redirects.length = 0;
    Object.assign(idea, { banned_at: null, ban_reason: "", ban_by: "" });
    content.ideas.push(idea as never);
  });
  afterAll(() => {
    const at = content.ideas.indexOf(idea as never);
    if (at >= 0) content.ideas.splice(at, 1);
  });

  test("production refuses to remove an idea, even with the sample preview flag", async () => {
    for (const flag of [undefined, "1"]) {
      testEnv.NODE_ENV = "production";
      if (flag) process.env.LOADOUT_REVIEWER_SAMPLES = flag;
      else delete process.env.LOADOUT_REVIEWER_SAMPLES;
      await expect(actions.banIdea(ideaForm())).rejects.toThrow("REDIRECT");
      expect(noticeError()).toContain("Not available yet");
      expect(idea.banned_at).toBeNull();
    }
  });

  test("production refuses to restore an idea and leaves the record alone", async () => {
    testEnv.NODE_ENV = "production";
    idea.banned_at = "2026-01-01T00:00:00.000Z";
    await expect(actions.unbanIdea(ideaForm())).rejects.toThrow("REDIRECT");
    expect(noticeError()).toContain("Not available yet");
    expect(idea.banned_at).toBe("2026-01-01T00:00:00.000Z");
  });

  test("the refusal goes back to the page that asked", async () => {
    testEnv.NODE_ENV = "production";
    await expect(actions.banIdea(ideaForm({ returnTo: "/ideas?tab=all" }))).rejects.toThrow("REDIRECT");
    expect(redirects.at(-1)!.startsWith("/ideas?tab=all")).toBe(true);
  });

  test("development still removes the sample idea", async () => {
    testEnv.NODE_ENV = "development";
    await expect(actions.banIdea(ideaForm())).rejects.toThrow("REDIRECT");
    expect(redirects.at(-1)).toBe("/ideas");
    expect(idea.banned_at).not.toBeNull();
    expect(idea.ban_reason).toBe("Off topic");
  });
});
