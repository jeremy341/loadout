// The Airbridge preview's read (.ulpi/design/operations-airbridge.md). Server only. It reads what AirbridgePreviewCheck holds and the
// placeholder adapter's "not connected" answer: there is no live client, no write and no network call.
import { db } from "./db";
import { PLACEHOLDER_ADAPTERS } from "./integrations/placeholders";

export const AIRBRIDGE_PREVIEW_LIMIT = 100;

export async function airbridgePreview() {
  const [connection, total, unverified, latest, rows] = await Promise.all([
    PLACEHOLDER_ADAPTERS.airbridge.read(),
    db().airbridgePreviewCheck.count(),
    db().airbridgePreviewCheck.count({ where: { verifiedAt: null } }),
    db().airbridgePreviewCheck.aggregate({ _max: { attemptedAt: true } }),
    // Exceptions first: never verified, then the longest since a check.
    db().airbridgePreviewCheck.findMany({
      orderBy: [{ verifiedAt: { sort: "asc", nulls: "first" } }, { attemptedAt: "asc" }, { projectNumber: "asc" }],
      take: AIRBRIDGE_PREVIEW_LIMIT,
    }),
  ]);
  return { connection, total, unverified, lastAttempt: latest._max.attemptedAt, rows };
}
