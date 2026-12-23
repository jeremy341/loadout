import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "./guard";
import * as realCache from "next/cache";
import * as realHeaders from "next/headers";
import * as realReviewData from "@/lib/platform/review-data";
import type { AdminAccess } from "./roles";
import { redirectErrorMessage, redirectTarget } from "./redirectTarget";
import { CHANGED_UNDER_FORM, settleLeftVerdict } from "./verdictLeave";

const real = { guard: { ...realGuard }, cache: { ...realCache }, headers: { ...realHeaders }, reviewData: { ...realReviewData } };

let access: AdminAccess;
mock.module("./guard", () => ({ ...realGuard, requirePage: async () => access, requireGuidelinesAck: async () => {} }));
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
mock.module("@/lib/platform/review-data", () => ({ ...realReviewData, listDeskShips: async () => [], listPersonNames: async () => new Map(), listShipAudits: async () => [] }));

const savedEnv = { accounts: process.env.LOADOUT_LOCAL_TEST_ACCOUNTS, node: process.env.NODE_ENV };
process.env.LOADOUT_LOCAL_TEST_ACCOUNTS = "true";
(process.env as Record<string, string | undefined>).NODE_ENV = "test";

afterAll(() => {
  mock.module("./guard", () => real.guard);
  mock.module("next/cache", () => real.cache);
  mock.module("next/headers", () => real.headers);
  mock.module("@/lib/platform/review-data", () => real.reviewData);
  mock.restore();
  const put = (key: string, value: string | undefined) => (value === undefined ? delete process.env[key] : (process.env[key] = value));
  put("LOADOUT_LOCAL_TEST_ACCOUNTS", savedEnv.accounts);
  put("NODE_ENV", savedEnv.node);
});

const actions = await import("../app/actions-review");
const { store } = await import("./sample/store");
const { getProject } = await import("./db");

const SHIP = 2043; // software, first pass, nobody reviewing

const verdict = () => {
  const fd = new FormData();
  fd.set("projectId", String(SHIP));
  fd.set("verdict", "needs_changes");
  fd.set("note", "Add the build steps to the README.");
  return fd;
};

beforeEach(() => {
  store.overrides.clear();
  access = {
    session: { slackId: "ada", personId: "ada", name: "ada" },
    isOwner: false,
    isReviewer: true,
    canSecondPass: false,
    canOpenFullQueue: true,
    canEditSubmission: false,
    canFraudReview: false,
    reviewQueues: "both",
  } as AdminAccess;
});

describe("a verdict left waiting when the reviewer leaves the ship", () => {
  test("it is sent, and the ship moves", async () => {
    await actions.claimForReview(SHIP);
    const notice = await settleLeftVerdict({
      shipId: SHIP,
      openedAt: `/review/${SHIP}`,
      now: "/review/2042",
      claim: Promise.resolve(true),
      send: () => actions.sendVerdictOnLeave(verdict()),
    });
    expect(notice).toEqual({ ok: true, shipId: SHIP, message: "Verdict sent." });
    expect((await getProject(SHIP))?.project.status).toBe("needs_changes");
  });

  test("a refusal comes back as a message instead of moving the reviewer", async () => {
    // No claim was taken, so the verdict is refused.
    const result = await actions.sendVerdictOnLeave(verdict());
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toStartWith("Start reviewing first");
    expect((await getProject(SHIP))?.project.status).toBe("shipped");
  });

  test("nothing is sent when the ship changed under the form, or the claim was refused", async () => {
    let sent = 0;
    const send = async () => {
      sent += 1;
      return { ok: true as const };
    };
    const held = await settleLeftVerdict({ shipId: SHIP, openedAt: "/review/1", now: "/review/1", claim: Promise.resolve(true), send });
    const refused = await settleLeftVerdict({ shipId: SHIP, openedAt: "/review/1", now: "/review", claim: Promise.resolve(false), send });
    expect(held).toEqual({ ok: false, shipId: SHIP, message: CHANGED_UNDER_FORM });
    expect(refused.ok).toBe(false);
    expect(sent).toBe(0);
  });

  test("the address and error of a redirect are read from its digest", () => {
    const err = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/review/7?error=On%20hold%3B%20release%20it.;307;" });
    expect(redirectTarget(err)).toBe("/review/7?error=On%20hold%3B%20release%20it.");
    expect(redirectErrorMessage(err)).toBe("On hold; release it.");
    expect(redirectTarget(new Error("boom"))).toBeNull();
  });
});
