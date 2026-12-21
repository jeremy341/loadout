import { describe, expect, test } from "bun:test";
import { SiteError } from "../types";
import { createPlatformClient } from "./client";

const BASE = "https://site.example.test/api/internal/bot";
const PERSON = "U0000000004";

type Step = { status: number; body?: unknown };

// A scripted fetch that answers the calls in order and records what was sent.
function client(steps: Step[]) {
  const seen: { url: string; method: string; body: unknown }[] = [];
  let i = 0;
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const step = steps[Math.min(i, steps.length - 1)] ?? { status: 200 };
    i++;
    const text = step.body === undefined ? "" : JSON.stringify(step.body);
    return new Response(text, { status: step.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const site = createPlatformClient({ baseUrl: "https://site.example.test/", serviceKey: "s".repeat(40), fetch: fakeFetch, retryDelayMs: 1 });
  return { site, seen };
}

async function errorOf(promise: Promise<unknown>): Promise<SiteError | null> {
  try {
    await promise;
    return null;
  } catch (err) {
    return err instanceof SiteError ? err : null;
  }
}

describe("createPlatformClient: fulfiller order alerts (W3.6)", () => {
  test("reads the role and the setting with a GET that carries the person in the query", async () => {
    const { site, seen } = client([{ status: 200, body: { fulfiller: true, on: false } }]);
    expect(await site.fulfillerAlert(PERSON)).toEqual({ fulfiller: true, on: false });
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.url).toBe(`${BASE}/fulfiller-alerts?slackId=${PERSON}`);
  });

  test("a read whose flags are not booleans is refused, never shown in part", async () => {
    const { site } = client([{ status: 200, body: { fulfiller: "yes", on: true } }]);
    expect((await errorOf(site.fulfillerAlert(PERSON)))?.code).toBe("bad_response");
  });

  test("a read is retried once after a server error", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { fulfiller: false, on: false } }]);
    expect(await site.fulfillerAlert(PERSON)).toEqual({ fulfiller: false, on: false });
    expect(seen.length).toBe(2);
  });

  test("a change is sent as a PUT of the person and the setting, and returns the setting the site holds", async () => {
    const { site, seen } = client([{ status: 200, body: { fulfiller: true, on: true } }]);
    expect(await site.setFulfillerAlert(PERSON, true)).toEqual({ on: true });
    expect(seen[0]?.method).toBe("PUT");
    expect(seen[0]?.url).toBe(`${BASE}/fulfiller-alerts`);
    expect(seen[0]?.body).toEqual({ slackId: PERSON, on: true });
  });

  test("a change answered with a different setting is a contract break", async () => {
    const { site } = client([{ status: 200, body: { fulfiller: true, on: false } }]);
    expect((await errorOf(site.setFulfillerAlert(PERSON, true)))?.code).toBe("bad_response");
  });

  test("a person without the role is refused with not_fulfiller and status 403", async () => {
    const { site } = client([{ status: 403, body: { error: "not_fulfiller" } }]);
    const err = await errorOf(site.setFulfillerAlert(PERSON, true));
    expect(err?.code).toBe("not_fulfiller");
    expect(err?.status).toBe(403);
  });

  test("a change is never retried, even after a server error", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { fulfiller: true, on: true } }]);
    expect((await errorOf(site.setFulfillerAlert(PERSON, true)))?.code).toBe("server_error");
    expect(seen.length).toBe(1);
  });
});
