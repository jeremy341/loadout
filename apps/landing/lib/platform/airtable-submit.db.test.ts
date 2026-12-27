// Airtable records on final approval, against the real database with a stand-in fetch: nothing here reaches Airtable. Run with
// DATABASE_URL exported and --isolate (the session and next/cache module mocks are process-wide).
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";
import { fetchStub } from "./fetch-stub.test-helper";

const RUN = `airtable-${Date.now().toString(36)}`;
let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const { db } = await import("./db");
const A = await import("./review-actions");
const S = await import("./airtable-submit");
const { buildExport } = await import("./privacy-data");
const { sealBirthday, birthdayOf } = await import("./birthday");
const { sealLegalName } = await import("./legal-name");
const { sealShipTo } = await import("./ship-to");

const ENV = {
  LOADOUT_PII_KEY: "22".repeat(32),
  LOADOUT_AIRTABLE_SYNC: "on",
  LOADOUT_AIRTABLE_TOKEN: "pat-test",
  LOADOUT_AIRTABLE_BASE_ID: "appAAAAAAAAAAAAAA",
  LOADOUT_AIRTABLE_TABLE_ID: "tblBBBBBBBBBBBBBB",
} as const;
const saved = Object.fromEntries(Object.keys(ENV).map((name) => [name, process.env[name]]));
const realFetch = globalThis.fetch;

type Sent = { method: string; url: string; fields: Record<string, unknown> };
const sent: Sent[] = [];
let failing = false;
let made = 0;

const people: string[] = [];
const projects: string[] = [];
let owner = "";
let mate = "";
let reviewer = "";

async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}`, ...data }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function entry(projectId: string, authorId: string, minutes: number) {
  await db().journalEntry.create({ data: { projectId, authorId, title: "Work", body: "Work on the project.", hours: minutes / 60, reviewAction: "approve-all", keptMinutes: minutes } });
}

async function claim(projectId: string, status: string, over: Record<string, unknown> = {}) {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status, submittedAt: now, claimedBy: reviewer, claimedAt: now, claimHeartbeatAt: now, ...over } });
}

async function approve(projectId: string) {
  const { seq } = await db().project.findUniqueOrThrow({ where: { id: projectId }, select: { seq: true } });
  const data = new FormData();
  const fields = { ship: String(seq), verdict: "approved", note: "Approved after reviewing the repo and demo.", auditNote: buildAuditNote({ "TECHNICAL FEATURES": "A hand written parser and a command line tool.", NOTES: "Ran the demo and read the repository." }) };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return A.reviewVerdict({ status: "idle" }, data);
}

// First pass, then the second pass that makes the approval final.
async function approveTwice(projectId: string, over: Record<string, unknown> = {}) {
  await claim(projectId, "in-review", over);
  expect(await approve(projectId)).toMatchObject({ status: "saved" });
  await claim(projectId, "second-pass");
  expect(await approve(projectId)).toMatchObject({ status: "saved" });
}

const rows = (projectId: string) => db().airtableSubmission.findMany({ where: { projectId }, orderBy: [{ cycle: "asc" }, { personId: "asc" }] });

describe.skipIf(!process.env.DATABASE_URL)("Airtable submission records", () => {
  let project = "";

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    globalThis.fetch = fetchStub(async (url, init) => {
      const address = String(url);
      if (!address.startsWith("https://api.airtable.com/")) return new Response("{}", { status: 404 });
      const method = String(init?.method);
      sent.push({ method, url: address, fields: init?.body ? (JSON.parse(String(init.body)) as { fields: Record<string, unknown> }).fields : {} });
      if (failing) return new Response("{}", { status: 500 });
      if (method === "GET") return Response.json({ records: [] });
      const id = method === "POST" ? `rec${String(Date.now()).slice(-8)}${String(++made).padStart(6, "0")}` : address.split("/").at(-1)!;
      return Response.json({ id });
    });
    owner = await person("owner", {
      legalName: sealLegalName({ first: "Sam", last: "Lee" }),
      sealedBirthday: sealBirthday("2010-05-05"),
      sealedAddress: sealShipTo({ name: "Sam Lee", line1: "9 Lane", line2: null, city: "Oslo", region: null, postcode: "0150", country: "NO" }),
    });
    mate = await person("mate", { birthday: new Date("2009-03-04T00:00:00.000Z") });
    reviewer = await person("reviewer");
    viewer = { id: reviewer, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } };
    const row = await db().project.create({ data: { ownerId: owner, title: RUN.slice(0, 60), track: "Tools", status: "in-review", firstShippedAt: new Date() }, select: { id: true } });
    project = row.id;
    projects.push(project);
    await db().projectCollaborator.create({ data: { projectId: project, personId: mate, status: "accepted", invitedById: owner } });
    await entry(project, owner, 600);
    await entry(project, mate, 300);
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await db().airtableSubmission.deleteMany({ where: { projectId: { in: projects } } });
    await db().erasureRequest.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { targetId: { in: [...projects, ...people] } } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a failed push does not fail the approval, and sends one record per person", async () => {
    failing = true;
    await approveTwice(project);
    failing = false;
    expect((await db().project.findUniqueOrThrow({ where: { id: project } })).status).toBe("approved");
    expect(sent.map((call) => call.method)).toEqual(["POST", "POST"]);
    expect(await rows(project)).toEqual([]);
  });

  test("sending again creates the rows with each person's own hours, then updates them", async () => {
    sent.length = 0;
    expect(await S.sendProjectToAirtable(project)).toEqual({ ok: true, sent: 2 });
    expect(sent[0]!.fields).toMatchObject({ "First Name": "Sam", "Last Name": "Lee", Birthday: "2010-05-05", "Address (Line 1)": "9 Lane", "Optional - Override Hours Spent": 10 });
    expect(sent[1]!.fields).toMatchObject({ Birthday: "2009-03-04", "Optional - Override Hours Spent": 5 });
    expect(sent[1]!.fields).not.toHaveProperty(["First Name"]);
    // The team list carries handles or a neutral stand-in, never a display name.
    expect(sent[0]!.fields["Optional - Override Duplicate Justification"]).toContain(`Team: a builder (${owner}), a builder (${mate}).`);
    expect(JSON.stringify(sent)).not.toContain(`mate ${RUN}`);
    expect(await S.sendProjectToAirtable(project)).toEqual({ ok: true, sent: 2 });
    expect(sent.map((call) => call.method)).toEqual(["POST", "POST", "PATCH", "PATCH"]);
    expect(await rows(project)).toHaveLength(2);
    expect((await S.airtableStatus(project))!.map((state) => state.state)).toEqual(["missing", "missing"]);
  });

  test("an update ship adds rows holding only the new hours", async () => {
    sent.length = 0;
    await entry(project, mate, 360);
    await approveTwice(project, { isUpdate: true });
    expect(sent.map((call) => [call.method, call.fields["Optional - Override Hours Spent"]])).toEqual([["POST", 0], ["POST", 6]]);
    expect((await rows(project)).map((row) => row.cycle)).toEqual([0, 0, 900, 900]);
  });

  test("nothing is sent while the switch is off", async () => {
    sent.length = 0;
    process.env.LOADOUT_AIRTABLE_SYNC = "";
    await S.sendOnApproval(project);
    expect(await S.airtableStatus(project)).toBeNull();
    expect((await S.sendProjectToAirtable(project)).ok).toBe(false);
    process.env.LOADOUT_AIRTABLE_SYNC = "on";
    expect(sent).toEqual([]);
  });

  test("the download holds the sealed details and the API's copy does not", async () => {
    const own = (await buildExport(owner)) as { profile: Record<string, unknown>; airtableSubmissions: unknown[] };
    expect(own.profile).toMatchObject({ legalName: { first: "Sam", last: "Lee" }, mailingAddress: { line1: "9 Lane" } });
    expect(own.profile.birthday).toBe("2010-05-05T00:00:00.000Z");
    expect(own.airtableSubmissions).toHaveLength(2);
    const api = JSON.stringify(await buildExport(owner, new Date(), { personal: false }));
    for (const value of ["9 Lane", "2010-05-05", '"Lee"']) expect(api).not.toContain(value);
    expect(birthdayOf({ sealedBirthday: sealBirthday("2010-05-05") })).toEqual(new Date("2010-05-05T00:00:00.000Z"));
  });

  test("erasure deletes the person's rows, keeping one Airtable refuses for another try", async () => {
    await db().erasureRequest.create({ data: { personId: mate, status: "done", scheduledFor: new Date() } });
    sent.length = 0;
    failing = true;
    await S.purgeErasedAirtableRows();
    expect((await rows(project)).filter((row) => row.personId === mate)).toHaveLength(2);
    failing = false;
    await S.purgeErasedAirtableRows();
    expect(sent.filter((call) => call.method === "DELETE").length).toBeGreaterThanOrEqual(4);
    expect((await rows(project)).map((row) => row.personId)).toEqual([owner, owner]);
  });
});
