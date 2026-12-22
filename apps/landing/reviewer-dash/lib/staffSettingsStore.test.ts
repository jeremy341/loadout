import { afterEach, describe, expect, test } from "bun:test";
import { getStaffSettings, saveStaffSettingsRow, staffSettingsKept } from "./db";
import { store } from "./sample/store";
import { DEFAULT_STAFF_SETTINGS } from "./staffSettings";

// Staff settings are a StaffSetting row per person. Only a preview with no database keeps them in this server process
// (sample/store.ts), and in production that must be said out loud, not answered with "saved", because a restart loses it.
const env = process.env as Record<string, string | undefined>;
const before = { nodeEnv: env.NODE_ENV, databaseUrl: env.DATABASE_URL };
const personId = `settings-store-test-${Date.now().toString(36)}`;

afterEach(() => {
  env.NODE_ENV = before.nodeEnv;
  env.DATABASE_URL = before.databaseUrl;
  store.settings.delete(personId);
});

describe("staff settings without a database", () => {
  test("in production a save says it was not kept, and nothing is stored", async () => {
    env.NODE_ENV = "production";
    delete env.DATABASE_URL;
    expect(staffSettingsKept()).toBe(false);
    expect(await saveStaffSettingsRow(personId, { ...DEFAULT_STAFF_SETTINGS, compact: true })).toBe(false);
    expect(await getStaffSettings(personId)).toEqual(DEFAULT_STAFF_SETTINGS);
  });

  test("outside production the sample store keeps it for this server run", async () => {
    env.NODE_ENV = "development";
    delete env.DATABASE_URL;
    expect(staffSettingsKept()).toBe(true);
    expect(await saveStaffSettingsRow(personId, { ...DEFAULT_STAFF_SETTINGS, compact: true })).toBe(true);
    expect((await getStaffSettings(personId)).compact).toBe(true);
  });
});

describe.skipIf(!before.databaseUrl)("staff settings in the database", () => {
  afterEach(async () => {
    const { db } = await import("@/lib/platform/db");
    await db().staffSetting.deleteMany({ where: { personId } });
  });

  test("in production a save is kept on the person's row, and only known settings are stored", async () => {
    env.NODE_ENV = "production";
    expect(staffSettingsKept()).toBe(true);
    const macros = [{ trigger: "/thankyou", label: "Thanks", text: "Thanks for shipping!" }];
    const odd = { ...DEFAULT_STAFF_SETTINGS, compact: true, reviewPanelWidth: 520, reviewMacros: macros, extra: "dropped" } as typeof DEFAULT_STAFF_SETTINGS;
    expect(await saveStaffSettingsRow(personId, odd)).toBe(true);
    const read = await getStaffSettings(personId);
    expect(read.compact).toBe(true);
    expect(read.reviewPanelWidth).toBe(520);
    expect(read).not.toHaveProperty("extra");
    expect(read.reviewMacros.map((macro) => macro.label)).toEqual(["Thanks"]);
    expect(await saveStaffSettingsRow(personId, { ...read, compact: false })).toBe(true);
    expect((await getStaffSettings(personId)).compact).toBe(false);
  });

  test("a person with no row reads the defaults", async () => {
    expect(await getStaffSettings(personId)).toEqual(DEFAULT_STAFF_SETTINGS);
  });
});
