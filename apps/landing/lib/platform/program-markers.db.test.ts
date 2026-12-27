// The marker query against a real database. Rows are dated in 2044 so no other test's rows fall in the window.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `markers-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { loadChartMarks } = await import("./program-markers");

describe.skipIf(!HAS_DB)("chart markers against the database", () => {
  beforeAll(async () => {
    const at = new Date("2044-03-10T10:00:00.000Z");
    await db().event.create({ data: { title: `${RUN}-event`, startsAt: at } });
    await db().event.create({ data: { title: `${RUN}-stopped`, startsAt: at, stoppedAt: at } });
    await db().event.create({ data: { title: `${RUN}-later`, startsAt: new Date("2044-03-12T18:00:00.000Z") } });
    await db().news.create({ data: { title: `${RUN}-news`, body: "B", authorId: "staff", publishedAt: new Date("2044-03-11T10:00:00.000Z") } });
  });
  afterAll(async () => {
    await db().event.deleteMany({ where: { title: { startsWith: RUN } } });
    await db().news.deleteMany({ where: { title: { startsWith: RUN } } });
  });

  test("lists what has happened in the window, leaving out stopped and future events", async () => {
    const marks = await loadChartMarks("2044-03-10", "2044-03-12", new Date("2044-03-12T12:00:00.000Z"));
    expect(marks.map((m) => [m.kind, m.title])).toEqual([["event", `${RUN}-event`], ["news", `${RUN}-news`]]);
  });
});
