// The team of a real ship on the desk, against a real database, with accounts no seed knows.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { listCollaboratorsForProject } from "./db";
import { viewerIsOnProject } from "./reviewAccess";

const RUN = `desk-team-${Date.now().toString(36)}`;
const ids: string[] = [];

describe.skipIf(!process.env.DATABASE_URL)("a real ship's team", () => {
  let seq = 0;

  beforeAll(async () => {
    const person = async (name: string) => (await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name }, select: { id: true } })).id;
    for (const name of ["Ines Caetano", "Rui Sampaio", "Noor Haddad", "Tomas Vrba"]) ids.push(await person(name));
    const [owner, joined, invited, declined] = ids;
    const project = await db().project.create({ data: { ownerId: owner, title: RUN, track: "Tools", status: "submitted", submittedAt: new Date() }, select: { id: true, seq: true } });
    seq = project.seq;
    for (const [personId, status] of [[joined, "accepted"], [invited, "invited"], [declined, "declined"]] as const)
      await db().projectCollaborator.create({ data: { projectId: project.id, personId, status, invitedById: owner } });
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("accepted and invited members are listed by name, a declined one is not", async () => {
    const team = await listCollaboratorsForProject(seq);
    expect(team.map((member) => [member.users?.display_name, member.status, member.user_id])).toEqual([
      ["Rui Sampaio", "accepted", ids[1]],
      ["Noor Haddad", "pending", ids[2]],
    ]);
  });

  test("a member of the team is on the ship, so they may not review it", async () => {
    const team = await listCollaboratorsForProject(seq);
    const owner = { user_id: ids[0] };
    for (const id of [ids[1], ids[2]]) expect(viewerIsOnProject({ session: { personId: id, slackId: id } }, owner, team)).toBe(true);
    expect(viewerIsOnProject({ session: { personId: ids[3], slackId: ids[3] } }, owner, team)).toBe(false);
  });
});
