import { recordAudit } from "@/lib/platform/audit";
import { databaseConfigured, db } from "@/lib/platform/db";
import { oreCsv, parseOreLog } from "@/lib/platform/ore-log";
import { reviewApi } from "@/reviewer-dash/lib/apiGuard";

export const dynamic = "force-dynamic";

// The filtered Ore log as CSV (owners, review host only). Names and handles, never emails.
export const GET = reviewApi("api.ore.export", "owner", async (access, request) => {
  if (!databaseConfigured()) return Response.json({ error: "no_database" }, { status: 503 });
  const filters = parseOreLog(Object.fromEntries(new URL(request.url).searchParams));
  const { csv, rows } = await oreCsv(filters);
  await recordAudit(db(), { actorId: access.session.personId, action: "api.ore.export", targetType: "LedgerEntry", targetId: filters.personId || "all", reason: "Owner downloaded the Ore log CSV.", after: { rowCount: rows } });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ore-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
