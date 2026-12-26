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
  canSecondPass: true, canEditSubmission: true, canFraudReview: true,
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
  mock.module("@/lib/platform/review-actions", () => realReviewActions);
  mock.module("@/lib/platform/desk-extras", () => realDeskExtras);
  mock.restore();
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});
const saved = { node: testEnv.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);

// A real ship's staff actions go to the platform, which is mocked here.
const realReviewActions = { ...(await import("@/lib/platform/review-actions")) };
const corrected: Record<string, string>[] = [];
mock.module("@/lib/platform/review-actions", () => ({
  ...realReviewActions,
  correctApprovedHours: async (_previous: unknown, data: FormData) => {
    corrected.push(Object.fromEntries(data) as Record<string, string>);
    return { status: "saved", message: "Saved. Paid 5 Ore." };
  },
  sendBackToReview: async (_previous: unknown, data: FormData) => {
    moved.push({ action: "sendBack", ...(Object.fromEntries(data) as Record<string, string>) });
    return { status: "error", message: "Refused by the platform." };
  },
}));
const moved: Record<string, string>[] = [];
const realDeskExtras = { ...(await import("@/lib/platform/desk-extras")) };
const shelve = (action: string) => async (_previous: unknown, data: FormData) => {
  moved.push({ action, ...(Object.fromEntries(data) as Record<string, string>) });
  return { status: "saved" as const, message: "Saved." };
};
mock.module("@/lib/platform/desk-extras", () => ({ ...realDeskExtras, setProjectArchived: shelve("archive"), setProjectRejected: shelve("reject") }));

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

describe("correcting a real ship's approved hours", () => {
  test("hands the form to the platform and shows its answer", async () => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ projectId: "100001", hours: "12", reason: "Second pass found more work.", hours_mate: "3" })) data.set(key, value);
    await expect(actions.deflateProjectHours(data)).rejects.toThrow("REDIRECT");
    expect(corrected).toEqual([{ ship: "100001", hours: "12", reason: "Second pass found more work.", hours_mate: "3" }]);
    const url = new URL(redirects.at(-1)!, "https://review.loadout.test");
    expect(url.pathname).toBe("/projects/100001");
    expect(url.searchParams.get("ok")).toBe("Saved. Paid 5 Ore.");
  });
});

describe("owner actions on a real ship", () => {
  beforeEach(() => { redirects.length = 0; moved.length = 0; });

  test("go to the platform with the ship and the reason, and show its answer", async () => {
    const send = async (run: (data: FormData) => Promise<void>, extra: Record<string, string> = {}) => {
      const data = new FormData();
      for (const [key, value] of Object.entries({ projectId: "100001", reason: "Not for this programme.", ...extra })) data.set(key, value);
      await expect(run(data)).rejects.toThrow("REDIRECT /projects/100001");
    };
    await send(actions.archiveProject);
    await send(actions.archiveProject, { unarchive: "1" });
    await send(actions.rejectProject);
    await send(actions.unrejectProject);
    await send(actions.reReviewProject);
    const sent = { ship: "100001", reason: "Not for this programme." };
    expect(moved).toEqual([
      { action: "archive", ...sent, archived: "1" },
      { action: "archive", ...sent, archived: "0" },
      { action: "reject", ...sent, rejected: "1" },
      { action: "reject", ...sent, rejected: "0" },
      { action: "sendBack", ...sent },
    ]);
    expect(noticeError()).toBe("Refused by the platform.");
  });
});
