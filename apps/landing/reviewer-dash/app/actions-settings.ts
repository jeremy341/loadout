"use server";
// A staff member's own settings. There is no staff settings table yet: outside production they are kept per handle for this server run, and in
// production a save returns ok: false (see staffSettingsKept in lib/db.ts), so the page never says "saved" for something a restart would lose.
import { guardedAction } from "../lib/guard";
import { parseStaffSettings, type StaffSettings } from "../lib/staffSettings";
import { saveStaffSettingsRow } from "../lib/db";

export const saveStaffSettings = guardedAction("saveStaffSettings", "staff", async (access, input: StaffSettings): Promise<{ ok: boolean }> => {
  const ok = await saveStaffSettingsRow(access.session.slackId, parseStaffSettings(input));
  return { ok };
});
