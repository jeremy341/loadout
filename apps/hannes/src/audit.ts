import { sql } from "./db/client.js";
import { BRAND } from "./config.js";

// Hannes's side of its own audit table. Fire-and-forget by design: a failed
// insert goes to stderr as a structured line (so the event is never lost
// entirely) and never breaks the command that triggered it.
//
// `meta` must never carry tokens, secrets, message bodies or PII — only ids and
// short reason strings. Every caller here passes numbers and ids.

export type AuditResult = "ok" | "denied" | "error";

export interface AuditEvent {
  action: string;
  slackId: string | null;
  target?: string | null;
  result: AuditResult;
  meta?: Record<string, unknown>;
}

export interface AuditRow {
  app: string;
  actor_type: "staff" | "player" | "system";
  actor_id: string | null;
  slack_id: string | null;
  action: string;
  target: string | null;
  result: AuditResult;
  meta: Record<string, unknown>;
}

export type AuditWriter = (row: AuditRow) => Promise<void>;

async function insertRow(row: AuditRow): Promise<void> {
  await sql.unsafe(
    `insert into hannes_audit_log
       (app, actor_type, actor_id, slack_id, action, target, result, meta)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      row.app, row.actor_type, row.actor_id, row.slack_id,
      row.action, row.target, row.result, JSON.stringify(row.meta),
    ],
  );
}

let writer: AuditWriter = insertRow;

/** Tests swap the writer; returns the previous one. */
export function setAuditWriter(next: AuditWriter): AuditWriter {
  const prev = writer;
  writer = next;
  return prev;
}

export function auditRow(event: AuditEvent, isAdmin: boolean): AuditRow {
  return {
    app: BRAND.auditApp,
    actor_type: event.slackId ? (isAdmin ? "staff" : "player") : "system",
    actor_id: event.slackId,
    slack_id: event.slackId,
    action: event.action.slice(0, 128),
    target: event.target ? event.target.slice(0, 512) : null,
    result: event.result,
    meta: event.meta ?? {},
  };
}

export async function audit(event: AuditEvent, isAdmin: boolean): Promise<void> {
  const row = auditRow(event, isAdmin);
  try {
    await writer(row);
  } catch (e: any) {
    console.error(JSON.stringify({ audit_write_failed: true, error: e?.message ?? String(e), action: row.action }));
  }
}
