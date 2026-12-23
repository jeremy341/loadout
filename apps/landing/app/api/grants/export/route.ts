import { recordAudit } from "@/lib/platform/audit";
import { databaseConfigured, db } from "@/lib/platform/db";
import { grantCsv, grantRecords } from "@/lib/platform/grant-records";
import { readViewer } from "@/lib/platform/session";
import { reviewApi } from "@/reviewer-dash/lib/apiGuard";

export const dynamic = "force-dynamic";

// The grant records as CSV (owners, review host only). "waiting" carries buyer emails so the grants can be sent by hand; "all" does
// not. Links and codes are in neither, and nothing is sent or paid from here.
export const GET = reviewApi("api.grants.export", "owner", async (_access, request) => {
  if (!databaseConfigured()) return Response.json({ error: "no_database" }, { status: 503 });
  const scope = new URL(request.url).searchParams.get("scope") === "all" ? "all" : "waiting";
  const [viewer, records] = await Promise.all([readViewer(), grantRecords(scope)]);
  await recordAudit(db(), {
    actorId: viewer?.id ?? "anonymous",
    action: "api.grants.export",
    targetType: "ShopOrder",
    targetId: scope,
    reason: scope === "waiting" ? "Owner downloaded the waiting grants CSV, with buyer emails." : "Owner downloaded the grant records CSV.",
    after: { rowCount: records.length },
  });
  return new Response(grantCsv(records, scope), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="grants-${scope}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
