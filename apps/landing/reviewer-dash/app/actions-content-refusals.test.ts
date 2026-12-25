// A rule that refuses an event or form write (already stopped, already decided by another owner) is said on the page.
import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realCache from "next/cache";
import * as realNavigation from "next/navigation";
import * as realContent from "@/lib/platform/content-data";
import * as realDb from "@/lib/platform/db";
import * as realSession from "@/lib/platform/session";
import * as realGuard from "../lib/guard";
import type { AdminAccess } from "../lib/roles";

const real = {
  cache: { ...realCache }, navigation: { ...realNavigation }, content: { ...realContent },
  db: { ...realDb }, session: { ...realSession }, guard: { ...realGuard },
};
const redirects: string[] = [];
const refuse = (message: string) => async () => { throw new Error(message); };

mock.module("../lib/guard", () => ({ ...real.guard, requirePage: async () => ({ isOwner: true }) as AdminAccess }));
mock.module("next/cache", () => ({ ...real.cache, revalidatePath: () => {} }));
mock.module("next/navigation", () => ({
  ...real.navigation,
  redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); },
}));
mock.module("@/lib/platform/db", () => ({ ...real.db, databaseConfigured: () => true }));
mock.module("@/lib/platform/session", () => ({ ...real.session, readViewer: async () => ({ id: "owner-id" }) }));
mock.module("@/lib/platform/content-data", () => ({
  ...real.content,
  stopDbEvent: refuse("This event is already stopped."),
  decideDbSubmission: refuse("Only a pending submission can be decided."),
  setDbSubmissionInterest: refuse("Only a pending submission can be kept."),
}));

const actions = await import("./actions-content");

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/cache", () => real.cache);
  mock.module("next/navigation", () => real.navigation);
  mock.module("@/lib/platform/db", () => real.db);
  mock.module("@/lib/platform/session", () => real.session);
  mock.module("@/lib/platform/content-data", () => real.content);
  mock.restore();
});

describe("a refused event or form write", () => {
  const cases = [
    ["stopEvent", "/events", "This event is already stopped."],
    ["decideFormSubmission", "/forms", "Only a pending submission can be decided."],
    ["markFormSubmissionInteresting", "/forms", "Only a pending submission can be kept."],
  ] as const;

  for (const [name, page, message] of cases) {
    test(`${name} shows the reason on ${page}`, async () => {
      const data = new FormData();
      data.set("id", "cm-row");
      data.set("decision", "accepted");
      await expect(actions[name](data)).rejects.toThrow("REDIRECT");
      const url = new URL(redirects.at(-1)!, "https://review.loadout.test");
      expect(url.pathname).toBe(page);
      expect(url.searchParams.get("error")).toBe(message);
    });
  }
});
