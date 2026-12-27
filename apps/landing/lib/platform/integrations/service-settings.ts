// Typed readers for the settings of outside services (placeholders.ts, ../airtable.ts). Reading a setting opens no connection.
// A value that is unset, or does not have the shape the service issues, counts as missing. `missing` holds variable names only, so
// it is safe to show or print; the values themselves must never be put in a message or a log.
//
// Ships is not here: its list address is LOADOUT_YSWS_ARCHIVE_URL, read by fraud/config.ts for the double-dip check.
import { trustedBase, type Env } from "../fraud/config";

const clean = (value: string | undefined): string => (value ?? "").trim();

export type AirtableSettings = {
  /** LOADOUT_AIRTABLE_SYNC is exactly "on". Off by default: nothing is sent while it is not. */
  syncOn: boolean;
  /** Null until all three settings are filled in and well formed. */
  connection: { token: string; baseId: string; tableId: string } | null;
  missing: readonly string[];
};

export function airtableSettings(env: Env = process.env): AirtableSettings {
  // Pixl's one token for this base is its "unified" one; the older name still works.
  const token = clean(env.LOADOUT_AIRTABLE_UNIFIED_TOKEN) || clean(env.LOADOUT_AIRTABLE_TOKEN);
  const baseId = clean(env.LOADOUT_AIRTABLE_BASE_ID);
  const tableId = clean(env.LOADOUT_AIRTABLE_TABLE_ID);
  const missing: string[] = [];
  if (!token || /\s/.test(token)) missing.push("LOADOUT_AIRTABLE_UNIFIED_TOKEN");
  // The ids go into the request address, so only Airtable's own shape is accepted: a typo cannot point the client elsewhere.
  if (!/^app[A-Za-z0-9]{14}$/.test(baseId)) missing.push("LOADOUT_AIRTABLE_BASE_ID");
  if (!/^tbl[A-Za-z0-9]{14}$/.test(tableId)) missing.push("LOADOUT_AIRTABLE_TABLE_ID");
  return {
    syncOn: clean(env.LOADOUT_AIRTABLE_SYNC) === "on",
    connection: missing.length === 0 ? { token, baseId, tableId } : null,
    missing,
  };
}

export function airbridgeUrl(env: Env = process.env): string | null {
  return trustedBase(env.LOADOUT_AIRBRIDGE_URL);
}

export function hcbOrgSlug(env: Env = process.env): string | null {
  // One name for both uses: the Budget page reads LOADOUT_HCB_ORG too.
  const slug = clean(env.LOADOUT_HCB_ORG);
  return /^[a-z0-9][a-z0-9-]*$/.test(slug) ? slug : null;
}
