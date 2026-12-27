// The health read takes the first helper reply, not a builder's or the bot's. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `health-${Date.now().toString(36)}`;
// A year of its own, so no other test's tickets fall in the window.
const NOW = new Date("2047-03-20T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const { db } = await import("@/lib/platform/db");
const { ticketHealth } = await import("./ticketHealth");

describe.skipIf(!HAS_DB)("help desk health read", () => {
  afterAll(async () => {
    await db().ticket.deleteMany({ where: { channelId: RUN } });
  });

  test("counts only helper replies", async () => {
    const messages = (rows: [string, number][]) => ({ create: rows.map(([authorKind, hours]) => ({ authorKind, text: "t", createdAt: ago(hours) })) });
    for (const index of [1, 2, 3]) {
      await db().ticket.create({ data: { channelId: RUN, messageTs: `${index}`, authorSlackId: "U1", text: "t", createdAt: ago(20), messages: messages([["person", 19], ["bot", 19], ["helper", 18], ["helper", 1]]) } });
    }
    await db().ticket.create({ data: { channelId: RUN, messageTs: "4", authorSlackId: "U1", text: "t", createdAt: ago(20), messages: messages([["bot", 19]]) } });
    const health = await ticketHealth(NOW);
    expect(health).toMatchObject({ opened: 4, replyHours: 2, closeHours: null, outcome: { replied: 3, closedUnanswered: 0, waiting: 1 } });
  });
});
