import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realReact from "react";
import * as realPlatformDb from "@/lib/platform/db";
import * as realSession from "@/lib/platform/session";
import * as realAudit from "./audit";
import { peopleStore } from "./sample/people-data";

const testEnv: Record<string, string | undefined> = process.env;

// The guards decide access through the session, and write an audit row named after the action/route they wrap. Those three
// edges are mocked so the tests can drive allow / wrong-role / no-session without a request or a database. The real exports
// are spread in so other modules loaded in the same bun test process still see exports (e.g. purgeExpiredSessions) that this
// file does not override; afterAll restores the modules for the files that run after this one.
let viewer: unknown = null;
let owners: string[] = ["owner@test.local"];

const audit = mock<(...args: unknown[]) => Promise<void>>(async () => {});
const notFound = mock((): never => {
  throw new Error("NOT_FOUND");
});
const redirect = mock((): never => {
  throw new Error("REDIRECT");
});

mock.module("@/lib/platform/session", () => ({
  ...realSession,
  readViewer: async () => viewer,
  ownerEmails: () => owners,
}));
mock.module("react", () => ({
  ...realReact,
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}));
mock.module("./audit", () => ({ ...realAudit, audit }));
mock.module("next/navigation", () => ({ notFound, redirect }));
let database = false;
const findOwners = async () => [{ id: "cm-jane", email: "jane@example.org", displayName: "Jane Doe", handle: null, slackId: null }];
mock.module("@/lib/platform/db", () => ({ ...realPlatformDb, databaseConfigured: () => database, db: () => ({ person: { findMany: findOwners } }) }));
// The guidelines gate's two reads. A Server Component render may not write cookies, so the jar's writes throw as Next's do.
let skipCookie: string | undefined;
const readOnly = (): never => {
  throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
};
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => (skipCookie ? { value: skipCookie } : undefined), set: readOnly, delete: readOnly }) }));
mock.module("./db", () => ({ getGuidelinesAck: async () => null }));

afterAll(() => mock.restore());

const { guardedAction, guardedRoute, ownerSlackIds, requireGuidelinesAck, requirePage, secondPassSlackIds } = await import("./guard");
const { guidelinesSkipValue } = await import("./guidelines");

const person = (email: string, roles: string[] = []) => ({ id: "p1", email, displayName: "Test Person", roles, access: null });

beforeEach(() => {
  audit.mockClear();
  notFound.mockClear();
  redirect.mockClear();
  owners = ["owner@test.local"];
  viewer = person("owner@test.local");
});

describe("guardedAction audit", () => {
  test("writes the named action as an allowed audit row", async () => {
    const fn = mock(async (_access: unknown, n: number) => n + 1);
    const action = guardedAction("claimOrder", "owner", fn);

    expect(await action(2)).toBe(3);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "claimOrder", result: "ok", actorType: "staff" });
  });

  test("writes a denied audit row and throws when the role is not enough", async () => {
    viewer = person("helper@test.local", ["helper"]);
    const fn = mock(async () => "should not run");
    const action = guardedAction("reassignOrder", "owner", fn);

    await expect(action()).rejects.toThrow("You need the owner role for that.");
    expect(fn).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "reassignOrder", result: "denied" });
  });

  test("writes a denied audit row before answering 404 with no session", async () => {
    viewer = null;
    const action = guardedAction("secretAction", "owner", async () => "x");

    await expect(action()).rejects.toThrow("NOT_FOUND");
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "secretAction", result: "denied", actorType: "anonymous" });
  });
});

describe("guardedRoute audit", () => {
  test("writes the named route as an allowed audit row and passes the request to the writer", async () => {
    const handler = mock(async () => new Response("ok"));
    const route = guardedRoute("api.tickets.list", "owner", handler);
    const request = new Request("https://x.test/api/tickets");

    expect((await route(request, undefined)).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "api.tickets.list", result: "ok" });
    expect(audit.mock.calls[0][1]).toBe(request);
  });

  test("writes a denied audit row and answers 403 for an insufficient role", async () => {
    viewer = person("helper@test.local", ["helper"]);
    const handler = mock(async () => new Response("ok"));
    const route = guardedRoute("api.ops", "owner", handler);

    expect((await route(new Request("https://x.test/api/ops"), undefined)).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "api.ops", result: "denied" });
  });

  test("writes a denied audit row and answers 404 with no session", async () => {
    viewer = null;
    const route = guardedRoute("api.secret", "owner", async () => new Response("ok"));

    expect((await route(new Request("https://x.test/api/secret"), undefined)).status).toBe(404);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "api.secret", result: "denied", actorType: "anonymous" });
  });

  test("a polled route can leave allowed calls unaudited, and a refused one is still written", async () => {
    const handler = mock(async () => new Response("ok"));
    const route = guardedRoute("api.review.pending", "owner", handler, { auditAllowed: false });
    const request = () => new Request("https://x.test/api/review/pending");

    expect((await route(request(), undefined)).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(audit).not.toHaveBeenCalled();

    viewer = person("helper@test.local", ["helper"]);
    expect((await route(request(), undefined)).status).toBe(403);
    viewer = null;
    expect((await route(request(), undefined)).status).toBe(404);
    expect(audit.mock.calls.map((call) => (call[0] as { result: string }).result)).toEqual(["denied", "denied"]);
  });
});

describe("production staff revocation", () => {
  async function withStaleSampleGrant(run: () => Promise<void>): Promise<void> {
    const oldNodeEnv = testEnv.NODE_ENV;
    const oldSampleFlag = process.env.LOADOUT_SAMPLE_STAFF;
    const oldLog = peopleStore.log.slice();
    testEnv.NODE_ENV = "production";
    delete process.env.LOADOUT_SAMPLE_STAFF;
    peopleStore.log.unshift({
      id: 900001,
      source: "audit",
      slack_id: "tamsin",
      person_key: "reviewer@loadout.test",
      name: "Reviewer",
      action: "added",
      before: [],
      after: ["reviewer"],
      actor: "owner",
      reason: "Prior worker grant",
      created_at: new Date().toISOString(),
    });
    viewer = person("reviewer@loadout.test", []);
    try {
      await run();
    } finally {
      peopleStore.log.splice(0, peopleStore.log.length, ...oldLog);
      if (oldNodeEnv === undefined) delete testEnv.NODE_ENV;
      else testEnv.NODE_ENV = oldNodeEnv;
      if (oldSampleFlag === undefined) delete process.env.LOADOUT_SAMPLE_STAFF;
      else process.env.LOADOUT_SAMPLE_STAFF = oldSampleFlag;
    }
  }

  test("a revoked DB viewer cannot use a stale worker grant for a server action", async () => {
    await withStaleSampleGrant(async () => {
      const handler = mock(async () => "ran");
      const action = guardedAction("review.after-revoke", "reviewer", handler);

      await expect(action()).rejects.toThrow("NOT_FOUND");
      expect(handler).not.toHaveBeenCalled();
    });
  });

  test("a revoked DB viewer cannot use a stale worker grant for a page load", async () => {
    await withStaleSampleGrant(async () => {
      await expect(requirePage("reviewer")).rejects.toThrow("NOT_FOUND");
    });
  });
});

test("the owner bootstrap list comes only from configured owner emails", async () => {
  owners = ["owner@example.test"];
  expect(await ownerSlackIds()).toEqual(["owner"]);
});

// Outside sample staff the team rows are keyed by the person, so an owner keyed by their email would be listed twice.
test("a real owner is keyed as their team row is, and one who never signed in by their email", async () => {
  const env = process.env as Record<string, string | undefined>;
  const saved = { node: env.NODE_ENV, sample: env.LOADOUT_SAMPLE_STAFF };
  env.NODE_ENV = "production";
  delete env.LOADOUT_SAMPLE_STAFF;
  database = true;
  owners = ["jane@example.org", "new.owner@example.org"];
  try {
    expect(await ownerSlackIds()).toEqual(["cm-jane", "new_owner"]);
  } finally {
    database = false;
    env.NODE_ENV = saved.node;
    if (saved.sample !== undefined) env.LOADOUT_SAMPLE_STAFF = saved.sample;
  }
});

// LOADOUT_SECOND_PASS_EMAILS made someone a final reviewer on the server (lib/platform/session.ts) but not on the dashboard, which
// passed an empty list. The dashboard now reads the same list, so the Spot check tab and the Team & roles badge agree with the server.
describe("final reviewers named in LOADOUT_SECOND_PASS_EMAILS", () => {
  async function withSecondPassEmails(value: string, run: () => Promise<void>): Promise<void> {
    const old = process.env.LOADOUT_SECOND_PASS_EMAILS;
    process.env.LOADOUT_SECOND_PASS_EMAILS = value;
    try {
      await run();
    } finally {
      if (old === undefined) delete process.env.LOADOUT_SECOND_PASS_EMAILS;
      else process.env.LOADOUT_SECOND_PASS_EMAILS = old;
    }
  }

  test("a reviewer on the list opens Spot check, and their team key carries the badge", async () => {
    await withSecondPassEmails("Final@Test.Local", async () => {
      viewer = person("final@test.local", ["reviewer"]);
      const access = await requirePage({ review: "second_pass" });
      expect(access.canSecondPass).toBe(true);
      expect(await secondPassSlackIds()).toEqual(["final"]);
    });
  });

  test("the list never makes a reviewer, and without it a reviewer is not a final reviewer", async () => {
    await withSecondPassEmails("final@test.local", async () => {
      viewer = person("final@test.local", ["helper"]);
      await expect(requirePage({ review: "second_pass" })).rejects.toThrow("REDIRECT");
    });
    viewer = person("final@test.local", ["reviewer"]);
    await expect(requirePage({ review: "second_pass" })).rejects.toThrow("REDIRECT");
    expect(await secondPassSlackIds()).toEqual([]);
  });
});

describe("the new roles at the guards", () => {
  test("a moderator passes a moderator gate and is refused an owner-only action by name", async () => {
    viewer = person("mod@test.local", ["moderator"]);
    expect((await requirePage("moderator")).isModerator).toBe(true);
    await expect(guardedAction("ban.lift", "owner", async () => "x")()).rejects.toThrow("You need the owner role for that.");
  });

  test("a fulfilment lead passes the lead gate; a plain fulfiller is told which role it needs", async () => {
    viewer = person("lead@test.local", ["fulfilment_lead"]);
    expect(await guardedAction("fulfilment.take_over", "fulfilment_lead", async () => "ok")()).toBe("ok");
    viewer = person("f@test.local", ["fulfiller"]);
    await expect(guardedAction("fulfilment.take_over", "fulfilment_lead", async () => "x")()).rejects.toThrow("You need the fulfilment lead role for that.");
  });
});

describe("Skip for now", () => {
  const access = { session: { slackId: "p1", personId: "p1", name: "Test Person" } } as never;

  test("lets every gated page render while the pass lasts, without writing a cookie", async () => {
    skipCookie = guidelinesSkipValue();
    await requireGuidelinesAck(access);
    await requireGuidelinesAck(access);
    expect(redirect).not.toHaveBeenCalled();
  });

  test("without a pass the reviewer goes to the guidelines", async () => {
    skipCookie = undefined;
    await expect(requireGuidelinesAck(access)).rejects.toThrow("REDIRECT");
  });
});
