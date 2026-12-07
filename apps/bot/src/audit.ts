// The audit record of staff actions (spec W1.10). The write happens after the action and never blocks or breaks it.
// API: recordStaffAction(site, log, entry) -> Promise<void>, which never rejects; a failed write is one structured warning line.
//      reasonOf(err) -> the short code to put in a reason field ("unknown" for anything that is not a site error).
// Callers that must not wait call it with `void`. Only codes and fixed words go in: never message text.
import { SiteError, type AuditEntry, type Logger, type SiteClient } from "./types";

const REASON_MAX = 200;

export function reasonOf(err: unknown): string {
  return err instanceof SiteError ? err.code : "unknown";
}

export async function recordStaffAction(site: Pick<SiteClient, "recordAudit">, log: Logger, entry: AuditEntry): Promise<void> {
  const clipped = entry.reason === undefined ? entry : { ...entry, reason: entry.reason.slice(0, REASON_MAX) };
  try {
    await site.recordAudit(clipped);
  } catch (err) {
    log.warn("audit_write_failed", { action: entry.action, result: entry.result, code: reasonOf(err) });
  }
}
