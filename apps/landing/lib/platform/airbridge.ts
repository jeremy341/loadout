// What the Unified Database approved, read as Pixl's Airbridge sync does (apps/internal-dashboard/lib/eligibility/airbridge*.ts):
// each submission row's Unified record id comes from Airtable, then Airbridge's public "Approved Projects" lookup is asked about
// those ids. The answers are kept in AirbridgePreviewCheck for staff to read. Nothing here changes eligibility, orders or payouts.
// Off until LOADOUT_AIRBRIDGE_URL and the Airtable settings are filled in. Server only.
//
// Pixl also matches each approval to a Slack account through a third-party search (Otter). That is left out: nothing here uses it.
import { fetchSubmissionStates, type Fetch } from "./airtable";
import { db } from "./db";
import type { Env } from "./fraud/config";
import { airbridgeUrl, airtableSettings } from "./integrations/service-settings";

const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
const FIELDS = ["Record ID", "Code URL", "Hours Spent", "Approved At", "YSWS\u2013Name"];
const BATCH = 25;
const MAX_BYTES = 512_000;
const TIMEOUT_MS = 12_000;

export type Approval = { id: string; repoUrl: string; hours: number };
type Options = { env?: Env; fetchImpl?: Fetch; now?: Date; limit?: number };
export type AirbridgeSync = { disabled: true } | { checked: number; approved: number; errors: number };

export const programName = (env: Env = process.env): string => env.LOADOUT_AIRBRIDGE_PROGRAM?.trim() || "LOADOUT";

export const airbridgeOn = (env: Env = process.env): boolean => !!airbridgeUrl(env) && !!airtableSettings(env).connection;

// Null when the row is not a usable approval of this programme.
export function parseApproval(value: unknown, program: string): Approval | null {
  const row = value as { id?: unknown; fields?: Record<string, unknown> } | null;
  const fields = row?.fields ?? {};
  const id = row?.id;
  if (typeof id !== "string" || !RECORD_ID.test(id) || fields["Record ID"] !== id) return null;
  const names = ([] as unknown[]).concat(fields["YSWS\u2013Name"]);
  if (!names.some((name) => typeof name === "string" && name.trim().toLowerCase() === program.toLowerCase())) return null;
  const hours = fields["Hours Spent"];
  const repoUrl = fields["Code URL"];
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) return null;
  if (typeof repoUrl !== "string" || !/^https:\/\//i.test(repoUrl) || repoUrl.length > 500) return null;
  return { id, repoUrl, hours };
}

export function lookupUrl(base: string, ids: readonly string[]): string {
  if (!ids.length || ids.length > BATCH || ids.some((id) => !RECORD_ID.test(id))) throw new Error("Invalid Unified id batch");
  const query = { fields: FIELDS, maxRecords: ids.length + 1, filterByFormula: `OR(${ids.map((id) => `{Record ID}='${id}'`).join(",")})` };
  return `${base}?select=${encodeURIComponent(JSON.stringify(query))}`;
}

// Stops reading once the answer is too big, rather than after all of it has arrived.
async function limitedText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = response.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    length += part.value.length;
    if (length > MAX_BYTES) {
      await reader!.cancel();
      throw new Error("Airbridge response too large");
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// The rows Airbridge holds for these ids. Throws when the answer can't be trusted, so old evidence is kept rather than removed.
async function ask(base: string, ids: readonly string[], fetchImpl: Fetch): Promise<Map<string, unknown>> {
  const response = await fetchImpl(lookupUrl(base, ids), { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Airbridge returned ${response.status}`);
  const data = JSON.parse(await limitedText(response)) as unknown;
  if (!Array.isArray(data) || data.length > ids.length) throw new Error("Airbridge returned an unexpected answer");
  const found = new Map<string, unknown>();
  for (const row of data) {
    const id = (row as { id?: unknown })?.id;
    if (typeof id !== "string" || !ids.includes(id) || found.has(id)) throw new Error("Airbridge returned unexpected ids");
    found.set(id, row);
  }
  return found;
}

export async function syncAirbridge({ env = process.env, fetchImpl = fetch, now = new Date(), limit = 60 }: Options = {}): Promise<AirbridgeSync> {
  const base = airbridgeUrl(env);
  if (!base || !airbridgeOn(env)) return { disabled: true };

  // Rows are read for approved projects, longest unchecked first. A project back in review for an update keeps what was verified.
  const sent = await db().airtableSubmission.findMany({ select: { recordId: true, projectId: true } });
  const projects = await db().project.findMany({
    where: { id: { in: sent.map((row) => row.projectId) }, bannedAt: null, rejectedAt: null },
    select: { id: true, seq: true, status: true },
  });
  const byId = new Map(projects.map((project) => [project.id, project]));
  const known = new Map((await db().airbridgePreviewCheck.findMany()).map((row) => [row.recordId, row]));
  const due = sent
    .filter((row) => byId.get(row.projectId)?.status === "approved")
    .sort((a, b) => (known.get(a.recordId)?.attemptedAt.getTime() ?? 0) - (known.get(b.recordId)?.attemptedAt.getTime() ?? 0))
    .slice(0, limit);
  // A row whose submission is gone (erased, or a banned or rejected project) is not evidence of anything.
  await db().airbridgePreviewCheck.deleteMany({ where: { recordId: { notIn: sent.filter((row) => byId.has(row.projectId)).map((row) => row.recordId) } } });
  if (!due.length) return { checked: 0, approved: 0, errors: 0 };

  const states = await fetchSubmissionStates(due.map((row) => row.recordId), { env, fetchImpl });
  const unified = [...new Set([...states.values()].flatMap((state) => (state.kind === "found" && state.unifiedId ? [state.unifiedId] : [])))];
  const answers = new Map<string, unknown>();
  const failed = new Set<string>();
  for (let i = 0; i < unified.length; i += BATCH) {
    const batch = unified.slice(i, i + BATCH);
    try {
      for (const [id, row] of await ask(base, batch, fetchImpl)) answers.set(id, row);
    } catch {
      for (const id of batch) failed.add(id);
      continue;
    }
    // An id missing from a batch is asked about once more on its own before it counts as not approved. Six at a time.
    const missing = batch.filter((id) => !answers.has(id));
    for (let j = 0; j < missing.length; j += 6) {
      await Promise.all(
        missing.slice(j, j + 6).map(async (id) => {
          try {
            const again = await ask(base, [id], fetchImpl);
            if (again.has(id)) answers.set(id, again.get(id));
          } catch {
            failed.add(id);
          }
        }),
      );
    }
  }

  let approved = 0;
  let errors = 0;
  for (const row of due) {
    const state = states.get(row.recordId);
    const unifiedId = state?.kind === "found" ? state.unifiedId : null;
    const key = { recordId: row.recordId };
    const at = { attemptedAt: now, projectNumber: byId.get(row.projectId)!.seq, program: programName(env) };
    if (!state || state.kind === "error" || (unifiedId && failed.has(unifiedId))) {
      errors += 1;
      // The last verified answer stays; only the attempt is recorded.
      await db().airbridgePreviewCheck.upsert({ where: key, create: { ...key, ...at, unifiedId: unifiedId ?? "", state: "not read" }, update: { attemptedAt: now } });
      continue;
    }
    const answer = unifiedId ? answers.get(unifiedId) : undefined;
    const approval = answer ? parseApproval(answer, programName(env)) : null;
    if (approval) approved += 1;
    const data = {
      ...at,
      unifiedId: unifiedId ?? "",
      state: state.kind === "missing" ? "row not in Airtable" : !unifiedId ? "not forwarded" : approval ? "approved" : answer ? "other programme or incomplete" : "not approved",
      repository: approval?.repoUrl ?? null,
      hours: approval?.hours ?? null,
      verifiedAt: now,
    };
    await db().airbridgePreviewCheck.upsert({ where: key, create: { ...key, ...data }, update: data });
  }
  return { checked: due.length, approved, errors };
}
