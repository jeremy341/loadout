// An account with a lot of history takes longer to erase than Prisma's five-second transaction default. Needs a database.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { completeErasureRequest } from "./privacy-erasure";

const RUN = `slow-${Date.now().toString(36)}`;
const PAST = new Date(Date.now() - 60 * 86_400_000);
let personId = "";

// The real client, with the transaction's work starting late. The options the caller chose are passed through.
const slowClient = {
  $transaction: ((run: (tx: unknown) => Promise<unknown>, options?: { timeout?: number; maxWait?: number }) =>
    db().$transaction(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 5_500));
      return run(tx);
    }, options)) as unknown as ReturnType<typeof db>["$transaction"],
};

describe.skipIf(!process.env.DATABASE_URL)("an erasure that runs past five seconds", () => {
  afterAll(async () => {
    await db().erasureRequest.deleteMany({ where: { personId } });
    await db().person.deleteMany({ where: { id: personId } });
  });

  test("still completes", async () => {
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN }, select: { id: true } })).id;
    const request = await db().erasureRequest.create({ data: { personId, status: "requested", requestedAt: PAST, scheduledFor: PAST } });

    expect(await completeErasureRequest({ requestId: request.id, now: new Date() }, { client: slowClient })).toBe(true);
    expect((await db().erasureRequest.findUnique({ where: { id: request.id }, select: { status: true } }))?.status).toBe("done");
  }, 30_000);
});
