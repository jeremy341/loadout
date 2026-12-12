import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";
import * as realNavigation from "next/navigation";
import * as realCache from "next/cache";
import type { AdminAccess } from "../lib/roles";

const real = { guard: { ...realGuard }, navigation: { ...realNavigation }, cache: { ...realCache } };
const access = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
  isOwner: true, isReviewer: true, isHelper: false, isFulfiller: false,
  canSecondPass: true, canEditSubmission: true, canFraudReview: true, canAiDraft: true,
  canOpenFullQueue: true, reviewQueues: "both",
} as AdminAccess;
const redirects: string[] = [];
const requiredPages: string[] = [];
let denyOwnerWrites = false;

mock.module("../lib/guard", () => ({
  ...real.guard,
  requirePage: async (requirement: string = "staff") => {
    requiredPages.push(requirement);
    if (denyOwnerWrites) throw new Error("denied for test");
    return access;
  },
}));
mock.module("next/navigation", () => ({
  ...real.navigation,
  redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); },
}));
mock.module("next/cache", () => ({ ...real.cache, revalidatePath: () => {} }));

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/navigation", () => real.navigation);
  mock.module("next/cache", () => real.cache);
  mock.restore();
});
const communityGoalForm = () => {
  const data = new FormData();
  data.set("id", "goal-id");
  data.set("key", "weekly-builds");
  data.set("title", "Weekly builds");
  data.set("body", "A shared goal for the community.");
  data.set("current", "0");
  data.set("target", "12");
  data.set("endsAt", "");
  data.set("closedAt", "");
  return data;
};

const actions = await import("./actions-content");

describe("database Community Goals actions", () => {
  beforeEach(() => { redirects.length = 0; requiredPages.length = 0; denyOwnerWrites = false; });

  test("create, edit, and delete each stop at the owner server guard when denied", async () => {
    const goalActions = actions as unknown as {
      createCommunityGoal?: (data: FormData) => Promise<void>;
      updateCommunityGoal?: (data: FormData) => Promise<void>;
      deleteCommunityGoal?: (data: FormData) => Promise<void>;
    };
    const writes = [goalActions.createCommunityGoal, goalActions.updateCommunityGoal, goalActions.deleteCommunityGoal];
    for (const write of writes) expect(write).toBeTypeOf("function");
    if (!writes.every((write): write is (data: FormData) => Promise<void> => typeof write === "function")) return;

    denyOwnerWrites = true;
    for (const write of writes) {
      requiredPages.length = 0;
      await expect(write(communityGoalForm())).rejects.toThrow("denied for test");
      expect(requiredPages).toEqual(["owner"]);
    }
  });
});
