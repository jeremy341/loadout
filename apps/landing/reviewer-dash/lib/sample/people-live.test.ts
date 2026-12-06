import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { databaseConfigured, db } from "@/lib/platform/db";
import { LIVE_PLAYER_LIMIT, accountKey, accountToUserRow, listLiveAccounts, liveAccount } from "./people-live";
import { getPlayer, listPlayers } from "./people";
import { playerRows } from "./people-data";

describe("accountKey", () => {
  test("a person id, a handle and a u- handle are keys; the u- prefix is dropped from the handle only", () => {
    expect(accountKey("cmxajr199000s28gtpxsn3su4")).toEqual({ id: "cmxajr199000s28gtpxsn3su4", handle: "cmxajr199000s28gtpxsn3su4" });
    expect(accountKey("Kestrel")).toEqual({ id: "Kestrel", handle: "kestrel" });
    expect(accountKey("u-kestrel")).toEqual({ id: "u-kestrel", handle: "kestrel" });
  });

  test("anything with other characters, or nothing, is not a key", () => {
    for (const bad of ["", "   ", "a b", "a/b", "a;b", "x".repeat(65), "é"]) expect(accountKey(bad)).toBeNull();
  });
});

describe("accountToUserRow", () => {
  const row = accountToUserRow({
    id: "p1",
    displayName: "Kestrel",
    email: "k@example.test",
    handle: "kestrel",
    slackId: null,
    createdAt: new Date("2026-03-04T05:06:07.000Z"),
    birthday: new Date("2011-02-03T00:00:00.000Z"),
  });

  test("carries the person id as the desk id, so every link and form posts the id the moderation rows use", () => {
    expect(row.id).toBe("p1");
    expect(row.display_name).toBe("Kestrel");
    expect(row.created_at).toBe("2026-03-04T05:06:07.000Z");
    expect(row.birthday).toBe("2011-02-03");
  });

  test("never fills the legal name or the address", () => {
    expect([row.real_name, row.first_name, row.last_name, row.address_line1, row.address_city, row.address_country, row.address_postal]).toEqual(["", "", "", "", "", "", ""]);
  });
});

// Another test file in the same bun process (live-ops.test.ts) swaps the db module for a stub and does not put it back, so a combined run
// can hand these tests a "configured" database with no tables. The two groups below need the real thing, or the real absence of one.
function realDb(): boolean {
  try {
    return typeof (db() as unknown as { person?: unknown }).person === "object";
  } catch {
    return false;
  }
}
const stubbed = databaseConfigured() && !realDb();

describe.skipIf(stubbed)("without a database, the sample builders are all there is", () => {
  const saved = process.env.DATABASE_URL;
  beforeAll(() => {
    delete process.env.DATABASE_URL;
  });
  afterAll(() => {
    if (saved !== undefined) process.env.DATABASE_URL = saved;
  });

  test("no account is found and none is listed", async () => {
    expect(await liveAccount("kestrel")).toBeNull();
    expect(await listLiveAccounts("")).toEqual([]);
  });

  test("a sample builder still resolves, and is not marked live", async () => {
    const sample = playerRows()[0];
    const data = await getPlayer(sample.id);
    expect(data?.user.id).toBe(sample.id);
    expect(data?.live).toBe(false);
  });

  test("an id nobody holds is still null, so the page answers 404", async () => {
    expect(await getPlayer("no-such-builder")).toBeNull();
    expect(await getPlayer("u-no-such-builder")).toBeNull();
  });

  test("the list is the sample builders only", async () => {
    const all = await listPlayers();
    expect(all.length).toBe(playerRows().length);
    expect(all.every((row) => !row.live)).toBe(true);
  });
});

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let accountId = "";
const HANDLE = `lv_${RUN}`;

describe.skipIf(!process.env.DATABASE_URL || !realDb())("a real account", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `live-${RUN}@people-test.example`, displayName: `Live ${RUN}`, handle: HANDLE } });
    accountId = person.id;
  });
  afterAll(async () => {
    await db().person.deleteMany({ where: { id: accountId } });
  });

  test("resolves by its person id, by its handle and by u- plus its handle: the keys the moderation rows and links carry", async () => {
    for (const key of [accountId, HANDLE, `u-${HANDLE}`]) {
      const data = await getPlayer(key);
      expect(data?.user.id, key).toBe(accountId);
      expect(data?.live, key).toBe(true);
      expect(data?.user.display_name, key).toBe(`Live ${RUN}`);
    }
  });

  test("a sample builder still resolves first, and an unknown id is still null", async () => {
    const sample = playerRows()[0];
    expect((await getPlayer(sample.id))?.live).toBe(false);
    expect(await getPlayer(`unknown-${RUN}`)).toBeNull();
  });

  test("the list holds the account beside the sample builders, search finds it, and sample rows are not live", async () => {
    const all = await listPlayers(`Live ${RUN}`);
    expect(all.map((row) => row.id)).toEqual([accountId]);
    expect(all[0].live).toBe(true);
    const everyone = await listPlayers();
    expect(everyone.some((row) => row.id === accountId)).toBe(true);
    expect(everyone.filter((row) => !row.live).length).toBe(playerRows().length);
  });

  test("the list never appends more than the limit", async () => {
    expect((await listLiveAccounts("")).length).toBeLessThanOrEqual(LIVE_PLAYER_LIMIT);
  });
});
