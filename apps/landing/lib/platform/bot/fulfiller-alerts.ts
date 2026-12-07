// The fulfiller order-alert opt-in: request checks for the bot's route (app/api/internal/bot/fulfiller-alerts). Pure: no database; every
// function has a bun test (fulfiller-alerts.test.ts). The reads and writes are in fulfiller-alerts-data.ts.
//
// API:
//   parseAlertQuery(url) -> Check<{ slackId }>       GET ?slackId=U...; no other parameter
//   parseAlertPut(body) -> Check<{ slackId, on }>    PUT body { slackId, on }; no other field
import { checkBool, checkFields, checkPersonSlackId, checkQueryKeys, queryText, type Check } from "./auth";

export function parseAlertQuery(url: URL): Check<{ slackId: string }> {
  const keys = checkQueryKeys(url, ["slackId"]);
  if (!keys.ok) return keys;
  const raw = queryText(url, "slackId", 20);
  if (!raw.ok) return raw;
  const slackId = checkPersonSlackId(raw.value, "slackId");
  return slackId.ok ? { ok: true, value: { slackId: slackId.value } } : slackId;
}

export function parseAlertPut(body: unknown): Check<{ slackId: string; on: boolean }> {
  const fields = checkFields(body, ["slackId", "on"]);
  if (!fields.ok) return fields;
  const slackId = checkPersonSlackId(fields.value.slackId, "slackId");
  if (!slackId.ok) return slackId;
  const on = checkBool(fields.value.on, "on");
  return on.ok ? { ok: true, value: { slackId: slackId.value, on: on.value } } : on;
}
