// Owner Ore grants and take-backs: the input rules, then the writes against the real database (DATABASE_URL exported, --isolate).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `ore-grant-${Date.now().toString(36)}`;
const TAG = `og${Date.now().toString(36)}`;

const { db } = await import("./db");
const { ORE_GRANT_MAX, ORE_REASON_MAX, changeOre, checkOreGrant, undoOreChange } = await import("./ore-grant");
const { manualNotes, oreCsv, parseOreLog } = await import("./ore-log");
const { lockPeople } = await import("./project-credit-data");

const input = (over: Partial<{ who: string; amount: string; direction: string; reason: string }> = {}) => ({ who: "@someone", amount: "5", direction: "give", reason: "Helped at the event.", ...over });

describe("checkOreGrant", () => {
  test("signs the amount by direction and trims the reason", () => {
    expect(checkOreGrant(input({ reason: "  Helped.  " }))).toEqual({ ok: true, amount: 5, reason: "Helped." });
    expect(checkOreGrant(input({ direction: "deduct" }))).toMatchObject({ ok: true, amount: -5 });
  });

  test("takes whole amounts from 1 to the maximum", () => {
    expect(checkOreGrant(input({ amount: "1" })).ok).toBe(true);
    expect(checkOreGrant(input({ amount: String(ORE_GRANT_MAX) })).ok).toBe(true);
    for (const amount of ["", "0", "-3", "1.5", "ten", String(ORE_GRANT_MAX + 1)]) expect(checkOreGrant(input({ amount })).ok).toBe(false);
  });

  test("needs a reason within the limit", () => {
    expect(checkOreGrant(input({ reason: "   " })).ok).toBe(false);
    expect(checkOreGrant(input({ reason: "x".repeat(ORE_REASON_MAX) })).ok).toBe(true);
    expect(checkOreGrant(input({ reason: "x".repeat(ORE_REASON_MAX + 1) })).ok).toBe(false);
  });
});

describe.skipIf(!HAS_DB)("changeOre against the database", () => {
  const people: string[] = [];
  let owner = "";
  const person = async (name: string, handle: string | null = null) => {
    const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: name, handle }, select: { id: true } });
    people.push(row.id);
    return row.id;
  };
  const entries = (personId: string) => db().ledgerEntry.findMany({ where: { personId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { amountOre: true, status: true, kind: true, reason: true } });
  const balance = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId, status: "confirmed" }, _sum: { amountOre: true } }))._sum.amountOre ?? 0;

  beforeAll(async () => {
    owner = await person("owner", `${TAG}-owner`);
  });
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("gives by handle, with or without @ and in any case, or by id, with an audit row each time", async () => {
    const who = await person("Ada", `${TAG}-ada`);
    expect(await changeOre(input({ who: ` @${TAG.toUpperCase()}-ADA ` }), owner)).toEqual({ ok: true, message: "Gave 5 Ore to Ada." });
    expect((await changeOre(input({ who: `${TAG}-ada`, amount: "2" }), owner)).ok).toBe(true);
    expect((await changeOre(input({ who, amount: "1" }), owner)).ok).toBe(true);
    expect(await balance(who)).toBe(8);
    expect((await entries(who))[0]).toEqual({ amountOre: 5, status: "confirmed", kind: "adjustment", reason: "Helped at the event." });
    const audits = await db().auditEvent.findMany({ where: { targetId: who, action: "ore.grant" } });
    expect(audits).toHaveLength(3);
    expect(audits[0]).toMatchObject({ actorId: owner, targetType: "person", reason: "Helped at the event." });
  });

  test("refuses bad input, an unknown account and the owner's own account, writing nothing", async () => {
    const who = await person("Bea", `${TAG}-bea`);
    expect((await changeOre(input({ who, reason: "" }), owner)).ok).toBe(false);
    expect(await changeOre(input({ who: `@${TAG}-nobody` }), owner)).toEqual({ ok: false, message: "No account has that handle." });
    expect((await changeOre(input({ who: "  " }), owner)).ok).toBe(false);
    for (const own of [owner, `@${TAG}-owner`]) expect(await changeOre(input({ who: own }), owner)).toEqual({ ok: false, message: "You can't change your own Ore. Ask another owner." });
    expect(await entries(who)).toEqual([]);
    expect(await entries(owner)).toEqual([]);
  });

  test("a handle is matched exactly: _ and % are not wildcards", async () => {
    const other = await person("Cy", `${TAG}xc`);
    for (const who of [`${TAG}_c`, `${TAG}%`]) expect((await changeOre(input({ who }), owner)).ok).toBe(false);
    expect(await entries(other)).toEqual([]);
  });

  test("takes back no more than the confirmed balance", async () => {
    const who = await person("Dee", `${TAG}-dee`);
    await db().ledgerEntry.create({ data: { personId: who, amountOre: 10, status: "confirmed", kind: "adjustment", reason: "Seed" } });
    await db().ledgerEntry.create({ data: { personId: who, amountOre: 100, status: "pending", kind: "approved_hours", reason: "Seed" } });
    expect(await changeOre(input({ who, direction: "deduct", amount: "11" }), owner)).toEqual({ ok: false, message: "They only have 10 Ore to take back." });
    expect(await changeOre(input({ who, direction: "deduct", amount: "10" }), owner)).toEqual({ ok: true, message: "Took 10 Ore from Dee." });
    expect(await balance(who)).toBe(0);
    expect((await changeOre(input({ who, direction: "deduct", amount: "1" }), owner)).ok).toBe(false);
    expect(await db().auditEvent.count({ where: { targetId: who, action: "ore.deduct" } })).toBe(1);
  });

  test("two take-backs at once never go below zero", async () => {
    const who = await person("Eve", `${TAG}-eve`);
    await db().ledgerEntry.create({ data: { personId: who, amountOre: 10, status: "confirmed", kind: "adjustment", reason: "Seed" } });
    const take = () => changeOre(input({ who, direction: "deduct", amount: "10" }), owner);
    await Promise.allSettled([take(), take()]);
    expect(await balance(who)).toBe(0);
  });

  test("the same change sent twice at once is made once, until a minute has passed or it is undone", async () => {
    const who = await person("Ivy", `${TAG}-ivy`);
    const now = new Date();
    const give = (at: Date = now) => changeOre(input({ who, amount: "3" }), owner, at);
    const both = await Promise.all([give(), give()]);
    expect(both.filter((result) => result.ok)).toHaveLength(1);
    expect(await balance(who)).toBe(3);
    expect((await give(new Date(now.getTime() + 61_000))).ok).toBe(true);
    expect(await balance(who)).toBe(6);
    const later = new Date(now.getTime() + 200_000);
    expect((await give(later)).ok).toBe(true);
    const made = await db().ledgerEntry.findFirstOrThrow({ where: { personId: who, confirmedAt: later }, select: { id: true } });
    expect((await undoOreChange(made.id, owner, later)).ok).toBe(true);
    expect((await give(new Date(later.getTime() + 1000))).ok).toBe(true);
    expect(await balance(who)).toBe(9);
  });

  // A shop order holds the Person row while it reads the balance and writes its spend (orders-data.ts, lockPeople).
  test("a take-back waits for a spend that holds the person's row, then reads the new balance", async () => {
    const who = await person("Fay", `${TAG}-fay`);
    await db().ledgerEntry.create({ data: { personId: who, amountOre: 10, status: "confirmed", kind: "adjustment", reason: "Seed" } });
    let taken: Promise<unknown> = Promise.resolve();
    await db().$transaction(async (tx) => {
      await lockPeople(tx, [who]);
      await tx.ledgerEntry.create({ data: { personId: who, amountOre: -10, status: "confirmed", kind: "shop_purchase", reason: "Order" } });
      let settled = false;
      taken = changeOre(input({ who, direction: "deduct", amount: "10" }), owner).catch(() => null).finally(() => { settled = true; });
      // Wait until the take-back has finished or is queued behind this transaction's lock.
      const deadline = Date.now() + 3000;
      while (!settled && Date.now() < deadline) {
        const [waiting] = await db().$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if (Number(waiting?.n ?? 0) > 0) break;
        await Bun.sleep(25);
      }
    });
    await taken;
    expect(await balance(who)).toBe(0);
  });

  test("undoes a manual change once, with an opposite entry, and names who made it", async () => {
    const who = await person("Gil", `${TAG}-gil`);
    expect((await changeOre(input({ who, amount: "7" }), owner)).ok).toBe(true);
    const made = await db().ledgerEntry.findFirstOrThrow({ where: { personId: who }, select: { id: true } });
    const row = { id: made.id, personId: who };
    expect((await manualNotes([row], owner)).get(made.id)).toEqual({ by: "owner", canUndo: true, undone: false });
    expect(await undoOreChange(made.id, who)).toMatchObject({ ok: false });
    expect(await undoOreChange(made.id, owner)).toEqual({ ok: true, message: "Undone. Gil has 7 Ore less." });
    expect(await balance(who)).toBe(0);
    expect(await undoOreChange(made.id, owner)).toEqual({ ok: false, message: "That change is already undone." });
    expect((await manualNotes([row], owner)).get(made.id)).toEqual({ by: "owner", canUndo: false, undone: true });
    const reversal = await db().ledgerEntry.findFirstOrThrow({ where: { personId: who, amountOre: -7 }, select: { id: true } });
    expect(await undoOreChange(reversal.id, owner)).toEqual({ ok: false, message: "Only a manual change can be undone." });
  });

  test("does not undo other entries, or take a balance below zero", async () => {
    const who = await person("Hal", `${TAG}-hal`);
    const site = await db().ledgerEntry.create({ data: { personId: who, amountOre: 4, status: "confirmed", kind: "approved_hours", reason: "Ship" }, select: { id: true } });
    expect(await undoOreChange(site.id, owner)).toEqual({ ok: false, message: "Only a manual change can be undone." });
    expect((await changeOre(input({ who, amount: "5" }), owner)).ok).toBe(true);
    const made = await db().ledgerEntry.findFirstOrThrow({ where: { personId: who, kind: "adjustment" }, select: { id: true } });
    await db().ledgerEntry.create({ data: { personId: who, amountOre: -8, status: "confirmed", kind: "shop_purchase", reason: "Order" } });
    expect(await undoOreChange(made.id, owner)).toEqual({ ok: false, message: "They only have 1 Ore to take back." });
    expect(await balance(who)).toBe(1);
  });

  test("the CSV follows the filters and no cell runs as a formula", async () => {
    const who = await person("=cmd", `${TAG}-csv`);
    await db().ledgerEntry.create({ data: { personId: who, amountOre: -3, status: "confirmed", kind: "adjustment", reason: 'Say "hi", +1' } });
    const { csv, rows } = await oreCsv(parseOreLog({ person: who }));
    expect(rows).toBe(1);
    expect(csv).toContain(`"'=cmd"`);
    expect(csv).toContain(`,-3,`);
    expect(csv).toContain(`"Say ""hi"", +1"`);
    expect(csv).not.toContain("@example.test");
    expect(csv).not.toContain("Cut off");
  });

  test("a CSV cut at the row cap says so on its last line", async () => {
    const who = await person("cap");
    for (const amountOre of [1, 2]) await db().ledgerEntry.create({ data: { personId: who, amountOre, status: "confirmed", kind: "adjustment", reason: "Cap" } });
    const filters = parseOreLog({ person: who });
    const cut = await oreCsv(filters, 1);
    expect(cut.rows).toBe(1);
    expect(cut.csv.trimEnd().split("\n").at(-1)).toContain("only the newest 1 rows");
    expect((await oreCsv(filters, 2)).csv).not.toContain("Cut off");
  });
});
