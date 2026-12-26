import { afterAll, afterEach, describe, expect, test } from "bun:test";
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

describe.skipIf(!process.env.DATABASE_URL)("outbox claim order with a broadcast waiting", () => {
  // Far enough back that no other row in the database is due.
  const CLAIM_AT = new Date("1850-01-01T00:00:00.000Z");
  const PREFIX = `priority:${RUN}:`;
  let closedTicketId = "";
  const clear = async () => {
    await db().botOutbox.deleteMany({ where: { dedupeKey: { startsWith: PREFIX } } });
    if (!closedTicketId) return;
    await db().botOutbox.deleteMany({ where: { kind: `ticket-resolved:${closedTicketId}` } });
    await db().ticket.deleteMany({ where: { id: closedTicketId } });
    closedTicketId = "";
  };
  // A resolved line is only sent while its ticket is still closed, so this one needs a real ticket.
  const queueResolvedLine = async (age: number) => {
    const closedAt = new Date("2026-12-01T00:00:00.000Z");
    const ticket = await db().ticket.create({
      data: { channelId: "C12345678", messageTs: "1765100000.000100", authorSlackId: "U12345678", text: PREFIX, status: "closed", closedAt },
      select: { id: true },
    });
    closedTicketId = ticket.id;
    await db().botOutbox.create({
      data: {
        kind: `ticket-resolved:${ticket.id}`,
        slackId: "C12345678",
        text: "resolved",
        href: "1765100000.000100",
        dedupeKey: `ticket-resolved:${ticket.id}:${closedAt.getTime()}`,
        nextAttemptAt: new Date(CLAIM_AT.getTime() - age * 1000),
      },
    });
    return `ticket-resolved:${ticket.id}`;
  };
  // `age` is how long before the poll the rows were queued, in seconds: a bigger one is older.
  const queue = (kind: string, count: number, age: number) =>
    db().botOutbox.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        kind,
        slackId: "U12345678",
        text: "Queued",
        dedupeKey: `${PREFIX}${kind}:${i}`,
        nextAttemptAt: new Date(CLAIM_AT.getTime() - age * 1000 + i),
      })),
    });
  const claim = async () => (await claimOutbox(CLAIM_AT, null)).map((item) => item.kind);
  const count = (kinds: string[], kind: string) => kinds.filter((k) => k === kind).length;

  afterEach(clear);

  test("a ticket reply queued after it goes out in the next poll, ahead of it", async () => {
    await queue("notice:team-message", 30, 600);
    await queue("ticket-reply:T1", 1, 60);
    const resolved = await queueResolvedLine(30);
    const kinds = await claim();
    expect(kinds.slice(0, 2)).toEqual(["ticket-reply:T1", resolved]);
    expect(count(kinds, "notice:team-message")).toBe(18);
  });

  test("a long queue of replies still leaves places for the broadcast", async () => {
    await queue("notice:team-message", 30, 600);
    await queue("ticket-reply:T1", 30, 60);
    const kinds = await claim();
    expect(count(kinds, "ticket-reply:T1")).toBe(15);
    expect(count(kinds, "notice:team-message")).toBe(5);
  });

  test("replies take the whole poll when nothing else waits", async () => {
    await queue("ticket-reply:T1", 30, 60);
    expect(count(await claim(), "ticket-reply:T1")).toBe(20);
  });
});
