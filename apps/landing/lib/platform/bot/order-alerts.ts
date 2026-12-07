// Fulfiller order alerts: a direct message to each fulfiller who opted in, when an order is placed. The message holds only the order
// number, the item summary and the time. Never a delivery address, a payment, the buyer's name or any contact. Pure: no database; every
// function has a bun test (order-alerts.test.ts). The queueing wrapper is queueOrderAlerts in order-alerts-data.ts.
//
// API:
//   ORDER_ALERT_KIND = "notice:order-alert"          a direct message kind (the bot sends it as a DM)
//   ORDER_LINES_MAX = 5                              item lines shown before "and N more"
//   type OrderAlertFacts = { number, lines: { name, quantity }[], at }   the only fields the text builder reads
//   orderAlertText(facts) -> string                  reads number, lines and at, and nothing else
//   orderAlertDedupe(orderId, personId) -> string    one alert per order and fulfiller
//   orderAlertsOn(env?) -> boolean                   LOADOUT_ORDER_ALERTS is exactly "on"
//   alertRecipients(rows, buyerId) -> { personId, slackId }[]   opted-in fulfillers who are not banned and are not the buyer
import { postSafeText } from "./channel-posts";

export const ORDER_ALERT_KIND = "notice:order-alert";
export const ORDER_LINES_MAX = 5;
const ORDER_NUMBER_MAX = 20;
const NAME_MAX = 40;

export type OrderAlertFacts = { number: string; lines: readonly { name: string; quantity: number }[]; at: Date };
export type AlertRow = { personId: string; slackId: string | null; bannedAt: Date | null };

export function orderAlertDedupe(orderId: string, personId: string): string {
  return `${ORDER_ALERT_KIND}:${orderId}:${personId}`;
}

export function orderAlertsOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_ORDER_ALERTS === "on";
}

// Only the three named fields are read. The object is never spread, so a caller cannot add a field that reaches the text.
export function orderAlertText(facts: OrderAlertFacts): string {
  const number = postSafeText(facts.number, ORDER_NUMBER_MAX);
  const shown = facts.lines.slice(0, ORDER_LINES_MAX).map((line) => `${line.quantity} x ${postSafeText(line.name, NAME_MAX)}`);
  const more = facts.lines.length - shown.length;
  const items = [...shown, ...(more > 0 ? [`and ${more} more`] : [])].join(", ");
  return `Order ${number} placed: ${items} (${facts.at.toISOString().slice(0, 16).replace("T", " ")} UTC)`;
}

export function alertRecipients(rows: readonly AlertRow[], buyerId: string): { personId: string; slackId: string }[] {
  return rows.flatMap((row) => (row.personId !== buyerId && !row.bannedAt && row.slackId ? [{ personId: row.personId, slackId: row.slackId }] : []));
}
