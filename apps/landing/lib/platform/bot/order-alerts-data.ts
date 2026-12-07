// The fulfiller order alerts: the queue step after an order is placed. Server only (uses the database). The text and the recipient rules are
// in order-alerts.ts. The opt-in itself is written by fulfiller-alerts-data.ts. The optional database client is resolved (db() when none is
// passed) after the switch check and inside the try, so with the switch off nothing touches the database and a failure is never thrown.
//
// API:
//   queueOrderAlerts(orderId, buyerId, env?, client?)   after the order commits: one direct message per opted-in fulfiller who is not banned and is
//                                                       not the buyer. Reads the order again, so the text is built from stored rows. Never throws.
import type { PrismaClient } from "../../generated/prisma/client";
import { db } from "../db";
import { enqueue } from "./outbox-data";
import { alertRecipients, orderAlertDedupe, orderAlertsOn, orderAlertText, ORDER_ALERT_KIND } from "./order-alerts";

export async function queueOrderAlerts(
  orderId: string,
  buyerId: string,
  env: Record<string, string | undefined> = process.env,
  client?: PrismaClient,
): Promise<void> {
  if (!orderAlertsOn(env)) return;
  try {
    const c = client ?? db();
    const order = await c.shopOrder.findUnique({
      where: { id: orderId },
      select: { number: true, createdAt: true, lines: { select: { quantity: true, item: { select: { name: true } } } } },
    });
    if (!order) return;
    const fulfillers = await c.fulfiller.findMany({
      where: { alertsOn: true, personId: { not: buyerId } },
      select: { personId: true, person: { select: { slackId: true, bannedAt: true } } },
    });
    const text = orderAlertText({
      number: order.number,
      lines: order.lines.map((line) => ({ name: line.item.name, quantity: line.quantity })),
      at: order.createdAt,
    });
    const rows = fulfillers.map((row) => ({ personId: row.personId, slackId: row.person.slackId, bannedAt: row.person.bannedAt }));
    let failed = 0;
    for (const recipient of alertRecipients(rows, buyerId)) {
      if (!(await enqueueAlert(orderId, recipient, text, c))) failed += 1;
    }
    if (failed > 0) console.warn("order_alert.not_queued", { count: failed });
  } catch {
    console.warn("order_alert.recipients_unavailable");
  }
}

async function enqueueAlert(
  orderId: string,
  recipient: { personId: string; slackId: string },
  text: string,
  client: PrismaClient,
): Promise<boolean> {
  try {
    const result = await enqueue(
      { kind: ORDER_ALERT_KIND, slackId: recipient.slackId, text, href: null, dedupeKey: orderAlertDedupe(orderId, recipient.personId) },
      client,
    );
    return result.ok;
  } catch {
    return false;
  }
}
