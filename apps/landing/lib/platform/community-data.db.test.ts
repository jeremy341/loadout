import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { toggleRsvp } from "./community-data";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `rsvp-race-${Date.now().toString(36)}`;
let personId = "";
let eventId = "";
let liveEventId = "";

describe.skipIf(!process.env.DATABASE_URL)("an RSVP racing an event stop", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "RSVP race" }, select: { id: true } });
    personId = person.id;
    const event = await db().event.create({
      data: { title: `RSVP race ${RUN}`, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 60 * 60_000) },
      select: { id: true },
    });
    eventId = event.id;
    const liveEvent = await db().event.create({
      data: { title: `RSVP double click ${RUN}`, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 60 * 60_000) },
      select: { id: true },
    });
    liveEventId = liveEvent.id;
  });

  afterAll(async () => {
    if (eventId) await db().event.deleteMany({ where: { id: eventId } });
    if (liveEventId) await db().event.deleteMany({ where: { id: liveEventId } });
    if (personId) await db().person.deleteMany({ where: { id: personId } });
  });

  test("refuses the RSVP when the stop commits before the write", async () => {
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
      pending = toggleRsvp(personId, eventId);
      await settledOrBlocked(pending, 1, blockerPid);
      await tx.event.update({ where: { id: eventId }, data: { stoppedAt: new Date() } });
    });

    expect(await pending).toEqual({ ok: false, message: "That event is not taking RSVPs." });
    expect(await db().eventRsvp.count({ where: { eventId, personId } })).toBe(0);
  });

  test("concurrent adds keep one RSVP and both report the going state", async () => {
    let first: Promise<unknown> | undefined;
    let second: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${liveEventId} FOR UPDATE`;
      first = toggleRsvp(personId, liveEventId);
      second = toggleRsvp(personId, liveEventId);
      await settledOrBlocked(first, 1, blockerPid);
      await settledOrBlocked(second, 2, blockerPid);
    });

    expect(await Promise.all([first, second])).toEqual([
      { ok: true, going: true },
      { ok: true, going: true },
    ]);
    expect(await db().eventRsvp.count({ where: { eventId: liveEventId, personId } })).toBe(1);
  });
});
