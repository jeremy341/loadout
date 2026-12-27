// Sends one approved submission record to the intermediate "YSWS Project Submission" Airtable base, as Pixl's lib/airtable.ts does.
// That base is not the Unified Database: an organiser checks each row there and ticks Airtable's own submit box, which forwards it.
// So no "Automation - *" field is ever written here; they are only read back.
//
// Nothing is sent unless LOADOUT_AIRTABLE_SYNC is "on" and the token, base and table are all set (integrations/service-settings.ts).
// Records hold personal data: errors carry a status code or Airtable's error type, never a field value.
import type { AirtableField } from "./integrations/airtable-record";
import type { Env } from "./fraud/config";
import { airtableSettings } from "./integrations/service-settings";

const TIMEOUT_MS = 10_000;
const API = "https://api.airtable.com/v0";
const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
const LOOKUP_CHUNK = 40;

export const STATUS_FIELD = "Automation - Status";
export const SUBMITTED_STATUS = "2\u2013Submitted";
export const UNIFIED_ID_FIELD = "Automation - YSWS Record ID";

// What Pixl shows from the row: HQ's hour override and the justifications. Never the name, email, birthday or address columns.
export const OVERRIDE_HOURS_FIELD = "Optional - Override Hours Spent";
export const REVIEW_FIELDS = [
  "Justification - Specific Technical Features",
  "Justification - Deflation Justification",
  "Optional - Override Age Justification",
  "Justification - Additional Justification",
  "Optional - Override Duplicate Justification",
  "Justification - Hackatime Project Name(s) + Date Range(s)",
  "Justification - Submitter Hackatime ID",
  "Justification - Lapse Links, comma-separated",
  "Justification - Alternate Tracking Method",
] as const;

export type Held = { hours: number | null; notes: [field: string, value: string][] };

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Options = { env?: Env; fetchImpl?: Fetch };

export type PushResult = { ok: true; recordId: string } | { ok: false; error: string };
export type SubmissionLookup =
  | { kind: "found"; submitted: boolean; unifiedId: string | null; held?: Held }
  | { kind: "missing" }
  | { kind: "error"; error: string };

// The address of the table and the header, or why there is none.
function connect(env: Env | undefined): { url: string; headers: Record<string, string>; syncOn: boolean } | { error: string } {
  const { connection, missing, syncOn } = airtableSettings(env);
  if (!connection) return { error: `Airtable is not set up: ${missing.join(", ")}` };
  return {
    url: `${API}/${connection.baseId}/${connection.tableId}`,
    headers: { Authorization: `Bearer ${connection.token}` },
    syncOn,
  };
}

async function call(fetchImpl: Fetch, url: string, init: RequestInit): Promise<{ status: number; body: unknown } | { error: string }> {
  try {
    const response = await fetchImpl(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    return { error: "Airtable could not be reached." };
  }
}

// Airtable's message can quote a submitted value, so only its error type is passed on.
function refusal(status: number, body: unknown): string {
  const type = (body as { error?: { type?: unknown } } | null)?.error?.type;
  return `Airtable returned ${status}${typeof type === "string" && /^[A-Z_]{3,60}$/.test(type) ? ` (${type})` : ""}.`;
}

/** Creates a row, or updates the one this person already has. */
export async function pushRecord(fields: Partial<Record<AirtableField, string | number>>, existingId: string | null, { env, fetchImpl = fetch }: Options = {}): Promise<PushResult> {
  const to = connect(env);
  if ("error" in to) return { ok: false, error: to.error };
  if (!to.syncOn) return { ok: false, error: "Sending to Airtable is switched off (LOADOUT_AIRTABLE_SYNC)." };
  if (existingId !== null && !RECORD_ID.test(existingId)) return { ok: false, error: "The saved Airtable row id is not valid." };
  if (Object.keys(fields).some((name) => name.startsWith("Automation"))) return { ok: false, error: "Automation fields are never written." };

  const result = await call(fetchImpl, existingId ? `${to.url}/${existingId}` : to.url, {
    method: existingId ? "PATCH" : "POST",
    headers: { ...to.headers, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if ("error" in result) return { ok: false, error: result.error };
  const id = (result.body as { id?: unknown } | null)?.id;
  if (result.status >= 300 || typeof id !== "string" || !RECORD_ID.test(id)) return { ok: false, error: refusal(result.status, result.body) };
  return { ok: true, recordId: id };
}

function heldBy(fields: Record<string, unknown>): Held {
  const hours = fields[OVERRIDE_HOURS_FIELD];
  return {
    hours: typeof hours === "number" && Number.isFinite(hours) ? hours : null,
    notes: REVIEW_FIELDS.flatMap((name) => {
      const value = fields[name];
      return typeof value === "string" && value.trim() || typeof value === "number" ? [[name, String(value).slice(0, 4000)] as [string, string]] : [];
    }),
  };
}

/** Whether each row has been forwarded to the Unified Database. With `withHeld`, also what HQ's row says about hours and why. */
export async function fetchSubmissionStates(recordIds: readonly string[], { env, fetchImpl = fetch, withHeld = false }: Options & { withHeld?: boolean } = {}): Promise<Map<string, SubmissionLookup>> {
  const out = new Map<string, SubmissionLookup>();
  const to = connect(env);
  const valid: string[] = [];
  for (const id of new Set(recordIds)) {
    if (!RECORD_ID.test(id)) out.set(id, { kind: "missing" });
    else if ("error" in to) out.set(id, { kind: "error", error: to.error });
    else valid.push(id);
  }
  if ("error" in to) return out;

  for (let i = 0; i < valid.length; i += LOOKUP_CHUNK) {
    const chunk = valid.slice(i, i + LOOKUP_CHUNK);
    const query = new URLSearchParams({ filterByFormula: `OR(${chunk.map((id) => `RECORD_ID()='${id}'`).join(",")})`, pageSize: "100" });
    query.append("fields[]", STATUS_FIELD);
    query.append("fields[]", UNIFIED_ID_FIELD);
    if (withHeld) for (const name of [OVERRIDE_HOURS_FIELD, ...REVIEW_FIELDS]) query.append("fields[]", name);
    let result = await call(fetchImpl, `${to.url}?${query}`, { method: "GET", headers: to.headers });
    // Airtable refuses the whole request for one column it doesn't have, so the status is then asked for on its own.
    if (withHeld && !("error" in result) && result.status === 422) {
      for (const name of [OVERRIDE_HOURS_FIELD, ...REVIEW_FIELDS]) query.delete("fields[]", name);
      result = await call(fetchImpl, `${to.url}?${query}`, { method: "GET", headers: to.headers });
    }
    const records = "error" in result ? null : (result.body as { records?: { id: string; fields?: Record<string, unknown> }[] } | null)?.records;
    if ("error" in result || result.status >= 300 || !Array.isArray(records)) {
      const error = "error" in result ? result.error : refusal(result.status, result.body);
      for (const id of chunk) out.set(id, { kind: "error", error });
      continue;
    }
    const rows = new Map(records.map((record) => [record.id, record.fields ?? {}]));
    for (const id of chunk) {
      const fields = rows.get(id);
      if (!fields) {
        out.set(id, { kind: "missing" });
        continue;
      }
      const raw = fields[UNIFIED_ID_FIELD];
      const unified = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
      out.set(id, { kind: "found", submitted: fields[STATUS_FIELD] === SUBMITTED_STATUS, unifiedId: typeof unified === "string" && RECORD_ID.test(unified.trim()) ? unified.trim() : null, ...(withHeld ? { held: heldBy(fields) } : {}) });
    }
  }
  return out;
}

/** For account erasure. A row that is already gone counts as deleted. Rows already in the Unified Database are out of reach here. */
export async function deleteRecords(recordIds: readonly string[], { env, fetchImpl = fetch }: Options = {}): Promise<{ deleted: string[]; failed: string[] }> {
  const ids = [...new Set(recordIds)];
  const to = connect(env);
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const id of ids) {
    if ("error" in to || !RECORD_ID.test(id)) {
      failed.push(id);
      continue;
    }
    const result = await call(fetchImpl, `${to.url}/${id}`, { method: "DELETE", headers: to.headers });
    if (!("error" in result) && (result.status < 300 || result.status === 404)) deleted.push(id);
    else failed.push(id);
  }
  return { deleted, failed };
}
