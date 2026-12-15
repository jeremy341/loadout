import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realReact from "react";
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

afterAll(() => mock.restore());

const { guardedAction, guardedRoute, ownerSlackIds, requirePage } = await import("./guard");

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

test("the owner bootstrap list comes only from configured owner emails", () => {
  owners = ["owner@example.test"];
  expect(ownerSlackIds()).toEqual(["owner"]);
});
