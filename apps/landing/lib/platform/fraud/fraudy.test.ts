import { describe, expect, test } from "bun:test";
import { fraudyConfig } from "./config";
import { addChecks, FRAUDY_FLAG_BELOW_PCT, FRAUDY_MAX_ATTEMPTS, FRAUDY_RETRY_GAP_MS, fraudyCheckAi, fraudyHours, sweepFraudy, verdictFromSplit } from "./fraudy";

describe("fraudy", () => {
  test("is off without its key", () => {
    expect(fraudyConfig({})).toBeNull();
    expect(fraudyConfig({ LOADOUT_FRAUDY_KEY: "k" })?.url).toBe("https://fraudy.hackclub.com/api/v1/check-ai");
    expect(fraudyConfig({ LOADOUT_FRAUDY_KEY: "k", LOADOUT_FRAUDY_URL: "http://evil.example" })).toBeNull();
  });
  test("asks nothing for an unset key, a non-integer id or no project", async () => {
    let calls = 0;
    const fetch = async () => { calls += 1; return new Response("{}"); };
    expect(await fraudyCheckAi(7, "p", { config: null, fetch })).toBeNull();
    const config = { url: "https://f.example/check", apiKey: "k" };
    expect(await fraudyCheckAi("abc", "p", { config, fetch })).toBeNull();
    expect(await fraudyCheckAi(7.5, "p", { config, fetch })).toBeNull();
    expect(await fraudyCheckAi(7, "", { config, fetch })).toBeNull();
    expect(calls).toBe(0);
  });
  test("sends the id and project with the bearer and reads the split", async () => {
    let seen: { auth: string | null; body: string } | null = null;
    const out = await fraudyCheckAi("42", "thing", {
      config: { url: "https://f.example/check", apiKey: "k" },
      fetch: async (_url, init) => {
        seen = { auth: new Headers(init?.headers).get("authorization"), body: String(init?.body) };
        return new Response(JSON.stringify({ human_seconds: 7200, ai_seconds: 3600, recommended_deflation_seconds: 1200 }));
      },
    });
    expect(out).toEqual({ humanSeconds: 7200, aiSeconds: 3600, deflationSeconds: 1200 });
    const sent = seen as { auth: string | null; body: string } | null;
    expect(sent!.auth).toBe("Bearer k");
    expect(JSON.parse(sent!.body)).toEqual({ hackatime_id: 42, project: "thing" });
  });
  test("an error answer or a thrown fetch means no numbers", async () => {
    const config = { url: "https://f.example/check", apiKey: "k" };
    expect(await fraudyCheckAi(1, "p", { config, fetch: async () => new Response("{}", { status: 500 }) })).toBeNull();
    expect(await fraudyCheckAi(1, "p", { config, fetch: async () => { throw new Error("x"); } })).toBeNull();
  });
  test("the human share is the score, and a clear majority of AI time flags", () => {
    expect(fraudyHours(5400)).toBe("1.5");
    const total = addChecks([{ humanSeconds: 3600, aiSeconds: 0, deflationSeconds: 0 }, { humanSeconds: 0, aiSeconds: 3600, deflationSeconds: 1200 }]);
    expect(verdictFromSplit(total)).toMatchObject({ status: "cleared", score: 50 });
    expect(FRAUDY_FLAG_BELOW_PCT).toBe(50);
    expect(verdictFromSplit({ humanSeconds: 1000, aiSeconds: 3000, deflationSeconds: 1000 })).toMatchObject({ status: "flagged", score: 25 });
    expect(verdictFromSplit({ humanSeconds: 0, aiSeconds: 0, deflationSeconds: 0 })).toBeNull();
  });
  test("the sweep is disabled without a key and never reads the database", async () => {
    const client = new Proxy({}, { get: () => { throw new Error("must not be used"); } });
    expect(await sweepFraudy({ env: {}, client: client as never })).toEqual({ disabled: true });
  });

  test("a ship with no tracked time leaves an error row, so it is asked again only after the gap and up to the cap", async () => {
    const submittedAt = new Date("2026-11-19T09:00:00Z");
    const rows: { projectId: string; kind: string; status: string; checkedAt: Date }[] = [];
    let clock = new Date("2026-11-19T10:00:00Z");
    const client = {
      project: { findMany: async () => [{ id: "p1", ownerId: "o1", submittedAt }] },
      projectCollaborator: { findMany: async () => [] },
      hackatimeLink: { findUnique: async () => ({ hackatimeUserId: "42" }) },
      hackatimeProject: { findMany: async () => [{ name: "thing" }] },
      fraudCheck: {
        findMany: async () => [...rows].reverse(),
        findFirst: async () => rows.at(-1) ?? null,
        create: async ({ data }: { data: { projectId: string; kind: string; status: string } }) => {
          const row = { ...data, checkedAt: clock };
          rows.push(row);
          return row;
        },
      },
    };
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ human_seconds: 0, ai_seconds: 0 }));
    };
    const env = { LOADOUT_FRAUDY_KEY: "k" };
    const run = () => sweepFraudy({ env, client: client as never, fetch, now: () => clock });
    expect(await run()).toMatchObject({ failed: 1, checked: 0, writeFailed: 0 });
    expect(rows.map((r) => r.status)).toEqual(["error"]);
    // Inside the gap: not asked again.
    expect(await run()).toMatchObject({ skipped: 1, failed: 0 });
    expect(calls).toBe(1);
    for (let attempt = 2; attempt <= FRAUDY_MAX_ATTEMPTS + 1; attempt += 1) {
      clock = new Date(clock.getTime() + FRAUDY_RETRY_GAP_MS + 1);
      await run();
    }
    expect(calls).toBe(FRAUDY_MAX_ATTEMPTS);
    expect(rows).toHaveLength(FRAUDY_MAX_ATTEMPTS);
  });
});

test("a team ship is asked about person by person, and the row keeps each one's split", async () => {
  const created: { detail?: unknown }[] = [];
  const client = {
    project: { findMany: async () => [{ id: "p1", ownerId: "o1", submittedAt: new Date("2026-11-19T09:00:00Z") }] },
    projectCollaborator: { findMany: async () => [{ personId: "m1" }, { personId: "m2" }] },
    hackatimeLink: { findUnique: async ({ where }: { where: { personId: string } }) => (where.personId === "m2" ? null : { hackatimeUserId: where.personId === "o1" ? "1" : "2" }) },
    hackatimeProject: { findMany: async () => [{ name: "thing" }] },
    fraudCheck: { findMany: async () => [], findFirst: async () => null, create: async ({ data }: { data: { detail?: unknown } }) => (created.push(data), data) },
  };
  const fetch = async (_url: unknown, init?: RequestInit) => {
    const owner = JSON.parse(String(init?.body)).hackatime_id === 1;
    return new Response(JSON.stringify({ human_seconds: 3600, ai_seconds: owner ? 3600 : 0 }));
  };
  await sweepFraudy({ env: { LOADOUT_FRAUDY_KEY: "k" }, client: client as never, fetch, now: () => new Date("2026-11-19T10:00:00Z") });
  expect(created[0]?.detail).toMatchObject({ humanSeconds: 7200, aiSeconds: 3600, people: [{ personId: "o1", humanSeconds: 3600, aiSeconds: 3600 }, { personId: "m1", humanSeconds: 3600, aiSeconds: 0 }] });
});
