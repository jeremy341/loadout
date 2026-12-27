// The low fraud score message to owners, against a real database. Only rows are written; nothing calls Slack.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { tellOwnersLowScore } from "./fraud-alerts";

const RUN = `lowscore${Date.now().toString(36)}`;
const slack = `U${RUN.toUpperCase().slice(-10)}`;
let owner = "";
let builder = "";
let projectId = "";
const before = process.env.LOADOUT_OWNER_EMAILS;

describe.skipIf(!process.env.DATABASE_URL)("low fraud score message", () => {
  beforeAll(async () => {
    const person = (suffix: string, slackId: string | null) =>
      db().person.create({ data: { email: `${RUN}-${suffix}@example.test`, displayName: suffix, slackId }, select: { id: true } });
    owner = (await person("owner", slack)).id;
    builder = (await person("builder", null)).id;
    projectId = (await db().project.create({ data: { ownerId: builder, title: "Ledger tool" }, select: { id: true } })).id;
    process.env.LOADOUT_OWNER_EMAILS = `${RUN}-owner@example.test,${RUN}-builder@example.test`;
  });

  afterAll(async () => {
    process.env.LOADOUT_OWNER_EMAILS = before;
    if (before === undefined) delete process.env.LOADOUT_OWNER_EMAILS;
    await db().botOutbox.deleteMany({ where: { slackId: slack } });
    await db().notification.deleteMany({ where: { personId: { in: [owner, builder] } } });
    await db().project.deleteMany({ where: { id: projectId } });
    await db().person.deleteMany({ where: { id: { in: [owner, builder] } } });
  });

  test("owners are told once per submission, and never about their own ship", async () => {
    const flag = { projectId, score: 3, externalId: `${RUN}-1` };
    await tellOwnersLowScore(flag);
    await tellOwnersLowScore(flag);
    const mine = await db().notification.findMany({ where: { personId: owner } });
    expect(mine.length).toBeGreaterThanOrEqual(1);
    expect(mine[0].title).toStartWith("Low fraud score on ship #");
    expect(await db().botOutbox.count({ where: { slackId: slack } })).toBe(1);
    expect(await db().notification.count({ where: { personId: builder } })).toBe(0);
  });
});
