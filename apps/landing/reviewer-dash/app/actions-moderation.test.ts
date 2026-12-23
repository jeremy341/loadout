import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";
import * as realHeaders from "next/headers";
import * as realNavigation from "next/navigation";
import * as realCache from "next/cache";
import * as realSession from "@/lib/platform/session";
import * as realPlatformDb from "@/lib/platform/db";
import * as realModeration from "@/lib/platform/moderation-data";
import type { AdminAccess } from "../lib/roles";
import { allProposals, allReports } from "../lib/sample/moderation-data";

const testEnv: Record<string, string | undefined> = process.env;

const real = { guard: { ...realGuard }, headers: { ...realHeaders }, navigation: { ...realNavigation }, cache: { ...realCache }, session: { ...realSession }, db: { ...realPlatformDb }, moderation: { ...realModeration } };
const access = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
  isOwner: true, isReviewer: true, isHelper: false, isFulfiller: false,
  canSecondPass: true, canEditSubmission: true, canFraudReview: true,
  canOpenFullQueue: true, reviewQueues: "both",
} as AdminAccess;
const redirects: string[] = [];
const decideBanProposal = mock(async () => ({ ok: false as const, message: "That ban proposal was not found." }));
const decideReport = mock(async () => ({ ok: false as const, message: "That report was not found." }));

mock.module("../lib/guard", () => ({ ...real.guard, requirePage: async () => access }));
mock.module("next/headers", () => ({ ...real.headers, headers: async () => new Headers({ referer: "https://review.loadout.test/players/u-test-builder" }) }));
mock.module("next/navigation", () => ({ ...real.navigation, redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); } }));
mock.module("next/cache", () => ({ ...real.cache, revalidatePath: () => {} }));
mock.module("@/lib/platform/session", () => ({ ...real.session, readViewer: async () => ({ id: "owner-id", email: "owner@loadout.test", displayName: "Owner", access }), ownerEmails: () => ["owner@loadout.test"] }));
mock.module("@/lib/platform/db", () => ({ ...real.db, databaseConfigured: () => true }));
mock.module("@/lib/platform/moderation-data", () => ({ ...real.moderation, decideBanProposal, decideReport }));

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/headers", () => real.headers);
  mock.module("next/navigation", () => real.navigation);
  mock.module("next/cache", () => real.cache);
  mock.module("@/lib/platform/session", () => real.session);
  mock.module("@/lib/platform/db", () => real.db);
  mock.module("@/lib/platform/moderation-data", () => real.moderation);
  mock.restore();
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});
const saved = { node: testEnv.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);
const actions = await import("./actions-moderation");

beforeEach(() => {
  testEnv.NODE_ENV = "production";
  process.env.LOADOUT_REVIEWER_SAMPLES = "1";
  redirects.length = 0;
  decideBanProposal.mockClear();
  decideReport.mockClear();
});

describe("sample moderation action", () => {
  test("production refuses a sample ban decision before calling the database writer", async () => {
    const sample = allProposals().find((row) => row.user_id.startsWith("u-") && row.status === "pending");
    expect(sample).toBeDefined();
    const form = new FormData();
    form.set("id", String(sample!.id));
    await expect(actions.confirmBanProposal(form)).rejects.toThrow("REDIRECT");
    expect(new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error")).toContain("Not available yet");
    expect(decideBanProposal).not.toHaveBeenCalled();
    expect(allProposals().find((row) => row.id === sample!.id)?.status).toBe("pending");
  });
});

test("production refuses a sample report decision before calling the database writer", async () => {
  const sample = allReports().find((row) => row.target_id.startsWith("u-"));
  expect(sample).toBeDefined();
  const form = new FormData();
  form.set("id", String(sample!.id));
  form.set("action", "dismiss");
  await expect(actions.resolveReport(form)).rejects.toThrow("REDIRECT");
  expect(new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error")).toContain("Not available yet");
  expect(decideReport).not.toHaveBeenCalled();
});

test("the builder Notify form sends nothing to a sample builder, and says so", async () => {
  const form = new FormData();
  form.set("userId", "u-test-builder");
  form.set("title", "Review update");
  form.set("body", "Your submission is ready for another look.");
  await expect(actions.sendNotification(form)).rejects.toThrow("REDIRECT");
  const destination = new URL(redirects.at(-1)!, "https://review.loadout.test");
  expect(destination.pathname).toBe("/players/u-test-builder");
  expect(destination.searchParams.get("error")).toContain("not sent");
  // Everyone needs its tick box.
  const broadcast = new FormData();
  broadcast.set("audience", "everyone");
  broadcast.set("title", "Hello");
  broadcast.set("body", "Everyone");
  await expect(actions.sendNotification(broadcast)).rejects.toThrow("REDIRECT");
  expect(new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error")).toContain("Tick the box");
  expect(destination.searchParams.has("sent")).toBe(false);
});
