// The Airtable client against a stand-in fetch. Nothing here reaches Airtable.
import { describe, expect, test } from "bun:test";
import { deleteRecords, fetchSubmissionStates, pushRecord, STATUS_FIELD, SUBMITTED_STATUS, UNIFIED_ID_FIELD, type Fetch } from "./airtable";

const env = { LOADOUT_AIRTABLE_TOKEN: "pat-test", LOADOUT_AIRTABLE_BASE_ID: "appAAAAAAAAAAAAAA", LOADOUT_AIRTABLE_TABLE_ID: "tblBBBBBBBBBBBBBB", LOADOUT_AIRTABLE_SYNC: "on" };
const rec = (n: number) => `rec${String(n).padStart(14, "0")}`;

function stand(status: number, body: unknown) {
  const seen: { url: string; method: string; body: string }[] = [];
  const fetchImpl: Fetch = async (url, init) => {
    seen.push({ url, method: String(init.method), body: String(init.body ?? "") });
    return new Response(JSON.stringify(body), { status });
  };
  return { seen, fetchImpl };
}

describe("pushRecord", () => {
  test("creates a row, then updates the same one", async () => {
    const api = stand(200, { id: rec(1) });
    expect(await pushRecord({ Email: "a@example.test" }, null, { env, fetchImpl: api.fetchImpl })).toEqual({ ok: true, recordId: rec(1) });
    await pushRecord({ Email: "a@example.test" }, rec(1), { env, fetchImpl: api.fetchImpl });
    expect(api.seen.map((c) => c.method)).toEqual(["POST", "PATCH"]);
    expect(api.seen[1]!.url).toEndWith(`/appAAAAAAAAAAAAAA/tblBBBBBBBBBBBBBB/${rec(1)}`);
  });

  test("sends nothing when switched off, not set up, or asked to write an Automation field", async () => {
    const api = stand(200, { id: rec(1) });
    for (const bad of [{ ...env, LOADOUT_AIRTABLE_SYNC: "" }, { ...env, LOADOUT_AIRTABLE_TOKEN: "" }, { ...env, LOADOUT_AIRTABLE_BASE_ID: "../other" }]) {
      expect((await pushRecord({ Email: "a@example.test" }, null, { env: bad, fetchImpl: api.fetchImpl })).ok).toBe(false);
    }
    expect((await pushRecord({ "Automation - Submit to Unified YSWS": "1" } as never, null, { env, fetchImpl: api.fetchImpl })).ok).toBe(false);
    expect((await pushRecord({}, "../x", { env, fetchImpl: api.fetchImpl })).ok).toBe(false);
    expect(api.seen).toEqual([]);
  });

  test("an error never repeats what was sent", async () => {
    const api = stand(422, { error: { type: "INVALID_VALUE_FOR_COLUMN", message: "Cannot accept a@example.test" } });
    const result = await pushRecord({ Email: "a@example.test" }, null, { env, fetchImpl: api.fetchImpl });
    expect(result).toEqual({ ok: false, error: "Airtable returned 422 (INVALID_VALUE_FOR_COLUMN)." });
  });
});

test("fetchSubmissionStates reads whether a row reached the Unified Database", async () => {
  const api = stand(200, { records: [{ id: rec(1), fields: { [STATUS_FIELD]: SUBMITTED_STATUS, [UNIFIED_ID_FIELD]: [rec(9)] } }, { id: rec(2), fields: {} }] });
  const states = await fetchSubmissionStates([rec(1), rec(2), rec(3), "nonsense"], { env, fetchImpl: api.fetchImpl });
  expect(states.get(rec(1))).toEqual({ kind: "found", submitted: true, unifiedId: rec(9) });
  expect(states.get(rec(2))).toEqual({ kind: "found", submitted: false, unifiedId: null });
  expect(states.get(rec(3))).toEqual({ kind: "missing" });
  expect(states.get("nonsense")).toEqual({ kind: "missing" });
});

test("deleteRecords counts a row that is already gone as deleted", async () => {
  const api = stand(404, {});
  expect(await deleteRecords([rec(1), "bad"], { env, fetchImpl: api.fetchImpl })).toEqual({ deleted: [rec(1)], failed: ["bad"] });
});

test("the hours HQ holds are read back only when asked, and never a personal column", async () => {
  const id = `rec${"9".repeat(14)}`;
  const env = { LOADOUT_AIRTABLE_UNIFIED_TOKEN: "patTest", LOADOUT_AIRTABLE_BASE_ID: `app${"a".repeat(14)}`, LOADOUT_AIRTABLE_TABLE_ID: `tbl${"a".repeat(14)}` };
  let asked = "";
  const fetchImpl = async (url: string) => {
    asked = url;
    return Response.json({ records: [{ id, fields: { "Optional - Override Hours Spent": 4, "Justification - Additional Justification": "Trimmed after audit." } }] });
  };
  const states = await fetchSubmissionStates([id], { env, fetchImpl, withHeld: true });
  expect(states.get(id)).toMatchObject({ held: { hours: 4, notes: [["Justification - Additional Justification", "Trimmed after audit."]] } });
  for (const column of ["Email", "First", "Last Name", "Birthday", "Address"]) expect(decodeURIComponent(asked.replace(/\+/g, " "))).not.toContain(column);
});
