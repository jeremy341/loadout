import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { shipPageGate } from "./shipPageGate";
import type { AdminAccess } from "./roles";

const RUN = `gate-${Date.now().toString(36)}`;
const access = (personId: string, over: Partial<AdminAccess> = {}) =>
  ({ session: { personId, slackId: personId, name: "R" }, reviewQueues: "both", canFraudReview: false, ...over }) as AdminAccess;

let ownerId = "";
let passer = "";
const seqs: Record<string, number> = {};

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  ownerId = (await db().person.create({ data: { email: `${RUN}-o@example.test`, displayName: "Gate Owner" } })).id;
  passer = (await db().person.create({ data: { email: `${RUN}-p@example.test`, displayName: "Gate Passer" } })).id;
  for (const status of ["submitted", "fraud-review", "draft"]) {
    const project = await db().project.create({
      data: { ownerId, title: `${RUN} ${status}`, status, firstPassBy: status === "fraud-review" ? passer : null },
      select: { seq: true },
    });
    seqs[status] = project.seq;
  }
});

afterAll(async () => {
  if (!process.env.DATABASE_URL) return;
  await db().project.deleteMany({ where: { ownerId } });
  await db().person.deleteMany({ where: { id: { in: [ownerId, passer] } } });
});

describe("shipPageGate without a database read", () => {
  test("an id that cannot be a ship is missing", async () => {
    for (const id of [Number.NaN, 100_000.5, 9_999_999_999]) expect(await shipPageGate(access("x"), id)).toBe("missing");
  });
});

describe.skipIf(!process.env.DATABASE_URL)("shipPageGate", () => {
  test("missing, draft, open and passed-on ships", async () => {
    expect(await shipPageGate(access(passer), 2_000_000_000)).toBe("missing");
    expect(await shipPageGate(access(passer), seqs["draft"])).toBe("missing");
    expect(await shipPageGate(access(passer), seqs["submitted"])).toBe("open");
    expect(await shipPageGate(access(passer), seqs["fraud-review"])).toBe("passed_on");
    expect(await shipPageGate(access("someone-else"), seqs["fraud-review"])).toBe("missing");
    expect(await shipPageGate(access("x", { canFraudReview: true }), seqs["fraud-review"])).toBe("open");
  });
});
