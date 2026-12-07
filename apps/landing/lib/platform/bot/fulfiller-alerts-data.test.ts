import { beforeEach, describe, expect, test } from "bun:test";
import type { PrismaClient } from "../../generated/prisma/client";
import { readAlertState, setAlerts } from "./fulfiller-alerts-data";

// The database client is passed in, so the real code runs against this in-memory stand-in and no module is replaced.
type Row = { personId: string; alertsOn: boolean; slackId: string; bannedAt: Date | null };
type Audit = { actorId: string; action: string; targetType: string; targetId: string; reason: string };

let rows: Row[] = [];
let audits: Audit[] = [];
let updates = 0;

const matches = (row: Row, slackId: string) => row.slackId === slackId && row.bannedAt === null;

const fake = {
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fake),
  fulfiller: {
    findFirst: async ({ where }: { where: { person: { slackId: string; bannedAt: null } } }) => {
      const row = rows.find((candidate) => matches(candidate, where.person.slackId));
      return row ? { personId: row.personId, alertsOn: row.alertsOn } : null;
    },
    updateMany: async ({ where, data }: { where: { personId: string; alertsOn: boolean }; data: { alertsOn: boolean } }) => {
      updates += 1;
      const row = rows.find((candidate) => candidate.personId === where.personId && candidate.alertsOn === where.alertsOn);
      if (!row) return { count: 0 };
      row.alertsOn = data.alertsOn;
      return { count: 1 };
    },
  },
  auditEvent: {
    create: async ({ data }: { data: Audit }) => {
      audits.push(data);
      return data;
    },
  },
};

const client = fake as unknown as PrismaClient;

beforeEach(() => {
  rows = [
    { personId: "p1", alertsOn: false, slackId: "U00000001", bannedAt: null },
    { personId: "p2", alertsOn: true, slackId: "U00000002", bannedAt: null },
    { personId: "p3", alertsOn: true, slackId: "U00000003", bannedAt: new Date("2026-12-01T00:00:00.000Z") },
  ];
  audits = [];
  updates = 0;
});

describe("readAlertState", () => {
  test("a fulfiller reads their switch", async () => {
    expect(await readAlertState("U00000001", client)).toEqual({ fulfiller: true, on: false });
    expect(await readAlertState("U00000002", client)).toEqual({ fulfiller: true, on: true });
  });

  test("a person who is not a fulfiller, or is banned, or is unknown reads as not a fulfiller", async () => {
    expect(await readAlertState("U00000009", client)).toEqual({ fulfiller: false, on: false });
    expect(await readAlertState("U00000003", client)).toEqual({ fulfiller: false, on: false });
  });
});

describe("setAlerts", () => {
  test("refuses a person who is not a fulfiller, and writes nothing", async () => {
    expect(await setAlerts("U00000009", true, client)).toEqual({ ok: false, code: "not_fulfiller" });
    expect(await setAlerts("U00000003", true, client)).toEqual({ ok: false, code: "not_fulfiller" });
    expect(updates).toBe(0);
    expect(audits).toEqual([]);
  });

  test("setting the value it already has writes nothing and audits nothing", async () => {
    expect(await setAlerts("U00000002", true, client)).toEqual({ ok: true, on: true });
    expect(updates).toBe(0);
    expect(audits).toEqual([]);
  });

  test("a real change is written and audited, with the actor and a reason", async () => {
    expect(await setAlerts("U00000001", true, client)).toEqual({ ok: true, on: true });
    expect(rows[0]?.alertsOn).toBe(true);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorId: "slack:U00000001",
      action: "bot.fulfiller.alerts_on",
      targetType: "Person",
      targetId: "p1",
    });
    expect(audits[0]?.reason.length).toBeGreaterThanOrEqual(10);
  });

  test("turning alerts off is audited under its own action", async () => {
    expect(await setAlerts("U00000002", false, client)).toEqual({ ok: true, on: false });
    expect(audits.map((audit) => audit.action)).toEqual(["bot.fulfiller.alerts_off"]);
  });
});
