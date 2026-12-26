import { describe, expect, test } from "bun:test";
import { SiteError } from "../types";
import { createPlatformClient } from "./client";

type Seen = { url: string; method: string; headers: Record<string, string>; body: unknown };

// A scripted fetch: each entry answers one call in order. "throw" simulates a network failure,
// "hang" never answers (used for the timeout test).
type Step = { status: number; body?: unknown; text?: string } | "throw" | "hang";

function scripted(steps: Step[]) {
  const seen: Seen[] = [];
  let i = 0;
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    seen.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const step = steps[Math.min(i, steps.length - 1)] ?? { status: 200, body: null };
    i++;
    if (step === "throw") throw new TypeError("fetch failed");
    if (step === "hang") {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    const text = step.text ?? (step.body === undefined ? "" : JSON.stringify(step.body));
    return new Response(text, { status: step.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fakeFetch, seen };
}

function client(steps: Step[], extra: { timeoutMs?: number } = {}) {
  const { fakeFetch, seen } = scripted(steps);
  const site = createPlatformClient({
    baseUrl: "https://site.example.test/",
    serviceKey: "s".repeat(40),
    fetch: fakeFetch,
    retryDelayMs: 1,
    ...extra,
  });
  return { site, seen };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SiteError) return err.code;
    throw err;
  }
  return "no-error";
}

const BASE = "https://site.example.test/api/internal/bot";
const PERSON = "U0000000001";

describe("createPlatformClient", () => {
  test("reads a person with a GET, the person in the query and the service key header", async () => {
    const view = { linked: true, handle: "ada", approvedHours: 3, ore: 12 };
    const { site, seen } = client([{ status: 200, body: view }]);
    expect(await site.person(PERSON)).toEqual(view);
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.url).toBe(`${BASE}/person?slackId=${PERSON}`);
    expect(seen[0]?.headers["x-loadout-service-key"]).toBe("s".repeat(40));
  });

  test("a missing last ship is null, not an error, and a ship is unwrapped from its field", async () => {
    const ship = { projectId: "p1", title: "Clock", url: "https://site.example.test/dashboard/explore/p1", approvedAt: "2026-12-01T00:00:00.000Z" };
    const { site } = client([{ status: 404, body: { error: "not_found" } }]);
    expect(await site.lastShip(PERSON)).toBeNull();
    const { site: found } = client([{ status: 200, body: { ship } }]);
    expect(await found.lastShip(PERSON)).toEqual(ship);
  });

  test("retries a GET once after a 503 and then succeeds", async () => {
    const { site, seen } = client([{ status: 503, body: {} }, { status: 200, body: { ships: [] } }]);
    expect(await site.approvedShips(PERSON)).toEqual([]);
    expect(seen.length).toBe(2);
  });

  test("does not retry the outbox claim route because GET leases items", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { items: [] } }]);
    expect(await codeOf(site.outbox())).toBe("server_error");
    expect(seen).toHaveLength(1);
  });

  test("does not retry a write on a 5xx, and encodes the id in the path", async () => {
    const { site, seen } = client([{ status: 503, body: {} }, { status: 200, body: {} }]);
    expect(await codeOf(site.failOutbox("o 1/2", "channel_not_found", true))).toBe("server_error");
    expect(seen.length).toBe(1);
    expect(seen[0]?.url).toBe(`${BASE}/outbox/o%201%2F2/fail`);
    expect(seen[0]?.body).toEqual({ code: "channel_not_found", final: true });
  });

  test("sends the Slack time of a posted reply with its ack, and no body without one", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true } }]);
    await site.ackOutbox("o1", "1700000000.000100");
    await site.ackOutbox("o2");
    expect(seen.map((call) => call.body)).toEqual([{ slackTs: "1700000000.000100" }, undefined]);
  });

  test("retries a GET once on a network error and reports network when it keeps failing", async () => {
    const { site, seen } = client(["throw", "throw"]);
    expect(await codeOf(site.approvedShips(PERSON))).toBe("network");
    expect(seen.length).toBe(2);
  });

  test("times out and reports timeout", async () => {
    const { site } = client(["hang", "hang"], { timeoutMs: 20 });
    expect(await codeOf(site.person(PERSON))).toBe("timeout");
  });

  test("uses the short error code from the body when it is well formed", async () => {
    const { site } = client([{ status: 422, body: { error: "not_linked" } }]);
    try {
      await site.ackOutbox("o1");
      throw new Error("expected a failure");
    } catch (err) {
      expect(err).toBeInstanceOf(SiteError);
      expect((err as SiteError).code).toBe("not_linked");
      expect((err as SiteError).status).toBe(422);
    }
  });

  test("falls back to a status code when the body has no usable error", async () => {
    const { site } = client([{ status: 403, text: "<html>no</html>" }]);
    expect(await codeOf(site.person(PERSON))).toBe("forbidden");
    const { site: other } = client([{ status: 418, text: "" }]);
    expect(await codeOf(other.person(PERSON))).toBe("http_418");
  });

  test("a body that is not JSON is a bad_response", async () => {
    const { site } = client([{ status: 200, text: "<html>oops</html>" }]);
    expect(await codeOf(site.person(PERSON))).toBe("bad_response");
  });

  test("a list route that returns a non-array is a bad_response", async () => {
    const { site } = client([{ status: 200, body: { ships: "nope" } }]);
    expect(await codeOf(site.approvedShips(PERSON))).toBe("bad_response");
  });
});
