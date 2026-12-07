// The bot's audit writes (the AuditEvent table). Server only. The rules are in audit.ts.
//
// API:
//   recordBotAudit(input) -> void     one AuditEvent row for an action the Slack bot took or refused
import { recordAudit } from "../audit";
import { db } from "../db";
import { auditRowOf, type BotAuditInput } from "./audit";

export async function recordBotAudit(input: BotAuditInput): Promise<void> {
  await recordAudit(db(), auditRowOf(input));
}
