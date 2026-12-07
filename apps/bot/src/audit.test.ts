import { describe, expect, test } from "bun:test";
import { reasonOf, recordStaffAction } from "./audit";
import { fakeLog } from "./modules/_testkit";
import { SiteError, type AuditEntry } from "./types";

const entry: AuditEntry = { actorSlackId: "U0000000002", actorKind: "staff", action: "helper_added", targetSlackId: "U0000000003", result: "ok" };

describe("recordStaffAction", () => {
  test("writes the entry to the site once", async () => {
    const written: AuditEntry[] = [];
    await recordStaffAction({ recordAudit: async (e) => void written.push(e) }, fakeLog(), entry);
    expect(written).toEqual([entry]);
  });

  test("a site refusal is logged as one structured line and never thrown", async () => {
    const log = fakeLog();
    await recordStaffAction({ recordAudit: async () => { throw new SiteError("network", 0); } }, log, entry);
    expect(log.events).toEqual([{ level: "warn", event: "audit_write_failed", fields: { action: "helper_added", result: "ok", code: "network" } }]);
  });

  test("a synchronous throw from the site is swallowed too", async () => {
    const log = fakeLog();
    await recordStaffAction({ recordAudit: () => { throw new Error("boom"); } }, log, entry);
    expect(log.events.map((e) => e.event)).toEqual(["audit_write_failed"]);
    expect(log.events[0]?.fields).toEqual({ action: "helper_added", result: "ok", code: "unknown" });
  });

  test("the reason is cut to 200 characters before it is written", async () => {
    const written: AuditEntry[] = [];
    await recordStaffAction({ recordAudit: async (e) => void written.push(e) }, fakeLog(), { ...entry, reason: "r".repeat(260) });
    expect(written[0]?.reason).toHaveLength(200);
  });

  test("the log line never carries the reason text", async () => {
    const log = fakeLog();
    await recordStaffAction({ recordAudit: async () => { throw new Error("secret detail"); } }, log, { ...entry, reason: "private words" });
    expect(JSON.stringify(log.events)).not.toContain("private words");
    expect(JSON.stringify(log.events)).not.toContain("secret detail");
  });
});

describe("reasonOf", () => {
  test("a site error gives its short code, anything else gives unknown", () => {
    expect(reasonOf(new SiteError("forbidden", 403))).toBe("forbidden");
    expect(reasonOf(new Error("x"))).toBe("unknown");
    expect(reasonOf("text")).toBe("unknown");
  });
});
