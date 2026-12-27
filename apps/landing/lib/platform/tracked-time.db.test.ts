import { describe, expect, test } from "bun:test";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("tracked time on a ship", () => {
  test("submit, approve, resubmit: tracked time is claimed once", async () => {
    const { db } = await import("./db");
    const { pendingTracked, writeTrackedEntries } = await import("./tracked-time");
    const person = await db().person.create({ data: { email: `tracked-${crypto.randomUUID()}@loadout.test`, displayName: "T" } });
    const project = await db().project.create({ data: { ownerId: person.id, title: "T", track: "Tools" } });
    await db().hackatimeProject.create({ data: { personId: person.id, projectId: project.id, name: "t" } });
    const day = (d: string, seconds: number) => db().hoursDay.create({ data: { personId: person.id, hackatimeName: "t", day: new Date(d), seconds, source: "hackatime" } });
    const submit = (at: string) => db().$transaction(async (tx) => {
      const minutes = await pendingTracked(tx, { id: project.id, ownerId: person.id, track: "Tools" }, new Date(at));
      await writeTrackedEntries(tx, project.id, minutes);
      return minutes.get(person.id) ?? 0;
    });
    try {
      await day("2026-11-01", 36_000);
      expect(await submit("2026-11-02")).toBe(600);
      // Submitting again before a verdict replaces the line rather than adding one.
      expect(await submit("2026-11-02")).toBe(600);
      expect(await db().journalEntry.count({ where: { projectId: project.id } })).toBe(1);
      await db().journalEntry.updateMany({ where: { projectId: project.id }, data: { status: "approved" } });
      await day("2026-11-03", 7_200);
      expect(await submit("2026-11-04")).toBe(120);
    } finally {
      await db().project.delete({ where: { id: project.id } });
      await db().person.delete({ where: { id: person.id } });
    }
  });
});
