// Placeholder adapters for the external services LOADOUT will talk to once the platform moves onto Hack Club infrastructure:
// Airtable (YSWS submissions), the Unified Database, Ships, Airbridge and HCB. None of these adapters calls its service (the Airtable
// client is ../airtable.ts, used on approval and by the staff project page). Each one says what it can: which settings are missing, or that they are filled in but nothing is connected,
// so a screen can show the gap without implying live data.
//
// Rules for this file:
//   - No network call. Settings are read (service-settings.ts) only to say which names are filled in or missing.
//   - A filled-in setting never makes a service connected, and no adapter returns live data.
//   - Messages name variables and never carry their values.
//   - Every value a placeholder would return is data the UI must label as provisional (see provisional.ts) or leave out.
//   - Staging only: the owner decides when a placeholder becomes a real client.
import { archiveUrl, type Env } from "../fraud/config";
import { airbridgeUrl, airtableSettings, hcbOrgSlug } from "./service-settings";

export const PLACEHOLDER_IDS = ["airtable", "unified-database", "ships", "airbridge", "hcb"] as const;
export type PlaceholderId = (typeof PLACEHOLDER_IDS)[number];

/**
 * not_configured: a setting is missing. configured_not_connected: the settings are filled in and nothing here uses them.
 * configured_unverified: another part of the app reads the setting, and no answer is confirmed here.
 * no_settings: there is nothing to fill in for this service.
 */
export type PlaceholderState = "not_configured" | "configured_not_connected" | "configured_unverified" | "no_settings";

export type NotConnected = {
  ok: false;
  state: PlaceholderState;
  /** Always false: a placeholder never returns live data. */
  live: false;
  /** What a screen shows about the gap. */
  message: string;
  /** What is still missing, or why nothing is connected although nothing is missing. */
  detail: string;
  /** Names of the variables still to fill in. Never values. */
  missing: readonly string[];
};

export type PlaceholderAdapter = {
  id: PlaceholderId;
  name: string;
  /** What the service would provide, in one line, for the UI to show next to the gap. */
  purpose: string;
  /** Never resolves to live data. Kept async so a real client can replace it without changing callers. */
  read(env?: Env): Promise<NotConnected>;
};

type Setup = { state: PlaceholderState; detail: string; missing?: readonly string[]; message?: string };

const notSet = (missing: readonly string[]): Setup => ({ state: "not_configured", detail: `Not configured: set ${missing.join(", ")}.`, missing });

function airtableSetup(env: Env): Setup {
  const { connection, syncOn, missing } = airtableSettings(env);
  if (!connection) return notSet(missing);
  return {
    state: "configured_unverified",
    message: syncOn ? "Approved projects are sent to the Airtable submission table." : "Airtable is set up and switched off.",
    detail: `LOADOUT_AIRTABLE_SYNC is ${syncOn ? "on" : "off"}. No answer is confirmed here.`,
  };
}

function shipsSetup(env: Env): Setup {
  if (!archiveUrl(env)) return notSet(["LOADOUT_YSWS_ARCHIVE_URL"]);
  return {
    state: "configured_unverified",
    message: "Hack Club Ships has a list address set. The double-dip check reads it when a ship is submitted.",
    detail: "No answer is confirmed here.",
  };
}

function airbridgeSetup(env: Env): Setup {
  const missing = [...(airbridgeUrl(env) ? [] : ["LOADOUT_AIRBRIDGE_URL"]), ...airtableSettings(env).missing];
  if (missing.length) return notSet(missing);
  return { state: "configured_unverified", message: "Approvals are read on a schedule and shown on the Airbridge page. Nothing there changes orders or payouts.", detail: "No answer is confirmed here." };
}

function placeholder(id: PlaceholderId, name: string, purpose: string, setup: (env: Env) => Setup): PlaceholderAdapter {
  return {
    id,
    name,
    purpose,
    read: async (env = process.env) => {
      const { state, detail, missing = [], message } = setup(env);
      return {
        ok: false,
        state,
        live: false,
        message: message ?? `${name} is not connected in this staging build, so there is no live data to show.`,
        detail,
        missing,
      };
    },
  };
}

export const PLACEHOLDER_ADAPTERS: Readonly<Record<PlaceholderId, PlaceholderAdapter>> = {
  airtable: placeholder("airtable", "Airtable", "YSWS submission records and their review fields.", airtableSetup),
  "unified-database": placeholder("unified-database", "Unified Database", "Shared people and ship identifiers across Hack Club programmes.", () => ({
    state: "no_settings",
    detail: "It has no setting here: records are expected to reach it from the Airtable base, forwarded by an organiser.",
  })),
  ships: placeholder("ships", "Hack Club Ships", "The archive of approved ships that double-dip checks compare against.", shipsSetup),
  airbridge: placeholder("airbridge", "Airbridge", "What the Unified Database approved for each submitted record.", airbridgeSetup),
  hcb: placeholder("hcb", "HCB", "Cash in the bank and money in and out, on the Budget page.", (env) =>
    hcbOrgSlug(env)
      ? { state: "configured_unverified", message: "The Budget page reads the HCB organisation's public figures. Nothing is paid from here.", detail: "No answer is confirmed here." }
      : notSet(["LOADOUT_HCB_ORG"]),
  ),
};

export type IntegrationStatusLine = {
  id: PlaceholderId;
  name: string;
  state: PlaceholderState;
  live: false;
  message: string;
  missing: readonly string[];
};

/** One status line per placeholder, in a fixed order, for the reviewer and organiser screens. */
export async function placeholderStatuses(env: Env = process.env): Promise<IntegrationStatusLine[]> {
  return Promise.all(
    PLACEHOLDER_IDS.map(async (id) => {
      const adapter = PLACEHOLDER_ADAPTERS[id];
      const { state, live, message, detail, missing } = await adapter.read(env);
      return { id, name: adapter.name, state, live, message: `${message} ${detail}`, missing };
    }),
  );
}
