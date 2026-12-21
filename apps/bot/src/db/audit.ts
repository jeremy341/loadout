// The audit record (the AuditEvent table, which the site's session-cleanup job purges after its retention). Rows are only ever inserted.
// writeAudit is the raw insert, used inside the same transaction as the change it records. auditRowOf maps the bot's own AuditEntry
// the way the site's audit route did: action "bot.audit.<action>", actor "slack:<id>", target "none" when there is none, and the result
// and actor kind in "after". No row ever holds message text.
// API: writeAudit(db, row, now), auditRowOf(entry), auditStore(db, now).
import type { AuditEntry, SiteClient } from "../types";
import type { Db } from "./db";
import { clipChars, isoParam, newId } from "./sql";

const REASON_MAX = 500;
const ENTRY_REASON_MAX = 200;

export type AuditRow = {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  after?: Record<string, unknown>;
};

// The site's auditReason(): trimmed, capped, and "(no note)" when empty.
export function auditReason(raw: string | null | undefined): string {
  return clipChars((raw ?? "").trim(), REASON_MAX) || "(no note)";
}

export async function writeAudit(db: Db, row: AuditRow, now: Date): Promise<void> {
  await db.query(
    `INSERT INTO "AuditEvent" ("id", "actorId", "action", "targetType", "targetId", "reason", "after", "createdAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7::text::jsonb, $8::timestamp)`,
    [newId(now.getTime()), row.actorId, row.action, row.targetType, row.targetId, auditReason(row.reason), row.after ? JSON.stringify(row.after) : null, isoParam(now)],
  );
}

export function auditRowOf(entry: AuditEntry): AuditRow {
  return {
    actorId: `slack:${entry.actorSlackId}`,
    action: `bot.audit.${entry.action}`,
    targetType: "slack_user",
    targetId: entry.targetSlackId ?? "none",
    reason: auditReason(entry.reason ? clipChars(entry.reason.trim(), ENTRY_REASON_MAX) : null),
    after: { actorKind: entry.actorKind, result: entry.result },
  };
}

export function auditStore(db: Db, now: () => Date): Pick<SiteClient, "recordAudit"> {
  return {
    async recordAudit(entry) {
      await writeAudit(db, auditRowOf(entry), now());
    },
  };
}
