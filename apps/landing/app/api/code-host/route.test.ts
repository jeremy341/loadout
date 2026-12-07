import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";
import * as realOutbox from "@/lib/platform/bot/outbox-data";
import { CODE_HOST_MAX_BODY_BYTES } from "@/lib/platform/integrations/code-host";

// The queue is stood in for, so the route is tested without a database.
const queued: { channelId: string; dedupeKey: string; text: string }[] = [];
let queueRefuses = false;
mock.module("@/lib/platform/bot/outbox-data", () => ({
  ...realOutbox,
  enqueueChannelPost: async (input: { channelId: string; dedupeKey: string; text: string }) => {
    if (queueRefuses) return { ok: false, message: "refused" };
    queued.push(input);
    return { ok: true, id: "o1" };
  },
}));
afterAll(() => mock.restore());
const { POST } = await import("./route");

const SECRET = "0123456789abcdef-secret";
const DELIVERY = "72d3162e-cc78-11e3-81ab-4c9367dc0958";
const ON = { LOADOUT_CODE_HOST_NOTICES: "on", LOADOUT_CODE_HOST_SECRET: SECRET, LOADOUT_CODE_HOST_CHANNEL_ID: "C0123456789" };
const SHA = "0123456789abcdef0123456789abcdef01234567";

const OPTIONAL = ["LOADOUT_CODE_HOST_NOTICES", "LOADOUT_CODE_HOST_SECRET", "LOADOUT_CODE_HOST_CHANNEL_ID"] as const;
const saved: Record<string, string | undefined> = {};

function setEnv(vars: Record<string, string | undefined>) {
  for (const key of OPTIONAL) {
    saved[key] ??= process.env[key];
    const value = vars[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => {
  setEnv(ON);
  queued.length = 0;
  queueRefuses = false;
});
afterEach(() => {
  for (const key of OPTIONAL) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

type SendOptions = { event?: string; delivery?: string | null; signature?: string | null };

// Signs the raw body the way GitHub does, unless the test passes its own signature (or null for none).
function send(raw: string, options: SendOptions = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-github-event": options.event ?? "push" };
  if (options.delivery !== null) headers["x-github-delivery"] = options.delivery ?? DELIVERY;
  const signed = `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`;
  const signature = options.signature === undefined ? signed : options.signature;
  if (signature !== null) headers["x-hub-signature-256"] = signature;
  return POST(new Request("http://localhost/api/code-host", { method: "POST", body: raw, headers }));
}

const pushToMain = JSON.stringify({ ref: "refs/heads/main", commits: [{ id: SHA, message: "Fix the thing" }] });

describe("POST /api/code-host", () => {
  test("503 while the switch, the secret or the channel is not set", async () => {
    setEnv({ ...ON, LOADOUT_CODE_HOST_NOTICES: undefined });
    const res = await send("{}");
    expect(res.status).toBe(503);
    expect((await res.json()).state).toBe("not_connected");
  });

  test("503 when the secret is shorter than 16 characters", async () => {
    setEnv({ ...ON, LOADOUT_CODE_HOST_SECRET: "short" });
    expect((await send("{}")).status).toBe(503);
  });

  test("413 for a body over the cap, before anything is parsed or checked", async () => {
    const res = await send("x".repeat(CODE_HOST_MAX_BODY_BYTES + 1), { signature: null });
    expect(res.status).toBe(413);
  });

  test("401 for a missing or wrong signature", async () => {
    expect((await send(pushToMain, { signature: null })).status).toBe(401);
    expect((await send(pushToMain, { signature: `sha256=${"0".repeat(64)}` })).status).toBe(401);
  });

  test("400 for a missing delivery id", async () => {
    expect((await send(pushToMain, { delivery: null })).status).toBe(400);
  });

  test("400 for a body that is not JSON, once the signature checks out", async () => {
    expect((await send("not json")).status).toBe(400);
  });

  test("400 for a JSON value that is not an event object", async () => {
    expect((await send("[1,2]")).status).toBe(400);
  });

  test("a ping is answered with 200 and nothing is queued", async () => {
    const res = await send('{"zen":"Keep it logically awesome."}', { event: "ping" });
    expect(res.status).toBe(200);
    expect((await res.json()).state).toBe("pong");
  });

  test("an event that is not a push to main or a merge is ignored with 200", async () => {
    const res = await send('{"action":"opened"}', { event: "issues" });
    expect(res.status).toBe(200);
    expect((await res.json()).ignored).toBe(true);
  });

  test("a push to main is queued under its delivery id", async () => {
    const res = await send(pushToMain);
    expect(res.status).toBe(202);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ channelId: "C0123456789", dedupeKey: `channel-post:code-host:${DELIVERY}` });
    expect(queued[0]?.text).toContain("Fix the thing");
  });

  test("503 not_queued when the queue refuses the notice, so the host shows the failure", async () => {
    queueRefuses = true;
    const res = await send(pushToMain);
    expect(res.status).toBe(503);
    expect((await res.json()).state).toBe("not_queued");
  });
});
