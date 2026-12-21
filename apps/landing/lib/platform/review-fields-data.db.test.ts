// Review fields against the real database: add, change, move, archive and restore, each audited. Run with DATABASE_URL exported
// and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `fields-${Date.now().toString(36)}`;

const { db } = await import("./db");
const data = await import("./review-fields-data");

const input = (label: string, over: Partial<Parameters<typeof data.createReviewField>[0]> = {}) => ({ label, help: "", kind: "checkbox", options: [], required: false, tracks: [], ...over });

describe.skipIf(!HAS_DB)("review fields against the database", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetType: "review_field", targetId: { in: ids } } });
    await db().reviewField.deleteMany({ where: { id: { in: ids } } });
  });

  test("an owner adds, changes, moves, archives and restores fields", async () => {
    const first = await data.createReviewField(input(`${RUN} ran it`, { required: true }), "owner-1");
    const second = await data.createReviewField(input(`${RUN} quality`, { kind: "select", options: ["Good", "Poor"], tracks: ["Hardware"] }), "owner-1");
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    ids.push(first.id, second.id);

    const mine = async () => (await data.listReviewFields()).filter((field) => field.label.startsWith(RUN));
    expect((await mine()).map((field) => field.label)).toEqual([`${RUN} ran it`, `${RUN} quality`]);

    expect((await data.moveReviewField(second.id, "up", "owner-1")).ok).toBe(true);
    expect((await mine()).map((field) => field.id)).toEqual([second.id, first.id]);

    expect((await data.updateReviewField(first.id, input(`${RUN} ran it locally`, { kind: "text" }), "owner-1")).ok).toBe(true);
    expect((await mine()).find((field) => field.id === first.id)).toMatchObject({ label: `${RUN} ran it locally`, kind: "text", required: false });

    expect((await data.setReviewFieldArchived(first.id, true, "owner-1")).ok).toBe(true);
    expect((await mine()).find((field) => field.id === first.id)?.archived).toBe(true);
    expect((await data.setReviewFieldArchived(first.id, false, "owner-1")).ok).toBe(true);
    expect((await mine()).find((field) => field.id === first.id)?.archived).toBe(false);

    const audits = await db().auditEvent.findMany({ where: { targetType: "review_field", targetId: { in: ids } }, select: { action: true } });
    expect(audits.map((row) => row.action).sort()).toEqual(["review_field.archive", "review_field.create", "review_field.create", "review_field.move", "review_field.restore", "review_field.update"]);
  });

  test("a bad draft and a missing field are refused", async () => {
    expect(await data.createReviewField(input(" "), "owner-1")).toMatchObject({ ok: false, field: "label" });
    expect((await data.updateReviewField("missing", input("x"), "owner-1")).ok).toBe(false);
    expect((await data.setReviewFieldArchived("missing", true, "owner-1")).ok).toBe(false);
  });
});
