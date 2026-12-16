import { afterEach, describe, expect, test } from "bun:test";
import { getStaffSettings, saveStaffSettingsRow, staffSettingsKept } from "./db";
import { store } from "./sample/store";
import { DEFAULT_STAFF_SETTINGS } from "./staffSettings";

// There is no staff settings table: a saved setting lives in this server process only (sample/store.ts). In production that must be
// said out loud, not answered with "saved", because a restart loses it and nothing else shows the person it was never stored.
const env = process.env as Record<string, string | undefined>;
const before = env.NODE_ENV;
const slackId = "settings-store-test";

afterEach(() => {
  env.NODE_ENV = before;
  store.settings.delete(slackId);
});

describe("staff settings", () => {
  test("in production a save says it was not kept, and nothing is stored", async () => {
    env.NODE_ENV = "production";
    expect(staffSettingsKept()).toBe(false);
    expect(await saveStaffSettingsRow(slackId, { ...DEFAULT_STAFF_SETTINGS, compact: true })).toBe(false);
    expect(await getStaffSettings(slackId)).toEqual(DEFAULT_STAFF_SETTINGS);
  });

  test("outside production the sample store keeps it for this server run", async () => {
    env.NODE_ENV = "development";
    expect(staffSettingsKept()).toBe(true);
    expect(await saveStaffSettingsRow(slackId, { ...DEFAULT_STAFF_SETTINGS, compact: true })).toBe(true);
    expect((await getStaffSettings(slackId)).compact).toBe(true);
  });
});
