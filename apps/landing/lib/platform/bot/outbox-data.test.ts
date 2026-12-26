import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "../db";
import type { DmLimiter } from "./outbox-data";

// A tiny in-memory stand-in for the Prisma client. The conditional updateMany is evaluated against the same rules the
// database uses, so these tests prove the CAS actually guards the row rather than just checking the shape of the call.
type Row = {
  id: string;
  status: string;
  attempts: number;
  dedupeKey: string;
  nextAttemptAt?: Date;
  lastError?: string | null;
  sentAt?: Date | null;
  kind?: string;
  slackId?: string;
  text?: string;
  href?: string | null;
};

let rows = new Map<string, Row>();
let calls: Array<Record<string, unknown>> = [];
let failWrites = false;
let failDbResolution = false;
let eligiblePerson: { id: string; slackId: string; bannedAt: Date | null } | null = null;
let fulfiller: { personId: string; alertsOn: boolean; person: { id: string; slackId: string; bannedAt: Date | null } } | null = null;
let ticketState: { status: string; closedAt: Date | null } | null = null;
let eligibilityReadFails = false;

function applyData(row: Row, data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && typeof value === "object" && "increment" in value) {
      (row as unknown as Record<string, number>)[key] = ((row as unknown as Record<string, number>)[key] ?? 0) + Number((value as { increment: number }).increment);
    } else {
      (row as unknown as Record<string, unknown>)[key] = value;
    }
  }
}

function matchesWhere(row: Row, where: Record<string, unknown>): boolean {
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.attempts !== undefined && row.attempts !== where.attempts) return false;
  const nextAttemptAt = where.nextAttemptAt as { lte?: Date } | undefined;
  if (nextAttemptAt?.lte && row.nextAttemptAt && row.nextAttemptAt > nextAttemptAt.lte) return false;
  if (where.status !== undefined) {
    if (where.status !== null && typeof where.status === "object") {
      const { not, notIn, in: included } = where.status as { not?: string; notIn?: string[]; in?: string[] };
      if (not === row.status || notIn?.includes(row.status)) return false;
      if (included && !included.includes(row.status)) return false;
    } else if (row.status !== where.status) return false;
  }
  return true;
}

type KindPrefix = { kind: { startsWith: string } };
const kindIn = (row: Row, prefixes: KindPrefix[]) => prefixes.some(({ kind }) => (row.kind ?? "").startsWith(kind.startsWith));

const client = {
  person: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      if (eligibilityReadFails) throw new Error("read failed");
      return eligiblePerson?.id === where.id ? eligiblePerson : null;
    },
  },
  fulfiller: {
    findUnique: async ({ where }: { where: { personId: string } }) => fulfiller?.personId === where.personId ? fulfiller : null,
  },
  ticket: { findUnique: async () => ticketState },
  botOutbox: {
    // The claim reads thread rows (OR) and everything else (NOT OR) separately, so the fake tells them apart by kind.
    findMany: async ({ where }: { where: { nextAttemptAt: { lte: Date }; OR?: KindPrefix[]; NOT?: { OR: KindPrefix[] } } }) =>
      [...rows.values()].filter((row) =>
        row.status === "pending"
        && (row.nextAttemptAt === undefined || row.nextAttemptAt <= where.nextAttemptAt.lte)
        && (!where.OR || kindIn(row, where.OR))
        && !(where.NOT && kindIn(row, where.NOT.OR))),
    findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      calls.push({ kind: "update", where, data });
      const row = rows.get(where.id);
      if (!row) throw new Error("update on a missing row");
      applyData(row, data);
      return row;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      calls.push({ kind: "updateMany", where, data });
      const row = where.id ? rows.get(String(where.id)) : [...rows.values()].find((item) => item.dedupeKey === where.dedupeKey);
      if (!row || !matchesWhere(row, where)) return { count: 0 };
      applyData(row, data);
      return { count: 1 };
    },
    upsert: async ({ where, create }: { where: { dedupeKey: string }; create: Record<string, unknown> }) => {
      calls.push({ kind: "upsert", where, create });
      if (failWrites) throw new Error("database down");
      const existing = [...rows.values()].find((row) => row.dedupeKey === where.dedupeKey);
      if (existing) return { id: existing.id };
      const id = `u${rows.size + 1}`;
      rows.set(id, { id, status: "pending", attempts: 0, ...create } as Row);
      return { id };
    },
    createMany: async ({ data }: { data: Record<string, unknown> }) => {
      if ([...rows.values()].some((row) => row.dedupeKey === data.dedupeKey)) return { count: 0 };
      const id = `u${rows.size + 1}`;
      rows.set(id, { id, status: "pending", attempts: 0, ...data } as Row);
      return { count: 1 };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      calls.push({ kind: "deleteMany", where });
      return { count: 3 };
    },
  },
  ticketMessage: {
    updateMany: async (args: Record<string, unknown>) => {
      calls.push({ kind: "ticketMessage.updateMany", ...args });
      return { count: 1 };
    },
  },
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(client),
};

mock.module("../db", () => ({ ...realDb, db: () => { if (failDbResolution) throw new Error("db resolved"); return client; } }));
afterAll(() => mock.restore());

const { ackOutbox, claimOutbox, cleanupBotOutbox, enqueue, enqueueChannelInvite, enqueueChannelPost, enqueueThreadReply, enqueueTicketResolved, failOutbox } = await import("./outbox-data");

beforeEach(() => {
  rows = new Map();
  calls = [];
  failWrites = false;
  failDbResolution = false;
  eligiblePerson = null;
  fulfiller = null;
  ticketState = null;
  eligibilityReadFails = false;
});

const NOW = new Date("2026-12-07T10:00:00.000Z");
const dm = (id: string): Row => ({ id, status: "pending", attempts: 0, dedupeKey: `d-${id}`, kind: "notice:kudos", slackId: "U12345678", text: "hi", href: null });

// A limiter that answers the given verdict and records who it was asked about and who was given a slot back.
function fakeLimiter(verdict: { ok: true } | { ok: false; resetAt: Date }, onTake?: () => void) {
  const taken: string[] = [];
  const given: string[] = [];
  const limiter: DmLimiter = {
    async take(slackId) {
      onTake?.();
      taken.push(slackId);
      return verdict;
    },
    async giveBack(slackId) {
      given.push(slackId);
    },
  };
  return { limiter, taken, given };
}

describe("claimOutbox limits", () => {
  test("a direct message over its limit waits until the window resets, and is not dropped or failed", async () => {
    const resetAt = new Date("2026-12-07T10:01:00.000Z");
    rows.set("r1", dm("r1"));
    const { limiter, taken } = fakeLimiter({ ok: false, resetAt });
    expect(await claimOutbox(NOW, limiter)).toEqual([]);
    expect(taken).toEqual(["U12345678"]);
    const row = rows.get("r1");
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(0);
    expect(row?.nextAttemptAt).toEqual(resetAt);
  });

  test("a direct message with a slot is claimed and leased for two minutes", async () => {
    rows.set("r1", dm("r1"));
    const { limiter, given } = fakeLimiter({ ok: true });
    expect((await claimOutbox(NOW, limiter)).map((item) => item.id)).toEqual(["r1"]);
    expect(rows.get("r1")?.nextAttemptAt?.getTime()).toBe(NOW.getTime() + 120_000);
    expect(given).toEqual([]);
  });

  test("when another poll wins the claim, the slot is given back", async () => {
    rows.set("r1", dm("r1"));
    const { limiter, given } = fakeLimiter({ ok: true }, () => {
      const row = rows.get("r1");
      if (row) row.status = "sent";
    });
    expect(await claimOutbox(NOW, limiter)).toEqual([]);
    expect(given).toEqual(["U12345678"]);
  });

  test("a stale rate-limit result cannot shorten a lease won by another poll", async () => {
    rows.set("r1", dm("r1"));
    const resetAt = new Date(NOW.getTime() + 60_000);
    let markLeased!: () => void;
    const leaseApplied = new Promise<void>((resolve) => { markLeased = resolve; });
    const allowing: DmLimiter = { take: async () => ({ ok: true }), giveBack: async () => {} };
    const deferring: DmLimiter = {
      take: async () => { await leaseApplied; return { ok: false, resetAt }; },
      giveBack: async () => {},
    };
    const originalUpdateMany = client.botOutbox.updateMany;
    client.botOutbox.updateMany = async (args) => {
      const result = await originalUpdateMany(args);
      const until = (args.data as { nextAttemptAt?: Date }).nextAttemptAt;
      if (until?.getTime() === NOW.getTime() + 120_000) markLeased();
      return result;
    };

    try {
      const [claimed, deferred] = await Promise.all([claimOutbox(NOW, allowing), claimOutbox(NOW, deferring)]);
      expect(claimed.map((item) => item.id)).toEqual(["r1"]);
      expect(deferred).toEqual([]);
      expect(rows.get("r1")?.nextAttemptAt).toEqual(new Date(NOW.getTime() + 120_000));
    } finally {
      client.botOutbox.updateMany = originalUpdateMany;
    }
  });

  test("ticket replies, retired rows and channel posts never take a direct-message slot", async () => {
    rows.set("t", { ...dm("t"), kind: "ticket-reply:T1" });
    rows.set("a", { ...dm("a"), kind: "announcement" });
    rows.set("c", { ...dm("c"), kind: "channel-post:code-host" });
    const { limiter, taken } = fakeLimiter({ ok: false, resetAt: NOW });
    expect((await claimOutbox(NOW, limiter)).map((item) => item.id).sort()).toEqual(["a", "c", "t"]);
    expect(taken).toEqual([]);
  });

  test("with no limiter (LOADOUT_BOT_DM_LIMITS is off) direct messages are claimed as before", async () => {
    rows.set("r1", dm("r1"));
    expect((await claimOutbox(NOW, null)).map((item) => item.id)).toEqual(["r1"]);
  });
});

describe("enqueueThreadReply", () => {
  const ticket = { id: "t1", channelId: "C12345678", messageTs: "1765100000.000100" };

  test("keeps a long dashboard reply whole, marker included", async () => {
    const reply = `[by:U12345678] ${"a".repeat(4000)}`;
    await enqueueThreadReply(ticket, "m1", reply);
    expect([...rows.values()][0]?.text).toBe(reply);
  });
});

describe("enqueueChannelPost", () => {
  test("is refused for anything that is not a channel id, and writes nothing", async () => {
    const result = await enqueueChannelPost({ topic: "code-host", channelId: "U0123456789", text: "x", href: null, dedupeKey: "k" });
    expect(result.ok).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe("ackOutbox", () => {
  test("a missing row is reported without any write", async () => {
    expect(await ackOutbox("missing", null)).toEqual({ ok: false, code: "not_found" });
    expect(calls).toEqual([]);
  });

  test("uses a conditional updateMany, never a bare update, and only the winner increments attempts", async () => {
    rows.set("o1", { id: "o1", status: "pending", attempts: 1, dedupeKey: "notice:kudos:p1:abc" });

    expect(await ackOutbox("o1", null)).toEqual({ ok: true });
    const writes = calls.filter((c) => c.kind === "updateMany");
    expect(writes).toHaveLength(1);
    expect(writes[0].where).toEqual({ id: "o1", status: { notIn: ["sent", "cancelled"] } });
    expect(writes[0].data).toMatchObject({ status: "sent", attempts: { increment: 1 } });
    expect(calls.some((c) => c.kind === "update")).toBe(false);
    expect(rows.get("o1")).toMatchObject({ status: "sent", attempts: 2 });

    // A second ack finds the row already sent, loses the CAS and cannot increment again.
    expect(await ackOutbox("o1", null)).toEqual({ ok: true });
    expect(calls.filter((c) => c.kind === "updateMany")).toHaveLength(2);
    expect(rows.get("o1")!.attempts).toBe(2);
  });

  test("stamps a ticket reply only when this ack actually won", async () => {
    rows.set("o2", { id: "o2", status: "pending", attempts: 1, dedupeKey: "ticket-reply:t1:m1" });
    await ackOutbox("o2", "1710000000.000123");
    expect(calls.filter((c) => c.kind === "ticketMessage.updateMany")).toHaveLength(1);
    expect(rows.get("o2")!.attempts).toBe(2);
  });
});

describe("failOutbox", () => {
  const now = new Date("2026-11-20T10:00:00.000Z");

  test("CAS-guards on status and the exact attempt count, so attempts are not lost", async () => {
    rows.set("f1", { id: "f1", status: "pending", attempts: 2, dedupeKey: "notice:x" });

    expect(await failOutbox("f1", "slack_error", false, now)).toEqual({ ok: true, status: "pending" });
    const writes = calls.filter((c) => c.kind === "updateMany");
    expect(writes).toHaveLength(1);
    expect(writes[0].where).toEqual({ id: "f1", status: "pending", attempts: 2 });
    expect(writes[0].data).toMatchObject({ status: "pending", attempts: 3, lastError: "slack_error" });
    expect(calls.some((c) => c.kind === "update")).toBe(false);
    expect(rows.get("f1")!.attempts).toBe(3);
    // The third failure waits 30 minutes (BACKOFF_MINUTES[2]).
    expect(rows.get("f1")!.nextAttemptAt!.getTime()).toBe(now.getTime() + 30 * 60_000);
  });

  test("a failure that loses the race re-reads and does not overwrite the newer attempt count", async () => {
    rows.set("f2", { id: "f2", status: "pending", attempts: 3, dedupeKey: "x" });
    let reads = 0;
    const originalFind = client.botOutbox.findUnique;
    const originalUpdateMany = client.botOutbox.updateMany;
    client.botOutbox.findUnique = async (args) => {
      reads += 1;
      return originalFind(args);
    };
    let stolen = false;
    client.botOutbox.updateMany = async (args) => {
      if (!stolen) {
        stolen = true;
        // A concurrent failure landed between our read and our CAS write: it moved attempts from 3 to 4, so our write loses.
        const row = rows.get(String(args.where.id));
        if (row) row.attempts = 4;
        calls.push({ kind: "updateMany", where: args.where, data: args.data, count: 0 });
        return { count: 0 };
      }
      return originalUpdateMany(args);
    };
    try {
      const result = await failOutbox("f2", "boom", false, now);
      expect(result).toEqual({ ok: true, status: "failed" });
      expect(reads).toBe(2);
      expect(rows.get("f2")!.attempts).toBe(5);
      expect(rows.get("f2")!.status).toBe("failed");
      const writes = calls.filter((c) => c.kind === "updateMany");
      expect(writes).toHaveLength(2);
      expect(writes[0].where).toMatchObject({ status: "pending", attempts: 3 });
      expect(writes[1].where).toMatchObject({ status: "pending", attempts: 4 });
    } finally {
      client.botOutbox.findUnique = originalFind;
      client.botOutbox.updateMany = originalUpdateMany;
    }
  });

  test("a failure after an ack cannot reset a sent row", async () => {
    rows.set("f3", { id: "f3", status: "sent", attempts: 5, dedupeKey: "x" });
    expect(await failOutbox("f3", "boom", true, now)).toEqual({ ok: true, status: "sent" });
    expect(calls.filter((c) => c.kind === "updateMany")).toHaveLength(0);
    expect(rows.get("f3")).toMatchObject({ status: "sent", attempts: 5 });
  });

  test("a missing row is reported without any write", async () => {
    expect(await failOutbox("missing", "boom", true, now)).toEqual({ ok: false, code: "not_found" });
    expect(calls).toEqual([]);
  });
});

describe("enqueueTicketResolved", () => {
  const ticket = { id: "t1", channelId: "C12345678", messageTs: "1765100000.000100" };
  const closedAt = new Date(1765100500000);
  const original = process.env.LOADOUT_TICKET_THREAD_SYNC;

  beforeEach(() => {
    process.env.LOADOUT_TICKET_THREAD_SYNC = "on";
  });
  afterAll(() => {
    if (original === undefined) delete process.env.LOADOUT_TICKET_THREAD_SYNC;
    else process.env.LOADOUT_TICKET_THREAD_SYNC = original;
  });

  test("queues the resolved line in the ticket's thread, keyed by the closing time", async () => {
    await enqueueTicketResolved(ticket, "U12345678", closedAt);
    expect([...rows.values()]).toEqual([
      expect.objectContaining({
        kind: "ticket-resolved:t1",
        slackId: "C12345678",
        text: "U12345678",
        href: "1765100000.000100",
        dedupeKey: "ticket-resolved:t1:1765100500000",
      }),
    ]);
  });

  test("a resolver who is not a person reads as resolved", async () => {
    await enqueueTicketResolved(ticket, "sample", closedAt);
    expect([...rows.values()][0]?.text).toBe("resolved");
  });

  test("with the switch off, nothing is queued", async () => {
    delete process.env.LOADOUT_TICKET_THREAD_SYNC;
    await enqueueTicketResolved(ticket, "U12345678", closedAt);
    expect(rows.size).toBe(0);
  });

  test("a failed write is logged and never thrown, so the resolve still stands", async () => {
    failWrites = true;
    await expect(enqueueTicketResolved(ticket, "U12345678", closedAt)).resolves.toBeUndefined();
    expect(rows.size).toBe(0);
  });
});

describe("enqueueChannelInvite", () => {
  test("writes one invite per person and channel, with the text invite and no href", async () => {
    await enqueueChannelInvite("main", "p1", "U12345678");
    await enqueueChannelInvite("main", "p1", "U12345678");
    expect([...rows.values()]).toEqual([
      expect.objectContaining({ kind: "channel-invite:main", slackId: "U12345678", text: "invite", href: null, dedupeKey: "channel-invite:main:p1" }),
    ]);
  });
});

describe("cleanupBotOutbox", () => {
  test("deletes sent rows older than seven days and never a channel invite; failed rows are not in the sweep", async () => {
    const count = await cleanupBotOutbox(NOW);
    expect(count).toBe(3);
    expect(calls).toEqual([
      {
        kind: "deleteMany",
        where: {
          status: "sent",
          sentAt: { lt: new Date("2026-11-30T10:00:00.000Z") },
          NOT: { kind: { startsWith: "channel-invite:" } },
        },
      },
    ]);
  });
});

describe("claim-time eligibility", () => {
  const invite = { ...dm("invite"), kind: "channel-invite:main", dedupeKey: "channel-invite:main:p1" };
  const alert = { ...dm("alert"), kind: "notice:order-alert", dedupeKey: "notice:order-alert:ord:f1" };
  const person = { id: "p1", slackId: "U12345678", bannedAt: null };

  test.each([null, { ...person, bannedAt: NOW }, { ...person, slackId: "U00000009" }])(
    "cancels an invite when its original recipient is ineligible (%j)", async (recipient) => {
      eligiblePerson = recipient;
      rows.set(invite.id, { ...invite });
      expect(await claimOutbox(NOW, null)).toEqual([]);
      expect(rows.get(invite.id)).toMatchObject({ status: "cancelled", attempts: 0 });
      expect(await failOutbox(invite.id, "timeout", false, NOW)).toEqual({ ok: true, status: "cancelled" });
      await ackOutbox(invite.id, null, NOW);
      expect(rows.get(invite.id)?.status).toBe("cancelled");
    },
  );

  test.each([
    null,
    { personId: "f1", alertsOn: false, person },
    { personId: "f1", alertsOn: true, person: { ...person, bannedAt: NOW } },
    { personId: "f1", alertsOn: true, person: { ...person, slackId: "U00000009" } },
  ])("cancels an ineligible order alert before spending a DM slot (%j)", async (recipient) => {
    fulfiller = recipient;
    rows.set(alert.id, { ...alert });
    const { limiter, taken } = fakeLimiter({ ok: true });
    expect(await claimOutbox(NOW, limiter)).toEqual([]);
    expect(taken).toEqual([]);
    expect(rows.get(alert.id)).toMatchObject({ status: "cancelled", attempts: 0 });
  });

  test("claims only the current closure and preserves the bot item shape", async () => {
    const kind = "ticket-resolved:t1";
    rows.set("old", { ...dm("old"), kind, dedupeKey: `${kind}:${NOW.getTime() - 5000}` });
    rows.set("new", { ...dm("new"), kind, dedupeKey: `${kind}:${NOW.getTime()}` });
    ticketState = { status: "closed", closedAt: NOW };
    expect(await claimOutbox(NOW, null)).toEqual([{ id: "new", kind, slackId: "U12345678", text: "hi", href: null }]);
    expect(rows.get("old")?.status).toBe("cancelled");
  });

  test("cancels a resolve for a reopened ticket", async () => {
    const kind = "ticket-resolved:t1";
    rows.set("reopened", { ...dm("reopened"), kind, dedupeKey: `${kind}:${NOW.getTime()}` });
    ticketState = { status: "open", closedAt: null };
    expect(await claimOutbox(NOW, null)).toEqual([]);
    expect(rows.get("reopened")?.status).toBe("cancelled");
  });

  test("an eligibility read failure leaves the row pending and does not stop the batch", async () => {
    eligibilityReadFails = true;
    eligiblePerson = person;
    rows.set(invite.id, { ...invite });
    rows.set("other", dm("other"));
    expect((await claimOutbox(NOW, null)).map((item) => item.id)).toEqual(["other"]);
    expect(rows.get(invite.id)).toMatchObject({ status: "pending", attempts: 0 });
    eligibilityReadFails = false;
    expect((await claimOutbox(NOW, null)).map((item) => item.id)).toEqual(["invite"]);
  });

  test("a failed order-alert send is final on its first report", async () => {
    fulfiller = { personId: "f1", alertsOn: true, person };
    rows.set(alert.id, { ...alert });
    expect((await claimOutbox(NOW, null)).map((item) => item.id)).toEqual([alert.id]);
    expect(await failOutbox(alert.id, "timeout", false, NOW)).toEqual({ ok: true, status: "failed" });
    expect(rows.get(alert.id)).toMatchObject({ status: "failed", attempts: 1 });
  });
});

test("invalid enqueue inputs are refused before resolving the default database", async () => {
  failDbResolution = true;
  await expect(enqueue({ kind: "notice:kudos", slackId: "U12345678", text: "hi", href: "https://example.com", dedupeKey: "x" }))
    .resolves.toMatchObject({ ok: false });
  await expect(enqueueChannelPost({ topic: "shop", channelId: "U12345678", text: "hi", href: null, dedupeKey: "x" }))
    .resolves.toMatchObject({ ok: false });
});

describe("a verdict post that will not be sent", () => {
  test("tells the owners once it has failed for good, and not while it is retried", async () => {
    const told: unknown[] = [];
    mock.module("../verdict-alerts", () => ({ tellOwnersPostFailed: async (failure: unknown) => void told.push(failure) }));
    rows.set("v", { id: "v", status: "pending", attempts: 0, dedupeKey: "channel-post:review-verdict:p1:1", kind: "channel-post:review-verdict", href: "/dashboard/explore/p1" });
    await failOutbox("v", "rate_limited", false);
    expect(told).toEqual([]);
    await failOutbox("v", "not_in_channel", true);
    expect(told).toEqual([{ key: "channel-post:review-verdict:p1:1", code: "not_in_channel", href: "/dashboard/explore/p1" }]);
  });
});
