// Round trip through the real database: the record fields are written by the Prisma client, read back by the account export, and
// the reviewer's Fit Gate outcome stays out of the builder's export. Skipped without DATABASE_URL.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { buildExport } from "./privacy-data";

const RUN = `record-${Date.now().toString(36)}`;
let personId = "";

describe.skipIf(!process.env.DATABASE_URL)("project record fields in the account export", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Record test" } });
    personId = person.id;
    await db().project.create({
      data: {
        ownerId: personId,
        title: "Record project",
        capabilityStatement: "Compiles event traces into a runtime.",
        openSourceLicense: "MIT",
        researchMode: true,
        aiUseCategories: ["code-generation", "debugging"],
        aiEstimatedPercent: 82,
        aiGeneratedDescription: "Generated the parser tests.",
        fitGateOutcome: "partially-eligible-scope",
        fitGateAt: new Date("2026-12-10T12:00:00.000Z"),
      },
    });
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: personId } });
  });

  test("the export carries the builder's record fields and not the reviewer's Fit Gate outcome", async () => {
    const data = await buildExport(personId);
    const projects = data?.projects as Array<Record<string, unknown>> | undefined;

    expect(projects).toHaveLength(1);
    expect(projects?.[0]).toMatchObject({
      capabilityStatement: "Compiles event traces into a runtime.",
      openSourceLicense: "MIT",
      researchMode: true,
      aiUseCategories: ["code-generation", "debugging"],
      aiEstimatedPercent: 82,
      aiGeneratedDescription: "Generated the parser tests.",
    });
    expect(projects?.[0]).not.toHaveProperty("fitGateOutcome");
    expect(projects?.[0]).not.toHaveProperty("fitGateAt");
  });

  test("deleting the person cascades to the project row that holds the record fields", async () => {
    await db().person.deleteMany({ where: { id: personId } });

    expect(await db().project.count({ where: { ownerId: personId } })).toBe(0);
    personId = "";
  });
});
