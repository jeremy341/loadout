// The Expeditions actions are fixture-backed, so in production without the preview flag they must refuse before reading or
// writing anything.
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";

const testEnv: Record<string, string | undefined> = process.env;

const dbCall = mock(() => {
  throw new Error("the database must not be reached while Expeditions are closed");
});
const realDb = await import("./db");
const realSession = await import("./session");
mock.module("next/cache", () => ({ revalidatePath: mock(() => {}) }));
mock.module("./db", () => ({ ...realDb, db: dbCall }));
mock.module("./session", () => ({ ...realSession, requireViewer: mock(async () => ({ id: "viewer" })) }));
afterAll(() => mock.restore());

const { equipExpedition, loadExpeditionPanel, unequipExpedition } = await import("./expedition-actions");

const form = new FormData();
form.set("projectId", "project-1");
form.set("expeditionId", "any");

const previous = { nodeEnv: testEnv.NODE_ENV, flag: process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW };
const restore = (key: "NODE_ENV" | "NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW", value: string | undefined) => {
  if (value === undefined) delete testEnv[key];
  else testEnv[key] = value;
};

beforeEach(() => {
  dbCall.mockClear();
  testEnv.NODE_ENV = "production";
  delete process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
});
afterEach(() => {
  restore("NODE_ENV", previous.nodeEnv);
  restore("NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW", previous.flag);
});

describe("Expeditions in production without the preview flag", () => {
  test("equipping and unequipping are refused without touching the database", async () => {
    const empty = { status: "idle", message: "" } as never;
    expect(await equipExpedition(empty, form)).toEqual({ status: "error", message: "Expeditions are not open yet." });
    expect(await unequipExpedition(empty, form)).toEqual({ status: "error", message: "Expeditions are not open yet." });
    expect(dbCall).not.toHaveBeenCalled();
  });

  test("the Toolbelt panel reports closed and carries no mission, reward or progress figures", async () => {
    expect(await loadExpeditionPanel("project-1")).toEqual({ availability: "closed" });
    expect(dbCall).not.toHaveBeenCalled();
  });
});
