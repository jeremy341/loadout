import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realGuard from "./guard";
import * as realHeaders from "next/headers";
import * as realNavigation from "next/navigation";
import * as realReviewActions from "@/lib/platform/review-actions";
import * as realReviewData from "@/lib/platform/review-data";
import type { AdminAccess } from "./roles";

// A mock patches the module's own namespace in place, so the imports above change once a mock is installed. These plain copies are
// taken first and are what afterAll puts back.
const real = {
  guard: { ...realGuard },
  navigation: { ...realNavigation },
  headers: { ...realHeaders },
  reviewActions: { ...realReviewActions },
  reviewData: { ...realReviewData },
};

// The review actions decide who may claim, unship and send back. They run here against the sample store with the sign-in and the
// platform's real-ship actions mocked, so the tests can drive a role and read what the action did to the ship. The real exports are
// spread in so other test files in the same bun process still see everything those modules export.
let access: AdminAccess;
const redirects: string[] = [];
const unshipReal = mock(async () => ({ status: "saved" as const, message: "ok" }));
const calls: string[] = [];
const claimReal = mock(async () => {
  calls.push("claim");
  return { status: "saved" as const, message: "ok" };
});
const decideReal = mock(async () => {
  calls.push("decide");
  return { status: "saved" as const, message: "ok" };
});

mock.module("./guard", () => ({
  ...realGuard,
  requirePage: async () => access,
  requireGuidelinesAck: async () => {},
}));
mock.module("next/navigation", () => ({
  ...realNavigation,
  redirect: (url: string): never => {
    redirects.push(url);
    throw new Error(`REDIRECT ${url}`);
  },
}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
mock.module("@/lib/platform/review-actions", () => ({ ...realReviewActions, unshipProject: unshipReal, claimShip: claimReal, decideJournal: decideReal }));
// No database: the desk reads its real ships from review-data, so the tests give it none and run on the sample ships alone.
mock.module("@/lib/platform/review-data", () => ({ ...realReviewData, listDeskShips: async () => [], listPersonNames: async () => new Map(), listShipAudits: async () => [] }));

// The sample ships exist only when local test accounts are on (reviewer-dash/lib/real.ts sampleShipsOn), so the test switches them on
// itself instead of relying on the shell it is run from, and puts the variables back afterwards.
const savedEnv = { accounts: process.env.LOADOUT_LOCAL_TEST_ACCOUNTS, node: process.env.NODE_ENV, sample: process.env.LOADOUT_REVIEW_SAMPLE_SHIPS };
process.env.LOADOUT_LOCAL_TEST_ACCOUNTS = "true";
(process.env as Record<string, string | undefined>).NODE_ENV = "test";
delete process.env.LOADOUT_REVIEW_SAMPLE_SHIPS;

afterAll(() => {
  // mock.module replacements outlive this file inside one bun process, and mock.restore only undoes spies. Put the real modules back,
  // or a test file that runs after this one would call the mocked claim, decide and unship actions.
  mock.module("./guard", () => real.guard);
  mock.module("next/navigation", () => real.navigation);
  mock.module("next/headers", () => real.headers);
  mock.module("@/lib/platform/review-actions", () => real.reviewActions);
  mock.module("@/lib/platform/review-data", () => real.reviewData);
  mock.restore();
  const put = (key: string, value: string | undefined) => (value === undefined ? delete process.env[key] : (process.env[key] = value));
  put("LOADOUT_LOCAL_TEST_ACCOUNTS", savedEnv.accounts);
  put("NODE_ENV", savedEnv.node);
  put("LOADOUT_REVIEW_SAMPLE_SHIPS", savedEnv.sample);
});

const actions = await import("../app/actions-review");
const { store } = await import("./sample/store");
const { getProject, getStaffSettings } = await import("./db");

const FIRST_PASS_FREE = 2043; // software, shipped, nobody reviewing
const FIRST_PASS_HARDWARE = 2042; // hardware, shipped, nobody reviewing
const FINAL_PASS = 2049; // software, second_review
const HELD = 2050; // hardware, second_review, on hold

function viewer(over: Partial<AdminAccess> & { handle?: string } = {}): AdminAccess {
  const { handle = "ada", ...rest } = over;
  return {
    session: { slackId: handle },
    isOwner: false,
    isReviewer: true,
    canSecondPass: false,
    canOpenFullQueue: false,
    canEditSubmission: false,
    canAiDraft: false,
    canFraudReview: false,
    reviewQueues: "both",
    ...rest,
  } as AdminAccess;
}

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const statusOf = async (id: number) => (await getProject(id))?.project.status;
const holderOf = async (id: number) => (await getProject(id))?.project.reviewing_by;
const ownerHandle = async (id: number) => (await getProject(id))?.project.users?.slack_id ?? "";

beforeEach(() => {
  redirects.length = 0;
  calls.length = 0;
  store.overrides.clear();
  unshipReal.mockClear();
  access = viewer();
});

describe("claimForReview", () => {
  test("a reviewer claims a free ship", async () => {
    expect(await actions.claimForReview(FIRST_PASS_FREE)).toEqual({ ok: true });
    expect(await holderOf(FIRST_PASS_FREE)).toBe("ada");
  });

  test("taking a claim you already hold is fine", async () => {
    await actions.claimForReview(FIRST_PASS_FREE);
    expect(await actions.claimForReview(FIRST_PASS_FREE)).toEqual({ ok: true });
  });

  test("a second reviewer can't take a live claim, and the first keeps it", async () => {
    await actions.claimForReview(FIRST_PASS_FREE);
    access = viewer({ handle: "bob" });
    const result = await actions.claimForReview(FIRST_PASS_FREE);
    expect(result).toEqual({ ok: false, message: "ada is already reviewing this." });
    expect(await holderOf(FIRST_PASS_FREE)).toBe("ada");
  });

  test("an owner set to not review (no_review) can't claim", async () => {
    access = viewer({ isOwner: true, isReviewer: false, canSecondPass: false });
    expect(await actions.claimForReview(FIRST_PASS_FREE)).toEqual({ ok: false, message: "Your account is set to not review." });
    expect(await holderOf(FIRST_PASS_FREE)).toBe("");
  });

  test("a reviewer limited to the other queue can't claim", async () => {
    access = viewer({ reviewQueues: "hardware" });
    expect(await actions.claimForReview(FIRST_PASS_FREE)).toEqual({ ok: false, message: "This project isn't in your review queue." });
    access = viewer({ reviewQueues: "software" });
    expect((await actions.claimForReview(FIRST_PASS_HARDWARE)).ok).toBe(false);
    expect(await holderOf(FIRST_PASS_FREE)).toBe("");
  });

  test("nobody claims their own project, an owner included", async () => {
    access = viewer({ handle: await ownerHandle(FIRST_PASS_FREE), isOwner: true, canSecondPass: true });
    const result = await actions.claimForReview(FIRST_PASS_FREE);
    expect(result).toEqual({ ok: false, message: "You can't review a project you own or collaborate on." });
    expect(await holderOf(FIRST_PASS_FREE)).toBe("");
  });

  test("a ship on hold can't be claimed", async () => {
    access = viewer({ isOwner: true, canSecondPass: true });
    const result = await actions.claimForReview(HELD);
    expect(result.ok).toBe(false);
    expect(await holderOf(HELD)).toBe("");
  });

  test("a bad id is not found", async () => {
    expect(await actions.claimForReview(0)).toEqual({ ok: false, message: "Project not found." });
    expect(await actions.claimForReview(99999)).toEqual({ ok: false, message: "Project not found." });
  });
});

describe("unshipProject (M1)", () => {
  const unship = () => actions.unshipProject(form({ projectId: String(FINAL_PASS), reason: "Needs a fresh start." }));

  test("a plain reviewer is refused and the ship is untouched", async () => {
    await expect(unship()).rejects.toThrow(/REDIRECT .*error=/);
    expect(redirects[0]).toContain(encodeURIComponent("Only an owner or a final reviewer can unship a ship."));
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("an owner set to not review is refused", async () => {
    access = viewer({ isOwner: true, isReviewer: false });
    await expect(unship()).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("a final reviewer limited to the other queue is refused", async () => {
    access = viewer({ canSecondPass: true, reviewQueues: "hardware" });
    await expect(unship()).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("the project's own owner is refused", async () => {
    access = viewer({ handle: await ownerHandle(FINAL_PASS), canSecondPass: true });
    await expect(unship()).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("a ship that is not in a final stage can't be unshipped", async () => {
    access = viewer({ canSecondPass: true });
    await expect(actions.unshipProject(form({ projectId: String(FIRST_PASS_FREE), reason: "x" }))).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FIRST_PASS_FREE)).toBe("shipped");
  });

  test("a final reviewer unships a sample ship and goes back to the queue", async () => {
    access = viewer({ canSecondPass: true });
    await expect(unship()).rejects.toThrow("REDIRECT /review");
    expect(await statusOf(FINAL_PASS)).toBe("draft");
  });

  test("a reason is still required", async () => {
    access = viewer({ canSecondPass: true });
    await expect(actions.unshipProject(form({ projectId: String(FINAL_PASS), reason: "  " }))).rejects.toThrow(/REDIRECT .*error=/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });
});

describe("sendBackToFirstPass (M1)", () => {
  const sendBack = (id = FINAL_PASS) => actions.sendBackToFirstPass(form({ projectId: String(id), reason: "Not sure about the hours." }));

  test("a plain reviewer is refused", async () => {
    await expect(sendBack()).rejects.toThrow(/REDIRECT .*error=/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("an owner set to not review is refused", async () => {
    access = viewer({ isOwner: true, isReviewer: false });
    await expect(sendBack()).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("not on your own project", async () => {
    access = viewer({ handle: await ownerHandle(FINAL_PASS), canSecondPass: true });
    await expect(sendBack()).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FINAL_PASS)).toBe("second_review");
  });

  test("only a ship awaiting its final pass", async () => {
    access = viewer({ canSecondPass: true });
    await expect(sendBack(FIRST_PASS_FREE)).rejects.toThrow(/REDIRECT/);
    expect(await statusOf(FIRST_PASS_FREE)).toBe("shipped");
  });

  test("a final reviewer sends it back to the first pass", async () => {
    access = viewer({ canSecondPass: true });
    await expect(sendBack()).rejects.toThrow("REDIRECT /review");
    expect(await statusOf(FINAL_PASS)).toBe("shipped");
  });
});

describe("setJournalHours takes the claim the form would", () => {
  const REAL_SHIP = 100001;
  const decide = (id: number) => actions.setJournalHours(form({ projectId: String(id), journalId: "3", hours: "2", deflationReason: "x" }));

  test("a real ship's journal decision claims the ship first, then decides", async () => {
    await expect(decide(REAL_SHIP)).rejects.toThrow(`REDIRECT /review/${REAL_SHIP}`);
    expect(calls).toEqual(["claim", "decide"]);
  });

  test("a sample ship's journal hours need no claim", async () => {
    await decide(FIRST_PASS_FREE).catch(() => undefined);
    expect(calls).toEqual([]);
  });
});

describe("the verdict redirect and Next land on the same ship", () => {
  test("after a verdict the redirect is the page's Next target", async () => {
    const { nextReviewId } = await import("./db");
    const { nextReviewArgs, nextReviewHref } = await import("./reviewNext");
    await actions.claimForReview(FIRST_PASS_FREE);
    // What the Next button on the page asks, before the verdict changes the ship.
    const expected = nextReviewHref(await nextReviewId(nextReviewArgs(access, "ada", FIRST_PASS_FREE, "shipped")));
    await expect(
      actions.reviewProject(form({ projectId: String(FIRST_PASS_FREE), verdict: "needs_changes", note: "Please add build steps to the README." })),
    ).rejects.toThrow(`REDIRECT ${expected}`);
    expect(await statusOf(FIRST_PASS_FREE)).toBe("needs_changes");
  });

  test("a verdict without a claim is refused and changes nothing", async () => {
    await expect(
      actions.reviewProject(form({ projectId: String(FIRST_PASS_FREE), verdict: "needs_changes", note: "Please add build steps to the README." })),
    ).rejects.toThrow(/REDIRECT .*error=/);
    expect(await statusOf(FIRST_PASS_FREE)).toBe("shipped");
  });
});

describe("reviewer action feedback", () => {
  test("dismissing the macro prompt persists the dismissed state", async () => {
    const previous = store.settings.get("ada");
    store.settings.delete("ada");
    try {
      expect(await actions.dismissReviewerMacroPrompt()).toEqual({ ok: true });
      expect((await getStaffSettings("ada")).reviewMacroPromptDismissed).toBe(true);
    } finally {
      if (previous) store.settings.set("ada", previous);
      else store.settings.delete("ada");
    }
  });

  test("the unavailable hours cutoff reports that it did not run", async () => {
    await expect(
      actions.extendHoursCutoff(form({ projectId: String(FIRST_PASS_FREE), since: "2026-01-01", note: "x" })),
    ).rejects.toThrow(/REDIRECT/);
    const destination = new URL(redirects.at(-1)!, "http://localhost");
    expect(destination.pathname).toBe(`/review/${FIRST_PASS_FREE}`);
    expect(destination.searchParams.get("error")).toBeTruthy();
  });
});
