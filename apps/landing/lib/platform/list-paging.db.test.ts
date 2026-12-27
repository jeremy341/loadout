// The desk's long lists page in the database and count past the old caps. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `paging-${Date.now().toString(36)}`;

const { db } = await import("./db");
const moderation = await import("./moderation-data");
const { pageTickets, findTicket } = await import("@/reviewer-dash/lib/tickets");
const { pagePlayers } = await import("@/reviewer-dash/lib/playerList");
const { readDeskCounts, readDeskGrowth } = await import("./desk-summary-data");
const { countNews, listNews } = await import("./community-data");
const { countDbEvents, listDbEvents } = await import("./content-data");

const people: string[] = [];
const ts = (i: number) => `17${String(i).padStart(8, "0")}.000100`;

describe.skipIf(!HAS_DB)("desk list paging", () => {
  afterAll(async () => {
    const mine = { in: people };
    await db().report.deleteMany({ where: { reporterId: mine } });
    await db().violation.deleteMany({ where: { personId: mine } });
    await db().ban.deleteMany({ where: { personId: mine } });
    await db().ticket.deleteMany({ where: { channelId: RUN } });
    await db().person.deleteMany({ where: { id: mine } });
  });

  test("the oldest open report is on the last page, past 500 newer ones", async () => {
    const row = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: `Ada ${RUN}`, handle: RUN, slackId: `U${RUN}` }, select: { id: true } });
    people.push(row.id);
    const report = { reporterId: row.id, targetType: "project", targetId: "gone", reason: "Other" };
    await db().report.create({ data: { ...report, detail: "oldest", createdAt: new Date("2020-01-01T00:00:00Z") } });
    await db().report.createMany({ data: Array.from({ length: 520 }, () => ({ ...report, detail: "newer", status: "dismissed" })) });
    const open = await moderation.pageReportRows("open", "1");
    expect(open.rows.map((r) => r.reason)).toContain("oldest");
    const all = await moderation.pageReportRows("all", "999");
    expect(all.total).toBeGreaterThan(520);
    expect(all.rows.at(-1)?.reason).toBe("oldest");
    expect(all.reporterCounts.get(row.id)).toBe(521);
  });

  test("bans, the ban log and violations page and filter in the database", async () => {
    const id = people[0];
    await db().ban.createMany({ data: Array.from({ length: 60 }, () => ({ personId: id, bannedById: id, reason: "r" })) });
    const bans = await moderation.pageBanRows("2");
    expect(bans.total).toBeGreaterThanOrEqual(60);
    expect(bans.page).toBe(2);
    expect((await moderation.pageBanLogRows("1")).total).toBeGreaterThanOrEqual(0);
    await db().violation.create({ data: { personId: id, createdById: id, kind: "Privacy", note: "n" } });
    const byHandle = await moderation.pageViolationRows({ kinds: (kind) => kind === "Privacy", query: `@${RUN}`, page: "1" });
    expect(byHandle.rows.map((r) => r.user_id)).toContain(id);
    expect((await moderation.violationCountsFor([id])).get(id)).toBe(1);
  });

  test("tickets past 200 are reachable, named, and openable by time", async () => {
    await db().ticket.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({ channelId: RUN, messageTs: ts(i), authorSlackId: `U${RUN}`, text: `${RUN} hi <@U${RUN}>`, status: i === 0 ? "closed" : "open", createdAt: new Date(Date.UTC(2021, 0, 1, 0, i)) })),
    });
    const found = await pageTickets("all", RUN, "5");
    expect([found.total, found.pages, found.rows.length]).toEqual([205, 5, 5]);
    expect(found.rows[0].opened_by_name).toBe(`Ada ${RUN}`);
    expect((await findTicket(ts(0)))?.status).toBe("closed");
  });

  test("builders, overview, news and events read", async () => {
    const builders = await pagePlayers(RUN, "1");
    expect(builders.total).toBe(1);
    expect(builders.rows[0]).toMatchObject({ violationCount: 1, projectCount: 0 });
    expect((await readDeskCounts()).activeBans).toBeGreaterThanOrEqual(1);
    expect((await readDeskGrowth(14)).projects.length).toBe(14);
    expect((await listNews(50, 0)).length).toBeLessThanOrEqual(await countNews());
    expect((await listDbEvents(50, 0)).length).toBeLessThanOrEqual(await countDbEvents());
  });
});
