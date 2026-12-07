// Slack bot: a fulfiller's order-alert opt-in. GET ?slackId=U... answers { fulfiller, on }. PUT { slackId, on } sets it and answers
// { fulfiller: true, on }. A person who is not a fulfiller (or is banned, or unknown) gets 403 not_fulfiller, and nothing is written.
// The opt-in is stored whatever LOADOUT_ORDER_ALERTS says; that switch only controls whether alerts are queued (bot/order-alerts-data.ts).
import { botGuard } from "@/lib/platform/bot/auth";
import { readAlertState, setAlerts } from "@/lib/platform/bot/fulfiller-alerts-data";
import { getFulfillerAlerts, putFulfillerAlerts } from "./handlers";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return getFulfillerAlerts(request, { guard: botGuard, read: readAlertState });
}

export function PUT(request: Request) {
  return putFulfillerAlerts(request, { guard: botGuard, write: setAlerts });
}
