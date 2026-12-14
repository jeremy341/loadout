"use server";
// A staff member's own settings, kept per handle in the staff settings table.
import { guardedAction } from "../lib/guard";
import { parseStaffSettings, type StaffSettings } from "../lib/staffSettings";
import { saveStaffSettingsRow } from "../lib/db";

export const saveStaffSettings = guardedAction("saveStaffSettings", "staff", async (access, input: StaffSettings): Promise<{ ok: boolean }> => {
  const ok = await saveStaffSettingsRow(access.session.slackId, parseStaffSettings(input));
  return { ok };
});
