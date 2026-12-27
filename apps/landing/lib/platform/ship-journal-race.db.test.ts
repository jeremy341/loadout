import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked } from "./lock-waits.test-helper";
import { lockProjectJournal } from "./journal-lock";

// The actions read the signed-in builder from the session. This test signs in as the fixture person, lets the eligibility gate pass,
// and stands in for GitHub with a README of more than 100 words. Everything else (the database and the journal rules) is real.
const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realReadme = await import("./readme-source");
const realCache = await import("next/cache");
const RUN = `ship-race-${Date.now().toString(36)}`;
const README = Array.from({ length: 120 }, (_, n) => `word${n}`).join(" ");
const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireWritableViewer: async () => viewer, requireViewer: async () => viewer, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null, eligibilityRefusal: async () => null }));
mock.module("./readme-source", () => ({ ...realReadme, fetchGithubReadme: async () => README }));
const { addJournalEntry, deleteJournalEntry } = await import("./journal-actions");
const { submitShip } = await import("./ship-actions");

const LONG_BODY = "A journal entry with enough written text for one hour of logged work, describing what was built and why it mattered. ".repeat(2);
const DESCRIPTION = "A project description that is long enough for the ship check to accept it as written.";
const projectIds: string[] = [];
let personId = "";

async function submitForm(projectId: string): Promise<FormData> {
  const form = new FormData();
  form.set("projectId", projectId);
  form.set("attested", "on");
  return form;
}

// A Tools project with one entry that passes the ship check on its own.
async function shippableProject(label: string): Promise<{ projectId: string; entryId: string }> {
  const project = await db().project.create({
    data: { ownerId: personId, title: `Race ${label}`, description: DESCRIPTION, track: "Tools", repoUrl: "https://github.com/example/race", demoUrl: "https://race.example.dev/demo", status: "draft" },
    select: { id: true },
  });
  projectIds.push(project.id);
  const entry = await db().journalEntry.create({
    data: { projectId: project.id, authorId: personId, title: `Entry ${label}`, body: LONG_BODY, hours: 1 },
    select: { id: true },
  });
  return { projectId: project.id, entryId: entry.id };
}

describe.skipIf(!process.env.DATABASE_URL)("ship and journal writes under the project's journal lock", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Ship race" }, select: { id: true } });
    personId = person.id;
    viewer.id = person.id;
  });

  afterAll(async () => {
    if (personId) await db().person.deleteMany({ where: { id: personId } });
  });

  test("a submit with no journal change in its way is saved, so the fixture passes the ship check", async () => {
    const { projectId } = await shippableProject("control");
    const result = (await submitShip({ status: "idle" }, await submitForm(projectId))) as { status: string };
    expect(result.status).toBe("saved");
    expect((await db().project.findUnique({ where: { id: projectId }, select: { status: true } }))?.status).toBe("submitted");
  });

  test("a submit that waits for a journal change checks the journal as that change left it", async () => {
    const { projectId, entryId } = await shippableProject("submit");
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      // A journal write that has the lock and leaves the only entry too short for the hour it logs, not yet committed. Journals are
      // optional, so a deleted entry would no longer block a ship; a too-short one still does.
      await lockProjectJournal(tx, projectId);
      await tx.journalEntry.update({ where: { id: entryId }, data: { body: "Too short." } });
      pending = submitShip({ status: "idle" }, await submitForm(projectId));
      await settledOrBlocked(pending);
    });
    const result = (await pending) as { status: string; message: string };
    expect(result.status).toBe("error");
    expect(result.message).toMatch(/journal entry is too short/i);
    expect((await db().project.findUnique({ where: { id: projectId }, select: { status: true } }))?.status).toBe("draft");
  });

  test("a journal write that waits for a submit is refused once the project is submitted", async () => {
    const { projectId } = await shippableProject("write");
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      // A submit that has the lock and has just submitted the project, not yet committed.
      await lockProjectJournal(tx, projectId);
      await tx.project.update({ where: { id: projectId }, data: { status: "submitted", submittedAt: new Date() } });
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("title", "A later entry");
      form.set("body", LONG_BODY);
      form.set("hours", "1");
      pending = addJournalEntry({ status: "idle" }, form);
      await settledOrBlocked(pending);
    });
    const result = (await pending) as { status: string };
    expect(result.status).toBe("error");
    expect(await db().journalEntry.count({ where: { projectId } })).toBe(1);
  });

  test("a delete that waits for a submit is refused once the project is submitted", async () => {
    const { projectId, entryId } = await shippableProject("delete");
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      await lockProjectJournal(tx, projectId);
      await tx.project.update({ where: { id: projectId }, data: { status: "submitted", submittedAt: new Date() } });
      const form = new FormData();
      form.set("entryId", entryId);
      pending = deleteJournalEntry({ status: "idle" }, form);
      await settledOrBlocked(pending);
    });
    const result = (await pending) as { status: string };
    expect(result.status).toBe("error");
    expect(await db().journalEntry.count({ where: { id: entryId } })).toBe(1);
  });
});
