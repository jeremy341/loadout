// A production preview (LOADOUT_REVIEWER_SAMPLES=1) shows sample ships and builders, and must change none of them.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realCache from "next/cache";
import * as realNavigation from "next/navigation";
import * as realGuard from "../lib/guard";
import type { AdminAccess } from "../lib/roles";
import { content } from "../lib/sample/content-data";
import { PROJECTS } from "../lib/sample/index";
import { store } from "../lib/sample/store";

const testEnv: Record<string, string | undefined> = process.env;
const saved = { node: testEnv.NODE_ENV, samples: testEnv.LOADOUT_REVIEWER_SAMPLES };
const real = { guard: { ...realGuard }, navigation: { ...realNavigation }, cache: { ...realCache } };
const access = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
  isOwner: true, isReviewer: true, isHelper: false, isFulfiller: false,
  canSecondPass: true, canEditSubmission: true, canFraudReview: true,
  canOpenFullQueue: true, reviewQueues: "both",
} as AdminAccess;
const redirects: string[] = [];

mock.module("../lib/guard", () => ({ ...real.guard, requirePage: async () => access, requireGuidelinesAck: async () => {} }));
mock.module("next/cache", () => ({ ...real.cache, revalidatePath: () => {} }));
mock.module("next/navigation", () => ({
  ...real.navigation,
  redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); },
}));

const shop = await import("./actions-content");
const review = await import("./actions-review");
const people = await import("./actions-people");

const ship = PROJECTS.find((project) => project.status === "shipped" && !project.hold_at && !project.banned_at)!;
const form = (fields: Record<string, string>): FormData => {
  const data = new FormData();
  data.set("projectId", String(ship.id));
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const noticeError = (): string | null => new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error");
const snapshot = (): string => JSON.stringify([store.overrides.get(ship.id) ?? null, store.notes.length, store.audits.length]);

beforeAll(() => {
  testEnv.NODE_ENV = "production";
  testEnv.LOADOUT_REVIEWER_SAMPLES = "1";
});
beforeEach(() => { redirects.length = 0; });
afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/cache", () => real.cache);
  mock.module("next/navigation", () => real.navigation);
  for (const [key, value] of [["NODE_ENV", saved.node], ["LOADOUT_REVIEWER_SAMPLES", saved.samples]] as const)
    if (value === undefined) delete testEnv[key];
    else testEnv[key] = value;
});

describe("sample ships in a production preview", () => {
  test("a claim and a note are refused", async () => {
    const before = snapshot();
    const claim = await review.claimForReview(ship.id);
    expect(claim.ok).toBe(false);
    expect(claim.ok ? "" : claim.message).toContain("Not available yet");
    expect((await review.addProjectNote(form({ body: "Looks fine." }))).error).toContain("Not available yet");
    expect(snapshot()).toBe(before);
  });

  test("a saved draft keeps nothing", async () => {
    const before = snapshot();
    await review.saveReviewDraft(ship.id, { note: "half written" });
    expect(snapshot()).toBe(before);
  });

  test("owner actions say so and change nothing", async () => {
    const before = snapshot();
    for (const run of [review.banProject, people.archiveProject, people.rejectProject, people.reReviewProject, people.deflateProjectHours]) {
      await expect(run(form({ reason: "Not for this programme.", hours_owner: "1" }))).rejects.toThrow("REDIRECT");
      expect(noticeError()).toContain("Not available yet");
    }
    expect(snapshot()).toBe(before);
  });
});

describe("the sample shop in a production preview", () => {
  const catalogue = (): string => JSON.stringify([content.shop, content.personal]);
  const fields = (entries: Record<string, string>): FormData => {
    const data = new FormData();
    for (const [key, value] of Object.entries(entries)) data.set(key, value);
    return data;
  };
  const noticeAt = (key: "shopError" | "personalError"): string | null => new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get(key);

  test("every catalogue write is refused and changes nothing", async () => {
    const before = catalogue();
    const item = String(content.shop[0].id);
    const writes = [
      () => shop.addShopItem(fields({ name: "Preview item", price: "10" })),
      () => shop.updateShopItem(fields({ id: item, name: "Renamed", price: "10" })),
      () => shop.updateShopItemDetails(fields({ id: item, price: "10" })),
      () => shop.toggleShopItem(fields({ id: item, active: "0" })),
      () => shop.deleteShopItem(fields({ id: item })),
    ];
    for (const write of writes) {
      redirects.length = 0;
      await expect(write()).rejects.toThrow("REDIRECT");
      expect(noticeAt("shopError")).toContain("Not available yet");
    }
    expect(catalogue()).toBe(before);
  });

  test("personal items and the CSV upload are refused too", async () => {
    const before = catalogue();
    const personal = String(content.personal[0]?.id ?? 0);
    const writes = [
      () => shop.createPersonalShopItem(fields({ name: "For one", builder: "sam", price: "10" })),
      () => shop.setPersonalShopItemActive(fields({ id: personal, active: "0" })),
      () => shop.deletePersonalShopItem(fields({ id: personal })),
    ];
    for (const write of writes) {
      redirects.length = 0;
      await expect(write()).rejects.toThrow("REDIRECT");
      expect(noticeAt("personalError")).toContain("Not available yet");
    }
    const summary = await shop.commitShopItemsCsv([{ key: "2", name: "Uploaded", price: 10, description: "", options: "" }], {}, {});
    expect(summary).toMatchObject({ added: 0, replaced: 0, skipped: 0 });
    expect(summary.errors.join(" ")).toContain("Not available yet");
    expect(catalogue()).toBe(before);
  });
});
