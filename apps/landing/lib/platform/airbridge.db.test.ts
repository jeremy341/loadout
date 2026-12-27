// The Airbridge sync against the real database, with a stubbed Airtable and Airbridge. Run with DATABASE_URL and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const { db } = await import("./db");
const { parseApproval, syncAirbridge } = await import("./airbridge");

const tag = `ab${Date.now().toString(36)}`;
const rec = (letter: string) => `rec${letter.repeat(14)}`;
const env = {
  LOADOUT_AIRBRIDGE_URL: "https://airbridge.example/approved",
  LOADOUT_AIRTABLE_UNIFIED_TOKEN: "patTest",
  LOADOUT_AIRTABLE_BASE_ID: `app${"b".repeat(14)}`,
  LOADOUT_AIRTABLE_TABLE_ID: `tbl${"c".repeat(14)}`,
};
const row = (id: string, program: string) => ({ id, fields: { "Record ID": id, "Code URL": "https://github.com/example/thing", "Hours Spent": 6.5, "YSWS\u2013Name": [program] } });

// Airtable answers with each row's Unified id; Airbridge with the approvals asked for.
const stub = (approvals: ReturnType<typeof row>[], down = false) => async (url: string) => {
  if (url.startsWith("https://api.airtable.com/")) {
    const records = [
      { id: rec("1"), fields: { "Automation - YSWS Record ID": rec("U"), "Automation - Status": "2\u2013Submitted" } },
      { id: rec("2"), fields: {} },
    ];
    return Response.json({ records });
  }
  if (down) return new Response("no", { status: 500 });
  const asked = JSON.parse(new URL(url).searchParams.get("select")!).filterByFormula as string;
  return Response.json(approvals.filter((item) => asked.includes(item.id)));
};

test("only this programme's complete approvals count", () => {
  expect(parseApproval(row(rec("U"), "Loadout"), "LOADOUT")).toMatchObject({ hours: 6.5 });
  expect(parseApproval(row(rec("U"), "Pixl"), "LOADOUT")).toBeNull();
  expect(parseApproval({ id: rec("U"), fields: {} }, "LOADOUT")).toBeNull();
});

test("nothing is asked while Airbridge is not set up", async () => {
  const never = async () => { throw new Error("called"); };
  expect(await syncAirbridge({ env: {}, fetchImpl: never })).toEqual({ disabled: true });
});

describe.skipIf(!HAS_DB)("the Airbridge sync against the database", () => {
  let projectId = "";
  let ownerId = "";

  afterAll(async () => {
    await db().airbridgePreviewCheck.deleteMany({ where: { recordId: { in: [rec("1"), rec("2")] } } });
    await db().airtableSubmission.deleteMany({ where: { projectId } });
    await db().project.deleteMany({ where: { id: projectId } });
    await db().person.deleteMany({ where: { id: ownerId } });
  });

  const stored = async () => db().airbridgePreviewCheck.findMany({ where: { recordId: { in: [rec("1"), rec("2")] } }, orderBy: { recordId: "asc" } });

  test("stores what Unified approved, keeps it through an outage and drops it with the submission", async () => {
    ownerId = (await db().person.create({ data: { email: `${tag}@example.org`, displayName: tag } })).id;
    projectId = (await db().project.create({ data: { ownerId, title: tag, status: "approved" } })).id;
    for (const [cycle, recordId] of [rec("1"), rec("2")].entries()) {
      await db().airtableSubmission.create({ data: { projectId, personId: ownerId, cycle, recordId, minutes: 390, sentAt: new Date() } });
    }

    await syncAirbridge({ env, fetchImpl: stub([row(rec("U"), "LOADOUT")]), now: new Date("2026-01-01T00:00:00Z"), limit: 500 });
    expect(await stored()).toMatchObject([{ state: "approved", hours: 6.5, unifiedId: rec("U") }, { state: "not forwarded", hours: null }]);

    await syncAirbridge({ env, fetchImpl: stub([], true), now: new Date("2026-01-02T00:00:00Z"), limit: 500 });
    expect((await stored())[0]).toMatchObject({ state: "approved", hours: 6.5, attemptedAt: new Date("2026-01-02T00:00:00Z"), verifiedAt: new Date("2026-01-01T00:00:00Z") });

    // Back in review for an update: what was verified stays until the submission itself goes.
    await db().project.update({ where: { id: projectId }, data: { status: "submitted" } });
    await syncAirbridge({ env, fetchImpl: stub([]), limit: 500 });
    expect((await stored())[0]).toMatchObject({ state: "approved", hours: 6.5 });

    await db().airtableSubmission.deleteMany({ where: { projectId } });
    await syncAirbridge({ env, fetchImpl: stub([]), limit: 500 });
    expect(await stored()).toEqual([]);
  });
});
