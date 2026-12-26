// A software ship that reached the second pass without its fraud score (config.ts approvesWithoutFraudScore). The desk says so and
// the verdict's audit row records it.
import type { PrismaClient } from "../../generated/prisma/client";
import { approvesWithoutFraudScore, type Env } from "./config";
import { hasFraudScore } from "./robert-sync";

export const FRAUD_SKIP_ACTION = "review.fraud_skip";
export const SCORE_NOT_RUN = "not run";
export const SKIP_REASON = "No fraud score was run: Telescreen is not set up. Moved to Spot check without one.";

export type ScoredShip = { id: string; seq: number; kind: string; submittedAt: Date | null };

// Whether this ship's current submission has no score and none is coming: the switch is on now, or a person already moved this
// submission on without one. A real score, even a late one, ends it.
export async function noFraudScore(client: Pick<PrismaClient, "fraudCheck" | "auditEvent">, ship: ScoredShip, env: Env = process.env): Promise<boolean> {
  if (ship.kind !== "software" || (await hasFraudScore(client, ship.id, ship.seq, ship.submittedAt))) return false;
  if (approvesWithoutFraudScore(env)) return true;
  if (!ship.submittedAt) return false;
  return (await client.auditEvent.count({ where: { targetType: "project", targetId: ship.id, action: FRAUD_SKIP_ACTION, createdAt: { gte: ship.submittedAt } } })) > 0;
}
