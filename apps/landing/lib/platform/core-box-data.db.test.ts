// The core box's waiting hours are each person's own work, as its approved depth is. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `core-box-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { coreForPerson } = await import("./core-box-data");

const people: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

describe.skipIf(!HAS_DB)("the core box against the database", () => {
  afterAll(async () => {
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a team project's waiting hours count for whoever logged them", async () => {
    const owner = await person("owner");
    const teammate = await person("teammate");
    const project = await db().project.create({ data: { ownerId: owner, title: RUN, track: "Tools", status: "submitted" }, select: { id: true } });
    const entry = (authorId: string, hours: number, status = "logged") => db().journalEntry.create({ data: { projectId: project.id, authorId, title: "Work", body: "Work", hours, status } });
    await entry(owner, 2);
    await entry(teammate, 3);
    await entry(owner, 5, "approved");

    expect((await coreForPerson(owner)).waitingHours).toBe(2);
    expect((await coreForPerson(teammate)).waitingHours).toBe(3);

    await db().project.update({ where: { id: project.id }, data: { rejectedAt: new Date() } });
    expect((await coreForPerson(teammate)).waitingHours).toBe(0);
  });
});
