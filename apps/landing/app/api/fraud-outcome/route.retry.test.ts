import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";
import { signWebhook } from "@/lib/platform/integrations/webhook-signature";

// A delivery whose outcome could not be applied must not be remembered as seen: the sender's retry of the same signed request has
// to apply it. A fake store stands in for Postgres, with the same unique key on the signature and transaction rollback.
type Check = { projectId: string; kind: string; status: string; checkedAt: Date };
let replays: Set<string>;
let checks: Check[];
let projectStatus: string;
let failNextCheckWrite: boolean;
// The ship's current submission is loadout-100123-1763790000 (robertExternalId of its seq and submit time).
let ship: { id: string; seq: number; submittedAt: Date };

function store(pendingReplays: Set<string>) {
  return {
    webhookReplay: {
      create: async ({ data }: { data: { signature: string } }) => {
        if (replays.has(data.signature) || pendingReplays.has(data.signature)) {
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        pendingReplays.add(data.signature);
        return data;
      },
    },
    project: {
      findFirst: async () => ({ ...ship }),
      findUnique: async () => ({ ...ship }),
      updateMany: async ({ where, data }: { where: { status: string }; data: { status: string } }) => {
        if (projectStatus !== where.status) return { count: 0 };
        projectStatus = data.status;
        return { count: 1 };
      },
    },
    fraudCheck: {
      findFirst: async () => checks.at(-1) ?? null,
      create: async ({ data }: { data: Check }) => {
        if (failNextCheckWrite) {
          failNextCheckWrite = false;
          throw Object.assign(new Error("Connection terminated"), { name: "PrismaClientUnknownRequestError" });
        }
        const row = { ...data, checkedAt: new Date() };
        checks.push(row);
        return row;
      },
    },
  };
}

// Writes outside a transaction commit at once; writes inside one commit only if the callback resolves.
function fakeDb() {
  const direct = new Set<string>();
  const client = store(direct);
  return {
    ...client,
    get webhookReplay() {
      return {
        create: async (args: { data: { signature: string } }) => {
          const result = await store(direct).webhookReplay.create(args);
          for (const signature of direct) replays.add(signature);
          direct.clear();
          return result;
        },
      };
    },
    $transaction: async <T,>(run: (tx: ReturnType<typeof store>) => Promise<T>): Promise<T> => {
      const pending = new Set<string>();
      const checksBefore = checks.length;
      const statusBefore = projectStatus;
      try {
        const result = await run(store(pending));
        for (const signature of pending) replays.add(signature);
        return result;
      } catch (error) {
        checks.length = checksBefore;
        projectStatus = statusBefore;
        throw error;
      }
    },
  };
}

mock.module("@/lib/platform/db", () => ({ ...realDb, databaseConfigured: () => true, db: fakeDb }));
const { POST } = await import("./route");

const SECRET = "route-test-secret-0123456789";
const secretBefore = process.env.LOADOUT_FRAUD_WEBHOOK_SECRET;
afterAll(() => {
  if (secretBefore === undefined) delete process.env.LOADOUT_FRAUD_WEBHOOK_SECRET;
  else process.env.LOADOUT_FRAUD_WEBHOOK_SECRET = secretBefore;
  mock.module("@/lib/platform/db", () => realDb);
  mock.restore();
});

const payload = (ids: Record<string, unknown>) => JSON.stringify({ event: "outcome.set", ...ids, outcome: { trustScore: 7, reviewedAt: "2026-11-22T10:00:00Z" } });
const raw = payload({ externalId: "loadout-100123-1763790000" });
const timestamp = String(Math.floor(Date.now() / 1000));
const send = (body: string) =>
  POST(new Request("http://localhost/api/fraud-outcome", { method: "POST", body, headers: { "x-loadout-timestamp": timestamp, "x-loadout-signature": signWebhook(SECRET, timestamp, body) } }));
const deliver = () => send(raw);

describe("POST /api/fraud-outcome when applying fails", () => {
  beforeEach(() => {
    process.env.LOADOUT_FRAUD_WEBHOOK_SECRET = SECRET;
    replays = new Set();
    checks = [];
    projectStatus = "fraud-review";
    failNextCheckWrite = false;
    ship = { id: "project-1", seq: 100123, submittedAt: new Date(1763790000 * 1000) };
  });

  test("a database error answers 500 and the identical retry is applied, not called a duplicate", async () => {
    failNextCheckWrite = true;
    const first = await deliver();
    expect(first.status).toBe(500);
    expect(replays.size).toBe(0);
    expect(checks).toHaveLength(0);

    const retry = await deliver();
    expect(retry.status).toBe(202);
    const json = await retry.json();
    expect(json.duplicate).toBeUndefined();
    expect(json.recorded).toBe(true);
    expect(checks).toHaveLength(1);
    expect(projectStatus).toBe("second-pass");
    expect((checks[0] as Check & { detail?: { externalId?: string } }).detail?.externalId).toBe("loadout-100123-1763790000");
  });

  test("a late outcome for an earlier submission is answered, but records nothing and leaves the parked ship parked", async () => {
    // The ship was shipped again after the submission this outcome scored.
    ship.submittedAt = new Date(1763800000 * 1000);
    const res = await deliver();
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ applied: false, state: "stale_cycle", recorded: false, advanced: false });
    expect(checks).toHaveLength(0);
    expect(projectStatus).toBe("fraud-review");
  });

  test("an outcome naming only the project number is not applied, since it does not say which submission it scored", async () => {
    const res = await send(payload({ projectSeq: 100123 }));
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ applied: false, state: "cycle_unknown" });
    expect(checks).toHaveLength(0);
    expect(projectStatus).toBe("fraud-review");
  });

  test("a row from an earlier submission does not move the ship when this one's outcome has no score row yet", async () => {
    checks.push({ projectId: "project-1", kind: "robert", status: "cleared", checkedAt: new Date(), detail: { externalId: "loadout-100123-1763700000" } } as Check);
    ship.submittedAt = new Date(1763790000 * 1000);
    const res = await send(payload({ externalId: "loadout-100123-1763700000" }));
    expect((await res.json()).state).toBe("stale_cycle");
    expect(projectStatus).toBe("fraud-review");
  });

  test("a delivery that was applied is still answered as a duplicate when replayed", async () => {
    expect((await deliver()).status).toBe(202);
    const replay = await deliver();
    expect(replay.status).toBe(200);
    expect((await replay.json()).duplicate).toBe(true);
    expect(checks).toHaveLength(1);
  });
});
