// The evidence flags' reads against the real database: a team's tracked days on the Hackatime projects mapped to the ship, the journal
// entries of this ship only, and a dismissal kept beside its flag. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `flags-${Date.now().toString(36)}`;

const { db } = await import("../db");
const { shipFlags } = await import("./evidence-flags-data");

const people: string[] = [];
const projects: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

describe.skipIf(!HAS_DB)("evidence flags against the database", () => {
  afterAll(async () => {
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().hoursDay.deleteMany({ where: { personId: { in: people } } });
    await db().hackatimeLink.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a long tracked day and an idle entry are flagged, an earlier ship's entry is not, and a dismissal is shown", async () => {
    const owner = await person("owner");
    const project = await db().project.create({ data: { ownerId: owner, title: `Ship ${RUN}`, status: "submitted", track: "Tools", isUpdate: true }, select: { id: true, seq: true } });
    projects.push(project.id);
    await db().hackatimeLink.create({ data: { personId: owner, hackatimeUserId: `${RUN}-ht` } });
    await db().hackatimeProject.create({ data: { personId: owner, name: `${RUN}-repo`, projectId: project.id } });
    await db().hoursDay.create({ data: { personId: owner, hackatimeName: `${RUN}-repo`, day: new Date("2026-12-02T00:00:00Z"), seconds: 13 * 3600 } });
    // Time on an unmapped Hackatime project does not count for this ship.
    await db().hoursDay.create({ data: { personId: owner, hackatimeName: `${RUN}-other`, day: new Date("2026-12-09T00:00:00Z"), seconds: 5 * 3600 } });
    const idle = await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "", body: "Worked on it.", hours: 2, createdAt: new Date("2026-12-10T10:00:00Z") }, select: { seq: true } });
    // Approved on the earlier ship: not this ship's, so not flagged.
    await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "", body: "Old work.", hours: 3, status: "approved", createdAt: new Date("2026-11-01T10:00:00Z") } });

    const flags = await shipFlags(project.seq);
    expect(flags.map((flag) => flag.key).sort()).toEqual([`idle-journal:${idle.seq}`, `marathon-day:${owner}:2026-12-02`].sort());
    expect(flags.every((flag) => flag.dismissed === null)).toBe(true);

    const reviewer = await person("reviewer");
    await db().evidenceFlagDismissal.create({ data: { projectId: project.id, key: `idle-journal:${idle.seq}`, dismissedById: reviewer, reason: "Wrote it up the next morning." } });
    const after = await shipFlags(project.seq);
    expect(after.find((flag) => flag.kind === "idle-journal")?.dismissed).toMatchObject({ by: `reviewer ${RUN}`, reason: "Wrote it up the next morning." });
  });
});
