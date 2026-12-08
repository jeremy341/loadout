import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";
import * as realNavigation from "next/navigation";
import * as realCache from "next/cache";
import type { AdminAccess } from "../lib/roles";
import { content } from "../lib/sample/content-data";

const real = { guard: { ...realGuard }, navigation: { ...realNavigation }, cache: { ...realCache } };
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
mock.module("next/cache", () => ({ ...real.cache, revalidatePath: () => {} }));

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/navigation", () => real.navigation);
  mock.module("next/cache", () => real.cache);
  mock.restore();
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});
const saved = { node: process.env.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);
const form = () => {
  const data = new FormData();
  data.set("level", "99999");
  data.set("title", "Test Era");
  data.set("energy_required", "0");
  return data;
};

const actions = await import("./actions-content");

describe("sample Community Goals actions", () => {
  beforeEach(() => { redirects.length = 0; });

  test("production refuses a sample write without changing the in-memory list", async () => {
    process.env.NODE_ENV = "production";
    const before = content.vault.map((row) => ({ ...row }));
    try {
      await expect(actions.addVaultLevel(form())).rejects.toThrow("REDIRECT");
      expect(content.vault).toEqual(before);
      expect(new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error")).toContain("Not available yet");
    } finally {
      content.vault.splice(0, content.vault.length, ...before);
    }
  });

  test("development keeps the in-memory sample action", async () => {
    process.env.NODE_ENV = "development";
    const before = content.vault.length;
    try {
      await expect(actions.addVaultLevel(form())).rejects.toThrow("REDIRECT");
      expect(content.vault).toHaveLength(before + 1);
      expect(redirects.at(-1)).toBe("/community-goals?saved=1");
    } finally {
      content.vault.splice(before);
    }
  });
});
