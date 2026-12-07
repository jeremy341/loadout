import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { parseAlertPut, parseAlertQuery } from "@/lib/platform/bot/fulfiller-alerts";
import type { readAlertState, setAlerts } from "@/lib/platform/bot/fulfiller-alerts-data";

type AlertRouteDependencies = {
  guard: typeof botGuard;
  read: typeof readAlertState;
  write: typeof setAlerts;
};

export async function getFulfillerAlerts(request: Request, deps: Pick<AlertRouteDependencies, "guard" | "read">) {
  const { id: rid, denied } = await deps.guard(request, "fulfiller-alerts");
  if (denied) return denied;
  const input = parseAlertQuery(new URL(request.url));
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    return botJson(rid, await deps.read(input.value.slackId));
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function putFulfillerAlerts(request: Request, deps: Pick<AlertRouteDependencies, "guard" | "write">) {
  const { id: rid, denied } = await deps.guard(request, "fulfiller-alerts");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseAlertPut(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    const result = await deps.write(input.value.slackId, input.value.on);
    if (!result.ok) return botError(rid, 403, result.code);
    return botJson(rid, { fulfiller: true, on: result.on });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
