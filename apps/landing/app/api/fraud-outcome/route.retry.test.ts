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
      findFirst: async () => ({ id: "project-1" }),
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

const raw = JSON.stringify({
  event: "outcome.set",
  externalId: "loadout-100123-1763790000",
  outcome: { trustScore: 7, reviewedAt: "2026-11-22T10:00:00Z" },
});
const timestamp = String(Math.floor(Date.now() / 1000));
const headers = { "x-loadout-timestamp": timestamp, "x-loadout-signature": signWebhook(SECRET, timestamp, raw) };
const deliver = () => POST(new Request("http://localhost/api/fraud-outcome", { method: "POST", body: raw, headers }));

describe("POST /api/fraud-outcome when applying fails", () => {
  beforeEach(() => {
    process.env.LOADOUT_FRAUD_WEBHOOK_SECRET = SECRET;
    replays = new Set();
    checks = [];
    projectStatus = "fraud-review";
    failNextCheckWrite = false;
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
  });

  test("a delivery that was applied is still answered as a duplicate when replayed", async () => {
    expect((await deliver()).status).toBe(202);
    const replay = await deliver();
    expect(replay.status).toBe(200);
    expect((await replay.json()).duplicate).toBe(true);
    expect(checks).toHaveLength(1);
  });
});
