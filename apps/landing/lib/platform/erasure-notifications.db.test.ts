// Erasure takes the person's handle out of the notifications other people hold. Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { inviteCollaborator, respondToInvite } from "./collaborators-data";
import { db } from "./db";
import { followBuilder } from "./follows-data";
import { completeErasureRequest } from "./privacy-erasure";

const RUN = Date.now().toString(36);
// The underscore is a wildcard to LIKE; the look-alike below must not be caught by it.
const HANDLE = `gone_${RUN}`;
const LOOKALIKE = `gonex${RUN}`;
const PAST = new Date(Date.now() - 60 * 86_400_000);
const SLACK = `UFRIEND${RUN.toUpperCase()}`.slice(0, 11);
const ids: string[] = [];

async function builder(handle: string): Promise<string> {
  const person = await db().person.create({ data: { email: `${handle}@example.test`, displayName: handle, handle } });
  ids.push(person.id);
  return person.id;
}

describe.skipIf(!process.env.DATABASE_URL)("an erased handle in other people's notifications", () => {
  let friend = "";

  beforeAll(async () => {
    const leaving = await builder(HANDLE);
    const lookalike = await builder(LOOKALIKE);
    friend = await builder(`friend_${RUN}`);
    await db().person.update({ where: { id: friend }, data: { slackId: SLACK } });
    const friendProject = (await db().project.create({ data: { ownerId: friend, title: "Friend project", track: "Tools" } })).id;
    const leavingProject = (await db().project.create({ data: { ownerId: leaving, title: "Leaving project", track: "Tools" } })).id;

    for (const result of [
      await followBuilder(leaving, `friend_${RUN}`),
      await followBuilder(lookalike, `friend_${RUN}`),
      await inviteCollaborator(leaving, leavingProject, `friend_${RUN}`),
      await inviteCollaborator(friend, friendProject, HANDLE),
      await respondToInvite(leaving, friendProject, "accept"),
    ]) expect(result).toEqual({ ok: true });
    expect((await titles()).filter((title) => title.startsWith(HANDLE))).toHaveLength(3);

    const request = await db().erasureRequest.create({ data: { personId: leaving, status: "requested", requestedAt: PAST, scheduledFor: PAST } });
    expect(await completeErasureRequest({ requestId: request.id, now: new Date() })).toBe(true);
  });

  afterAll(async () => {
    await db().erasureRequest.deleteMany({ where: { personId: { in: ids } } });
    await db().botOutbox.deleteMany({ where: { slackId: SLACK } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  const rows = () => db().notification.findMany({ where: { personId: friend }, select: { title: true, href: true } });
  const titles = async () => (await rows()).map((row) => row.title).sort();

  test("the handle is replaced in titles and dropped from links, and nobody else's is touched", async () => {
    expect(await titles()).toEqual(
      [
        "A deleted builder followed you",
        "A deleted builder invited you to Leaving project",
        "A deleted builder joined Friend project",
        `${LOOKALIKE} followed you`,
      ].sort(),
    );
    const hrefs = (await rows()).map((row) => row.href);
    expect(hrefs).not.toContain(`/dashboard/builders/${HANDLE}`);
    expect(hrefs).toContain(`/dashboard/builders/${LOOKALIKE}`);
  });

  test("follows and invites reach Slack, and the queued messages lose the handle too", async () => {
    const messages = await db().botOutbox.findMany({ where: { slackId: SLACK }, select: { kind: true, text: true, href: true } });
    expect(messages.map((row) => row.text).sort()).toEqual(
      [
        "A deleted builder followed you",
        "A deleted builder invited you to Leaving project",
        "A deleted builder joined Friend project",
        `${LOOKALIKE} followed you`,
      ].sort(),
    );
    expect(messages.map((row) => row.kind).sort()).toEqual(["notice:collab-accepted", "notice:collab-invite", "notice:follow", "notice:follow"]);
    expect(messages.map((row) => row.href)).not.toContain(`/dashboard/builders/${HANDLE}`);
  });
});
