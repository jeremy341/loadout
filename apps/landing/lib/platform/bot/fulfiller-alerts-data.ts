// The fulfiller order-alert opt-in (the Fulfiller.alertsOn column). Server only (uses the database). The request checks are in
// fulfiller-alerts.ts. The opt-in lives on the Fulfiller row, so removing a fulfiller removes the opt-in with it. The database client is the
// last argument (default: db()), so a test passes a stand-in and no module is replaced.
//
// API:
//   readAlertState(slackId, client?) -> { fulfiller, on }   a banned or unknown person is not a fulfiller
//   setAlerts(slackId, on, client?) -> { ok: true, on } | { ok: false, code: "not_fulfiller" }
//                                                          nothing is written for a person who is not a fulfiller; an audit row only when the value changes
import type { PrismaClient } from "../../generated/prisma/client";
import { db } from "../db";

export type AlertState = { fulfiller: boolean; on: boolean };
export type SetResult = { ok: true; on: boolean } | { ok: false; code: "not_fulfiller" };

export async function readAlertState(slackId: string, client: PrismaClient = db()): Promise<AlertState> {
  const row = await client.fulfiller.findFirst({ where: { person: { slackId, bannedAt: null } }, select: { alertsOn: true } });
  return row ? { fulfiller: true, on: row.alertsOn } : { fulfiller: false, on: false };
}

export async function setAlerts(slackId: string, on: boolean, client: PrismaClient = db()): Promise<SetResult> {
  return client.$transaction(async (tx): Promise<SetResult> => {
    const fulfiller = await tx.fulfiller.findFirst({
      where: { person: { slackId, bannedAt: null } },
      select: { personId: true, alertsOn: true },
    });
    if (!fulfiller) return { ok: false, code: "not_fulfiller" };
    if (fulfiller.alertsOn === on) return { ok: true, on };
    // The conditional write names the value it read, so a change made at the same moment leaves nothing to audit twice.
    const changed = await tx.fulfiller.updateMany({ where: { personId: fulfiller.personId, alertsOn: fulfiller.alertsOn }, data: { alertsOn: on } });
    if (changed.count === 1) {
      // The same row recordAudit (lib/platform/audit.ts) writes, written here with the transaction client in hand.
      await tx.auditEvent.create({
        data: {
          actorId: `slack:${slackId}`,
          action: on ? "bot.fulfiller.alerts_on" : "bot.fulfiller.alerts_off",
          targetType: "Person",
          targetId: fulfiller.personId,
          reason: `Order alerts turned ${on ? "on" : "off"} by the fulfiller in Slack`,
        },
      });
    }
    return { ok: true, on };
  });
}
