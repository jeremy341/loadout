// The notification limit is per person and kind: a run of follows from someone else must not drop the notices LOADOUT itself sends.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { notify } from "./notifications-data";

const RUN = `notify-${Date.now().toString(36)}`;
let personId = "";

describe.skipIf(!process.env.DATABASE_URL)("the notification limit", () => {
  beforeAll(async () => {
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Notified" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (personId) await db().person.deleteMany({ where: { id: personId } });
  });

  test("a full follow budget leaves the other kinds through", async () => {
    let refused = false;
    for (let i = 0; i < 200 && !refused; i++) refused = !(await notify(personId, "follow", { title: "Someone followed you" })).ok;
    expect(refused).toBe(true);
    expect(await notify(personId, "ship-approved", { title: "Your ship was approved" })).toEqual({ ok: true, sent: true });
    expect(await notify(personId, "moderation", { title: "Moderation warning" })).toEqual({ ok: true, sent: true });
  }, 30_000);
});
