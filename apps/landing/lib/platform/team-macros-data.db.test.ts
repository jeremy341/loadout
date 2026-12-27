// Team macros against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { MAX_CUSTOM_REVIEW_MACROS, REVIEW_MACROS } from "@/reviewer-dash/lib/reviewMacros";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `team-macros-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { listTeamMacros, saveTeamMacro, deleteTeamMacro } = await import("./team-macros-data");

describe.skipIf(!HAS_DB)("team macros", () => {
  const OWNER = `${RUN}-owner`;
  const macro = (trigger: string, over: Record<string, string> = {}) => ({ trigger, label: "Demo missing", text: "Please add a demo.", ...over });
  const clear = () => db().teamMacro.deleteMany({});
  const byTrigger = async (trigger: string) => (await listTeamMacros()).find((row) => row.trigger === trigger);
  const audits = () => db().auditEvent.findMany({ where: { actorId: OWNER }, orderBy: { createdAt: "asc" } });

  beforeEach(async () => {
    await clear();
  });
  afterAll(async () => {
    await clear();
    await db().auditEvent.deleteMany({ where: { actorId: OWNER } });
  });

  test("adds a normalised macro, lists by trigger, changes it and deletes it, each with an audit row", async () => {
    expect(await saveTeamMacro("", macro(" /ZZDemo ", { label: " Demo ", text: " Add one. " }), OWNER)).toEqual({ ok: true });
    expect(await saveTeamMacro("", macro("/aademo"), OWNER)).toEqual({ ok: true });
    expect((await listTeamMacros()).map((row) => row.trigger)).toEqual(["/aademo", "/zzdemo"]);
    const row = (await byTrigger("/zzdemo"))!;
    expect(row).toEqual({ id: row.id, trigger: "/zzdemo", label: "Demo", text: "Add one." });

    // Keeping its own trigger is not a clash with itself.
    expect(await saveTeamMacro(row.id, macro("/zzdemo", { text: "New text." }), OWNER)).toEqual({ ok: true });
    expect((await byTrigger("/zzdemo"))!.text).toBe("New text.");
    expect(await deleteTeamMacro(row.id, OWNER)).toBe(true);
    expect(await deleteTeamMacro(row.id, OWNER)).toBe(false);
    expect((await listTeamMacros()).map((entry) => entry.trigger)).toEqual(["/aademo"]);
    expect((await audits()).map((audit) => audit.action)).toEqual(["team_macro.create", "team_macro.create", "team_macro.update", "team_macro.delete"]);
    expect((await audits()).at(-1)!.before).toEqual({ trigger: "/zzdemo", label: "Demo missing", text: "New text." });
  });

  test("refuses bad fields, clashes with built-in or team triggers, and a macro that is gone", async () => {
    expect((await saveTeamMacro("", macro("/demo"), OWNER)).ok).toBe(true);
    const bad = [macro("demo2"), macro("/x", { label: " " }), macro("/x", { text: " " }), macro(REVIEW_MACROS[0]!.trigger), macro("/demo"), macro("/dem"), macro("/demos")];
    for (const input of bad) expect((await saveTeamMacro("", input, OWNER)).ok).toBe(false);
    expect(await saveTeamMacro("nope", macro("/other"), OWNER)).toEqual({ ok: false, message: "That macro no longer exists." });
    expect((await listTeamMacros()).map((row) => row.trigger)).toEqual(["/demo"]);
  });

  test("holds at most the macro limit, and a full list can still be edited", async () => {
    for (let i = 0; i < MAX_CUSTOM_REVIEW_MACROS; i += 1) expect((await saveTeamMacro("", macro(`/m${String(i).padStart(2, "0")}`), OWNER)).ok).toBe(true);
    expect((await saveTeamMacro("", macro("/more"), OWNER)).ok).toBe(false);
    const first = (await listTeamMacros())[0]!;
    expect((await saveTeamMacro(first.id, macro(first.trigger, { label: "Renamed" }), OWNER)).ok).toBe(true);
  });
});
