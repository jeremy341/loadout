import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { claimOutbox, type DmLimiter } from "./outbox-data";

const RUN = randomUUID();
const NOW = new Date("1900-01-01T00:00:00.000Z");
const RESET_AT = new Date(NOW.getTime() + 60_000);
const LEASE_UNTIL = new Date(NOW.getTime() + 120_000);
let rowId = "";

describe.skipIf(!process.env.DATABASE_URL)("outbox database claim race", () => {
  afterAll(async () => {
    if (rowId) await db().botOutbox.deleteMany({ where: { id: rowId } });
  });

  test("a stale rate-limit result cannot shorten a lease already won by another poll", async () => {
    const row = await db().botOutbox.create({
      data: {
        kind: "notice:kudos",
        slackId: "U12345678",
        text: "Audit queue row",
        dedupeKey: `audit-outbox-race:${RUN}`,
        nextAttemptAt: NOW,
      },
      select: { id: true },
    });
    rowId = row.id;

    let markDeferredPollReady!: () => void;
    const deferredPollReady = new Promise<void>((resolve) => { markDeferredPollReady = resolve; });
    let markFirstClaimFinished!: () => void;
    const firstClaimFinished = new Promise<void>((resolve) => { markFirstClaimFinished = resolve; });
    const accepting: DmLimiter = {
      take: async () => { await deferredPollReady; return { ok: true }; },
      giveBack: async () => {},
    };
    const deferring: DmLimiter = {
      take: async () => { markDeferredPollReady(); await firstClaimFinished; return { ok: false, resetAt: RESET_AT }; },
      giveBack: async () => {},
    };

    const firstPoll = claimOutbox(NOW, accepting).then(
      (items) => { markFirstClaimFinished(); return items; },
      (error: unknown) => { markFirstClaimFinished(); throw error; },
    );
    const secondPoll = claimOutbox(NOW, deferring);
    const [claimed, deferred] = await Promise.all([firstPoll, secondPoll]);

    expect(claimed.map((item) => item.id)).toEqual([row.id]);
    expect(deferred).toEqual([]);
    expect((await db().botOutbox.findUnique({ where: { id: row.id } }))?.nextAttemptAt).toEqual(LEASE_UNTIL);
    expect(await claimOutbox(RESET_AT, null)).toEqual([]);
  });
});
