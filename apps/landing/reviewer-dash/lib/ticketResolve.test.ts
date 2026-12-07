import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { resolveTicketFromDash } from "./tickets";

// The database client is passed in, so the real resolve runs against this in-memory stand-in and no module is replaced.
type TicketRow = { id: string; channelId: string; messageTs: string; status: string; closedAt: Date | null; closedBy: string | null };
type OutboxRow = { id: string; kind: string; slackId: string; text: string; href: string | null; dedupeKey: string };

let ticket: TicketRow | null = null;
let outbox: OutboxRow[] = [];
let audits: Array<{ actorId: string; action: string }> = [];
// When set, the conditional write reports that another resolve got there first.
let loseRace = false;

const fake = {
  ticket: {
    findFirst: async () => (ticket ? { ...ticket } : null),
    updateMany: async ({ where, data }: { where: { id: string; status: string }; data: { status: string; closedAt: Date; closedBy: string } }) => {
      if (loseRace || !ticket) return { count: 0 };
      if (ticket.id !== where.id || ticket.status !== where.status) return { count: 0 };
      ticket = { ...ticket, status: data.status, closedAt: data.closedAt, closedBy: data.closedBy };
      return { count: 1 };
    },
  },
  auditEvent: {
    create: async ({ data }: { data: { actorId: string; action: string } }) => {
      audits.push({ actorId: data.actorId, action: data.action });
      return data;
    },
  },
  botOutbox: {
    upsert: async ({ where, create }: { where: { dedupeKey: string }; create: Omit<OutboxRow, "id"> }) => {
      const existing = outbox.find((row) => row.dedupeKey === where.dedupeKey);
      if (existing) return { id: existing.id };
      const row: OutboxRow = { id: `o${outbox.length + 1}`, ...create };
      outbox.push(row);
      return { id: row.id };
    },
  },
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fake),
};

const client = fake as unknown as PrismaClient;
const originalSwitch = process.env.LOADOUT_TICKET_THREAD_SYNC;
const MESSAGE_TS = "1765100000.000100";

const openTicket = (): TicketRow => ({ id: "tk1", channelId: "C12345678", messageTs: MESSAGE_TS, status: "open", closedAt: null, closedBy: null });
const actor = { slackId: "U12345678", username: "staff" };

beforeEach(() => {
  process.env.LOADOUT_TICKET_THREAD_SYNC = "on";
  ticket = openTicket();
  outbox = [];
  audits = [];
  loseRace = false;
});

afterAll(() => {
  if (originalSwitch === undefined) delete process.env.LOADOUT_TICKET_THREAD_SYNC;
  else process.env.LOADOUT_TICKET_THREAD_SYNC = originalSwitch;
});

describe("resolveTicketFromDash", () => {
  test("an open ticket is closed, audited, and queues one resolved line for its thread", async () => {
    expect(await resolveTicketFromDash(MESSAGE_TS, actor, client)).toEqual({ ok: true });
    expect(ticket?.status).toBe("closed");
    expect(audits).toEqual([{ actorId: "slack:U12345678", action: "bot.ticket.close" }]);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      kind: "ticket-resolved:tk1",
      slackId: "C12345678",
      text: "U12345678",
      href: MESSAGE_TS,
    });
    expect(outbox[0]?.dedupeKey).toMatch(/^ticket-resolved:tk1:\d+$/);
  });

  test("a ticket that is already closed changes nothing and queues nothing", async () => {
    ticket = { ...openTicket(), status: "closed", closedAt: new Date("2026-12-06T00:00:00.000Z"), closedBy: "U00000009" };
    expect(await resolveTicketFromDash(MESSAGE_TS, actor, client)).toEqual({ ok: true, alreadyClosed: true });
    expect(outbox).toEqual([]);
    expect(audits).toEqual([]);
  });

  test("a resolve that another request closed first writes nothing and queues nothing", async () => {
    loseRace = true;
    expect(await resolveTicketFromDash(MESSAGE_TS, actor, client)).toEqual({ ok: true, alreadyClosed: true });
    expect(outbox).toEqual([]);
    expect(audits).toEqual([]);
  });

  test("with the switch off the ticket still closes, and nothing is queued", async () => {
    delete process.env.LOADOUT_TICKET_THREAD_SYNC;
    expect(await resolveTicketFromDash(MESSAGE_TS, actor, client)).toEqual({ ok: true });
    expect(ticket?.status).toBe("closed");
    expect(outbox).toEqual([]);
  });

  test("a message time that is not a ticket time is refused before any read", async () => {
    expect(await resolveTicketFromDash("not-a-ts", actor, client)).toEqual({ ok: false, error: "Invalid ticket id." });
    expect(outbox).toEqual([]);
  });
});
