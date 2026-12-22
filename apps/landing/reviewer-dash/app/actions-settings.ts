"use server";
// A staff member's own settings, saved to their StaffSetting row (lib/db.ts). Only a preview with no database keeps them in memory, and
// there production returns ok: false (see staffSettingsKept), so the page never says "saved" for something a restart would lose.
import { guardedAction } from "../lib/guard";
import { parseStaffSettings, type StaffSettings } from "../lib/staffSettings";
import { saveStaffSettingsRow } from "../lib/db";

export const saveStaffSettings = guardedAction("saveStaffSettings", "staff", async (access, input: StaffSettings): Promise<{ ok: boolean }> => {
  const ok = await saveStaffSettingsRow(access.session.personId, parseStaffSettings(input));
  return { ok };
});
