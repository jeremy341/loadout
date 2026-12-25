import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { newShareToken } from "./journal-share";
import { changeShareLink, ensureShareLink, readSharedJournal, shareReadAllowed, shareState, shareToken, sharedPhotoFile } from "./journal-share-data";

const RUN = `share-${Date.now().toString(36)}`;
const made = { people: [] as string[], project: "", other: "", photo: "", cover: "", staged: "", token: "" };

const person = async (name: string, handle: string) => {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `Real Name ${name}`, handle }, select: { id: true } });
  made.people.push(row.id);
  return row.id;
};

describe.skipIf(!process.env.DATABASE_URL)("public journal link", () => {
  beforeAll(async () => {
    const owner = await person("owner", `${RUN}-owner`);
    const mate = await person("mate", `${RUN}-mate`);
    const project = await db().project.create({ data: { ownerId: owner, title: "Shared build", status: "approved" }, select: { id: true } });
    const other = await db().project.create({ data: { ownerId: owner, title: "Other build", status: "approved" }, select: { id: true } });
    made.project = project.id;
    made.other = other.id;
    const entry = await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "One", body: "Soldered.", hours: 2, keptMinutes: 60 }, select: { id: true } });
    await db().journalEntry.create({ data: { projectId: project.id, authorId: mate, title: "Two", body: "Wired.", hours: 1 } });
    const media = (entryId: string | null, kind: string) =>
      db().journalMedia.create({ data: { projectId: project.id, entryId, kind, path: `${RUN}.png`, width: 1, height: 1, byteSize: 1 }, select: { id: true } });
    made.photo = (await media(entry.id, "photo")).id;
    made.staged = (await media(null, "photo")).id;
    made.cover = (await media(null, "cover")).id;
    await changeShareLink(project.id, "create", "staff");
    made.token = (await shareToken(project.id)) ?? "";
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: made.project } });
    await db().person.deleteMany({ where: { id: { in: made.people } } });
  });

  test("shows the entries with handles, and no name or email", async () => {
    const journal = await readSharedJournal(made.project, made.token);
    expect(journal?.entries.map((entry) => [entry.title, entry.contributor, entry.creditedHours])).toEqual([
      ["One", `${RUN}-owner`, 1],
      ["Two", `${RUN}-mate`, null],
    ]);
    expect(JSON.stringify(journal)).not.toMatch(/Real Name|@example/);
  });

  test("a wrong token, another project or no link all read as nothing", async () => {
    expect(await readSharedJournal(made.project, newShareToken())).toBeNull();
    expect(await readSharedJournal(made.other, made.token)).toBeNull();
    expect(await readSharedJournal("missing", made.token)).toBeNull();
  });

  test("only a photo saved with an entry opens", async () => {
    expect(await sharedPhotoFile(made.project, made.token, made.photo)).toBe(`${RUN}.png`);
    for (const id of [made.staged, made.cover, "missing"]) expect(await sharedPhotoFile(made.project, made.token, id)).toBeNull();
    expect(await sharedPhotoFile(made.project, newShareToken(), made.photo)).toBeNull();
  });

  test("a whole project row does not carry the token", async () => {
    const row = await db().project.findUnique({ where: { id: made.project } });
    expect(row && "journalShareToken" in row).toBe(false);
  });

  test("a banned project or owner closes the link", async () => {
    await db().project.update({ where: { id: made.project }, data: { bannedAt: new Date() } });
    expect(await readSharedJournal(made.project, made.token)).toBeNull();
    await db().project.update({ where: { id: made.project }, data: { bannedAt: null } });
    await db().person.update({ where: { id: made.people[0] }, data: { bannedAt: new Date() } });
    expect(await readSharedJournal(made.project, made.token)).toBeNull();
    expect(await sharedPhotoFile(made.project, made.token, made.photo)).toBeNull();
    await db().person.update({ where: { id: made.people[0] }, data: { bannedAt: null } });
    expect(await readSharedJournal(made.project, made.token)).not.toBeNull();
  });

  test("create keeps the link, regenerate replaces it, revoke removes it", async () => {
    expect(await changeShareLink(made.project, "create", "staff")).toBe(false);
    expect(await changeShareLink(made.project, "regenerate", "staff")).toBe(true);
    expect(await readSharedJournal(made.project, made.token)).toBeNull();
    const next = (await shareToken(made.project)) ?? "";
    expect(await readSharedJournal(made.project, next)).not.toBeNull();
    expect(await changeShareLink(made.project, "revoke", "staff")).toBe(true);
    expect(await readSharedJournal(made.project, next)).toBeNull();
    expect(await changeShareLink(made.project, "revoke", "staff")).toBe(false);
  });

  test("a link is only made for an approved project with entries, and making one never throws", async () => {
    const owner = made.people[0];
    const project = await db().project.create({ data: { ownerId: owner, title: "Fresh build", status: "second-pass" }, select: { id: true, seq: true } });
    await ensureShareLink(project.id, "staff");
    expect(await changeShareLink(project.id, "create", "staff")).toBe(false);
    await db().project.update({ where: { id: project.id }, data: { status: "approved" } });
    // Approved, but there is nothing to show yet.
    expect((await shareState(project.seq))?.canCreate).toBe(false);
    expect(await changeShareLink(project.id, "create", "staff")).toBe(false);
    await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "One", body: "Soldered.", hours: 1, editedAt: new Date() } });
    expect((await shareState(project.seq))?.canCreate).toBe(true);
    await ensureShareLink(project.id, "staff");
    const token = await shareToken(project.id);
    expect(token).not.toBeNull();
    await ensureShareLink(project.id, "staff");
    expect(await shareToken(project.id)).toBe(token);
    expect((await readSharedJournal(project.id, token!))?.entries[0].editedAt).toBeInstanceOf(Date);
    expect(await db().auditEvent.count({ where: { targetId: project.id, action: "journal-share.create" } })).toBe(1);
    await db().auditEvent.deleteMany({ where: { targetId: project.id } });
  });

  test("one address may read the page 30 times a minute", async () => {
    const before = process.env.LOADOUT_TRUST_PROXY;
    process.env.LOADOUT_TRUST_PROXY = "true";
    const headers = new Headers({ "x-forwarded-for": `203.0.113.${Date.now() % 250}` });
    const now = Date.now();
    const answers: boolean[] = [];
    for (let i = 0; i < 31; i++) answers.push(await shareReadAllowed("page", headers, now));
    if (before === undefined) delete process.env.LOADOUT_TRUST_PROXY;
    else process.env.LOADOUT_TRUST_PROXY = before;
    expect(answers.filter(Boolean).length).toBe(30);
    expect(answers[30]).toBe(false);
  });
});
